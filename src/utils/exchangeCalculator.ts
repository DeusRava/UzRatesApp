import {unitRate, type Rate} from './api.ts';
import {isQuoteComparableFresh, type BankQuote} from './banks.ts';

export type ExchangeDirection = 'buyForeign' | 'sellForeign';
export type CalculationMode = 'direct' | 'reverse';
export type ExchangeError = 'invalidInput' | 'invalidFee' | 'rateUnavailable' | 'feesExceedAmount' | 'overflow';

const MAX_RESULT = 999_999_999_999_999;

function normalizeZero(value: number): number {
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

export function roundUzs(value: number): number {
  const scaled = value * 100;
  return normalizeZero(Math.round(scaled + Math.sign(scaled) * Math.abs(scaled) * 1e-12) / 100);
}

export function roundForeign(value: number): number {
  const scaled = value * 10000;
  return normalizeZero(Math.round(scaled + Math.sign(scaled) * Math.abs(scaled) * 1e-12) / 10000);
}

function floorForeign(value: number): number {
  const scaled = value * 10000;
  return normalizeZero(Math.floor(scaled + Math.abs(scaled) * 1e-12) / 10000);
}

function ceilForeign(value: number): number {
  const scaled = value * 10000;
  return normalizeZero(Math.ceil(scaled - Math.abs(scaled) * 1e-12) / 10000);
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
  const fixedFeeRounded = roundUzs(fixedFeeUzs);
  let foreignAmount = 0;
  let grossUzs = 0;
  let percentFeeUzs = 0;
  let totalFeeUzs = 0;
  let netUzs = 0;

  if (direction === 'buyForeign') {
    if (mode === 'direct') {
      // Customer wants `amount` units of foreign currency -> pays UZS (gross + fees).
      foreignAmount = roundForeign(amount);
      if (!(foreignAmount > 0)) return {ok: false, error: 'invalidInput'};
      grossUzs = roundUzs(foreignAmount * bankRate);
      percentFeeUzs = roundUzs(grossUzs * pctRatio);
      totalFeeUzs = roundUzs(percentFeeUzs + fixedFeeRounded);
      netUzs = roundUzs(grossUzs + totalFeeUzs);
    } else {
      // Customer has `amount` UZS total budget -> receives foreign currency after fees without exceeding budget.
      const budgetUzs = roundUzs(amount);
      const available = budgetUzs - fixedFeeRounded;
      if (!(available > 0)) return {ok: false, error: 'feesExceedAmount'};
      let grossEstimate = available / (1 + pctRatio);
      foreignAmount = floorForeign(grossEstimate / bankRate);
      for (let i = 0; i < 4 && foreignAmount > 0; i++) {
        grossUzs = roundUzs(foreignAmount * bankRate);
        percentFeeUzs = roundUzs(grossUzs * pctRatio);
        totalFeeUzs = roundUzs(percentFeeUzs + fixedFeeRounded);
        netUzs = roundUzs(grossUzs + totalFeeUzs);
        if (netUzs <= budgetUzs) break;
        const excess = netUzs - budgetUzs;
        const step = Math.max(0.0001, (excess / (1 + pctRatio)) / bankRate);
        foreignAmount = floorForeign(Math.max(0, foreignAmount - step));
      }
      if (!(foreignAmount > 0)) return {ok: false, error: 'feesExceedAmount'};
    }
  } else {
    if (mode === 'direct') {
      // Customer sells `amount` units of foreign currency -> receives UZS (gross - fees).
      foreignAmount = roundForeign(amount);
      if (!(foreignAmount > 0)) return {ok: false, error: 'invalidInput'};
      grossUzs = roundUzs(foreignAmount * bankRate);
      percentFeeUzs = roundUzs(grossUzs * pctRatio);
      totalFeeUzs = roundUzs(percentFeeUzs + fixedFeeRounded);
      netUzs = roundUzs(grossUzs - totalFeeUzs);
      if (!(netUzs > 0)) return {ok: false, error: 'feesExceedAmount'};
    } else {
      // Customer wants `amount` net UZS payout -> calculates foreign currency needed to reach at least target payout.
      const targetNetUzs = roundUzs(amount);
      const grossEstimate = (targetNetUzs + fixedFeeRounded) / (1 - pctRatio);
      foreignAmount = ceilForeign(grossEstimate / bankRate);
      for (let i = 0; i < 4; i++) {
        grossUzs = roundUzs(foreignAmount * bankRate);
        percentFeeUzs = roundUzs(grossUzs * pctRatio);
        totalFeeUzs = roundUzs(percentFeeUzs + fixedFeeRounded);
        netUzs = roundUzs(grossUzs - totalFeeUzs);
        if (netUzs >= targetNetUzs) break;
        const deficit = targetNetUzs - netUzs;
        const step = Math.max(0.0001, (deficit / (1 - pctRatio)) / bankRate);
        foreignAmount = ceilForeign(foreignAmount + step);
      }
    }
  }

  const rawEffectiveRate = netUzs / foreignAmount;
  if (!Number.isFinite(foreignAmount) || !Number.isFinite(netUzs) || !Number.isFinite(rawEffectiveRate) ||
      !(foreignAmount > 0) || !(netUzs > 0) || netUzs > MAX_RESULT || foreignAmount > MAX_RESULT) {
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
      cbuEquivalentUzs = roundUzs(foreignAmount * unit);
      diffVsCbuUzs = roundUzs(netUzs - cbuEquivalentUzs);
      diffVsCbuPct = normalizeZero(Math.round((((rawEffectiveRate - unit) / unit) * 100) * 100) / 100);
    }
  }

  return {
    ok: true,
    bankRate,
    foreignAmount,
    grossUzs,
    percentFeeUzs,
    fixedFeeUzs: fixedFeeRounded,
    totalFeeUzs,
    netUzs,
    effectiveRate: rawEffectiveRate < 10 ? roundForeign(rawEffectiveRate) : roundUzs(rawEffectiveRate),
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
  if (!isQuoteComparableFresh(selectedQuote, nowMs)) return null;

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

  const savingsUzs = direction === 'buyForeign'
    ? roundUzs(Math.max(0, selectedOutcome.netUzs - best.result.netUzs))
    : roundUzs(Math.max(0, best.result.netUzs - selectedOutcome.netUzs));
  const savingsForeign = direction === 'buyForeign'
    ? roundForeign(Math.max(0, best.result.foreignAmount - selectedOutcome.foreignAmount))
    : roundForeign(Math.max(0, selectedOutcome.foreignAmount - best.result.foreignAmount));
  const isSelectedBest = mode === 'direct' ? savingsUzs === 0 : savingsForeign === 0;

  return {
    comparableCount: evaluated.length,
    bestBankId: isSelectedBest ? selectedQuote.bankId : best.quote.bankId,
    bestBankName: isSelectedBest ? selectedQuote.bankName : best.quote.bankName,
    isSelectedBest,
    savingsUzs: isSelectedBest ? 0 : savingsUzs,
    savingsForeign: isSelectedBest ? 0 : savingsForeign,
  };
}
