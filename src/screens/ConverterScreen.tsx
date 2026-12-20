import React, {useEffect, useState} from 'react';
import {FlatList, ScrollView, StyleSheet, TextInput, View, useWindowDimensions} from 'react-native';
import type {BottomTabScreenProps} from '@react-navigation/bottom-tabs';
import {NoRates, useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {appInfo} from '../nativeInfo';
import type {Tabs} from '../navigation';
import {Action, Flag, Icon, Label, Notice, PageHeader, Search, Sheet, Status, announce, ui} from '../ui';
import {RADIUS, TYPOGRAPHY} from '../utils/theme';
import {convert, formatNumber, parseAmount, type Rate} from '../utils/api';
import {
  QUICK_AMOUNTS, conversionResult, copyValue, currencyMatches, currencyName, initialConversion, swapConversion,
} from '../utils/presentation';

const sum: Rate = {code: 'UZS', nameRu: 'Узбекский сум', rate: 1, diff: 0, nominal: 1, name: 'Uzbekistani Sum', date: ''};
type PickerSide = 'from' | 'to';

function CurrencyPicker({rates, selected, onSelect, onClose}: {
  rates: Rate[]; selected: string; onSelect: (code: string) => void; onClose: () => void;
}) {
  const {colors} = useTheme();
  const [search, setSearch] = useState('');
  const q = search.trim().toUpperCase();
  const filtered = [sum, ...rates].filter(rate => !q || currencyMatches(rate, q));
  return <Sheet title="Выберите валюту" onClose={onClose} scroll={false}>
    <Search value={search} onChange={setSearch} autoFocus/>
    <FlatList data={filtered} style={styles.picker} keyboardShouldPersistTaps="handled"
      keyExtractor={item => item.code}
      ListEmptyComponent={<Status title="Валюты не найдены"/>}
      renderItem={({item}) => <Action accessibilityState={{selected: item.code === selected}}
        style={[styles.pickerRow, {backgroundColor: item.code === selected ? colors.strong : colors.surface}]}
        onPress={() => onSelect(item.code)}>
        <Flag code={item.code}/>
        <View style={ui.grow}>
          <Label role="nominal">{item.code}</Label>
          <Label role="meta" tone="secondary">{currencyName(item.code, item.nameRu)}</Label>
        </View>
        {item.code === selected && <Icon name="check" color={colors.accent}/>}
      </Action>}/>
  </Sheet>;
}

export default function ConverterScreen({route, navigation}: BottomTabScreenProps<Tabs, 'Converter'>) {
  const {rates, cached, message} = useRates();
  const {colors} = useTheme();
  const {width, fontScale} = useWindowDimensions();
  const [state, setState] = useState(initialConversion);
  const [picker, setPicker] = useState<PickerSide | null>(null);
  const [copyMessage, setCopyMessage] = useState('');
  const preset = route.params?.preset;
  useEffect(() => {
    if (preset) {
      setState({from: preset.code, to: 'UZS', amount: preset.amount});
      setPicker(null);
      setCopyMessage('');
      navigation.setParams({preset: undefined});
    }
  }, [navigation, preset]);
  const {from, to, amount} = state;
  const fromRate = rates.find(rate => rate.code === from);
  const toRate = rates.find(rate => rate.code === to);
  const result = conversionResult(rates, state);
  const formatted = formatNumber(result);
  const stacked = width < 350 || fontScale > 1.25 || formatted.length > 12 || amount.length > 12;
  const payload = copyValue(result, to);
  const heading = <PageHeader title="Конвертер" subtitle={rates.length ? `ЦБ Узбекистана · с ${rates[0].date}` : undefined}/>;
  if (!rates.length) return <View style={ui.page}>{heading}<NoRates/></View>;

  function update(next: typeof state) {
    setState(next);
    setCopyMessage('');
  }

  async function copy() {
    if (!payload) return;
    try {
      if (!appInfo) throw Error('Clipboard unavailable');
      await appInfo.copy(payload);
      setCopyMessage('Результат скопирован');
    } catch {
      setCopyMessage('Не удалось скопировать результат');
    }
  }

  function selector(side: PickerSide) {
    const code = state[side];
    const name = currencyName(code, code === 'UZS' ? sum.nameRu : rates.find(rate => rate.code === code)?.nameRu ?? code);
    return <Action style={stacked ? styles.selector : styles.inlineSelector}
      accessibilityLabel={`${side === 'from' ? 'Исходная валюта' : 'Валюта результата'}: ${name}, ${code}`}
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
      {message || cached ? <Notice>{message || 'Сохранённые курсы'}</Notice> : null}
      <Label role="meta" tone="secondary">Сумма</Label>
      <View style={[styles.field, stacked && styles.fieldStack, {backgroundColor: colors.surface, borderColor: colors.outline}]}>
        <TextInput style={[TYPOGRAPHY.amount, styles.input, stacked && styles.inputStack, {color: colors.text}]}
          accessibilityLabel={`Сумма в ${from}`} value={amount} onChangeText={value => update({...state, amount: value})}
          multiline={stacked} submitBehavior="blurAndSubmit" textBreakStrategy="simple"
          keyboardType="decimal-pad" placeholder="Сумма" placeholderTextColor={colors.muted}
          selectionColor={colors.accent}/>
        {selector('from')}
      </View>
      {!!amount && result === null && <Label role="meta" tone="down" accessibilityLiveRegion="polite">
        {parseAmount(amount) === null ? 'Введите неотрицательное число до 15 значащих цифр' : 'Курс недоступен или сумма слишком велика'}
      </Label>}
      <Action onPress={() => update(swapConversion(rates, state))}
        accessibilityLabel="Поменять валюты" style={[styles.swap, {backgroundColor: colors.strong}]}>
        <Icon name="swap" color={colors.accent}/>
      </Action>
      <Label role="meta" tone="secondary">Результат</Label>
      <View style={[styles.field, stacked && styles.fieldStack, {backgroundColor: colors.surface, borderColor: colors.surface}]}>
        <Label role="amount" accessibilityLabel={payload ?? 'Результат недоступен'}
          style={stacked ? styles.stackedResult : [ui.grow, styles.result]}>
          {formatted.replace(/[\u00a0\u202f]/g, ' ')}
        </Label>
        {selector('to')}
      </View>
      <Action disabled={!payload} accessibilityState={{disabled: !payload}} onPress={copy} style={styles.copy}>
        <Icon name="copy" color={colors.accent}/><Label tone="accent">Скопировать результат</Label>
      </Action>
      {copyMessage ? <Label role="meta" tone="secondary" accessibilityLiveRegion="polite">{copyMessage}</Label> : null}
      {[fromRate, toRate].filter((rate, i) => rate && (i === 0 || rate !== fromRate)).map(rate => rate && (
        <Label key={rate.code} role="change" tone="secondary">
          Котировка ЦБ · {rate.nominal} {rate.code} = {formatNumber(rate.rate)} UZS
        </Label>
      ))}
      <Label role="section">Быстрый ввод</Label>
      <View style={styles.quick}>
        {QUICK_AMOUNTS.map(value => <Action key={value} accessibilityLabel={`Ввести ${value} ${from}`}
          style={[styles.quickButton, {backgroundColor: colors.surface}]} onPress={() => update({...state, amount: String(value)})}>
          <Label role="nominal">{new Intl.NumberFormat('ru-RU').format(value)}</Label>
        </Action>)}
      </View>
      {fromRate && toRate && <View style={[ui.group, ui.panel, {backgroundColor: colors.surface}]}>
        <Label role="section">Кросс-курс</Label>
        <Label role="change">1 {from} = {formatNumber(convert(rates, from, to, 1))} {to}</Label>
        <Label role="change">1 {to} = {formatNumber(convert(rates, to, from, 1))} {from}</Label>
      </View>}
    </ScrollView>
    {picker && <CurrencyPicker rates={rates} selected={state[picker]} onClose={() => setPicker(null)} onSelect={code => {
      update({...state, [picker]: code});
      setPicker(null);
      announce(`Выбрана валюта ${code}`);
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
});
