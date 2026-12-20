import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, AppState, FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, View, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {usePreferences} from '../PreferencesContext';
import {useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {ExchangeCalculatorSheet} from '../components/ExchangeCalculatorSheet';
import {Action, Flag, Icon, Label, Notice, PageHeader, Status, announce, ui} from '../ui';
import {MAIN_CURRENCIES, formatNumber} from '../utils/api';
import {
  BANK_CHANNELS, BANK_PROVIDERS, BANK_SORTS, availableBankCurrencies,
  filterAndSortBankQuotes, findBestOffers, isQuoteComparableFresh, isQuoteFreshnessUnverified,
  isQuoteStale, refreshBankRates, restoreBankRates,
  type BankChannel, type BankQuote, type BankSnapshot, type BankSort,
} from '../utils/banks';
import {formatDateTime} from '../utils/i18n';
import {RADIUS, SPACING, TYPOGRAPHY} from '../utils/theme';

export default function BanksScreen() {
  const {rates: cbuRates} = useRates();
  const {colors, motionReduced} = useTheme();
  const {language, t} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.25;

  const [snapshot, setSnapshot] = useState<BankSnapshot>({quotes: [], statuses: [], savedAt: 0, fetchedAt: 0});
  const [refreshing, setRefreshing] = useState(true);
  const [cached, setCached] = useState(false);
  const [notice, setNotice] = useState<'' | 'offline' | 'unsaved'>('');
  const [channel, setChannel] = useState<BankChannel>('cash');
  const [currency, setCurrency] = useState('USD');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<BankSort>('bestBuy');
  const [focusedSearch, setFocusedSearch] = useState(false);
  const [calcQuote, setCalcQuote] = useState<BankQuote | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const active = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;

  const load = useCallback(async (previous: BankSnapshot, manual = false) => {
    if (active.current) return;
    active.current = true;
    setRefreshing(true);
    setNotice('');
    try {
      const next = await refreshBankRates(AsyncStorage, previous);
      setSnapshot(next);
      setCached(false);
      if (!next.savedAt) setNotice('unsaved');
      if (manual) announce(tRef.current.banks.updatedAnnouncement);
    } catch {
      setNotice('offline');
    } finally {
      active.current = false;
      setNowMs(Date.now());
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    restoreBankRates(AsyncStorage).then(initial => {
      if (!mounted) return;
      setSnapshot(initial);
      setCached(initial.quotes.length > 0);
      setNowMs(Date.now());
      load(initial);
    });
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') setNowMs(Date.now());
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, [load]);

  const currencies = useMemo(
    () => availableBankCurrencies(snapshot.quotes, channel, MAIN_CURRENCIES),
    [snapshot.quotes, channel],
  );
  const activeCurrency = currencies.includes(currency) ? currency : (currencies[0] ?? 'USD');

  const quotes = useMemo(
    () => filterAndSortBankQuotes(snapshot.quotes, channel, activeCurrency, search, sort, nowMs),
    [snapshot.quotes, channel, activeCurrency, search, sort, nowMs],
  );
  const comparableQuotes = useMemo(
    () => snapshot.quotes.filter(q => q.channel === channel && q.currency === activeCurrency),
    [snapshot.quotes, channel, activeCurrency],
  );
  const {bestBuy, bestSell} = useMemo(() => findBestOffers(comparableQuotes, nowMs), [comparableQuotes, nowMs]);

  const failedNames = snapshot.statuses.filter(s => !s.ok).map(s => s.bankName);
  const head = <PageHeader
    title={t.banks.title}
    subtitle={t.banks.subtitle(BANK_PROVIDERS.length)}
    right={<Action accessibilityLabel={t.banks.refreshAction}
      accessibilityState={{busy: refreshing, disabled: refreshing}}
      disabled={refreshing} onPress={() => load(snapshot, true)}>
      {refreshing && !motionReduced ? <ActivityIndicator color={colors.accent}/> : <Icon name="refresh" color={colors.secondary}/>}
    </Action>}
  />;

  if (!snapshot.quotes.length) {
    return <View style={ui.page}>
      {head}
      <Status
        loading={refreshing}
        title={refreshing ? t.banks.loading : t.banks.unavailable}
        message={refreshing ? undefined : t.common.ratesFailedOffline}
        onRetry={refreshing ? undefined : () => load(snapshot, true)}
      />
    </View>;
  }

  return <><FlatList<BankQuote>
    style={ui.page}
    contentContainerStyle={styles.content}
    data={quotes}
    keyExtractor={item => `${item.bankId}:${item.channel}:${item.currency}`}
    keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={refreshing && !motionReduced}
      onRefresh={() => load(snapshot, true)}
      tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface}/>}
    ListHeaderComponent={<View style={styles.headerStack}>
      {head}
      {notice === 'offline' && <Notice>{t.banks.offlineNotice}</Notice>}
      {notice === 'unsaved' && <Notice>{t.banks.unsavedNotice}</Notice>}
      {!notice && cached && <Notice>{t.banks.savedNotice}</Notice>}
      {failedNames.length > 0 && <Notice>{t.banks.partialNotice(failedNames.join(', '))}</Notice>}

      <View style={[styles.segmented, {backgroundColor: colors.surface}]} accessibilityRole="tablist">
        {BANK_CHANNELS.map(ch => {
          const selected = ch === channel;
          return <Action key={ch} accessibilityRole="tab" accessibilityState={{selected}}
            style={[styles.segment, selected ? {backgroundColor: colors.strong} : styles.segmentIdle]}
            onPress={() => setChannel(ch)}>
            <Label role="meta" tone={selected ? 'accent' : 'secondary'}>{t.banks.channels[ch]}</Label>
          </Action>;
        })}
      </View>

      {currencies.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}>
        {currencies.map(code => {
          const selected = code === activeCurrency;
          return <Action key={code} accessibilityRole="tab" accessibilityState={{selected}}
            style={[styles.chip, {backgroundColor: selected ? colors.strong : colors.surface}]}
            onPress={() => setCurrency(code)}>
            <Flag code={code}/>
            <Label role="nominal" tone={selected ? 'accent' : 'text'}>{code}</Label>
          </Action>;
        })}
      </ScrollView>}

      <View style={styles.search}>
        <View pointerEvents="none" style={[styles.searchOutline, {
          borderColor: focusedSearch ? colors.accent : colors.outline, backgroundColor: colors.surface,
        }]}/>
        <Icon name="search" color={colors.secondary}/>
        <TextInput style={[TYPOGRAPHY.body, ui.grow, styles.searchInput, {color: colors.text}]}
          accessibilityLabel={t.banks.searchPlaceholder} placeholder={t.banks.searchPlaceholder}
          placeholderTextColor={colors.muted} selectionColor={colors.accent}
          value={search} onChangeText={setSearch}
          onFocus={() => setFocusedSearch(true)} onBlur={() => setFocusedSearch(false)}
          autoCorrect={false} returnKeyType="search"/>
        {search ? <Action accessibilityLabel={t.common.clearSearch} onPress={() => setSearch('')}>
          <Icon name="close" color={colors.secondary}/>
        </Action> : null}
      </View>

      <View style={[styles.segmented, {backgroundColor: colors.surface}]} accessibilityRole="tablist">
        {BANK_SORTS.map(option => {
          const selected = option === sort;
          return <Action key={option} accessibilityRole="tab" accessibilityState={{selected}}
            style={[styles.segment, selected ? {backgroundColor: colors.strong} : styles.segmentIdle]}
            onPress={() => setSort(option)}>
            <Label role="caption" tone={selected ? 'accent' : 'secondary'} style={styles.center}>
              {t.banks.sorts[option]}
            </Label>
          </Action>;
        })}
      </View>
    </View>}
    ListEmptyComponent={<Status title={t.banks.emptyTitle} message={t.banks.emptyHint}/>}
    renderItem={({item}) => {
      const stale = isQuoteStale(item, nowMs);
      const unverified = isQuoteFreshnessUnverified(item);
      const verifiedFresh = isQuoteComparableFresh(item, nowMs);
      const isBestBuy = verifiedFresh && bestBuy !== null && item.buy === bestBuy;
      const isBestSell = verifiedFresh && bestSell !== null && item.sell === bestSell;
      return <View style={[ui.panel, styles.card, {backgroundColor: colors.surface}]}>
        <View style={ui.line}>
          <View style={ui.grow}>
            <Label role="section">{item.bankName}</Label>
            <Label role="caption" tone="muted">{item.sourceHost} · {t.banks.channels[item.channel]}</Label>
          </View>
          <View style={styles.metaRight}>
            <Label role="caption" tone={stale || unverified ? 'warning' : 'secondary'} style={styles.right}>
              {item.updatedAt ? formatDateTime(item.updatedAt, language) : '—'}
            </Label>
            {stale ? <Label role="caption" tone="warning" style={styles.right}>{t.banks.staleBadge}</Label>
              : unverified ? <Label role="caption" tone="warning" style={styles.right}>
                {t.banks.unverifiedFreshness}
              </Label> : null}
          </View>
        </View>
        <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
        <View style={stacked ? styles.ratesStack : styles.ratesRow}>
          <View style={[styles.rateBox, isBestBuy && {backgroundColor: colors.strong}]}>
            <View style={ui.line}>
              <Label role="caption" tone="secondary">{t.banks.buyLabel}</Label>
              {isBestBuy && <Label role="caption" tone="accent">{t.banks.bestBadge}</Label>}
            </View>
            <Label role="quote" tone={isBestBuy ? 'accent' : 'text'}>
              {item.buy !== null ? `${formatNumber(item.buy, language).replace(/[\u00a0\u202f]/g, ' ')} UZS` : '—'}
            </Label>
          </View>
          <View style={[styles.rateBox, isBestSell && {backgroundColor: colors.strong}]}>
            <View style={ui.line}>
              <Label role="caption" tone="secondary">{t.banks.sellLabel}</Label>
              {isBestSell && <Label role="caption" tone="accent">{t.banks.bestBadge}</Label>}
            </View>
            <Label role="quote" tone={isBestSell ? 'accent' : 'text'}>
              {item.sell !== null ? `${formatNumber(item.sell, language).replace(/[\u00a0\u202f]/g, ' ')} UZS` : '—'}
            </Label>
          </View>
        </View>
        <Action
          accessibilityLabel={`${t.banks.openCalculator} · ${item.bankName} ${item.currency}`}
          style={[styles.calcButton, {backgroundColor: colors.canvas}]}
          onPress={() => setCalcQuote(item)}>
          <Label role="meta" tone="accent">{t.banks.openCalculator}</Label>
        </Action>
      </View>;
    }}
    ListFooterComponent={<Label role="caption" tone="muted" style={styles.footer}>
      {t.banks.coverageNote}
    </Label>}
  />
  {calcQuote && <ExchangeCalculatorSheet
    quote={calcQuote}
    comparableQuotes={comparableQuotes}
    cbuRate={cbuRates.find(r => r.code === calcQuote.currency) ?? null}
    nowMs={nowMs}
    onClose={() => setCalcQuote(null)}
  />}</>;
}

