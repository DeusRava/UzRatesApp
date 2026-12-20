import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo, ActivityIndicator, RefreshControl, SectionList, StyleSheet,
  View, findNodeHandle, useWindowDimensions,
} from 'react-native';
import type {BottomTabScreenProps} from '@react-navigation/bottom-tabs';
import {NoRates, useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import type {Tabs} from '../navigation';
import {Action, Flag, Icon, Label, Notice, PageHeader, Search, Sheet, Status, right, ui} from '../ui';
import {formatNumber, type Rate} from '../utils/api';
import {currencyName, describeChange, filterRates, ratesStatus, reliablePercent} from '../utils/presentation';

function rateTone(diff: number) {
  return diff > 0 ? 'up' : diff < 0 ? 'down' : 'muted';
}

function Detail({rate, onClose, onConvert}: {rate: Rate; onClose(): void; onConvert(): void}) {
  const {colors} = useTheme();
  const percent = reliablePercent(rate.rate, rate.diff);
  const nominal = `${rate.nominal} ${rate.code}`;
  return <Sheet title={currencyName(rate.code, rate.nameRu)} onClose={onClose}>
    <View style={ui.row}><Flag code={rate.code}/><Label role="nominal">{nominal}</Label></View>
    <Label role="meta" tone="secondary">Курс за {nominal}</Label>
    <Label role="amount">{formatNumber(rate.rate)} <Label tone="secondary">UZS</Label></Label>
    <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
    <Label role="meta" tone="secondary">К предыдущему курсу ЦБ</Label>
    <Label role="nominal" tone={rateTone(rate.diff)}>
      {describeChange(rate.diff)}{rate.diff ? ' UZS' : ''}
    </Label>
    {percent !== null && <Label role="meta" tone="secondary">
      ≈ {percent > 0 ? '+' : '−'}{new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 1}).format(Math.abs(percent))}%
    </Label>}
    <Label role="meta" tone="muted">ЦБ Узбекистана · с {rate.date}</Label>
    <Action onPress={onConvert} style={{backgroundColor: colors.strong}}>
      <Label tone="accent">Конвертировать</Label>
    </Action>
  </Sheet>;
}

