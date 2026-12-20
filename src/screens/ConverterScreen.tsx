import React, {useEffect, useState} from 'react';
import {FlatList, ScrollView, StyleSheet, TextInput, View, useWindowDimensions} from 'react-native';
import type {BottomTabScreenProps} from '@react-navigation/bottom-tabs';
import {usePreferences} from '../PreferencesContext';
import {NoRates, useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {appInfo} from '../nativeInfo';
import type {Tabs} from '../navigation';
import {Action, Flag, Icon, Label, Notice, PageHeader, Search, Sheet, Status, announce, ui} from '../ui';
import {RADIUS, TYPOGRAPHY} from '../utils/theme';
import {convert, formatNumber, parseAmount, type Rate} from '../utils/api';
import {formatDate, formatInteger} from '../utils/i18n';
import {partitionFavorites} from '../utils/preferences';
import {
  QUICK_AMOUNTS, conversionResult, copyValue, currencyMatches, initialConversion, localizedCurrencyName, swapConversion,
} from '../utils/presentation';

const sum: Rate = {code: 'UZS', nameRu: 'Узбекский сум', nameUz: "O'zbek so'mi", rate: 1, diff: 0, nominal: 1, name: 'Uzbekistani Sum', date: ''};
type PickerSide = 'from' | 'to';

function CurrencyPicker({rates, selected, onSelect, onClose}: {
  rates: Rate[]; selected: string; onSelect: (code: string) => void; onClose: () => void;
}) {
  const {colors} = useTheme();
  const {language, t, favorites} = usePreferences();
  const [search, setSearch] = useState('');
  const q = search.trim();
  const {pinned, other} = partitionFavorites(rates, favorites);
  const pinnedSet = new Set(pinned.map(item => item.code));
  const ordered = q ? [sum, ...rates] : [sum, ...pinned, ...other];
  const filtered = ordered.filter(rate => !q || currencyMatches(rate, q));
  return <Sheet title={t.converter.pickCurrency} onClose={onClose} scroll={false}>
    <Search value={search} onChange={setSearch} autoFocus/>
    <FlatList data={filtered} style={styles.picker} keyboardShouldPersistTaps="handled"
      keyExtractor={item => item.code}
      ListEmptyComponent={<Status title={t.rates.emptyTitle}/>}
      renderItem={({item}) => <Action accessibilityState={{selected: item.code === selected}}
        style={[styles.pickerRow, {backgroundColor: item.code === selected ? colors.strong : colors.surface}]}
        onPress={() => onSelect(item.code)}>
        <Flag code={item.code}/>
        <View style={ui.grow}>
          <View style={styles.codeRow}>
            <Label role="nominal">{item.code}</Label>
            {pinnedSet.has(item.code) && <Icon name="star" color={colors.accent}/>}
          </View>
          <Label role="meta" tone="secondary">{localizedCurrencyName(item, language)}</Label>
        </View>
        {item.code === selected && <Icon name="check" color={colors.accent}/>}
      </Action>}/>
  </Sheet>;
}

export default function ConverterScreen({route, navigation}: BottomTabScreenProps<Tabs, 'Converter'>) {
  const {rates, cached, message} = useRates();
  const {colors} = useTheme();
  const {language, t} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const [state, setState] = useState(initialConversion);
  const [picker, setPicker] = useState<PickerSide | null>(null);
  const [copyStatus, setCopyStatus] = useState<'' | 'copied' | 'copyFailed'>('');
  const preset = route.params?.preset;
  useEffect(() => {
    if (preset) {
      setState({from: preset.code, to: 'UZS', amount: preset.amount});
      setPicker(null);
      setCopyStatus('');
      navigation.setParams({preset: undefined});
    }
  }, [navigation, preset]);
  const {from, to, amount} = state;
  const fromRate = rates.find(rate => rate.code === from);
  const toRate = rates.find(rate => rate.code === to);
  const result = conversionResult(rates, state);
  const formatted = formatNumber(result, language);
  const stacked = width < 350 || fontScale > 1.25 || formatted.length > 12 || amount.length > 12;
  const payload = copyValue(result, to, language);
  const subtitle = rates.length ? t.common.cbuSince(formatDate(rates[0].date, language)) : undefined;
  const heading = <PageHeader title={t.converter.title} subtitle={subtitle}/>;
  if (!rates.length) return <View style={ui.page}>{heading}<NoRates/></View>;

  function update(next: typeof state) {
    setState(next);
    setCopyStatus('');
  }

  async function copy() {
    if (!payload) return;
    try {
      if (!appInfo) throw Error('Clipboard unavailable');
      await appInfo.copy(payload);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('copyFailed');
    }
  }

  function selector(side: PickerSide) {
    const code = state[side];
    const rate = code === 'UZS' ? sum : rates.find(item => item.code === code) ?? {code, name: code, nameRu: code};
    const name = localizedCurrencyName(rate, language);
    return <Action style={stacked ? styles.selector : styles.inlineSelector}
      accessibilityLabel={`${side === 'from' ? t.converter.fromCurrency : t.converter.toCurrency}: ${name}, ${code}`}
      onPress={() => setPicker(side)}>
      <View style={ui.line}>
        <View style={ui.grow}>
          <View style={ui.row}><Flag code={code}/><Label role="nominal">{code}</Label></View>
          <Label role="meta" tone="secondary">{name}</Label>
        </View>
        <Icon name="chevron" color={colors.secondary}/>
      </View>
    </Action>;
  }

  return <>
    <ScrollView style={ui.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {heading}
      {message || cached ? <Notice>{message || t.common.savedRates}</Notice> : null}
      <Label role="meta" tone="secondary">{t.converter.amount}</Label>
      <View style={[styles.field, stacked && styles.fieldStack, {backgroundColor: colors.surface, borderColor: colors.outline}]}>
        <TextInput style={[TYPOGRAPHY.amount, styles.input, stacked && styles.inputStack, {color: colors.text}]}
          accessibilityLabel={t.converter.amountIn(from)} value={amount} onChangeText={value => update({...state, amount: value})}
          multiline={stacked} submitBehavior="blurAndSubmit" textBreakStrategy="simple"
          keyboardType="decimal-pad" placeholder={t.converter.amount} placeholderTextColor={colors.muted}
          selectionColor={colors.accent}/>
        {selector('from')}
      </View>
      {!!amount && result === null && <Label role="meta" tone="down" accessibilityLiveRegion="polite">
        {parseAmount(amount) === null ? t.converter.invalidAmount : t.converter.unavailableOrLarge}
      </Label>}
      <Action onPress={() => update(swapConversion(rates, state))}
        accessibilityLabel={t.converter.swap} style={[styles.swap, {backgroundColor: colors.strong}]}>
        <Icon name="swap" color={colors.accent}/>
      </Action>
      <Label role="meta" tone="secondary">{t.converter.result}</Label>
      <View style={[styles.field, stacked && styles.fieldStack, {backgroundColor: colors.surface, borderColor: colors.surface}]}>
        <Label role="amount" accessibilityLabel={payload ?? t.converter.resultUnavailable}
          style={stacked ? styles.stackedResult : [ui.grow, styles.result]}>
          {formatted.replace(/[\u00a0\u202f]/g, ' ')}
        </Label>
        {selector('to')}
      </View>
      <Action disabled={!payload} accessibilityState={{disabled: !payload}} onPress={copy} style={styles.copy}>
        <Icon name="copy" color={colors.accent}/><Label tone="accent">{t.converter.copyResult}</Label>
      </Action>
      {copyStatus ? <Label role="meta" tone="secondary" accessibilityLiveRegion="polite">{t.converter[copyStatus]}</Label> : null}
      {[fromRate, toRate].filter((rate, i) => rate && (i === 0 || rate !== fromRate)).map(rate => rate && (
        <Label key={rate.code} role="change" tone="secondary">
          {t.converter.cbuQuote(rate.nominal, rate.code, formatNumber(rate.rate, language))}
        </Label>
      ))}
      <Label role="section">{t.converter.quickInput}</Label>
      <View style={styles.quick}>
        {QUICK_AMOUNTS.map(value => {
          const formattedAmount = formatInteger(value, language);
          return <Action key={value} accessibilityLabel={t.converter.quickInputA11y(formattedAmount, from)}
            style={[styles.quickButton, {backgroundColor: colors.surface}]} onPress={() => update({...state, amount: String(value)})}>
            <Label role="nominal">{formattedAmount}</Label>
          </Action>;
        })}
      </View>
      {fromRate && toRate && <View style={[ui.group, ui.panel, {backgroundColor: colors.surface}]}>
        <Label role="section">{t.converter.crossRate}</Label>
        <Label role="change">1 {from} = {formatNumber(convert(rates, from, to, 1), language)} {to}</Label>
        <Label role="change">1 {to} = {formatNumber(convert(rates, to, from, 1), language)} {from}</Label>
      </View>}
    </ScrollView>
    {picker && <CurrencyPicker rates={rates} selected={state[picker]} onClose={() => setPicker(null)} onSelect={code => {
      update({...state, [picker]: code});
      setPicker(null);
      announce(t.converter.selectedCurrency(code));
    }}/>}
  </>;
}

const styles = StyleSheet.create({
  content: {gap: 8, paddingBottom: 24},
  field: {flexDirection: 'row', alignItems: 'center', borderRadius: RADIUS.control, borderWidth: 1, minHeight: 80},
  fieldStack: {flexDirection: 'column', alignItems: 'stretch'},
  input: {flex: 1, minWidth: 0, padding: 12, minHeight: 64},
  inputStack: {flex: 0, textAlignVertical: 'top'},
  result: {padding: 12},
  stackedResult: {padding: 12},
  selector: {alignItems: 'stretch', paddingHorizontal: 12, paddingVertical: 8},
  inlineSelector: {width: '48%', alignItems: 'stretch', paddingHorizontal: 12, paddingVertical: 8},
  swap: {alignSelf: 'center', minWidth: 64},
  copy: {flexDirection: 'row', gap: 8},
  quick: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  quickButton: {flexGrow: 1},
  picker: {flexGrow: 0, minHeight: 48, marginVertical: 8},
  pickerRow: {flexDirection: 'row', justifyContent: 'flex-start', minHeight: 56, gap: 8, padding: 8},
  codeRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
});
