import React, {useEffect, useRef, useState} from 'react';
import {
  AccessibilityInfo, ActivityIndicator, RefreshControl, SectionList, StyleSheet,
  View, findNodeHandle, useWindowDimensions,
} from 'react-native';
import type {BottomTabScreenProps} from '@react-navigation/bottom-tabs';
import {usePreferences} from '../PreferencesContext';
import {NoRates, useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {HistorySection} from '../components/HistoryChart';
import type {Tabs} from '../navigation';
import {Action, Flag, Icon, Label, Notice, PageHeader, Search, Sheet, Status, announce, right, ui} from '../ui';
import {formatNumber, type Rate} from '../utils/api';
import {formatDate, formatPercent} from '../utils/i18n';
import {partitionFavorites} from '../utils/preferences';
import {describeChange, filterRates, localizedCurrencyName, ratesStatus, reliablePercent} from '../utils/presentation';

function rateTone(diff: number) {
  return diff > 0 ? 'up' : diff < 0 ? 'down' : 'muted';
}

function Detail({rate, favoriteIndex, favoriteCount, onToggleFavorite, onMoveFavorite, onClose, onConvert}: {
  rate: Rate;
  favoriteIndex: number;
  favoriteCount: number;
  onToggleFavorite(): void;
  onMoveFavorite(direction: 'up' | 'down'): void;
  onClose(): void;
  onConvert(): void;
}) {
  const {colors} = useTheme();
  const {language, t} = usePreferences();
  const percent = reliablePercent(rate.rate, rate.diff);
  const nominal = `${rate.nominal} ${rate.code}`;
  const isFavorite = favoriteIndex !== -1;
  return <Sheet title={localizedCurrencyName(rate, language)} onClose={onClose}>
    <View style={ui.row}>
      <Flag code={rate.code}/>
      <Label role="nominal">{nominal}</Label>
      {isFavorite && <Icon name="star" color={colors.accent}/>}
    </View>
    <Label role="meta" tone="secondary">{t.rates.rateForNominal(nominal)}</Label>
    <Label role="amount">{formatNumber(rate.rate, language)} <Label tone="secondary">UZS</Label></Label>
    <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
    <Label role="meta" tone="secondary">{t.rates.vsPreviousCbu}</Label>
    <Label role="nominal" tone={rateTone(rate.diff)}>
      {describeChange(rate.diff, language)}{rate.diff ? ' UZS' : ''}
    </Label>
    {percent !== null && <Label role="meta" tone="secondary">
      ≈ {formatPercent(percent, language)}
    </Label>}
    <Label role="meta" tone="muted">{t.common.cbuSince(formatDate(rate.date, language))}</Label>
    <View style={styles.detailActions}>
      <Action onPress={onToggleFavorite} style={[styles.detailRowButton, {backgroundColor: colors.canvas}]}>
        <Icon name="star" color={isFavorite ? colors.accent : colors.secondary}/>
        <Label tone={isFavorite ? 'accent' : 'text'}>{isFavorite ? t.rates.inFavorites : t.rates.addFavorite}</Label>
      </Action>
      {isFavorite && favoriteCount > 1 && <View style={ui.row}>
        <Action disabled={favoriteIndex === 0} accessibilityLabel={t.rates.moveUp(rate.code)}
          style={[ui.grow, styles.detailRowButton, {backgroundColor: colors.canvas}]}
          onPress={() => onMoveFavorite('up')}>
          <Icon name="up" color={colors.secondary}/>
        </Action>
        <Action disabled={favoriteIndex === favoriteCount - 1} accessibilityLabel={t.rates.moveDown(rate.code)}
          style={[ui.grow, styles.detailRowButton, {backgroundColor: colors.canvas}]}
          onPress={() => onMoveFavorite('down')}>
          <Icon name="down" color={colors.secondary}/>
        </Action>
      </View>}
      <Action onPress={onConvert} style={{backgroundColor: colors.strong}}>
        <Label tone="accent">{t.rates.convert}</Label>
      </Action>
    </View>
    <HistorySection rate={rate}/>
  </Sheet>;
}

function ReorderFavoritesSheet({items, onMove, onRemove, onClose}: {
  items: Rate[];
  onMove(code: string, direction: 'up' | 'down'): void;
  onRemove(code: string): void;
  onClose(): void;
}) {
  const {colors} = useTheme();
  const {language, t} = usePreferences();
  return <Sheet title={t.rates.reorderTitle} onClose={onClose}>
    <Label role="meta" tone="secondary">{t.rates.reorderHint}</Label>
    {items.map((item, index) => <React.Fragment key={item.code}>
      {index !== 0 && <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>}
      <View style={styles.reorderRow}>
        <Flag code={item.code}/>
        <View style={ui.grow}>
          <Label role="nominal">{item.code}</Label>
          <Label role="meta" tone="secondary">{localizedCurrencyName(item, language)}</Label>
        </View>
        <Action disabled={index === 0} accessibilityLabel={t.rates.moveUp(item.code)}
          onPress={() => onMove(item.code, 'up')}>
          <Icon name="up" color={colors.secondary}/>
        </Action>
        <Action disabled={index === items.length - 1} accessibilityLabel={t.rates.moveDown(item.code)}
          onPress={() => onMove(item.code, 'down')}>
          <Icon name="down" color={colors.secondary}/>
        </Action>
        <Action accessibilityLabel={t.rates.removeFavorite(item.code)}
          onPress={() => onRemove(item.code)}>
          <Icon name="close" color={colors.secondary}/>
        </Action>
      </View>
    </React.Fragment>)}
  </Sheet>;
}

type RateSection = {key: 'favorites' | 'other'; title: string; data: Rate[]};

export default function RatesScreen({navigation, route}: BottomTabScreenProps<Tabs, 'Rates'>) {
  const {rates, refreshing, refresh, cached, message} = useRates();
  const {colors, motionReduced} = useTheme();
  const {language, t, favorites, toggleFavorite, moveFavorite, saveFailed} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 350 || fontScale > 1.25;
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [code, setCode] = useState('');
  const [reordering, setReordering] = useState(false);
  const rows = useRef(new Map<string, React.ComponentRef<typeof View>>());
  const restoreFocus = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledOpenSeq = useRef(0);
  useEffect(() => () => {
    if (restoreFocus.current) clearTimeout(restoreFocus.current);
  }, []);

  const openCode = route.params?.openCode;
  const openSeq = route.params?.openSeq;
  useEffect(() => {
    if (!openCode || !openSeq || openSeq <= handledOpenSeq.current || !rates.length) return;
    handledOpenSeq.current = openSeq;
    if (rates.some(rate => rate.code === openCode)) {
      setCode(openCode);
    }
    navigation.setParams({openCode: undefined, openSeq: undefined});
  }, [openCode, openSeq, rates, navigation]);

  const selected = rates.find(rate => rate.code === code);
  const searching = Boolean(search.trim());
  const filtered = filterRates(rates, search, showAll);
  const {pinned} = partitionFavorites(rates, favorites);
  const pinnedCodes = new Set(pinned.map(item => item.code));
  const status = ratesStatus(rates.length > 0, refreshing, cached, message);
  const date = rates[0]?.date;
  const formattedDate = date ? formatDate(date, language) : undefined;
  const head = <PageHeader title={t.rates.title} subtitle={formattedDate ? t.common.cbuSince(formattedDate) : undefined}
    right={date ? <Action accessibilityLabel={t.rates.refreshAction} accessibilityState={{busy: refreshing, disabled: refreshing}}
      disabled={refreshing} onPress={refresh}>
      {refreshing && !motionReduced ? <ActivityIndicator color={colors.accent}/> : <Icon name="refresh" color={colors.secondary}/>}
    </Action> : undefined}/>;
  if (!date) return <View style={ui.page}>{head}<NoRates/></View>;

  const sections: RateSection[] = [];
  if (searching) {
    if (filtered.length) sections.push({key: 'other', title: t.rates.currencyCol, data: filtered});
  } else {
    if (pinned.length) sections.push({key: 'favorites', title: t.rates.favorites, data: pinned});
    const remaining = filtered.filter(item => !pinnedCodes.has(item.code));
    if (remaining.length) sections.push({key: 'other', title: t.rates.currencyCol, data: remaining});
  }

  function closeDetails() {
    setCode('');
    if (restoreFocus.current) clearTimeout(restoreFocus.current);
    restoreFocus.current = setTimeout(() => {
      const target = findNodeHandle(rows.current.get(code) ?? null);
      if (target) AccessibilityInfo.setAccessibilityFocus(target);
    }, motionReduced ? 0 : 300);
  }

  function handleToggleFavorite(targetCode: string) {
    const wasFavorite = favorites.includes(targetCode);
    toggleFavorite(targetCode);
    announce(wasFavorite ? t.rates.removedFromFavorites(targetCode) : t.rates.addedToFavorites(targetCode));
  }

  function handleMoveFavorite(targetCode: string, direction: 'up' | 'down') {
    moveFavorite(targetCode, direction);
    announce(t.rates.movedFavorite(targetCode));
  }

  return <>
    <SectionList<Rate, RateSection>
      style={ui.page} contentContainerStyle={styles.content}
      sections={sections}
      keyExtractor={rate => rate.code}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled
      refreshControl={<RefreshControl refreshing={refreshing && !motionReduced} onRefresh={refresh}
        tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface}/>}
      ListHeaderComponent={<>
        {head}
        {status === 'warning' || status === 'cached' ? <Notice>{message || t.common.savedRates}</Notice> : null}
        {saveFailed ? <Notice>{t.common.preferencesSaveFailed}</Notice> : null}
        <Search value={search} onChange={setSearch}/>
        {searching ? <Label role="meta" tone="secondary" accessibilityLiveRegion="polite" style={styles.summary}>
          {t.rates.searchResults(filtered.length)}
        </Label> : <>
          <View style={[ui.row, styles.controls]} accessibilityRole="tablist">
            <View pointerEvents="none" style={[styles.segmentBackground, {backgroundColor: colors.surface}]}/>
            {[false, true].map(all => <Action key={String(all)} accessibilityRole="tab"
              accessibilityState={{selected: all === showAll}}
              style={styles.segment}
              onPress={() => setShowAll(all)}>
              {all === showAll && <View pointerEvents="none" style={[styles.segmentBackground, {backgroundColor: colors.strong}]}/>}
              <Label tone={all === showAll ? 'text' : 'secondary'}>{all ? t.rates.all(rates.length) : t.rates.main}</Label>
              {all === showAll && <View style={[styles.underline, {backgroundColor: colors.accent}]}/>}
            </Action>)}
          </View>
          {pinned.length > 0 && <View style={styles.favoritesBar}>
            <View style={[ui.row, ui.grow]}>
              <Icon name="star" color={colors.accent}/>
              <Label role="meta" tone="secondary">{t.rates.favorites} · {pinned.length}</Label>
            </View>
            <Action onPress={() => setReordering(true)} style={styles.reorderButton}>
              <Label role="meta" tone="accent">{t.rates.reorder}</Label>
            </Action>
          </View>}
        </>}
      </>}
      renderSectionHeader={({section}) => <View style={[styles.units, stacked && styles.stacked, {backgroundColor: colors.canvas}]}>
        <Label role="meta" tone="secondary" style={stacked ? undefined : ui.grow}>{section.title}</Label>
        <View style={stacked ? undefined : styles.unitsRight}>
          <Label role="meta" tone="secondary" style={right}>{t.rates.rateAndDiffCol}</Label>
          <Label role="caption" tone="muted" style={right}>{t.rates.vsPreviousCbu}</Label>
        </View>
      </View>}
      ListEmptyComponent={<Status title={t.rates.emptyTitle} message={searching ? t.rates.emptySearch : undefined}/>}
      renderItem={({item, index, section}) => {
        const name = localizedCurrencyName(item, language);
        const rateText = formatNumber(item.rate, language);
        const diffText = formatNumber(Math.abs(item.diff), language);
        const pinnedRow = pinnedCodes.has(item.code);
        return <Action ref={view => {
          if (view) rows.current.set(item.code, view);
          else rows.current.delete(item.code);
        }} style={[styles.rateRow, {
          backgroundColor: colors.surface,
          borderTopLeftRadius: index === 0 ? 12 : 0, borderTopRightRadius: index === 0 ? 12 : 0,
          borderBottomLeftRadius: index === section.data.length - 1 ? 12 : 0,
          borderBottomRightRadius: index === section.data.length - 1 ? 12 : 0,
        }]} accessibilityLabel={t.rates.rowAccessibility(name, item.nominal, item.code, rateText, item.diff, diffText)}
        accessibilityHint={t.rates.openDetailsHint} onPress={() => setCode(item.code)}>
          <View style={[ui.line, stacked && styles.stacked]}>
            <View style={[ui.row, ui.grow]}>
              <Flag code={item.code}/>
              <View style={ui.grow}>
                <View style={styles.codeRow}>
                  <Label role="nominal">{item.nominal} {item.code}</Label>
                  {pinnedRow && <Icon name="star" color={colors.accent}/>}
                </View>
                <Label role="meta" tone="secondary">{name}</Label>
              </View>
            </View>
            <View style={stacked ? styles.stackedQuote : styles.quote}>
              <Label role="quote" style={right}>{rateText.replace(/[\u00a0\u202f]/g, ' ')}</Label>
              <Label role="change" tone={rateTone(item.diff)} style={right}>{describeChange(item.diff, language)}</Label>
            </View>
          </View>
        </Action>;
      }}
      ItemSeparatorComponent={() => <View style={[styles.separator, {backgroundColor: colors.surface}]}>
        <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
      </View>}
    />
    {selected && <Detail rate={selected}
      favoriteIndex={pinned.findIndex(item => item.code === selected.code)}
      favoriteCount={pinned.length}
      onToggleFavorite={() => handleToggleFavorite(selected.code)}
      onMoveFavorite={direction => handleMoveFavorite(selected.code, direction)}
      onClose={closeDetails}
      onConvert={() => {
        setCode('');
        navigation.navigate('Converter', {preset: {code: selected.code, amount: String(selected.nominal)}});
      }}/>}
    {reordering && pinned.length > 0 && <ReorderFavoritesSheet items={pinned}
      onMove={handleMoveFavorite}
      onRemove={targetCode => {
        handleToggleFavorite(targetCode);
        if (pinned.length <= 1) setReordering(false);
      }}
      onClose={() => setReordering(false)}/>}
  </>;
}

const styles = StyleSheet.create({
  content: {paddingBottom: 16},
  summary: {paddingVertical: 8},
  controls: {marginTop: 8, gap: 0, borderRadius: 8},
  segment: {flex: 1, paddingVertical: 4},
  segmentBackground: {position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, borderRadius: 8},
  underline: {position: 'absolute', bottom: 6, width: 32, height: 2, borderRadius: 1},
  favoritesBar: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8},
  reorderButton: {paddingHorizontal: 12},
  units: {flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8},
  unitsRight: {flexShrink: 1, maxWidth: '78%'},
  rateRow: {alignItems: 'stretch', minHeight: 64, paddingHorizontal: 12, paddingVertical: 6},
  codeRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  quote: {maxWidth: '57%'},
  stacked: {flexDirection: 'column', gap: 4},
  stackedQuote: {width: '100%'},
  separator: {paddingHorizontal: 12, paddingVertical: 0},
  detailActions: {gap: 8},
  detailRowButton: {flexDirection: 'row', gap: 8},
  reorderRow: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4},
});
