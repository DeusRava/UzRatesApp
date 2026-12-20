import type {Rate} from './api.ts';

export type HistoryPeriod = '7D' | '30D' | '3M' | '6M' | '1Y';
export const HISTORY_PERIODS: readonly HistoryPeriod[] = ['7D', '30D', '3M', '6M', '1Y'];
export const HISTORY_CACHE_KEY = 'uzrates_history_cache_v1';

const CBU_HISTORY_BASE = 'https://cbu.uz/ru/arkhiv-kursov-valyut/json';
const MAX_CACHED_CURRENCIES = 20;
const MAX_ENTRIES_PER_CURRENCY = 120;
const MAX_CONCURRENCY = 3;
const REQUEST_TIMEOUT_MS = 8000;
const STORAGE_TIMEOUT_MS = 2000;

export const PERIOD_CONFIG: Record<HistoryPeriod, {days: number; maxSamples: number}> = {
  '7D': {days: 7, maxSamples: 7},
  '30D': {days: 30, maxSamples: 10},
  '3M': {days: 90, maxSamples: 12},
  '6M': {days: 180, maxSamples: 14},
  '1Y': {days: 365, maxSamples: 16},
};

export interface HistoryPoint {
  iso: string;      // YYYY-MM-DD (actual CBU publication date)
  date: string;     // DD.MM.YYYY (actual CBU publication date)
  rate: number;     // Raw CBU rate for nominal
  nominal: number;  // Raw CBU nominal
  unitRate: number; // Normalized rate per 1 unit: rate / nominal
}

export interface HistoryStats {
  min: HistoryPoint;
  max: HistoryPoint;
  average: number;
  absChange: number;
  pctChange: number | null;
}

export interface HistoryCacheEntry {
  updatedAt: number;
  points: HistoryPoint[];
  coveredPeriods?: Partial<Record<HistoryPeriod, string>>;
}

export type HistoryCacheStore = Record<string, HistoryCacheEntry>;

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export function cbuDateToIso(cbuDate: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cbuDate);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

export function isoToCbuDate(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  const [yyyy, mm, dd] = iso.split('-');
  return `${dd}.${mm}.${yyyy}`;
}

