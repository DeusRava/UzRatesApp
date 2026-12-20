import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, DeviceEventEmitter, Keyboard, StatusBar, StyleSheet, View, useWindowDimensions} from 'react-native';
import {SafeAreaProvider, SafeAreaView, initialWindowMetrics} from 'react-native-safe-area-context';
import {DarkTheme, DefaultTheme, NavigationContainer, useNavigationContainerRef} from '@react-navigation/native';
import {createBottomTabNavigator, type BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {PreferencesProvider, usePreferences} from './src/PreferencesContext';
import {RatesProvider} from './src/RatesContext';
import {ThemeProvider, useTheme} from './src/ThemeContext';
import RatesScreen from './src/screens/RatesScreen';
import BanksScreen from './src/screens/BanksScreen';
import ConverterScreen from './src/screens/ConverterScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import {Action, Icon, Label} from './src/ui';
import type {Tabs} from './src/navigation';
import {appInfo} from './src/nativeInfo';

const Tab = createBottomTabNavigator<Tabs>();
const tabIcons = {
  Rates: 'rates',
  Banks: 'bank',
  Converter: 'swap',
  Settings: 'settings',
} as const;

function TabBar({state, navigation}: BottomTabBarProps) {
  const {colors} = useTheme();
  const {t} = usePreferences();
  const {width, fontScale} = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  if (keyboardVisible) return null;
  const fullWidth = width < 340 || fontScale > 1.5;
  return <SafeAreaView edges={['bottom']} style={[styles.tabArea, {
    backgroundColor: colors.surface, borderColor: colors.divider,
  }]}>
    <View style={styles.tabs} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const selected = index === state.index;
        const routeName = route.name as keyof Tabs;
        const label = t.tabs[routeName];
        const icon = tabIcons[routeName];
        const color = selected ? colors.accent : colors.secondary;
        return <Action key={route.key} accessibilityRole="tab" accessibilityLabel={label}
          accessibilityState={{selected}}
          style={[styles.tab, fullWidth ? styles.tabCompact : styles.tabRegular]}
          onPress={() => {
            const event = navigation.emit({type: 'tabPress', target: route.key, canPreventDefault: true});
            if (!selected && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          }}
          onLongPress={() => navigation.emit({type: 'tabLongPress', target: route.key})}>
          {selected && <View style={[styles.tabMarker, {backgroundColor: color}]}/>}
          <Icon name={icon} color={color}/>
          <Label role="caption" tone={selected ? 'accent' : 'secondary'} style={styles.tabLabel}>{label}</Label>
        </Action>;
      })}
    </View>
  </SafeAreaView>;
}

function ThemedApp() {
  const {name, colors, ready, motionReduced} = useTheme();
  const {ready: preferencesReady} = usePreferences();
  const navigationRef = useNavigationContainerRef<Tabs>();
  const [navReady, setNavReady] = useState(false);
  const openSeq = useRef(0);
  const dark = name !== 'light';

  const consumeDeepLink = useCallback(() => {
    if (!navigationRef.isReady()) return;
    appInfo?.consumePendingCurrency?.().then(pendingCode => {
      const code = pendingCode?.trim().toUpperCase();
      if (code && /^[A-Z]{3}$/.test(code) && code !== 'UZS' && navigationRef.isReady()) {
        openSeq.current += 1;
        navigationRef.navigate('Rates', {openCode: code, openSeq: openSeq.current});
      }
    }).catch(() => {});
  }, [navigationRef]);

  useEffect(() => {
    appInfo?.setLightNavigation(!dark);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') {
        appInfo?.setLightNavigation(!dark);
        consumeDeepLink();
      }
    });
    const intentSub = DeviceEventEmitter.addListener('uzrates:openCurrency', consumeDeepLink);
    return () => {
      listener.remove();
      intentSub.remove();
    };
  }, [dark, consumeDeepLink]);

  useEffect(() => {
    if (ready && preferencesReady && navReady) consumeDeepLink();
  }, [ready, preferencesReady, navReady, consumeDeepLink]);

  const base = dark ? DarkTheme : DefaultTheme;
  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.app, {backgroundColor: colors.canvas}]}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'}/>
    <RatesProvider>
      {ready && preferencesReady && <NavigationContainer
        ref={navigationRef}
        onReady={() => setNavReady(true)}
        theme={{...base, colors: {
        ...base.colors, background: colors.canvas, card: colors.surface,
        text: colors.text, border: colors.divider, primary: colors.accent, notification: colors.accent,
      }}}>
        <Tab.Navigator tabBar={props => <TabBar {...props}/>} screenOptions={{
          headerShown: false, animation: motionReduced ? 'none' : 'fade',
          sceneStyle: {backgroundColor: colors.canvas},
        }}>
          <Tab.Screen name="Rates" component={RatesScreen}/>
          <Tab.Screen name="Banks" component={BanksScreen}/>
          <Tab.Screen name="Converter" component={ConverterScreen}/>
          <Tab.Screen name="Settings" component={SettingsScreen}/>
        </Tab.Navigator>
      </NavigationContainer>}
    </RatesProvider>
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <ThemeProvider>
      <PreferencesProvider><ThemedApp/></PreferencesProvider>
    </ThemeProvider>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  app: {flex: 1},
  tabArea: {borderTopWidth: StyleSheet.hairlineWidth},
  tabs: {flexDirection: 'row'},
  tab: {flex: 1, minHeight: 64, gap: 4, paddingVertical: 8, borderRadius: 0},
  tabRegular: {paddingHorizontal: 6},
  tabCompact: {paddingHorizontal: 2},
  tabMarker: {position: 'absolute', top: 0, width: 32, height: 2, borderRadius: 1},
  tabLabel: {textAlign: 'center'},
});
