import {unitRate, type Rate} from './api.ts';

export type AlertType = 'above' | 'below' | 'percentChange';
export const ALERT_TYPES: readonly AlertType[] = ['above', 'below', 'percentChange'];
export const ALERTS_KEY = 'uzrates_alerts_v1';
export const BG_INTERVAL_KEY = 'uzrates_bg_interval_v1';
export const BG_INTERVAL_OPTIONS = [30, 60, 180, 360, 1440] as const;
export type BackgroundInterval = (typeof BG_INTERVAL_OPTIONS)[number];
export const DEFAULT_BG_INTERVAL: BackgroundInterval = 180;

const MAX_ALERTS = 30;
const STALE_SAVED_MS = 24 * 60 * 60 * 1000;
const STALE_CBU_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface AlertRule {
  id: string;
  code: string;
  type: AlertType;
  threshold: number;
  baselineUnitRate?: number;
  enabled: boolean;
  armed: boolean;
  lastTriggeredDate?: string;
  lastTriggeredAt?: number;
  runtimeUpdatedAt?: number;
  configUpdatedAt?: number;
}

export interface AlertTrigger {
  rule: AlertRule;
  unitRate: number;
  effectiveDate: string;
  percentDelta?: number;
}

type Reader = {getItem(key: string): Promise<string | null>};
type Writer = {setItem(key: string, value: string): Promise<void>};

export function sanitizeAlerts(raw: unknown): AlertRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: AlertRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
    const code = typeof r.code === 'string' ? r.code.trim().toUpperCase() : '';
    const type = ALERT_TYPES.find(t => t === r.type);
    const threshold = typeof r.threshold === 'number' ? r.threshold : Number(r.threshold);
    if (!id || seen.has(id) || !/^[A-Z]{3}$/.test(code) || code === 'UZS' || !type) continue;
    if (!Number.isFinite(threshold) || !(threshold > 0) || threshold > 999_999_999_999) continue;
    if (type === 'percentChange' && threshold > 1000) continue;
    seen.add(id);
    const baseline = typeof r.baselineUnitRate === 'number' && Number.isFinite(r.baselineUnitRate) && r.baselineUnitRate > 0
      ? r.baselineUnitRate : undefined;
    const lastTriggeredDate = typeof r.lastTriggeredDate === 'string' && /^\d{2}\.\d{2}\.\d{4}$/.test(r.lastTriggeredDate)
      ? r.lastTriggeredDate : undefined;
    const lastTriggeredAt = typeof r.lastTriggeredAt === 'number' && Number.isSafeInteger(r.lastTriggeredAt) && r.lastTriggeredAt > 0
      ? r.lastTriggeredAt : undefined;
    const runtimeUpdatedAt = typeof r.runtimeUpdatedAt === 'number' && Number.isSafeInteger(r.runtimeUpdatedAt) && r.runtimeUpdatedAt > 0
      ? r.runtimeUpdatedAt : undefined;
    const configUpdatedAt = typeof r.configUpdatedAt === 'number' && Number.isSafeInteger(r.configUpdatedAt) && r.configUpdatedAt > 0
      ? r.configUpdatedAt : undefined;
    result.push({
      id,
      code,
      type,
      threshold,
      ...(baseline !== undefined ? {baselineUnitRate: baseline} : {}),
      enabled: Boolean(r.enabled),
      armed: r.armed === undefined ? true : Boolean(r.armed),
      ...(lastTriggeredDate ? {lastTriggeredDate} : {}),
      ...(lastTriggeredAt ? {lastTriggeredAt} : {}),
      ...(runtimeUpdatedAt ? {runtimeUpdatedAt} : {}),
      ...(configUpdatedAt ? {configUpdatedAt} : {}),
    });
    if (result.length >= MAX_ALERTS) break;
  }
  return result;
}

export function parseNativeAlertsJson(raw?: string | null): AlertRule[] | null {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeAlerts(parsed) : null;
  } catch {
    return null;
  }
}

