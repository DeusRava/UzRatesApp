import React, {useState} from 'react';
import {Linking, ScrollView, StyleSheet, View} from 'react-native';
import {useRates} from '../RatesContext';
import {useTheme} from '../ThemeContext';
import {appInfo} from '../nativeInfo';
import {Action, Icon, Label, Notice, PageHeader, right, ui} from '../ui';
import {THEME_OPTIONS} from '../utils/themePreference';

const dateTime = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
function Field({label, value}: {label: string; value: string}) {
  return <View style={[ui.group, ui.line]}>
    <Label style={ui.grow}>{label}</Label>
    <Label role="meta" tone="secondary" style={[right, styles.value]}>{value}</Label>
  </View>;
}

export default function SettingsScreen() {
  const {rates, savedAt, lastRetrievedAt, refreshing, refresh, message} = useRates();
  const {colors, preference, choose, saveFailed} = useTheme();
  const [linkFailed, setLinkFailed] = useState(false);
  const panel = [ui.panel, {backgroundColor: colors.surface}];
  const divider = <View style={[ui.hairline, styles.divider, {backgroundColor: colors.divider}]}/>;

  return <ScrollView style={ui.page} contentContainerStyle={styles.content}>
    <PageHeader title="Настройки"/>
    <Label role="section" accessibilityRole="header">Тема оформления</Label>
    <View style={panel} accessibilityRole="radiogroup">
      {THEME_OPTIONS.map(([key, name], index) => <React.Fragment key={key}>
        {index !== 0 && divider}
        <Action accessibilityRole="radio" accessibilityState={{checked: preference === key}}
          style={styles.action} onPress={() => choose(key)}>
          <Label style={ui.grow}>{name}</Label>
          {preference === key && <>
            <Label role="meta" tone="accent">Выбрана</Label><Icon name="check" color={colors.accent}/>
          </>}
        </Action>
      </React.Fragment>)}
    </View>
    {saveFailed && <Notice>Тема изменена, но не сохранена на устройстве</Notice>}
    <Label role="section" accessibilityRole="header" style={styles.heading}>Данные ЦБ</Label>
    <View style={panel}>
      <Field label="Дата действия курсов" value={rates[0]?.date ?? '—'}/>
      {divider}<Field label="Последнее получение данных" value={lastRetrievedAt ? dateTime.format(lastRetrievedAt) : '—'}/>
      {divider}<Field label="Сохранено на устройстве" value={savedAt ? dateTime.format(savedAt) : '—'}/>
      {divider}<Field label="Доступно валют" value={String(rates.length)}/>
      {divider}<Field label="Запрос курсов" value="При запуске и вручную"/>
      {divider}<Action style={styles.action} onPress={refresh} disabled={refreshing}
        accessibilityState={{busy: refreshing, disabled: refreshing}}>
        <Icon name="refresh" color={colors.accent}/>
        <Label tone="accent">{refreshing ? 'Обновляем курсы' : 'Обновить курсы'}</Label>
      </Action>
    </View>
    {message ? <Notice>{message}</Notice> : null}
    <Label role="section" accessibilityRole="header" style={styles.heading}>О приложении</Label>
    <View style={panel}>
      <View style={ui.group}>
        <View style={ui.line}>
          <Label role="section" style={ui.grow}>UzRatesApp</Label>
          <Label role="meta" tone="secondary">{appInfo?.versionName || '—'}</Label>
        </View>
        <Label role="meta" tone="secondary">Справочные курсы ЦБ Узбекистана</Label>
        <Label role="meta" tone="secondary">Источник данных · JSON-архив ЦБ</Label>
      </View>
      {divider}<Action accessibilityRole="link" style={styles.action} onPress={() => {
        setLinkFailed(false);
        Linking.openURL('https://cbu.uz/ru/arkhiv-kursov-valyut/').catch(() => setLinkFailed(true));
      }}>
        <Label style={ui.grow}>Сайт ЦБ Узбекистана</Label><Icon name="forward" color={colors.secondary}/>
      </Action>
    </View>
    {linkFailed && <Notice>Не удалось открыть сайт ЦБ</Notice>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: {gap: 8, paddingBottom: 24},
  action: {flexDirection: 'row', justifyContent: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 8},
  divider: {marginHorizontal: 12},
  heading: {marginTop: 12},
  value: {maxWidth: '47%'},
});
