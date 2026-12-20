import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, useColorScheme} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {PALETTES} from './utils/theme';
import {readTheme, resolveTheme, saveTheme, type ThemePreference} from './utils/themePreference';

function useThemeState() {
  const scheme = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);
  const [motionReduced, setMotionReduced] = useState(true);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    readTheme(AsyncStorage).then(value => {
      if (active) {
        setPreference(value);
        setReady(true);
      }
    });
    let motionChanged = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      motionChanged = true;
      setMotionReduced(value);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !motionChanged) setMotionReduced(value);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  function choose(value: ThemePreference) {
    setPreference(value);
    setSaveFailed(false);
    const write = pending.current.then(() => saveTheme(AsyncStorage, value));
    const settled = write.catch(() => {
      if (pending.current === settled) setSaveFailed(true);
    });
    pending.current = settled;
  }

  const name = resolveTheme(preference, scheme);
  return {name, colors: PALETTES[name], preference, choose, ready, motionReduced, saveFailed};
}

const ThemeContext = createContext<ReturnType<typeof useThemeState> | null>(null);

export function ThemeProvider({children}: React.PropsWithChildren) {
  const value = useThemeState();
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw Error('Missing ThemeProvider');
  return value;
}