export default function RatesScreen({navigation}: BottomTabScreenProps<Tabs, 'Rates'>) {
  const {rates, refreshing, refresh, cached, message} = useRates();
  const {colors, motionReduced} = useTheme();
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.25;
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [code, setCode] = useState('');
  const rows = useRef(new Map<string, React.ComponentRef<typeof View>>());
  const restoreFocus = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (restoreFocus.current) clearTimeout(restoreFocus.current);
  }, []);

  const selected = rates.find(rate => rate.code === code);
  const searching = Boolean(search.trim());
  const filtered = filterRates(rates, search, showAll);
  const status = ratesStatus(rates.length > 0, refreshing, cached, message);
  const date = rates[0]?.date;
  const head = <PageHeader title="Курсы валют" subtitle={date ? `ЦБ Узбекистана · с ${date}` : undefined}
    right={date ? <Action accessibilityLabel="Обновить курсы" accessibilityState={{busy: refreshing, disabled: refreshing}}
      disabled={refreshing} onPress={refresh}>
      {refreshing && !motionReduced ? <ActivityIndicator color={colors.accent}/> : <Icon name="refresh" color={colors.secondary}/>}
    </Action> : undefined}/>;
  if (!date) return <View style={ui.page}>{head}<NoRates/></View>;

  function closeDetails() {
    setCode('');
    if (restoreFocus.current) clearTimeout(restoreFocus.current);
    restoreFocus.current = setTimeout(() => {
      const target = findNodeHandle(rows.current.get(code) ?? null);
      if (target) AccessibilityInfo.setAccessibilityFocus(target);
    }, motionReduced ? 0 : 300);
  }

  return <>
    <SectionList<Rate>
      style={ui.page} contentContainerStyle={styles.content}
      sections={filtered.length ? [{data: filtered}] : []}
      keyExtractor={rate => rate.code}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled
      refreshControl={<RefreshControl refreshing={refreshing && !motionReduced} onRefresh={refresh}
        tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface}/>}
      ListHeaderComponent={<>
        {head}
        {status === 'warning' || status === 'cached' ? <Notice>{message || 'Сохранённые курсы'}</Notice> : null}
        <Search value={search} onChange={setSearch}/>
        {searching ? <Label role="meta" tone="secondary" accessibilityLiveRegion="polite" style={styles.summary}>
          Результаты поиска: {filtered.length}
        </Label> : <View style={[ui.row, styles.controls]} accessibilityRole="tablist">
          <View pointerEvents="none" style={[styles.segmentBackground, {backgroundColor: colors.surface}]}/>
          {[false, true].map(all => <Action key={String(all)} accessibilityRole="tab"
            accessibilityState={{selected: all === showAll}}
            style={styles.segment}
            onPress={() => setShowAll(all)}>
            {all === showAll && <View pointerEvents="none" style={[styles.segmentBackground, {backgroundColor: colors.strong}]}/>}
            <Label tone={all === showAll ? 'text' : 'secondary'}>{all ? `Все (${rates.length})` : 'Основные'}</Label>
            {all === showAll && <View style={[styles.underline, {backgroundColor: colors.accent}]}/>}
          </Action>)}
        </View>}
      </>}
      renderSectionHeader={() => <View style={[styles.units, stacked && styles.stacked, {backgroundColor: colors.canvas}]}>
        <Label role="meta" tone="secondary" style={stacked ? undefined : ui.grow}>Валюта</Label>
        <View style={stacked ? undefined : styles.unitsRight}>
          <Label role="meta" tone="secondary" style={right}>Курс и изменение · UZS</Label>
          <Label role="caption" tone="muted" style={right}>К предыдущему курсу ЦБ</Label>
        </View>
      </View>}
      ListEmptyComponent={<Status title="Валюты не найдены" message={searching ? 'Попробуйте другой код или название' : undefined}/>}
      renderItem={({item, index, section}) => {
        const name = currencyName(item.code, item.nameRu);
        return <Action ref={view => {
          if (view) rows.current.set(item.code, view);
          else rows.current.delete(item.code);
        }} style={[styles.rateRow, {
          backgroundColor: colors.surface,
          borderTopLeftRadius: index === 0 ? 12 : 0, borderTopRightRadius: index === 0 ? 12 : 0,
          borderBottomLeftRadius: index === section.data.length - 1 ? 12 : 0,
          borderBottomRightRadius: index === section.data.length - 1 ? 12 : 0,
        }]} accessibilityLabel={`${name}, ${item.nominal} ${item.code}, ${formatNumber(item.rate)} сум, ${item.diff === 0
          ? 'без изменения' : `${item.diff > 0 ? 'рост' : 'снижение'} на ${formatNumber(Math.abs(item.diff))} сум`} к предыдущему курсу ЦБ`}
        accessibilityHint="Открывает детали курса" onPress={() => setCode(item.code)}>
          <View style={[ui.line, stacked && styles.stacked]}>
            <View style={[ui.row, ui.grow]}>
              <Flag code={item.code}/>
              <View style={ui.grow}>
                <Label role="nominal">{item.nominal} {item.code}</Label>
                <Label role="meta" tone="secondary">{name}</Label>
              </View>
            </View>
            <View style={stacked ? styles.stackedQuote : styles.quote}>
              <Label role="quote" style={right}>{formatNumber(item.rate).replace(/[\u00a0\u202f]/g, ' ')}</Label>
              <Label role="change" tone={rateTone(item.diff)} style={right}>{describeChange(item.diff)}</Label>
            </View>
          </View>
        </Action>;
      }}
      ItemSeparatorComponent={() => <View style={[styles.separator, {backgroundColor: colors.surface}]}>
        <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
      </View>}
    />
    {selected && <Detail rate={selected} onClose={closeDetails} onConvert={() => {
      setCode('');
      navigation.navigate('Converter', {preset: {code: selected.code, amount: String(selected.nominal)}});
    }}/>}
  </>;
}

const styles = StyleSheet.create({
  content: {paddingBottom: 16},
  summary: {paddingVertical: 8},
  controls: {marginTop: 8, gap: 0, borderRadius: 8},
  segment: {flex: 1, paddingVertical: 4},
  segmentBackground: {position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, borderRadius: 8},
  underline: {position: 'absolute', bottom: 6, width: 32, height: 2, borderRadius: 1},
  units: {flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8},
  unitsRight: {flexShrink: 1, maxWidth: '78%'},
  rateRow: {alignItems: 'stretch', minHeight: 64, paddingHorizontal: 12, paddingVertical: 6},
  quote: {maxWidth: '57%'},
  stacked: {flexDirection: 'column', gap: 4},
  stackedQuote: {width: '100%'},
  separator: {paddingHorizontal: 12, paddingVertical: 0},
});