function addUtcDays(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function snapToWeekday(iso: string, minIso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun, 6=Sat
  if (day === 6) d.setUTCDate(d.getUTCDate() - 1);
  else if (day === 0) d.setUTCDate(d.getUTCDate() - 2);
  const snapped = d.toISOString().slice(0, 10);
  return snapped < minIso ? iso : snapped;
}

/**
 * Generates deterministic UTC ISO sample dates (YYYY-MM-DD) within [anchorIso - days, anchorIso].
 * Skips weekends where CBU does not publish and keeps request counts bounded.
 */
export function buildSampleDates(anchorIso: string, period: HistoryPeriod): string[] {
  const {days, maxSamples} = PERIOD_CONFIG[period];
  const startIso = addUtcDays(anchorIso, -days);
  const dates = new Set<string>();
  if (period === '7D') {
    for (let offset = days; offset >= 0; offset--) {
      const candidate = addUtcDays(anchorIso, -offset);
      const day = new Date(`${candidate}T00:00:00Z`).getUTCDay();
      if (day !== 0 && day !== 6) dates.add(candidate);
    }
    dates.add(anchorIso);
  } else {
    const steps = Math.max(2, maxSamples - 1);
    for (let i = 0; i <= steps; i++) {
      const offset = Math.round((days * (steps - i)) / steps);
      const raw = addUtcDays(anchorIso, -offset);
      dates.add(i === steps ? anchorIso : snapToWeekday(raw, startIso));
    }
  }
  return Array.from(dates).sort();
}

function parseDecimal(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : NaN;
}

export function normalizeHistoryRecord(raw: unknown, expectedCode: string): HistoryPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const ccy = typeof row.Ccy === 'string' ? row.Ccy : typeof row.code === 'string' ? row.code : '';
  const dateStr = typeof row.Date === 'string' ? row.Date : typeof row.date === 'string' ? row.date : '';
  const rate = parseDecimal(row.Rate ?? row.rate);
  const nominal = parseDecimal(row.Nominal ?? row.nominal);
  const iso = cbuDateToIso(dateStr);
  if (ccy !== expectedCode || ccy === 'UZS' || !iso) return null;
  if (!(rate > 0 && rate <= Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(nominal) || nominal <= 0) return null;
  const unitRate = rate / nominal;
  if (!Number.isFinite(unitRate) || !(unitRate > 0)) return null;
  return {iso, date: dateStr, rate, nominal, unitRate};
}

export function rateToHistoryPoint(rate: Rate): HistoryPoint | null {
  const iso = cbuDateToIso(rate.date);
  if (!iso || !Number.isFinite(rate.rate) || !(rate.rate > 0) || !Number.isSafeInteger(rate.nominal) || rate.nominal <= 0) {
    return null;
  }
  const unitRate = rate.rate / rate.nominal;
  if (!Number.isFinite(unitRate) || !(unitRate > 0)) return null;
  return {iso, date: rate.date, rate: rate.rate, nominal: rate.nominal, unitRate};
}

export function mergeHistoryPoints(existing: HistoryPoint[], incoming: HistoryPoint[]): HistoryPoint[] {
  const byIso = new Map<string, HistoryPoint>();
  for (const pt of existing) byIso.set(pt.iso, pt);
  for (const pt of incoming) byIso.set(pt.iso, pt);
  return Array.from(byIso.values()).sort((a, b) => a.iso.localeCompare(b.iso));
}

export function filterPointsForPeriod(points: HistoryPoint[], anchorIso: string, period: HistoryPeriod): HistoryPoint[] {
  const startIso = addUtcDays(anchorIso, -PERIOD_CONFIG[period].days);
  return points.filter(pt => pt.iso >= startIso && pt.iso <= anchorIso);
}

export function computeHistoryStats(points: HistoryPoint[]): HistoryStats | null {
  if (!points.length) return null;
  let min = points[0];
  let max = points[0];
  let sum = 0;
  for (const pt of points) {
    if (pt.unitRate < min.unitRate) min = pt;
    if (pt.unitRate > max.unitRate) max = pt;
    sum += pt.unitRate;
  }
  const first = points[0];
  const last = points[points.length - 1];
  const absChange = last.unitRate - first.unitRate;
  const pctChange = first.unitRate > 0 ? (absChange / first.unitRate) * 100 : null;
  return {
    min,
    max,
    average: sum / points.length,
    absChange,
    pctChange: pctChange !== null && Number.isFinite(pctChange) ? pctChange : null,
  };
}

async function bounded<T>(work: Promise<T>, ms: number, controller?: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('Timeout'));
        controller?.abort();
      }, ms);
    })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function pruneCoveredPeriods(
  points: HistoryPoint[],
  coveredPeriods?: Partial<Record<HistoryPeriod, string>>,
): Partial<Record<HistoryPeriod, string>> {
  if (!points.length || !coveredPeriods) return {};
  const earliestIso = points[0].iso;
  const pruned: Partial<Record<HistoryPeriod, string>> = {};
  for (const period of HISTORY_PERIODS) {
    const anchorIso = coveredPeriods[period];
    if (typeof anchorIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(anchorIso)) continue;
    const sampleDates = buildSampleDates(anchorIso, period);
    const windowStart = sampleDates[0];
    const windowSlack = addUtcDays(windowStart, 7);
    const periodPoints = filterPointsForPeriod(points, anchorIso, period);
    // Eviction of older points invalidates coverage for periods whose start predates earliest remaining point.
    if (earliestIso <= windowSlack && periodPoints.length >= Math.min(2, sampleDates.length)) {
      pruned[period] = anchorIso;
    }
  }
  return pruned;
}

