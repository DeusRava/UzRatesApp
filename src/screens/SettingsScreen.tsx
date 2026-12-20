import React, {useMemo, useState} from 'react';
import {Linking, ScrollView, StyleSheet, TextInput, View, useWindowDimensions} from 'react-native';
import {usePreferences} from '../PreferencesContext';
import {useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {appInfo} from '../nativeInfo';
import {Action, Flag, Icon, Label, Notice, PageHeader, Sheet, right, ui} from '../ui';
import {
  ALERT_TYPES, BG_INTERVAL_OPTIONS, type AlertRule, type AlertType,
} from '../utils/alerts';
import {MAIN_CURRENCIES, formatNumber, parseAmount, unitRate} from '../utils/api';
import {formatDate, formatDateTime} from '../utils/i18n';
import {LANGUAGE_KEYS} from '../utils/preferences';
import {RADIUS, SPACING, TYPOGRAPHY} from '../utils/theme';
import {THEME_OPTIONS} from '../utils/themePreference';

function Field({label, value}: {label: string; value: string}) {
  return <View style={[ui.group, ui.line]}>
    <Label style={ui.grow}>{label}</Label>
    <Label role="meta" tone="secondary" style={[right, styles.value]}>{value}</Label>
  </View>;
}

function AlertEditorSheet({initial, onSave, onDelete, onClose}: {
  initial?: AlertRule;
  onSave(rule: AlertRule): void;
  onDelete?(): void;
  onClose(): void;
}) {
  const {rates} = useRates();
  const {colors} = useTheme();
  const {language, t} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.25;
  const [code, setCode] = useState(initial?.code ?? 'USD');
  const [currencySearch, setCurrencySearch] = useState('');
  const [type, setType] = useState<AlertType>(initial?.type ?? 'above');
  const [thresholdText, setThresholdText] = useState(initial ? String(initial.threshold) : '');
  const [error, setError] = useState(false);

  const visibleCodes = useMemo(() => {
    const allCodes = rates.length
      ? [...MAIN_CURRENCIES.filter(c => rates.some(r => r.code === c)), ...rates.map(r => r.code).filter(c => !MAIN_CURRENCIES.includes(c))]
      : [...MAIN_CURRENCIES];
    const query = currencySearch.trim().toLowerCase();
    const filtered = !query ? allCodes : allCodes.filter(c => {
      if (c.toLowerCase().includes(query)) return true;
      const r = rates.find(item => item.code === c);
      if (!r) return false;
      return r.name.toLowerCase().includes(query) ||
        r.nameRu.toLowerCase().includes(query) ||
        (r.nameUz?.toLowerCase().includes(query) ?? false);
    });
    if (!query && filtered.includes(code) && filtered[0] !== code) {
      return [code, ...filtered.filter(c => c !== code)];
    }
    return filtered;
  }, [rates, currencySearch, code]);

  const selectedRate = rates.find(r => r.code === code);
  const currentUnit = selectedRate ? unitRate(selectedRate) : null;
  const thresholdLabel = type === 'percentChange' ? t.alerts.percentLabel : t.alerts.thresholdLabel;

  function submit() {
    const parsed = parseAmount(thresholdText);
    if (parsed === null || !(parsed > 0) || (type === 'percentChange' && parsed > 1000)) {
      setError(true);
      return;
    }
    const id = initial?.id ?? `alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    onSave({
      id,
      code,
      type,
      threshold: parsed,
      ...(type === 'percentChange' && currentUnit ? {baselineUnitRate: currentUnit} : {}),
      enabled: initial ? initial.enabled : true,
      armed: true,
    });
    onClose();
  }

  return <Sheet title={initial ? t.alerts.editRule : t.alerts.addRule} onClose={onClose}>
    <Label role="meta" tone="secondary">{t.alerts.currencyLabel}</Label>
    <TextInput
      accessibilityLabel={t.common.searchPlaceholder}
      style={[TYPOGRAPHY.body, styles.input, {
        color: colors.text, backgroundColor: colors.canvas, borderColor: colors.outline,
      }]}
      value={currencySearch}
      onChangeText={setCurrencySearch}
      placeholder={t.common.searchPlaceholder}
      placeholderTextColor={colors.muted}
      selectionColor={colors.accent}
      autoCorrect={false}
      returnKeyType="search"
    />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
      {visibleCodes.map(c => {
        const selected = c === code;
        return <Action key={c} accessibilityRole="tab" accessibilityState={{selected}}
          style={[styles.chip, {backgroundColor: selected ? colors.strong : colors.canvas}]}
          onPress={() => setCode(c)}>
          <Flag code={c}/>
          <Label role="nominal" tone={selected ? 'accent' : 'text'}>{c}</Label>
        </Action>;
      })}
    </ScrollView>

    {currentUnit !== null && <Label role="caption" tone="secondary">
      {t.alerts.currentUnit(code, formatNumber(currentUnit, language))}
    </Label>}

    <Label role="meta" tone="secondary">{t.alerts.typeLabel}</Label>
    <View style={[styles.segmented, {backgroundColor: colors.canvas}]} accessibilityRole="tablist">
      {ALERT_TYPES.map(option => {
        const selected = option === type;
        return <Action key={option} accessibilityRole="tab" accessibilityState={{selected}}
          style={[styles.segment, selected ? {backgroundColor: colors.strong} : styles.segmentIdle]}
          onPress={() => setType(option)}>
          <Label role="caption" tone={selected ? 'accent' : 'secondary'} style={styles.center}>
            {t.alerts.types[option]}
          </Label>
        </Action>;
      })}
    </View>

    <Label role="meta" tone="secondary">{thresholdLabel}</Label>
    <TextInput
      accessibilityLabel={thresholdLabel}
      style={[TYPOGRAPHY.nominal, styles.input, {
        color: colors.text, backgroundColor: colors.canvas, borderColor: error ? colors.down : colors.outline,
      }]}
      value={thresholdText}
      onChangeText={val => { setThresholdText(val); setError(false); }}
      keyboardType="decimal-pad"
      placeholder={type === 'percentChange' ? '1.5' : (currentUnit ? String(Math.round(currentUnit)) : '12500')}
      placeholderTextColor={colors.muted}
      selectionColor={colors.accent}
    />
    {error && <Label role="caption" tone="down">{t.alerts.invalidThreshold}</Label>}
    <Label role="caption" tone="muted">{t.alerts.baselineHint}</Label>

    <View style={stacked ? styles.buttonStack : ui.row}>
      <Action onPress={submit} style={stacked ? {backgroundColor: colors.strong} : [ui.grow, {backgroundColor: colors.strong}]}>
        <Label tone="accent">{t.alerts.save}</Label>
      </Action>
      {onDelete && <Action onPress={() => { onDelete(); onClose(); }} style={{backgroundColor: colors.canvas}}>
        <Label tone="down">{t.alerts.deleteRule}</Label>
      </Action>}
    </View>
  </Sheet>;
}

export default function SettingsScreen() {
  const {rates, savedAt, lastRetrievedAt, refreshing, refresh, message} = useRates();
  const {colors, preference, choose, saveFailed} = useTheme();
  const {
    language, languagePreference, chooseLanguage, favorites,
    alerts, upsertAlert, toggleAlertEnabled, removeAlert,
    backgroundInterval, chooseBackgroundInterval, widgetCount, notificationDenied,
    t, saveFailed: preferencesSaveFailed,
  } = usePreferences();
  const [linkFailed, setLinkFailed] = useState(false);
  const [editor, setEditor] = useState<{open: boolean; rule?: AlertRule}>({open: false});
  const panel = [ui.panel, {backgroundColor: colors.surface}];
  const divider = <View style={[ui.hairline, styles.divider, {backgroundColor: colors.divider}]}/>;
  const enabledAlertsCount = alerts.filter(a => a.enabled).length;
  const bgActive = widgetCount > 0 || enabledAlertsCount > 0;

  return <>
    <ScrollView style={ui.page} contentContainerStyle={styles.content}>
      <PageHeader title={t.settings.title}/>
      <Label role="section" accessibilityRole="header">{t.settings.themeSection}</Label>
      <View style={panel} accessibilityRole="radiogroup">
        {THEME_OPTIONS.map(([key], index) => <React.Fragment key={key}>
          {index !== 0 && divider}
          <Action accessibilityRole="radio" accessibilityState={{checked: preference === key}}
            style={styles.action} onPress={() => choose(key)}>
            <Label style={ui.grow}>{t.settings.themes[key]}</Label>
            {preference === key && <>
              <Label role="meta" tone="accent">{t.settings.selected}</Label><Icon name="check" color={colors.accent}/>
            </>}
          </Action>
        </React.Fragment>)}
      </View>
      {saveFailed && <Notice>{t.settings.themeSaveFailed}</Notice>}

      <Label role="section" accessibilityRole="header" style={styles.heading}>{t.settings.languageSection}</Label>
      <View style={panel} accessibilityRole="radiogroup">
        {LANGUAGE_KEYS.map((key, index) => <React.Fragment key={key}>
          {index !== 0 && divider}
          <Action accessibilityRole="radio" accessibilityState={{checked: languagePreference === key}}
            style={styles.action} onPress={() => chooseLanguage(key)}>
            <Label style={ui.grow}>{t.settings.languages[key]}</Label>
            {languagePreference === key && <>
              <Label role="meta" tone="accent">{t.settings.selectedLang}</Label><Icon name="check" color={colors.accent}/>
            </>}
          </Action>
        </React.Fragment>)}
      </View>
      {preferencesSaveFailed && <Notice>{t.common.preferencesSaveFailed}</Notice>}

      <Label role="section" accessibilityRole="header" style={styles.heading}>{t.alerts.sectionTitle}</Label>
      <View style={panel}>
        {alerts.length === 0 ? (
          <View style={ui.group}>
            <Label role="meta" tone="secondary">{t.alerts.empty}</Label>
          </View>
        ) : alerts.map((rule, index) => <React.Fragment key={rule.id}>
          {index !== 0 && divider}
          <View style={styles.alertRow}>
            <Action
              accessibilityLabel={`${t.alerts.editRule}: ${rule.code} ${t.alerts.ruleSummary(rule.type, formatNumber(rule.threshold, language))}`}
              style={[ui.grow, styles.alertMain]}
              onPress={() => setEditor({open: true, rule})}>
              <View style={styles.alertSummaryRow}>
                <Flag code={rule.code}/>
                <Label role="nominal">{rule.code}</Label>
                <Label role="meta" tone={rule.enabled ? 'accent' : 'muted'}>
                  {t.alerts.ruleSummary(rule.type, formatNumber(rule.threshold, language))}
                </Label>
              </View>
              {rule.lastTriggeredDate && <Label role="caption" tone="muted">
                {t.alerts.lastTriggered(formatDate(rule.lastTriggeredDate, language))}
              </Label>}
            </Action>
            <Action
              accessibilityRole="switch"
              accessibilityState={{checked: rule.enabled}}
              accessibilityLabel={`${rule.code} ${t.alerts.ruleSummary(rule.type, formatNumber(rule.threshold, language))}`}
              onPress={() => toggleAlertEnabled(rule.id)}>
              <Label role="caption" tone={rule.enabled ? 'accent' : 'secondary'}>
                {rule.enabled ? t.alerts.enable : t.alerts.disable}
              </Label>
            </Action>
          </View>
        </React.Fragment>)}
        {divider}
        <Action style={styles.action} onPress={() => setEditor({open: true})}>
          <Label tone="accent">+ {t.alerts.addRule}</Label>
        </Action>
      </View>
      {notificationDenied && <Notice>{t.alerts.permissionDenied}</Notice>}

      <Label role="section" accessibilityRole="header" style={styles.heading}>{t.alerts.backgroundTitle}</Label>
      <View style={panel}>
        <View style={ui.group}>
          <Label role="meta" tone={bgActive ? 'accent' : 'secondary'}>
            {bgActive ? t.alerts.bgStatusActive(widgetCount, enabledAlertsCount) : t.alerts.bgStatusIdle}
          </Label>
          <Label role="caption" tone="muted">{t.alerts.bgApproxNote}</Label>
        </View>
        {BG_INTERVAL_OPTIONS.map(minutes => <React.Fragment key={minutes}>
          {divider}
          <Action accessibilityRole="radio" accessibilityState={{checked: backgroundInterval === minutes}}
            style={styles.action} onPress={() => chooseBackgroundInterval(minutes)}>
            <Label style={ui.grow}>{t.alerts.intervals[minutes]}</Label>
            {backgroundInterval === minutes && <Icon name="check" color={colors.accent}/>}
          </Action>
        </React.Fragment>)}
      </View>

      <Label role="section" accessibilityRole="header" style={styles.heading}>{t.settings.cbuSection}</Label>
      <View style={panel}>
        <Field label={t.settings.effectiveDate} value={rates[0]?.date ? formatDate(rates[0].date, language) : '—'}/>
        {divider}<Field label={t.settings.lastRetrieved} value={formatDateTime(lastRetrievedAt, language)}/>
        {divider}<Field label={t.settings.savedOnDevice} value={formatDateTime(savedAt, language)}/>
        {divider}<Field label={t.settings.availableCurrencies} value={String(rates.length)}/>
        {divider}<Field label={t.settings.pinnedCurrencies} value={String(favorites.length)}/>
        {divider}<Field label={t.settings.requestPolicy} value={t.settings.requestPolicyValue}/>
        {divider}<Action style={styles.action} onPress={refresh} disabled={refreshing}
          accessibilityState={{busy: refreshing, disabled: refreshing}}>
          <Icon name="refresh" color={colors.accent}/>
          <Label tone="accent">{refreshing ? t.settings.refreshing : t.settings.refresh}</Label>
        </Action>
      </View>
      {message ? <Notice>{message}</Notice> : null}

      <Label role="section" accessibilityRole="header" style={styles.heading}>{t.settings.aboutSection}</Label>
      <View style={panel}>
        <View style={ui.group}>
          <View style={ui.line}>
            <Label role="section" style={ui.grow}>UzRatesApp</Label>
            <Label role="meta" tone="secondary">{appInfo?.versionName || '—'}</Label>
          </View>
          <Label role="meta" tone="secondary">{t.settings.aboutDesc}</Label>
          <Label role="meta" tone="secondary">{t.settings.aboutSource}</Label>
        </View>
        {divider}<Action accessibilityRole="link" style={styles.action} onPress={() => {
          setLinkFailed(false);
          Linking.openURL(t.settings.cbuSiteUrl).catch(() => setLinkFailed(true));
        }}>
          <Label style={ui.grow}>{t.settings.cbuSite}</Label><Icon name="forward" color={colors.secondary}/>
        </Action>
      </View>
      {linkFailed && <Notice>{t.settings.linkFailed}</Notice>}
    </ScrollView>
    {editor.open && <AlertEditorSheet
      initial={editor.rule}
      onSave={rule => { upsertAlert(rule); }}
      onDelete={editor.rule ? () => removeAlert(editor.rule!.id) : undefined}
      onClose={() => setEditor({open: false})}
    />}
  </>;
}

const styles = StyleSheet.create({
  content: {gap: 8, paddingBottom: 24},
  action: {flexDirection: 'row', justifyContent: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8},
  alertRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 4},
  alertMain: {alignItems: 'flex-start', paddingHorizontal: 8, paddingVertical: 6},
  alertSummaryRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8},
  buttonStack: {gap: SPACING.small},
  divider: {marginHorizontal: 12},
  heading: {marginTop: 12},
  value: {maxWidth: '47%'},
  chips: {gap: SPACING.small, paddingVertical: 2},
  chip: {flexDirection: 'row', gap: SPACING.small, paddingHorizontal: SPACING.medium, minHeight: 44},
  segmented: {flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: RADIUS.control},
  segment: {flexGrow: 1, minHeight: 40, paddingHorizontal: 8, paddingVertical: 4},
  segmentIdle: {backgroundColor: 'transparent'},
  center: {textAlign: 'center'},
  input: {borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48},
});
