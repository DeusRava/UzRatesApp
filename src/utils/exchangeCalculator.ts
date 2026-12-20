import {unitRate, type Rate} from './api.ts';
import {isQuoteComparableFresh, type BankQuote} from './banks.ts';

export type ExchangeDirection = 'buyForeign' | 'sellForeign';
export type CalculationMode = 'direct' | 'reverse';
export type ExchangeError = 'invalidInput' | 'invalidFee' | 'rateUnavailable' | 'feesExceedAmount' | 'overflow';

const MAX_RESULT = 999_999_999_999_999;

export function roundUzs(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundForeign(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export interface ExchangeInput {
  quote: BankQuote;
  direction: ExchangeDirection;
  mode: CalculationMode;
  amount: number;
  fixedFeeUzs: number;
  percentFee: number;
  cbuRate?: Rate | null;
}

export interface ExchangeResult {
  ok: true;
  bankRate: number;
  foreignAmount: number;
  grossUzs: number;
  percentFeeUzs: number;
  fixedFeeUzs: number;
  totalFeeUzs: number;
  netUzs: number;
  effectiveRate: number;
  cbuUnitRate: number | null;
  cbuEquivalentUzs: number | null;
  diffVsCbuUzs: number | null;
  diffVsCbuPct: number | null;
}

export type ExchangeOutcome = ExchangeResult | {ok: false; error: ExchangeError};

export function calculateExchange(input: ExchangeInput): ExchangeOutcome {
  const {quote, direction, mode, amount, fixedFeeUzs, percentFee, cbuRate} = input;
  if (!Number.isFinite(amount) || !(amount > 0) || amount > MAX_RESULT) {
    return {ok: false, error: 'invalidInput'};
  }
  if (!Number.isFinite(fixedFeeUzs) || fixedFeeUzs < 0 || fixedFeeUzs > MAX_RESULT) {
    return {ok: false, error: 'invalidFee'};
  }
  if (!Number.isFinite(percentFee) || percentFee < 0 || percentFee >= 100) {
    return {ok: false, error: 'invalidFee'};
  }

  const bankRate = direction === 'buyForeign' ? quote.sell : quote.buy;
  if (bankRate === null || !Number.isFinite(bankRate) || !(bankRate > 0)) {
    return {ok: false, error: 'rateUnavailable'};
  }

  const pctRatio = percentFee / 100;
  let foreignRaw = 0;
  let grossRaw = 0;
  let percentFeeRaw = 0;
  let netRaw = 0;

  if (direction === 'buyForeign') {
    if (mode === 'direct') {
      // Customer wants `amount` units of foreign currency -> pays UZS (gross + fees).
      foreignRaw = amount;
      grossRaw = amount * bankRate;
      percentFeeRaw = grossRaw * pctRatio;
      netRaw = grossRaw + percentFeeRaw + fixedFeeUzs;
    } else {
      // Customer has `amount` UZS total budget -> receives foreign currency after fees.
      netRaw = amount;
      const available = amount - fixedFeeUzs;
      if (!(available > 0)) return {ok: false, error: 'feesExceedAmount'};
      grossRaw = available / (1 + pctRatio);
      percentFeeRaw = available - grossRaw;
      foreignRaw = grossRaw / bankRate;
    }
  } else {
    if (mode === 'direct') {
      // Customer sells `amount` units of foreign currency -> receives UZS (gross - fees).
      foreignRaw = amount;
      grossRaw = amount * bankRate;
      percentFeeRaw = grossRaw * pctRatio;
      netRaw = grossRaw - percentFeeRaw - fixedFeeUzs;
      if (!(netRaw > 0)) return {ok: false, error: 'feesExceedAmount'};
    } else {
      // Customer wants `amount` net UZS payout -> calculates foreign currency needed.
      netRaw = amount;
      grossRaw = (amount + fixedFeeUzs) / (1 - pctRatio);
      percentFeeRaw = grossRaw * pctRatio;
      foreignRaw = grossRaw / bankRate;
    }
  }

  const totalFeeRaw = percentFeeRaw + fixedFeeUzs;
  const effectiveRate = netRaw / foreignRaw;
  if (!Number.isFinite(foreignRaw) || !Number.isFinite(netRaw) || !Number.isFinite(effectiveRate) ||
      !(foreignRaw > 0) || !(netRaw > 0) || netRaw > MAX_RESULT || foreignRaw > MAX_RESULT) {
    return {ok: false, error: 'overflow'};
  }

  let cbuUnitRate: number | null = null;
  let cbuEquivalentUzs: number | null = null;
  let diffVsCbuUzs: number | null = null;
  let diffVsCbuPct: number | null = null;
  if (cbuRate && Number.isFinite(cbuRate.rate) && cbuRate.rate > 0 && Number.isSafeInteger(cbuRate.nominal) && cbuRate.nominal > 0) {
    const unit = unitRate(cbuRate);
    if (Number.isFinite(unit) && unit > 0) {
      cbuUnitRate = unit;
      const cbuEq = foreignRaw * unit;
      cbuEquivalentUzs = roundUzs(cbuEq);
      diffVsCbuUzs = roundUzs(netRaw - cbuEq);
      diffVsCbuPct = Math.round((((effectiveRate - unit) / unit) * 100) * 100) / 100;
    }
  }

  return {
    ok: true,
    bankRate,
    foreignAmount: roundForeign(foreignRaw),
    grossUzs: roundUzs(grossRaw),
    percentFeeUzs: roundUzs(percentFeeRaw),
    fixedFeeUzs: roundUzs(fixedFeeUzs),
    totalFeeUzs: roundUzs(totalFeeRaw),
    netUzs: roundUzs(netRaw),
    effectiveRate: roundUzs(effectiveRate),
    cbuUnitRate,
    cbuEquivalentUzs,
    diffVsCbuUzs,
    diffVsCbuPct,
  };
}

export interface SavingsComparison {
  comparableCount: number;
  bestBankId: string;
  bestBankName: string;
  isSelectedBest: boolean;
  savingsUzs: number;
  savingsForeign: number;
}

export function compareBankSavings(params: {
  selectedQuote: BankQuote;
  comparableQuotes: BankQuote[];
  direction: ExchangeDirection;
  mode: CalculationMode;
  amount: number;
  fixedFeeUzs: number;
  percentFee: number;
  nowMs: number;
}): SavingsComparison | null {
  const {selectedQuote, comparableQuotes, direction, mode, amount, fixedFeeUzs, percentFee, nowMs} = params;
  const selectedOutcome = calculateExchange({quote: selectedQuote, direction, mode, amount, fixedFeeUzs, percentFee});
  if (!selectedOutcome.ok) return null;

  const freshPeers = comparableQuotes.filter(q =>
    q.channel === selectedQuote.channel &&
    q.currency === selectedQuote.currency &&
    isQuoteComparableFresh(q, nowMs),
  );
  const evaluated: Array<{quote: BankQuote; result: ExchangeResult}> = [];
  for (const q of freshPeers) {
    const res = calculateExchange({quote: q, direction, mode, amount, fixedFeeUzs, percentFee});
    if (res.ok) evaluated.push({quote: q, result: res});
  }
  if (evaluated.length < 2) return null;

  let best = evaluated[0];
  for (const item of evaluated.slice(1)) {
    const better = direction === 'buyForeign'
      ? (mode === 'direct' ? item.result.netUzs < best.result.netUzs : item.result.foreignAmount > best.result.foreignAmount)
      : (mode === 'direct' ? item.result.netUzs > best.result.netUzs : item.result.foreignAmount < best.result.foreignAmount);
    if (better) best = item;
  }

  const isSelectedBest = best.quote.bankId === selectedQuote.bankId;
  const savingsUzs = direction === 'buyForeign'
    ? roundUzs(Math.max(0, selectedOutcome.netUzs - best.result.netUzs))
    : roundUzs(Math.max(0, best.result.netUzs - selectedOutcome.netUzs));
  const savingsForeign = direction === 'buyForeign'
    ? roundForeign(Math.max(0, best.result.foreignAmount - selectedOutcome.foreignAmount))
    : roundForeign(Math.max(0, selectedOutcome.foreignAmount - best.result.foreignAmount));

  return {
    comparableCount: evaluated.length,
    bestBankId: best.quote.bankId,
    bestBankName: best.quote.bankName,
    isSelectedBest,
    savingsUzs,
    savingsForeign,
  };
}
