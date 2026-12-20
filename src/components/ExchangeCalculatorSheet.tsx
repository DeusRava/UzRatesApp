import React, {useMemo, useState} from 'react';
import {StyleSheet, TextInput, View, useWindowDimensions} from 'react-native';
import {usePreferences} from '../PreferencesContext';
import {useTheme} from '../ThemeContext';
import {Action, Label, Notice, Sheet, right, ui} from '../ui';
import {formatNumber, parseAmount, type Rate} from '../utils/api';
import {isQuoteFreshnessUnverified, isQuoteStale, type BankQuote} from '../utils/banks';
import {
  calculateExchange, compareBankSavings,
  type CalculationMode, type ExchangeDirection,
} from '../utils/exchangeCalculator';
import {formatPercent} from '../utils/i18n';
import {RADIUS, SPACING, TYPOGRAPHY} from '../utils/theme';

function Row({label, value, tone = 'text', stacked = false}: {
  label: string;
  value: string;
  tone?: 'text' | 'secondary' | 'accent' | 'up' | 'down' | 'muted';
  stacked?: boolean;
}) {
  if (stacked) {
    return <View style={styles.rowStack}>
      <Label role="meta" tone="secondary">{label}</Label>
      <Label role="nominal" tone={tone}>{value}</Label>
    </View>;
  }
  return <View style={ui.line}>
    <Label role="meta" tone="secondary" style={ui.grow}>{label}</Label>
    <Label role="nominal" tone={tone} style={[right, styles.rowValue]}>{value}</Label>
  </View>;
}

