import {convert, formatNumber, inputNumber, MAIN_CURRENCIES, parseAmount, type Rate} from './api.ts';
import {STRINGS, type Language} from './i18n.ts';

const SPECIAL_NAMES: Record<string, Record<Language, string>> = {
  IDR: {ru: 'Индонезийская рупия', uz: 'Indoneziya rupiyasi', en: 'Indonesian Rupiah'},
  UZS: {ru: 'Узбекский сум', uz: "O'zbek so'mi", en: 'Uzbekistani Sum'},
};

const UZ_FALLBACK_NAMES: Record<string, string> = {
  USD: 'AQSH dollari',
  EUR: 'Yevro',
  RUB: 'Rossiya rubli',
  GBP: 'Angliya funt sterlingi',
  CNY: 'Xitoy yuani',
  KZT: "Qozog'iston tengesi",
  TRY: 'Turkiya lirasi',
  AED: 'BAA dirhami',
  JPY: 'Yaponiya iyenasi',
  CHF: 'Shveytsariya franki',
};

export function currencyName(code: string, fallback: string, lang: Language = 'ru') {
  return SPECIAL_NAMES[code]?.[lang] || fallback || code;
}

export function localizedCurrencyName(rate: Pick<Rate, 'code' | 'name' | 'nameRu' | 'nameUz'>, lang: Language = 'ru'): string {
  const special = SPECIAL_NAMES[rate.code]?.[lang];
  if (special) return special;
  if (lang === 'uz') return rate.nameUz || UZ_FALLBACK_NAMES[rate.code] || rate.name || rate.code;
  if (lang === 'en') return rate.name || rate.nameRu || rate.code;
  return rate.nameRu || rate.name || rate.code;
}

export function describeChange(diff: number, lang: Language = 'ru') {
  return diff === 0 ? STRINGS[lang].common.noChange : `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff), lang)}`;
}

export function reliablePercent(rate: number, diff: number): number | null {
  if (!Number.isFinite(rate) || !Number.isFinite(diff) || rate <= 0) return null;
  if (diff === 0) return null;
  const previous = rate - diff;
  // The archive publishes rounded UZS figures. Suppress estimates that cross
  // the displayed tenth of a percent within one minor unit of uncertainty.
  if (!Number.isFinite(previous) || previous <= 0.01 || Math.abs(diff) < 0.01) return null;
  const cents = [Math.abs(diff) - 0.01, Math.abs(diff) + 0.01];
  const lower = Math.round(1000 * cents[0] / (previous + 0.01));
  const upper = Math.round(1000 * cents[1] / (previous - 0.01));
  return lower === upper && lower > 0 && Number.isSafeInteger(lower) ? Math.sign(diff) * lower / 10 : null;
}

function normalizeSearch(value: string): string {
  return value.trim().toUpperCase().replace(/['’‘ʻʼ`]/g, '');
}

export function currencyMatches(rate: Rate, query: string) {
  const q = normalizeSearch(query);
  if (!q) return true;
  const special = SPECIAL_NAMES[rate.code];
  const candidates = [
    rate.code,
    rate.nameRu,
    rate.name,
    rate.nameUz,
    UZ_FALLBACK_NAMES[rate.code],
    special?.ru,
    special?.uz,
    special?.en,
  ];
  return candidates.some(candidate => candidate ? normalizeSearch(candidate).includes(q) : false);
}

export function filterRates(rates: Rate[], search: string, showAll: boolean) {
  const q = search.trim();
  return rates.filter(rate => q ? currencyMatches(rate, q) : showAll || MAIN_CURRENCIES.includes(rate.code));
}

export const QUICK_AMOUNTS = [100, 500, 1000, 5000, 10000, 100000];
export const initialConversion = {from: 'USD', to: 'UZS', amount: '1'};
export type Conversion = typeof initialConversion;

export function conversionResult(rates: Rate[], {from, to, amount}: Conversion) {
  const value = parseAmount(amount);
  return value === null ? null : convert(rates, from, to, value);
}

export function swapConversion(rates: Rate[], state: Conversion) {
  const result = conversionResult(rates, state);
  return {from: state.to, to: state.from, amount: result === null ? state.amount : inputNumber(result)};
}

export function copyValue(result: number | null, code: string, lang: Language = 'ru') {
  return result === null ? null : `${formatNumber(result, lang)} ${code}`;
}

export function ratesStatus(hasRates: boolean, refreshing: boolean, cached: boolean, message: string) {
  if (!hasRates) return refreshing ? 'loading' : 'error';
  if (message) return 'warning';
  return cached ? 'cached' : 'ready';
}