export function sanitizeHistoryCache(raw: unknown): HistoryCacheStore {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>);
  const valid: Array<[string, HistoryCacheEntry]> = [];
  for (const [code, value] of entries) {
    if (!/^[A-Z]{3}$/.test(code) || code === 'UZS' || !value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const updatedAt = typeof entry.updatedAt === 'number' && Number.isSafeInteger(entry.updatedAt) && entry.updatedAt > 0
      ? entry.updatedAt : 0;
    const rawPoints = Array.isArray(entry.points) ? entry.points : [];
    const points = mergeHistoryPoints([], rawPoints
      .map(item => normalizeHistoryRecord(item ? {...(item as object), code} : null, code))
      .filter((pt): pt is HistoryPoint => pt !== null))
      .slice(-MAX_ENTRIES_PER_CURRENCY);
    const rawCovered: Partial<Record<HistoryPeriod, string>> = {};
    if (entry.coveredPeriods && typeof entry.coveredPeriods === 'object') {
      for (const period of HISTORY_PERIODS) {
        const val = (entry.coveredPeriods as Record<string, unknown>)[period];
        if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) rawCovered[period] = val;
      }
    }
    const coveredPeriods = pruneCoveredPeriods(points, rawCovered);
    if (points.length) valid.push([code, {updatedAt, points, ...(Object.keys(coveredPeriods).length ? {coveredPeriods} : {})}]);
  }
  valid.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  return Object.fromEntries(valid.slice(0, MAX_CACHED_CURRENCIES));
}

