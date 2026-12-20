import {convert, formatNumber, inputNumber, MAIN_CURRENCIES, parseAmount, type Rate} from './api.ts';

export function currencyName(code: string, fallback: string) {
  return code === 'IDR' ? 'Индонезийская рупия' : fallback || code;
}

export function describeChange(diff: number) {
  return diff === 0 ? 'Без изменения' : `${diff > 0 ? '+' : '−'}${formatNumber(Math.abs(diff))}`;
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

export function currencyMatches(rate: Rate, query: string) {
  return rate.code.includes(query) || rate.nameRu.toUpperCase().includes(query) ||
    currencyName(rate.code, rate.nameRu).toUpperCase().includes(query);
}

export function filterRates(rates: Rate[], search: string, showAll: boolean) {
  const q = search.trim().toUpperCase();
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

export function copyValue(result: number | null, code: string) {
  return result === null ? null : `${formatNumber(result)} ${code}`;
}

export function ratesStatus(hasRates: boolean, refreshing: boolean, cached: boolean, message: string) {
  if (!hasRates) return refreshing ? 'loading' : 'error';
  if (message) return 'warning';
  return cached ? 'cached' : 'ready';
}
