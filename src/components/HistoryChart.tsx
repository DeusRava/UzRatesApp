import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator, StyleSheet, View, type GestureResponderEvent, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {usePreferences} from '../PreferencesContext';
import {useTheme} from '../ThemeContext';
import {Action, Icon, Label, Notice, right, ui} from '../ui';
import {formatNumber, type Rate} from '../utils/api';
import {
  HISTORY_PERIODS, cbuDateToIso, computeHistoryStats, filterPointsForPeriod,
  loadCurrencyHistory, rateToHistoryPoint, readHistoryCache,
  type HistoryPeriod, type HistoryPoint,
} from '../utils/history';
import {formatDate, formatPercent} from '../utils/i18n';
import {RADIUS, SPACING} from '../utils/theme';

const CHART_HEIGHT = 148;
const PAD_X = 12;
const PAD_Y = 14;

function StatCell({label, value, sub, tone = 'text'}: {
  label: string; value: string; sub?: string; tone?: 'text' | 'up' | 'down' | 'muted';
}) {
  return <View style={styles.statCell}>
    <Label role="caption" tone="muted">{label}</Label>
    <Label role="nominal" tone={tone}>{value}</Label>
    {sub ? <Label role="caption" tone="secondary">{sub}</Label> : null}
  </View>;
}