export async function readAlerts(storage: Reader): Promise<AlertRule[]> {
  try {
    const raw = await storage.getItem(ALERTS_KEY);
    return raw ? sanitizeAlerts(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveAlerts(storage: Writer, rules: AlertRule[]) {
  return storage.setItem(ALERTS_KEY, JSON.stringify(sanitizeAlerts(rules)));
}

export async function readBackgroundInterval(storage: Reader): Promise<BackgroundInterval> {
  try {
    const raw = await storage.getItem(BG_INTERVAL_KEY);
    const n = Number(raw);
    return BG_INTERVAL_OPTIONS.find(v => v === n) ?? DEFAULT_BG_INTERVAL;
  } catch {
    return DEFAULT_BG_INTERVAL;
  }
}

export function saveBackgroundInterval(storage: Writer, minutes: BackgroundInterval) {
  return storage.setItem(BG_INTERVAL_KEY, String(minutes));
}

function cbuDateMs(cbuDate: string): number {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cbuDate);
  if (!match) return NaN;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== iso) return NaN;
  return parsed;
}

/**
 * Returns true when CBU data is invalid or too stale to safely trigger alerts.
 */
export function isSnapshotStaleForAlerts(rates: Rate[], savedAt: number, nowMs: number): boolean {
  if (!rates.length || !Number.isFinite(savedAt) || savedAt <= 0) return true;
  if (nowMs - savedAt > STALE_SAVED_MS) return true;
  const effectiveMs = cbuDateMs(rates[0].date);
  if (Number.isNaN(effectiveMs)) return true;
  if (nowMs - effectiveMs > STALE_CBU_DAYS_MS) return true;
  return false;
}

/**
 * Evaluates alert rules against normalized CBU rates (unitRate = rate / nominal).
 * Never triggers on stale or invalid data; handles deduplication and rearming deterministically.
 */
export function mergeAlertRules(
  jsRules: AlertRule[],
  nativeRules: AlertRule[],
): {rules: AlertRule[]; changed: boolean} {
  if (!nativeRules.length) return {rules: jsRules, changed: false};
  const byId = new Map(nativeRules.map(n => [n.id, n]));
  let changed = false;
  const rules = jsRules.map(jsRule => {
    const nativeRule = byId.get(jsRule.id);
    if (!nativeRule) return jsRule;
    const sameConfig =
      nativeRule.code === jsRule.code &&
      nativeRule.type === jsRule.type &&
      nativeRule.threshold === jsRule.threshold;
    if (!sameConfig) return jsRule;

    const jsConfigTs = jsRule.configUpdatedAt ?? 0;
    const jsRuntimeTs = Math.max(jsRule.runtimeUpdatedAt ?? 0, jsRule.lastTriggeredAt ?? 0);
    const nativeRuntimeTs = Math.max(nativeRule.runtimeUpdatedAt ?? 0, nativeRule.lastTriggeredAt ?? 0);
    const legacyRearm =
      nativeRuntimeTs === jsRuntimeTs &&
      jsConfigTs === 0 &&
      !jsRule.armed &&
      nativeRule.armed &&
      (jsRule.lastTriggeredDate ?? '') === (nativeRule.lastTriggeredDate ?? '');
    if ((nativeRuntimeTs >= jsConfigTs && nativeRuntimeTs > jsRuntimeTs) || legacyRearm) {
      const merged: AlertRule = {
        ...jsRule,
        armed: nativeRule.armed,
        ...(nativeRule.lastTriggeredDate ? {lastTriggeredDate: nativeRule.lastTriggeredDate} : {}),
        ...(nativeRule.lastTriggeredAt ? {lastTriggeredAt: nativeRule.lastTriggeredAt} : {}),
        ...(nativeRule.baselineUnitRate !== undefined ? {baselineUnitRate: nativeRule.baselineUnitRate} : {}),
        ...(nativeRule.runtimeUpdatedAt ? {runtimeUpdatedAt: nativeRule.runtimeUpdatedAt} : {}),
      };
      if (
        merged.armed !== jsRule.armed ||
        merged.lastTriggeredDate !== jsRule.lastTriggeredDate ||
        merged.lastTriggeredAt !== jsRule.lastTriggeredAt ||
        merged.baselineUnitRate !== jsRule.baselineUnitRate ||
        merged.runtimeUpdatedAt !== jsRule.runtimeUpdatedAt
      ) {
        changed = true;
      }
      return merged;
    }
    return jsRule;
  });
  return {rules, changed};
}

export function evaluateAlerts(
  rules: AlertRule[],
  rates: Rate[],
  savedAt: number,
  nowMs: number,
  canNotify = true,
): {updatedRules: AlertRule[]; triggers: AlertTrigger[]} {
  if (isSnapshotStaleForAlerts(rates, savedAt, nowMs)) {
    return {updatedRules: rules, triggers: []};
  }
  const byCode = new Map(rates.map(r => [r.code, r]));
  const triggers: AlertTrigger[] = [];
  const updatedRules = rules.map(rule => {
    if (!rule.enabled) return rule;
    const rate = byCode.get(rule.code);
    if (!rate || !Number.isFinite(rate.rate) || !(rate.rate > 0) || !Number.isSafeInteger(rate.nominal) || rate.nominal <= 0) {
      return rule;
    }
    const currentUnit = unitRate(rate);
    if (!Number.isFinite(currentUnit) || !(currentUnit > 0)) return rule;

    if (rule.type === 'above') {
      if (currentUnit >= rule.threshold) {
        if (canNotify && rule.armed && rule.lastTriggeredDate !== rate.date) {
          const next: AlertRule = {
            ...rule, armed: false, lastTriggeredDate: rate.date, lastTriggeredAt: nowMs, runtimeUpdatedAt: nowMs,
          };
          triggers.push({rule: next, unitRate: currentUnit, effectiveDate: rate.date});
          return next;
        }
        return rule;
      }
      return rule.armed ? rule : {...rule, armed: true, runtimeUpdatedAt: nowMs};
    }

    if (rule.type === 'below') {
      if (currentUnit <= rule.threshold) {
        if (canNotify && rule.armed && rule.lastTriggeredDate !== rate.date) {
          const next: AlertRule = {
            ...rule, armed: false, lastTriggeredDate: rate.date, lastTriggeredAt: nowMs, runtimeUpdatedAt: nowMs,
          };
          triggers.push({rule: next, unitRate: currentUnit, effectiveDate: rate.date});
          return next;
        }
        return rule;
      }
      return rule.armed ? rule : {...rule, armed: true, runtimeUpdatedAt: nowMs};
    }

    // percentChange: compare against explicit baselineUnitRate (recorded at creation/last trigger)
    // or fallback to previous CBU unit rate when baseline is absent.
    const previousUnit = Number.isFinite(rate.diff) ? (rate.rate - rate.diff) / rate.nominal : NaN;
    const baseline = rule.baselineUnitRate && rule.baselineUnitRate > 0
      ? rule.baselineUnitRate
      : (Number.isFinite(previousUnit) && previousUnit > 0 ? previousUnit : NaN);
    if (!Number.isFinite(baseline) || !(baseline > 0)) return rule;
    const pctDelta = ((currentUnit - baseline) / baseline) * 100;
    if (canNotify && Number.isFinite(pctDelta) && Math.abs(pctDelta) >= rule.threshold && rule.lastTriggeredDate !== rate.date) {
      // Rearm around the new baseline so subsequent alerts require another full threshold move on a later CBU date.
      const next: AlertRule = {
        ...rule,
        armed: true,
        baselineUnitRate: currentUnit,
        lastTriggeredDate: rate.date,
        lastTriggeredAt: nowMs,
        runtimeUpdatedAt: nowMs,
      };
      triggers.push({rule: next, unitRate: currentUnit, effectiveDate: rate.date, percentDelta: pctDelta});
      return next;
    }
    return rule;
  });

  return {updatedRules, triggers};
}
