import {LOCALE_TAGS, type Language} from './i18n.ts';

const CBU_API_URL = 'https://cbu.uz/ru/arkhiv-kursov-valyut/json/';
const CACHE_KEY = 'cbu_rates_cache';
const CACHE_TIMESTAMP_KEY = 'cbu_rates_timestamp';

export interface Rate {
  code: string;
  rate: number;
  nominal: number;
  name: string;
  nameRu: string;
  nameUz?: string;
  diff: number;
  date: string;
}

export const CURRENCY_TO_COUNTRY: Record<string, string> = {
  USD: 'us', EUR: 'eu', RUB: 'ru', GBP: 'gb',
  CNY: 'cn', JPY: 'jp', CHF: 'ch', KZT: 'kz',
  KGS: 'kg', TRY: 'tr', AED: 'ae', UAH: 'ua',
  CAD: 'ca', AUD: 'au', SEK: 'se', NOK: 'no',
  DKK: 'dk', PLN: 'pl', SGD: 'sg', HKD: 'hk',
  INR: 'in', BRL: 'br', MYR: 'my', THB: 'th',
  CZK: 'cz', HUF: 'hu', RON: 'ro', BGN: 'bg',
  ISK: 'is', NZD: 'nz', ZAR: 'za', MXN: 'mx',
  ILS: 'il', PHP: 'ph', IDR: 'id', VND: 'vn',
  EGP: 'eg', PKR: 'pk', UZS: 'uz', GEL: 'ge',
  AMD: 'am', AZN: 'az', BYN: 'by', MDL: 'md',
  TJS: 'tj', TMT: 'tm', KWD: 'kw', BHD: 'bh',
  QAR: 'qa', OMR: 'om', JOD: 'jo', SAR: 'sa',
  DZD: 'dz', MAD: 'ma', TWD: 'tw', KRW: 'kr',
  LKR: 'lk', NPR: 'np', AFN: 'af', CLP: 'cl',
  ARS: 'ar', COP: 'co', PEN: 'pe', BOB: 'bo',
};

export function flag(code: string): string {
  const country = CURRENCY_TO_COUNTRY[code]?.toUpperCase();
  if (!country) return code.slice(0, 2);
  return String.fromCodePoint(...country.split('').map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export const MAIN_CURRENCIES = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'KZT', 'TRY', 'AED', 'JPY', 'CHF'];

export function unitRate(r: Rate): number {
  return r.rate / r.nominal;
}

export function convert(rates: Rate[], from: string, to: string, amount: number): number | null {
  function price(code: string) {
    if (code === 'UZS') return 1;
    const r = rates.find(row => row.code === code);
    if (!r || !Number.isFinite(r.rate) || !Number.isSafeInteger(r.nominal) || r.nominal <= 0 || !(r.rate > 0)) return NaN;
    return unitRate(r);
  }
  const ratio = price(from) / price(to);
  const result = amount * ratio;
  return amount >= 0 && ratio > 0 && Number.isFinite(result) &&
    result <= 999_999_999_999_999 && (amount === 0 || result > 0) ? result : null;
}

export function parseAmount(input: string): number | null {
  const value = input.trim().replace(',', '.');
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(value) || value.replace('.', '').replace(/^0+/, '').length > 15) return null;
  const n = Number(value);
  return n === 0 && /[1-9]/.test(value) ? null : n;
}

export function inputNumber(n: number): string {
  const [digits, exponent] = n.toPrecision(15).split('e-');
  const value = exponent ? '0.' + '0'.repeat(Number(exponent) - 1) + digits.replace('.', '') : digits;
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value;
}

const formatters: Partial<Record<Language, Intl.NumberFormat>> = {};

export function formatNumber(n: number | null, lang: Language = 'ru'): string {
  if (n === null || !Number.isFinite(n)) return '—';
  if (n !== 0 && Math.abs(n) < 1e-8) {
    const raw = inputNumber(n);
    return lang === 'en' ? raw : raw.replace('.', ',');
  }
  let fmt = formatters[lang];
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE_TAGS[lang], {
      minimumFractionDigits: 2, maximumFractionDigits: 8,
    });
    formatters[lang] = fmt;
  }
  return fmt.format(n);
}

function decimal(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
}

