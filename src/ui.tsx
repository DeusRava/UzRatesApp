import React, {useState} from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View, type ImageSourcePropType, type PressableProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {usePreferences} from './PreferencesContext';
import {useTheme} from './ThemeContext';
import {CURRENCY_TO_COUNTRY} from './utils/api';
import {RADIUS, SPACING, TYPOGRAPHY} from './utils/theme';

type Tone = keyof ReturnType<typeof useTheme>['colors'];
export function Label({role = 'body', tone = 'text', style, ...props}: Omit<TextProps, 'role'> & {
  role?: keyof typeof TYPOGRAPHY; tone?: Tone;
}) {
  const {colors} = useTheme();
  return <Text {...props} style={[TYPOGRAPHY[role], {color: colors[tone]}, style]}/>;
}

export const ui = StyleSheet.create({
  page: {flex: 1, paddingHorizontal: SPACING.page},
  grow: {flex: 1, minWidth: 0},
  row: {flexDirection: 'row', alignItems: 'center', gap: SPACING.small},
  line: {flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACING.medium},
  panel: {borderRadius: RADIUS.group},
  group: {padding: SPACING.medium, gap: SPACING.tiny},
  hairline: {height: StyleSheet.hairlineWidth},
  touch: {minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center'},
});

export function Action({style, ref, ...props}: Omit<PressableProps, 'style'> & {style?: ViewStyle | ViewStyle[]; ref?: React.Ref<React.ComponentRef<typeof View>>}) {
  const {colors} = useTheme();
  const [focused, setFocused] = useState(false);
  return <Pressable ref={ref} accessibilityRole="button" {...props} onFocus={e => {
    setFocused(true);
    props.onFocus?.(e);
  }} onBlur={e => {
    setFocused(false);
    props.onBlur?.(e);
  }} style={({pressed}) => [ui.touch, styles.action, style, {
    borderColor: focused ? colors.accent : 'transparent',
    opacity: props.disabled ? 0.6 : 1,
  }, pressed && {backgroundColor: colors.strong}]}/>;
}

const strokes = {
  rates: [[4, 15, 8, 10], [8, 10, 12, 12], [12, 12, 17, 5], [13, 5, 17, 5], [17, 5, 17, 9]],
  bank: [[3, 7, 10, 3], [10, 3, 17, 7], [3, 7, 17, 7], [5, 8, 5, 15], [10, 8, 10, 15], [15, 8, 15, 15], [2, 16, 18, 16]],
  swap: [[2, 6, 17, 6], [13, 2, 17, 6], [13, 10, 17, 6], [3, 14, 18, 14], [3, 14, 7, 10], [3, 14, 7, 18]],
  settings: [[10, 1, 10, 4], [10, 16, 10, 19], [1, 10, 4, 10], [16, 10, 19, 10], [4, 4, 6, 6], [14, 14, 16, 16], [4, 16, 6, 14], [14, 6, 16, 4]],
  refresh: [[16, 2, 16, 7], [11, 7, 16, 7], [4, 12, 4, 17], [4, 12, 9, 12]],
  search: [[12, 12, 18, 18]],
  close: [[5, 5, 15, 15], [15, 5, 5, 15]],
  chevron: [[5, 8, 10, 13], [10, 13, 15, 8]],
  up: [[5, 12, 10, 7], [10, 7, 15, 12]],
  down: [[5, 8, 10, 13], [10, 13, 15, 8]],
  forward: [[7, 5, 12, 10], [12, 10, 7, 15]],
  back: [[13, 5, 8, 10], [8, 10, 13, 15]],
  check: [[3, 10, 8, 15], [8, 15, 17, 5]],
  star: [
    [10, 3, 12, 7.5], [12, 7.5, 17, 8], [17, 8, 13.2, 11.2], [13.2, 11.2, 14.3, 16], [14.3, 16, 10, 13.4],
    [10, 13.4, 5.7, 16], [5.7, 16, 6.8, 11.2], [6.8, 11.2, 3, 8], [3, 8, 8, 7.5], [8, 7.5, 10, 3],
  ],
  copy: [],
};

export function Icon({name, color}: {name: keyof typeof strokes; color: string}) {
  const ring = (left: number, top: number, size: number, radius = size / 2, sides?: ViewStyle) => (
    <View style={{position: 'absolute', left, top, width: size, height: size,
      borderWidth: 1.5, borderRadius: radius, borderColor: color, ...sides}}/>
  );
  return <View style={styles.icon} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
    {name === 'search' && ring(2, 2, 12)}
    {name === 'settings' && <>{ring(4, 4, 12)}{ring(8, 8, 4)}</>}
    {name === 'refresh' && ring(3, 3, 14, 7, {borderLeftColor: 'transparent', borderRightColor: 'transparent', transform: [{rotate: '-24deg'}]})}
    {name === 'copy' && <>{ring(2, 2, 12, 2, {borderBottomColor: 'transparent', borderRightColor: 'transparent'})}{ring(6, 6, 12, 2)}</>}
    {strokes[name].map(([x1, y1, x2, y2], i) => {
      const length = Math.hypot(x2 - x1, y2 - y1);
      return <View key={i} style={{position: 'absolute', left: (x1 + x2 - length) / 2,
        top: (y1 + y2) / 2 - 0.75, width: length, height: 1.5, borderRadius: 1,
        backgroundColor: color, transform: [{rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad`}]}}/>;
    })}
  </View>;
}

const flags: Record<string, ImageSourcePropType> = {
  ae: require('./assets/flags/ae.png'), au: require('./assets/flags/au.png'), ch: require('./assets/flags/ch.png'),
  cn: require('./assets/flags/cn.png'), eu: require('./assets/flags/eu.png'),
  gb: require('./assets/flags/gb.png'), id: require('./assets/flags/id.png'),
  ir: require('./assets/flags/ir.png'), jp: require('./assets/flags/jp.png'), kz: require('./assets/flags/kz.png'),
  om: require('./assets/flags/om.png'), qa: require('./assets/flags/qa.png'),
  ru: require('./assets/flags/ru.png'), tr: require('./assets/flags/tr.png'), us: require('./assets/flags/us.png'),
  uz: require('./assets/flags/uz.png'), ye: require('./assets/flags/ye.png'),
};
export function Flag({code}: {code: string}) {
  const {colors, name} = useTheme();
  const source = flags[code === 'IRR' ? 'ir' : CURRENCY_TO_COUNTRY[code]];
  const asset = source && Image.resolveAssetSource(source);
  if (!asset) return null;
  const {width, height} = asset;
  if (!width || !height) return null;
  const scale = Math.min(24 / width, 16 / height);
  const size = {width: width * scale, height: height * scale};
  return <View style={styles.flagSlot} accessible={false} importantForAccessibility="no-hide-descendants">
    <Image source={source} style={size} resizeMode="contain"/>
    {name === 'light' && <View style={[styles.flagLine, size, {borderColor: colors.outline}]}/>}
  </View>;
}

export function PageHeader({title, subtitle, right}: {title: string; subtitle?: string; right?: React.ReactNode}) {
  return <View style={styles.header}>
    <View style={right ? styles.headerWithAction : undefined}>
      <Label role="title" accessibilityRole="header">{title}</Label>
      {subtitle ? <Label role="meta" tone="secondary">{subtitle}</Label> : null}
    </View>
    {right && <View style={styles.headerAction}>{right}</View>}
  </View>;
}

export function Search({value, onChange, autoFocus}: {value: string; onChange(value: string): void; autoFocus?: boolean}) {
  const {colors} = useTheme();
  const {t} = usePreferences();
  const [focused, setFocused] = useState(false);
  return <View style={styles.search}>
    <View pointerEvents="none" style={[styles.searchOutline, {borderColor: focused ? colors.accent : colors.outline, backgroundColor: colors.surface}]}/>
    <Icon name="search" color={colors.secondary}/>
    <TextInput style={[TYPOGRAPHY.body, ui.grow, styles.searchInput, {color: colors.text}]}
      accessibilityLabel={t.common.searchPlaceholder} placeholder={t.common.searchPlaceholder}
      placeholderTextColor={colors.muted} selectionColor={colors.accent}
      value={value} onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      autoFocus={autoFocus} autoCorrect={false} returnKeyType="search"/>
    {value ? <Action accessibilityLabel={t.common.clearSearch} onPress={() => onChange('')}>
      <Icon name="close" color={colors.secondary}/>
    </Action> : null}
  </View>;
}

export function Sheet({title, onClose, children, scroll = true, onShow}: React.PropsWithChildren<{
  title: string; onClose: () => void; scroll?: boolean; onShow?: () => void;
}>) {
  const {colors, motionReduced} = useTheme();
  const {t} = usePreferences();
  return <Modal transparent animationType={motionReduced ? 'none' : 'fade'} onRequestClose={onClose}
    navigationBarTranslucent statusBarTranslucent onShow={onShow}>
    <View style={[styles.overlay, {backgroundColor: colors.scrim}]}>
      <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" onPress={onClose}/>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.sheet, {backgroundColor: colors.surface}]} accessibilityViewIsModal>
        <View style={ui.line}>
          <Label role="title" accessibilityRole="header" style={ui.grow}>{title}</Label>
          <Action accessibilityLabel={t.common.close} onPress={onClose}><Icon name="close" color={colors.secondary}/></Action>
        </View>
        {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>{children}</ScrollView> : children}
      </SafeAreaView>
    </View>
  </Modal>;
}

export function Status({loading, title, message, onRetry}: {
  loading?: boolean; title: string; message?: string; onRetry?: () => void;
}) {
  const {colors, motionReduced} = useTheme();
  const {t} = usePreferences();
  return <View style={styles.status} accessibilityLiveRegion="polite">
    {loading && !motionReduced && <ActivityIndicator color={colors.accent}/>}
    <Label role="section">{title}</Label>
    {message ? <Label tone="secondary">{message}</Label> : null}
    {onRetry && <Action onPress={onRetry}><Label tone="accent">{t.common.retry}</Label></Action>}
  </View>;
}

export function Notice({children}: {children: string}) {
  const {colors} = useTheme();
  return <View style={[ui.group, ui.panel, {backgroundColor: colors.surface, borderLeftWidth: 2, borderLeftColor: colors.warning}]} accessibilityLiveRegion="polite">
    <Label role="meta" tone="warning">{children}</Label>
  </View>;
}

export const right: TextStyle = {textAlign: 'right'};

export function announce(value: string) {
  AccessibilityInfo.announceForAccessibility(value);
}

const styles = StyleSheet.create({
  action: {borderWidth: 1, borderRadius: RADIUS.control, paddingHorizontal: SPACING.small},
  icon: {width: 20, height: 20},
  flagSlot: {width: 24, height: 16, alignItems: 'center', justifyContent: 'center'},
  flagLine: {position: 'absolute', borderWidth: StyleSheet.hairlineWidth},
  header: {paddingTop: SPACING.small, paddingBottom: SPACING.small},
  headerWithAction: {minHeight: 56, paddingRight: 52},
  headerAction: {position: 'absolute', right: 0, top: SPACING.small},
  search: {flexDirection: 'row', alignItems: 'center', gap: SPACING.small, paddingLeft: SPACING.medium},
  searchOutline: {position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, borderWidth: 1, borderRadius: RADIUS.control},
  searchInput: {minHeight: 48, paddingVertical: SPACING.small, paddingRight: SPACING.small},
  overlay: {flex: 1, justifyContent: 'flex-end'},
  sheet: {borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, maxHeight: '88%', paddingHorizontal: SPACING.page, paddingTop: SPACING.page},
  sheetContent: {paddingBottom: SPACING.section, gap: SPACING.medium},
  status: {flex: 1, justifyContent: 'center', padding: SPACING.section, gap: SPACING.medium, minHeight: 160},
});
