import React, {useState} from 'react';
import {Linking, ScrollView, StyleSheet, View} from 'react-native';
import {usePreferences} from '../PreferencesContext';
import {useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {appInfo} from '../nativeInfo';
import {Action, Icon, Label, Notice, PageHeader, right, ui} from '../ui';
import {formatDate, formatDateTime} from '../utils/i18n';
import {LANGUAGE_KEYS} from '../utils/preferences';
import {THEME_OPTIONS} from '../utils/themePreference';

function Field({label, value}: {label: string; value: string}) {
  return <View style={[ui.group, ui.line]}>
    <Label style={ui.grow}>{label}</Label>
    <Label role="meta" tone="secondary" style={[right, styles.value]}>{value}</Label>
  </View>;
}

export default function SettingsScreen() {
  const {rates, savedAt, lastRetrievedAt, refreshing, refresh, message} = useRates();
  const {colors, preference, choose, saveFailed} = useTheme();
  const {language, languagePreference, chooseLanguage, favorites, t, saveFailed: preferencesSaveFailed} = usePreferences();
  const [linkFailed, setLinkFailed] = useState(false);
  const panel = [ui.panel, {backgroundColor: colors.surface}];
  const divider = <View style={[ui.hairline, styles.divider, {backgroundColor: colors.divider}]}/>;

  return <ScrollView style={ui.page} contentContainerStyle={styles.content}>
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
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: {gap: 8, paddingBottom: 24},
  action: {flexDirection: 'row', justifyContent: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8},
  divider: {marginHorizontal: 12},
  heading: {marginTop: 12},
  value: {maxWidth: '47%'},
});