const styles = StyleSheet.create({
  content: {paddingBottom: 24, gap: SPACING.small},
  headerStack: {gap: SPACING.small, marginBottom: SPACING.tiny},
  segmented: {flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: RADIUS.control},
  segment: {flexGrow: 1, minHeight: 40, paddingHorizontal: 8, paddingVertical: 4},
  segmentIdle: {backgroundColor: 'transparent'},
  chips: {gap: SPACING.small, paddingVertical: 2},
  chip: {flexDirection: 'row', gap: SPACING.small, paddingHorizontal: SPACING.medium, minHeight: 44},
  search: {flexDirection: 'row', alignItems: 'center', gap: SPACING.small, paddingLeft: SPACING.medium},
  searchOutline: {position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, borderWidth: 1, borderRadius: RADIUS.control},
  searchInput: {minHeight: 48, paddingVertical: SPACING.small, paddingRight: SPACING.small},
  card: {padding: SPACING.medium, gap: SPACING.small},
  metaRight: {maxWidth: '50%'},
  right: {textAlign: 'right'},
  center: {textAlign: 'center'},
  ratesRow: {flexDirection: 'row', gap: SPACING.small},
  ratesStack: {gap: SPACING.small},
  rateBox: {flex: 1, borderRadius: RADIUS.control, padding: SPACING.small, gap: 2},
  calcButton: {minHeight: 44},
  footer: {paddingTop: SPACING.small},
});