export function HistorySection({rate}: {rate: Rate}) {
  const {colors, motionReduced} = useTheme();
  const {language, t} = usePreferences();
  const {width: windowWidth, fontScale} = useWindowDimensions();
  const stacked = windowWidth < 360 || fontScale > 1.25;

  const [period, setPeriod] = useState<HistoryPeriod>('7D');
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [cacheWriteFailed, setCacheWriteFailed] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    setStale(false);
    setCacheWriteFailed(false);
    setSelectedIndex(null);

    const anchorIso = cbuDateToIso(rate.date);
    // Show cached points immediately while network fills any missing sample dates.
    if (anchorIso) {
      readHistoryCache(AsyncStorage).then(store => {
        if (!active) return;
        const cached = store[rate.code]?.points ?? [];
        const anchorPt = rateToHistoryPoint(rate);
        const combined = anchorPt && !cached.some(pt => pt.iso === anchorPt.iso) ? [...cached, anchorPt] : cached;
        const preview = filterPointsForPeriod(combined, anchorIso, period);
        if (preview.length >= 2) setPoints(preview);
      }).catch(() => {});
    }

    loadCurrencyHistory(AsyncStorage, rate, period, reloadToken > 0).then(result => {
      if (!active) return;
      setPoints(result.points);
      setStale(result.stale);
      setCacheWriteFailed(result.cacheWriteFailed);
      setError(result.partialError && result.points.length < 2);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setError(true);
      setLoading(false);
    });

    return () => { active = false; };
  }, [rate, period, reloadToken]);

  const stats = useMemo(() => computeHistoryStats(points), [points]);
  const activeIdx = points.length
    ? Math.min(selectedIndex ?? points.length - 1, points.length - 1)
    : -1;
  const activePoint = activeIdx >= 0 ? points[activeIdx] : null;

  const coords = useMemo(() => {
    if (points.length < 2 || chartWidth <= PAD_X * 2) return [];
    const innerW = chartWidth - PAD_X * 2;
    const innerH = CHART_HEIGHT - PAD_Y * 2;
    let minVal = points[0].unitRate;
    let maxVal = points[0].unitRate;
    for (const pt of points) {
      if (pt.unitRate < minVal) minVal = pt.unitRate;
      if (pt.unitRate > maxVal) maxVal = pt.unitRate;
    }
    const span = maxVal - minVal;
    return points.map((pt, i) => {
      const x = PAD_X + (innerW * i) / (points.length - 1);
      const y = span > 0
        ? PAD_Y + innerH - ((pt.unitRate - minVal) / span) * innerH
        : PAD_Y + innerH / 2;
      return {x, y};
    });
  }, [points, chartWidth]);

  function handleTouch(e: GestureResponderEvent) {
    if (points.length < 2 || chartWidth <= PAD_X * 2) return;
    const x = e.nativeEvent.locationX;
    const innerW = chartWidth - PAD_X * 2;
    const ratio = Math.max(0, Math.min(1, (x - PAD_X) / innerW));
    setSelectedIndex(Math.round(ratio * (points.length - 1)));
  }

  const changeTone = !stats ? 'muted' : stats.absChange > 0 ? 'up' : stats.absChange < 0 ? 'down' : 'muted';
  const lineColor = !stats ? colors.accent : stats.absChange > 0 ? colors.up : stats.absChange < 0 ? colors.down : colors.accent;

  return <View style={styles.container}>
    <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
    <View style={styles.headerRow}>
      <View style={ui.grow}>
        <Label role="section" accessibilityRole="header">{t.history.sectionTitle}</Label>
        <Label role="caption" tone="muted">{t.history.unitCaption(rate.code)}</Label>
      </View>
      {loading && !motionReduced && <ActivityIndicator size="small" color={colors.accent}/>}
    </View>

    <View style={[styles.periods, {backgroundColor: colors.canvas}]} accessibilityRole="tablist">
      {HISTORY_PERIODS.map(p => {
        const selected = p === period;
        return <Action key={p} accessibilityRole="tab" accessibilityState={{selected}}
          style={[styles.periodTab, selected ? {backgroundColor: colors.strong} : styles.periodTabIdle]}
          onPress={() => { setPeriod(p); setReloadToken(0); }}>
          <Label role="meta" tone={selected ? 'accent' : 'secondary'}>{t.history.periods[p]}</Label>
        </Action>;
      })}
    </View>

    {stale && points.length >= 2 && <Notice>{t.history.staleCache}</Notice>}
    {cacheWriteFailed && <Notice>{t.history.cacheSaveFailed}</Notice>}

    {error && points.length < 2 ? (
      <View style={[styles.stateBox, {backgroundColor: colors.canvas}]}>
        <Label role="meta" tone="secondary">{t.history.error}</Label>
        <Action onPress={() => setReloadToken(n => n + 1)}>
          <Label tone="accent">{t.common.retry}</Label>
        </Action>
      </View>
    ) : loading && points.length < 2 ? (
      <View style={[styles.stateBox, {backgroundColor: colors.canvas}]}>
        <Label role="meta" tone="secondary">{t.history.loading}</Label>
      </View>
    ) : points.length < 2 ? (
      <View style={[styles.stateBox, {backgroundColor: colors.canvas}]}>
        <Label role="meta" tone="secondary">{t.history.empty}</Label>
      </View>
    ) : (
      <>
        {activePoint && <View style={[styles.readout, {backgroundColor: colors.canvas}]}>
          <View style={ui.grow}>
            <Label role="caption" tone="muted">{formatDate(activePoint.date, language)}</Label>
            <Label role="nominal">
              1 {rate.code} = {formatNumber(activePoint.unitRate, language)} UZS
            </Label>
            {activePoint.nominal > 1 && <Label role="caption" tone="secondary">
              {t.history.rawNominalNote(activePoint.nominal, rate.code, formatNumber(activePoint.rate, language))}
            </Label>}
          </View>
          <View style={styles.stepRow}>
            <Action disabled={activeIdx <= 0} accessibilityLabel={t.history.prevPoint}
              onPress={() => setSelectedIndex(Math.max(0, activeIdx - 1))}>
              <Icon name="back" color={colors.secondary}/>
            </Action>
            <Action disabled={activeIdx >= points.length - 1} accessibilityLabel={t.history.nextPoint}
              onPress={() => setSelectedIndex(Math.min(points.length - 1, activeIdx + 1))}>
              <Icon name="forward" color={colors.secondary}/>
            </Action>
          </View>
        </View>}

        <View style={[styles.chartCard, {backgroundColor: colors.canvas, borderColor: colors.divider}]}
          onLayout={e => setChartWidth(e.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}>
          {[PAD_Y, CHART_HEIGHT / 2, CHART_HEIGHT - PAD_Y].map((y, idx) => (
            <View key={idx} pointerEvents="none" style={[styles.gridLine, {top: y, backgroundColor: colors.divider}]}/>
          ))}
          {coords.length >= 2 && coords.slice(0, -1).map((a, i) => {
            const b = coords[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const angle = Math.atan2(b.y - a.y, b.x - a.x);
            return <View key={points[i].iso} pointerEvents="none" style={[styles.segment, {
              left: (a.x + b.x - len) / 2,
              top: (a.y + b.y) / 2 - 1,
              width: len,
              backgroundColor: lineColor,
              transform: [{rotate: `${angle}rad`}],
            }]}/>;
          })}
          {activeIdx >= 0 && coords[activeIdx] && <>
            <View pointerEvents="none" style={[styles.cursor, {
              left: coords[activeIdx].x - 0.5,
              backgroundColor: colors.outline,
            }]}/>
            <View pointerEvents="none" style={[styles.activeDot, {
              left: coords[activeIdx].x - 5,
              top: coords[activeIdx].y - 5,
              backgroundColor: lineColor,
              borderColor: colors.canvas,
            }]}/>
          </>}
          {coords.map((pt, i) => i !== activeIdx && (
            <View key={points[i].iso} pointerEvents="none" style={[styles.dot, {
              left: pt.x - 2.5, top: pt.y - 2.5, backgroundColor: lineColor,
            }]}/>
          ))}
        </View>

        <View style={styles.axisRow}>
          <Label role="caption" tone="muted">{formatDate(points[0].date, language)}</Label>
          <Label role="caption" tone="muted">{t.history.pointsCaption(points.length)}</Label>
          <Label role="caption" tone="muted" style={right}>{formatDate(points[points.length - 1].date, language)}</Label>
        </View>

        {(period !== '7D' || points.length < 5) && <Label role="caption" tone="secondary">
          {t.history.sampledDisclosure(points.length)}
        </Label>}

        {stats && <View style={[styles.statsPanel, {backgroundColor: colors.canvas}]}>
          <View style={stacked ? styles.statsStack : styles.statsRow}>
            <StatCell label={t.history.min} value={formatNumber(stats.min.unitRate, language)} sub={formatDate(stats.min.date, language)}/>
            <StatCell label={t.history.max} value={formatNumber(stats.max.unitRate, language)} sub={formatDate(stats.max.date, language)}/>
          </View>
          <View style={[ui.hairline, {backgroundColor: colors.divider}]}/>
          <View style={stacked ? styles.statsStack : styles.statsRow}>
            <StatCell label={t.history.avg} value={formatNumber(stats.average, language)}/>
            <StatCell label={t.history.change} tone={changeTone}
              value={stats.absChange === 0
                ? t.common.noChange
                : `${stats.absChange > 0 ? '+' : '−'}${formatNumber(Math.abs(stats.absChange), language)}`}
              sub={stats.pctChange !== null && stats.absChange !== 0 ? formatPercent(stats.pctChange, language) : undefined}/>
          </View>
        </View>}
      </>
    )}
  </View>;
}

const styles = StyleSheet.create({
  container: {gap: SPACING.small, marginTop: SPACING.tiny},
  headerRow: {flexDirection: 'row', alignItems: 'center', gap: SPACING.small, paddingTop: SPACING.tiny},
  periods: {flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: RADIUS.control},
  periodTab: {flexGrow: 1, minHeight: 40, minWidth: 48, paddingHorizontal: 8, paddingVertical: 4},
  periodTabIdle: {backgroundColor: 'transparent'},
  stateBox: {borderRadius: RADIUS.control, padding: SPACING.medium, alignItems: 'center', gap: SPACING.small},
  readout: {flexDirection: 'row', alignItems: 'center', gap: SPACING.small, padding: SPACING.small, borderRadius: RADIUS.control},
  stepRow: {flexDirection: 'row', gap: 2},
  chartCard: {height: CHART_HEIGHT, borderRadius: RADIUS.control, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden'},
  gridLine: {position: 'absolute', left: PAD_X, right: PAD_X, height: StyleSheet.hairlineWidth},
  segment: {position: 'absolute', height: 2, borderRadius: 1},
  cursor: {position: 'absolute', top: PAD_Y, bottom: PAD_Y, width: 1},
  dot: {position: 'absolute', width: 5, height: 5, borderRadius: 2.5},
  activeDot: {position: 'absolute', width: 10, height: 10, borderRadius: 5, borderWidth: 2},
  axisRow: {flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.small},
  statsPanel: {borderRadius: RADIUS.control, padding: SPACING.medium, gap: SPACING.small},
  statsRow: {flexDirection: 'row', gap: SPACING.medium},
  statsStack: {gap: SPACING.small},
  statCell: {flex: 1, minWidth: 0, gap: 2},
});