export function validate(data: unknown, cached = false): Rate[] {
  if (!Array.isArray(data) || !data.length) throw Error('Empty response');
  const codes = new Set<string>();
  const rates = data.map(row => {
    const {Ccy, Rate, Nominal, Diff, Date: date, CcyNm_RU, CcyNm_EN, CcyNm_UZ} = cached ? {
      Ccy: row.code, Rate: row.rate, Nominal: row.nominal, Diff: row.diff,
      Date: row.date, CcyNm_RU: row.nameRu, CcyNm_EN: row.name, CcyNm_UZ: row.nameUz,
    } : row;
    const rate = decimal(Rate), nominal = decimal(Nominal), diff = decimal(Diff);
    const iso = typeof date === 'string' ? date.split('.').reverse().join('-') : '';
    if (typeof Ccy !== 'string' || !/^[A-Z]{3}$/.test(Ccy) || Ccy === 'UZS' || codes.has(Ccy) ||
        !(rate > 0 && rate <= Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(nominal) ||
        nominal <= 0 || !(rate / nominal > 0) || !Number.isFinite(diff) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(iso) || new Date(iso).toISOString().slice(0, 10) !== iso) {
      throw Error('Invalid CBU rate');
    }
    codes.add(Ccy);
    return {
      code: Ccy, rate, nominal, diff, date,
      nameRu: typeof CcyNm_RU === 'string' ? CcyNm_RU : Ccy,
      name: typeof CcyNm_EN === 'string' ? CcyNm_EN : Ccy,
      ...(typeof CcyNm_UZ === 'string' && CcyNm_UZ ? {nameUz: CcyNm_UZ} : {}),
    };
  });
  if (!codes.has('USD') || rates.some(r => r.date !== rates[0].date)) throw Error('Incomplete rates');
  return rates;
}

export type Snapshot = {rates: Rate[]; savedAt: number; retrievedAt?: number};
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export async function bounded<T>(work: Promise<T>, ms: number, controller?: AbortController): Promise<T> {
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

export async function readCache(storage: Storage): Promise<Snapshot> {
  const data = JSON.parse(await bounded(storage.getItem(CACHE_KEY), 2000) || 'null');
  const legacy = Array.isArray(data);
  const rates = validate(legacy ? data : data?.rates, true);
  const savedAt = legacy ? Number(await bounded(storage.getItem(CACHE_TIMESTAMP_KEY), 2000)) : data.savedAt;
  return {rates, savedAt: Number.isSafeInteger(savedAt) && savedAt > 0 && savedAt <= Date.now() ? savedAt : 0};
}

export async function restoreRates(storage: Storage): Promise<Snapshot> {
  try {
    return await readCache(storage);
  } catch {
    return {rates: [], savedAt: 0};
  }
}

export function parseNativeSnapshot(raw?: string | null): Snapshot | null {
  if (!raw || !raw.trim()) return null;
  try {
    const data = JSON.parse(raw);
    const rates = validate(data?.rates, true);
    const savedAt = typeof data?.savedAt === 'number' && Number.isSafeInteger(data.savedAt) && data.savedAt > 0
      ? data.savedAt : 0;
    return savedAt > 0 ? {rates, savedAt} : null;
  } catch {
    return null;
  }
}

export function selectNewerSnapshot(
  local: Snapshot,
  native: Snapshot | null,
): {snapshot: Snapshot; fromNative: boolean} {
  if (!native || !native.rates.length || native.savedAt <= 0) return {snapshot: local, fromNative: false};
  if (!local.rates.length) return {snapshot: native, fromNative: true};
  const localDate = local.rates[0].date.split('.').reverse().join('');
  const nativeDate = native.rates[0].date.split('.').reverse().join('');
  if (nativeDate < localDate) return {snapshot: local, fromNative: false};
  if (native.rates.length === 1 && local.rates.length > 1) return {snapshot: local, fromNative: false};
  if (nativeDate > localDate || native.savedAt > local.savedAt) {
    return {snapshot: native, fromNative: true};
  }
  return {snapshot: local, fromNative: false};
}

export async function saveSnapshotCache(storage: Storage, snapshot: Snapshot): Promise<void> {
  await bounded(storage.setItem(CACHE_KEY, JSON.stringify({rates: snapshot.rates, savedAt: snapshot.savedAt})), 2000);
}

class PermanentError extends Error {}

async function request(controller: AbortController) {
  const response = await fetch(CBU_API_URL, {signal: controller.signal});
  if (!response.ok) {
    if (response.status < 500 && response.status !== 408) throw new PermanentError();
    throw Error('CBU unavailable');
  }
  try {
    return validate(await response.json());
  } catch {
    throw new PermanentError();
  }
}

async function update(storage: Storage, previous: Rate[]) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    try {
      const rates = await bounded(request(controller), 8000, controller);
      const oldDate = previous[0]?.date.split('.').reverse().join('');
      const newDate = rates[0].date.split('.').reverse().join('');
      if (oldDate && (newDate < oldDate || (rates.length === 1 && previous.length > 1))) {
        throw new PermanentError('Stale or truncated response');
      }
      const snapshot = {rates, savedAt: Date.now()};
      try {
        await bounded(storage.setItem(CACHE_KEY, JSON.stringify(snapshot)), 2000);
        return snapshot;
      } catch {
        return {rates, savedAt: 0, retrievedAt: snapshot.savedAt};
      }
    } catch (error) {
      if (attempt || error instanceof PermanentError) throw error;
      await new Promise<void>(resolve => setTimeout(resolve, 500));
    }
  }
}

let pending: Promise<Snapshot> | undefined;
export function refreshRates(storage: Storage, previous: Rate[] = []) {
  if (!pending) pending = update(storage, previous).finally(() => { pending = undefined; });
  return pending;
}