export function ExchangeCalculatorSheet({quote, comparableQuotes, cbuRate, nowMs, onClose}: {
  quote: BankQuote;
  comparableQuotes: BankQuote[];
  cbuRate?: Rate | null;
  nowMs: number;
  onClose(): void;
}) {
  const {colors} = useTheme();
  const {language, t} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.25;

  const initialDir: ExchangeDirection = quote.sell !== null ? 'buyForeign' : 'sellForeign';
  const [direction, setDirection] = useState<ExchangeDirection>(initialDir);
  const [mode, setMode] = useState<CalculationMode>('direct');
  const [amountText, setAmountText] = useState('100');
  const [fixedFeeText, setFixedFeeText] = useState('');
  const [percentFeeText, setPercentFeeText] = useState('');

  const parsedAmount = parseAmount(amountText);
  const parsedFixed = fixedFeeText.trim() === '' ? 0 : parseAmount(fixedFeeText);
  const parsedPercent = percentFeeText.trim() === '' ? 0 : parseAmount(percentFeeText);

  const outcome = useMemo(() => {
    if (parsedAmount === null || parsedAmount <= 0) return {ok: false as const, error: 'invalidInput' as const};
    if (parsedFixed === null || parsedPercent === null) return {ok: false as const, error: 'invalidFee' as const};
    return calculateExchange({
      quote,
      direction,
      mode,
      amount: parsedAmount,
      fixedFeeUzs: parsedFixed,
      percentFee: parsedPercent,
      cbuRate,
    });
  }, [quote, direction, mode, parsedAmount, parsedFixed, parsedPercent, cbuRate]);

  const savings = useMemo(() => {
    if (!outcome.ok || parsedAmount === null || parsedFixed === null || parsedPercent === null) return null;
    return compareBankSavings({
      selectedQuote: quote,
      comparableQuotes,
      direction,
      mode,
      amount: parsedAmount,
      fixedFeeUzs: parsedFixed,
      percentFee: parsedPercent,
      nowMs,
    });
  }, [outcome.ok, quote, comparableQuotes, direction, mode, parsedAmount, parsedFixed, parsedPercent, nowMs]);

  const stale = isQuoteStale(quote, nowMs);
  const unverified = isQuoteFreshnessUnverified(quote);
  const amountLabel = mode === 'direct'
    ? t.calculator.amountForeignLabel(quote.currency)
    : (direction === 'buyForeign' ? t.calculator.amountUzsPayLabel : t.calculator.amountUzsReceiveLabel);

  return <Sheet title={t.calculator.title(quote.bankName, quote.currency)} onClose={onClose}>
    <Label role="caption" tone="muted">{quote.sourceHost} · {t.banks.channels[quote.channel]}</Label>
    {stale && <Notice>{t.calculator.staleRateWarning}</Notice>}
    {!stale && unverified && <Notice>{t.calculator.unverifiedRateWarning}</Notice>}

    <View style={[styles.segmented, {backgroundColor: colors.canvas}]} accessibilityRole="tablist">
      {(['buyForeign', 'sellForeign'] as const).map(dir => {
        const selected = dir === direction;
        return <Action key={dir} accessibilityRole="tab" accessibilityState={{selected}}
          style={[styles.segment, selected ? {backgroundColor: colors.strong} : styles.segmentIdle]}
          onPress={() => setDirection(dir)}>
          <Label role="meta" tone={selected ? 'accent' : 'secondary'}>
            {dir === 'buyForeign' ? t.calculator.buyForeign(quote.currency) : t.calculator.sellForeign(quote.currency)}
          </Label>
        </Action>;
      })}
    </View>

    <View style={[styles.segmented, {backgroundColor: colors.canvas}]} accessibilityRole="tablist">
      {(['direct', 'reverse'] as const).map(m => {
        const selected = m === mode;
        return <Action key={m} accessibilityRole="tab" accessibilityState={{selected}}
          style={[styles.segment, selected ? {backgroundColor: colors.strong} : styles.segmentIdle]}
          onPress={() => {
            setMode(m);
            setAmountText(m === 'direct' ? '100' : '1000000');
          }}>
          <Label role="caption" tone={selected ? 'accent' : 'secondary'}>
            {m === 'direct' ? t.calculator.modeDirect(quote.currency) : t.calculator.modeReverse}
          </Label>
        </Action>;
      })}
    </View>

    <Label role="meta" tone="secondary">{amountLabel}</Label>
    <TextInput
      accessibilityLabel={amountLabel}
      style={[TYPOGRAPHY.quote, styles.input, {color: colors.text, backgroundColor: colors.canvas, borderColor: colors.outline}]}
      value={amountText}
      onChangeText={setAmountText}
      keyboardType="decimal-pad"
      placeholder="100"
      placeholderTextColor={colors.muted}
      selectionColor={colors.accent}
    />

    <Label role="meta" tone="secondary">{t.calculator.manualFeesTitle}</Label>
    <View style={stacked ? styles.feeStack : styles.feeRow}>
      <View style={stacked ? undefined : ui.grow}>
        <Label role="caption" tone="muted">{t.calculator.fixedFeeLabel}</Label>
        <TextInput
          accessibilityLabel={t.calculator.fixedFeeLabel}
          style={[TYPOGRAPHY.nominal, styles.input, {color: colors.text, backgroundColor: colors.canvas, borderColor: colors.outline}]}
          value={fixedFeeText}
          onChangeText={setFixedFeeText}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
        />
      </View>
      <View style={stacked ? undefined : ui.grow}>
        <Label role="caption" tone="muted">{t.calculator.percentFeeLabel}</Label>
        <TextInput
          accessibilityLabel={t.calculator.percentFeeLabel}
          style={[TYPOGRAPHY.nominal, styles.input, {color: colors.text, backgroundColor: colors.canvas, borderColor: colors.outline}]}
          value={percentFeeText}
          onChangeText={setPercentFeeText}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.muted}
          selectionColor={colors.accent}
        />
      </View>
    </View>
    <Label role="caption" tone="muted">{t.calculator.feeDisclosure}</Label>

    {!outcome.ok ? (
      <Notice>{t.calculator.errors[outcome.error]}</Notice>
    ) : (
      <View style={[styles.resultBox, {backgroundColor: colors.canvas}]}>
        <Row stacked={stacked} label={t.calculator.bankRateLabel} value={`${formatNumber(outcome.bankRate, language)} UZS`}/>
        <Row stacked={stacked} label={t.calculator.foreignResultLabel(quote.currency)}
          value={`${formatNumber(outcome.foreignAmount, language)} ${quote.currency}`} tone="accent"/>
        <Row stacked={stacked} label={t.calculator.grossLabel} value={`${formatNumber(outcome.grossUzs, language)} UZS`}/>
        <Row stacked={stacked} label={t.calculator.feesLabel} value={`${formatNumber(outcome.totalFeeUzs, language)} UZS`} tone="secondary"/>
        <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
        <Row stacked={stacked} label={direction === 'buyForeign' ? t.calculator.netPayLabel : t.calculator.netReceiveLabel}
          value={`${formatNumber(outcome.netUzs, language)} UZS`} tone="accent"/>
        <Row stacked={stacked} label={t.calculator.effectiveRateLabel} value={`${formatNumber(outcome.effectiveRate, language)} UZS`}/>
        {outcome.cbuUnitRate !== null && outcome.diffVsCbuUzs !== null && outcome.diffVsCbuPct !== null && <>
          <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
          <Label role="caption" tone="muted">
            {t.calculator.cbuRateNote(quote.currency, formatNumber(outcome.cbuUnitRate, language))}
          </Label>
          <Row stacked={stacked} label={t.calculator.cbuCompareLabel}
            tone={(direction === 'buyForeign' ? outcome.diffVsCbuUzs <= 0 : outcome.diffVsCbuUzs >= 0) ? 'up' : 'down'}
            value={`${outcome.diffVsCbuUzs > 0 ? '+' : outcome.diffVsCbuUzs < 0 ? '−' : ''}${formatNumber(Math.abs(outcome.diffVsCbuUzs), language)} UZS (${formatPercent(outcome.diffVsCbuPct, language)})`}/>
        </>}
        {savings && <>
          <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
          <Label role="caption" tone="muted">{t.calculator.savingsTitle}</Label>
          <Label role="meta" tone={savings.isSelectedBest ? 'up' : 'accent'}>
            {savings.isSelectedBest
              ? t.calculator.bestOfferNote(savings.comparableCount)
              : direction === 'buyForeign'
                ? (mode === 'direct'
                  ? t.calculator.savingsBuyDirect(savings.bestBankName, formatNumber(savings.savingsUzs, language))
                  : t.calculator.savingsBuyReverse(savings.bestBankName, formatNumber(savings.savingsForeign, language), quote.currency))
                : (mode === 'direct'
                  ? t.calculator.savingsSellDirect(savings.bestBankName, formatNumber(savings.savingsUzs, language))
                  : t.calculator.savingsSellReverse(savings.bestBankName, formatNumber(savings.savingsForeign, language), quote.currency))}
          </Label>
        </>}
      </View>
    )}
  </Sheet>;
}

const styles = StyleSheet.create({
  segmented: {flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: RADIUS.control},
  segment: {flexGrow: 1, minHeight: 40, paddingHorizontal: 8, paddingVertical: 6},
  segmentIdle: {backgroundColor: 'transparent'},
  input: {borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48},
  feeRow: {flexDirection: 'row', gap: SPACING.small},
  feeStack: {gap: SPACING.small},
  resultBox: {borderRadius: RADIUS.control, padding: SPACING.medium, gap: SPACING.small},
  rowValue: {maxWidth: '58%'},
  rowStack: {gap: 2},
});