export async function readHistoryCache(storage: Storage): Promise<HistoryCacheStore> {
  try {
    const raw = await bounded(storage.getItem(HISTORY_CACHE_KEY), STORAGE_TIMEOUT_MS);
    return raw ? sanitizeHistoryCache(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export async function writeHistoryCache(storage: Storage, store: HistoryCacheStore): Promise<boolean> {
  try {
    const boundedStore = sanitizeHistoryCache(store);
    await bounded(storage.setItem(HISTORY_CACHE_KEY, JSON.stringify(boundedStore)), STORAGE_TIMEOUT_MS);
    return true;
  } catch {
    return false;
  }
}

let historyWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueHistoryCacheUpdate(
  storage: Storage,
  code: string,
  incomingPoints: HistoryPoint[],
  coveredPeriod?: {period: HistoryPeriod; anchorIso: string},
): Promise<boolean> {
  const task = historyWriteQueue.then(async () => {
    const latestStore = await readHistoryCache(storage);
    const latestEntry = latestStore[code];
    const mergedPoints = mergeHistoryPoints(latestEntry?.points ?? [], incomingPoints)
      .slice(-MAX_ENTRIES_PER_CURRENCY);
    const nextCovered = pruneCoveredPeriods(mergedPoints, {
      ...(latestEntry?.coveredPeriods ?? {}),
      ...(coveredPeriod ? {[coveredPeriod.period]: coveredPeriod.anchorIso} : {}),
    });
    const nextStore: HistoryCacheStore = {
      ...latestStore,
      [code]: {
        updatedAt: Date.now(),
        points: mergedPoints,
        ...(Object.keys(nextCovered).length ? {coveredPeriods: nextCovered} : {}),
      },
    };
    return writeHistoryCache(storage, nextStore);
  });
  historyWriteQueue = task.catch(() => false);
  return task;
}

class RateLimitError extends Error {}

const inFlightDateRequests = new Map<string, Promise<HistoryPoint | null>>();

async function fetchSingleDate(code: string, iso: string): Promise<HistoryPoint | null> {
  const key = `${code}:${iso}`;
  const existing = inFlightDateRequests.get(key);
  if (existing) return existing;

  const task = (async () => {
    const url = `${CBU_HISTORY_BASE}/${code}/${iso}/`;
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      try {
        return await bounded((async () => {
          const response = await fetch(url, {signal: controller.signal});
          if (response.status === 429) throw new RateLimitError('Rate limited');
          if (!response.ok) {
            if (response.status >= 500 || response.status === 408) throw Error(`HTTP ${response.status}`);
            return null;
          }
          const json = await response.json();
          if (!Array.isArray(json) || !json.length) return null;
          return normalizeHistoryRecord(json[0], code);
        })(), REQUEST_TIMEOUT_MS, controller);
      } catch (error) {
        if (error instanceof RateLimitError) throw error;
        if (error instanceof SyntaxError) return null;
        if (attempt >= 1) throw error;
        await new Promise<void>(resolve => setTimeout(resolve, 400));
      }
    }
  })().finally(() => {
    inFlightDateRequests.delete(key);
  });

  inFlightDateRequests.set(key, task);
  return task;
}

export interface HistoryFetchResult {
  points: HistoryPoint[];
  fromCache: boolean;
  stale: boolean;
  partialError: boolean;
  cacheWriteFailed: boolean;
}

const inFlightPeriodRequests = new Map<string, Promise<HistoryFetchResult>>();

/**
 * Loads historical CBU rates for a currency and period.
 * Reuses cached dates, fetches only missing sample dates with bounded concurrency,
 * deduplicates concurrent calls, and persists a bounded cache.
 */
export function loadCurrencyHistory(
  storage: Storage,
  rate: Rate,
  period: HistoryPeriod,
  forceRefresh = false,
): Promise<HistoryFetchResult> {
  const anchorIso = cbuDateToIso(rate.date);
  if (!anchorIso) {
    return Promise.resolve({points: [], fromCache: false, stale: false, partialError: true, cacheWriteFailed: false});
  }
  const dedupeKey = `${rate.code}:${anchorIso}:${period}:${forceRefresh ? '1' : '0'}`;
  const existing = inFlightPeriodRequests.get(dedupeKey);
  if (existing) return existing;

  const task = (async (): Promise<HistoryFetchResult> => {
    const store = await readHistoryCache(storage);
    const existingEntry = store[rate.code];
    const cachedPoints = existingEntry?.points ?? [];
    const anchorPoint = rateToHistoryPoint(rate);
    const basePoints = anchorPoint ? mergeHistoryPoints(cachedPoints, [anchorPoint]) : cachedPoints;

    if (!forceRefresh && existingEntry?.coveredPeriods?.[period] === anchorIso) {
      const periodPoints = filterPointsForPeriod(basePoints, anchorIso, period);
      return {points: periodPoints, fromCache: true, stale: false, partialError: false, cacheWriteFailed: false};
    }

    const sampleDates = buildSampleDates(anchorIso, period);
    const haveIso = new Set(basePoints.map(pt => pt.iso));
    // Skip dates already present in cache (unless forceRefresh), and always skip anchorIso if already present.
    const toFetch = sampleDates.filter(iso => {
      if (iso === anchorIso && anchorPoint) return false;
      if (!forceRefresh && haveIso.has(iso)) return false;
      return true;
    });

    if (!toFetch.length) {
      const periodPoints = filterPointsForPeriod(basePoints, anchorIso, period);
      return {points: periodPoints, fromCache: true, stale: false, partialError: false, cacheWriteFailed: false};
    }

    const fetched: HistoryPoint[] = [];
    let failedCount = 0;
    let rateLimited = false;
    let cursor = 0;

    async function worker() {
      while (cursor < toFetch.length && !rateLimited) {
        const index = cursor++;
        const iso = toFetch[index];
        try {
          const point = await fetchSingleDate(rate.code, iso);
          if (point) fetched.push(point);
        } catch (error) {
          failedCount++;
          if (error instanceof RateLimitError) rateLimited = true;
        }
      }
    }

    const workerCount = Math.min(MAX_CONCURRENCY, toFetch.length);
    await Promise.all(Array.from({length: workerCount}, () => worker()));

    const merged = mergeHistoryPoints(basePoints, fetched);
    let cacheWriteFailed = false;
    if (fetched.length > 0 || (anchorPoint && !existingEntry) || failedCount === 0) {
      const covered = failedCount === 0 && !rateLimited ? {period, anchorIso} : undefined;
      cacheWriteFailed = !(await enqueueHistoryCacheUpdate(storage, rate.code, merged, covered));
    }

    const periodPoints = filterPointsForPeriod(merged, anchorIso, period);
    const allFailed = failedCount > 0 && fetched.length === 0;
    return {
      points: periodPoints,
      fromCache: allFailed && cachedPoints.length > 0,
      stale: allFailed || rateLimited || failedCount > 0,
      partialError: failedCount > 0 || rateLimited,
      cacheWriteFailed,
    };
  })().finally(() => {
    inFlightPeriodRequests.delete(dedupeKey);
  });

  inFlightPeriodRequests.set(dedupeKey, task);
  return task;
}
