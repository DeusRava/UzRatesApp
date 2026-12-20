import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {AppState, PermissionsAndroid, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {appInfo} from './nativeInfo';
import {
  DEFAULT_BG_INTERVAL, mergeAlertRules, parseNativeAlertsJson, readAlerts, readBackgroundInterval,
  saveAlerts, saveBackgroundInterval, type AlertRule, type BackgroundInterval,
} from './utils/alerts';
import {
  STRINGS, detectSystemLocale, resolveLanguage, type Language, type LanguagePreference,
} from './utils/i18n';
import {
  moveFavorite, readFavorites, readLanguage, saveFavorites, saveLanguage, toggleFavorite,
} from './utils/preferences';

async function requestNotificationPermissionIfNeeded(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  try {
    const result = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

function usePreferencesState() {
  const [languagePreference, setLanguagePreference] = useState<LanguagePreference>('system');
  const [systemLocale, setSystemLocale] = useState<string>(() => appInfo?.locale || detectSystemLocale());
  const [favorites, setFavorites] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [backgroundInterval, setBackgroundInterval] = useState<BackgroundInterval>(DEFAULT_BG_INTERVAL);
  const [widgetCount, setWidgetCount] = useState(0);
  const [notificationDenied, setNotificationDenied] = useState(false);
  const [ready, setReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef(Promise.resolve());

  const language: Language = resolveLanguage(languagePreference, systemLocale);

  useEffect(() => {
    let active = true;
    Promise.all([
      readLanguage(AsyncStorage),
      readFavorites(AsyncStorage),
      readAlerts(AsyncStorage),
      readBackgroundInterval(AsyncStorage),
      appInfo?.getNativeStatus?.().catch(() => null) ?? Promise.resolve(null),
    ]).then(([lang, favs, storedAlerts, interval, nativeStatus]) => {
      if (!active) return;
      setLanguagePreference(lang);
      setFavorites(favs);
      const parsedNative = parseNativeAlertsJson(nativeStatus?.alertsJson);
      const nativeAlerts = parsedNative ?? [];
      const {rules: mergedAlerts, changed: alertsChanged} = mergeAlertRules(storedAlerts, nativeAlerts);
      setAlerts(mergedAlerts);
      setBackgroundInterval(interval);
      if (nativeStatus) setWidgetCount(nativeStatus.widgetCount);
      setReady(true);
      if (alertsChanged) {
        saveAlerts(AsyncStorage, mergedAlerts).catch(() => {});
      }
      if (parsedNative !== null) {
        appInfo?.syncAlerts?.(JSON.stringify(mergedAlerts)).catch(() => {});
      }
    }).catch(() => {
      if (active) setReady(true);
    });

    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') {
        if (appInfo?.getLocale) {
          appInfo.getLocale().then(tag => {
            if (active && tag) setSystemLocale(tag);
          }).catch(() => {});
        } else {
          setSystemLocale(detectSystemLocale());
        }
        appInfo?.getNativeStatus?.().then(status => {
          if (!active || !status) return;
          setWidgetCount(status.widgetCount);
          const nativeAlerts = parseNativeAlertsJson(status.alertsJson);
          if (nativeAlerts?.length) {
            setAlerts(current => {
              const {rules: merged, changed} = mergeAlertRules(current, nativeAlerts);
              if (changed) saveAlerts(AsyncStorage, merged).catch(() => {});
              return changed ? merged : current;
            });
          }
        }).catch(() => {});
      }
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    appInfo?.syncSettings?.(language, 'system', backgroundInterval).catch(() => {});
  }, [ready, language, backgroundInterval]);

  function enqueue(work: () => Promise<void>) {
    setSaveFailed(false);
    const write = pending.current.then(work);
    const settled = write.catch(() => {
      if (pending.current === settled) setSaveFailed(true);
    });
    pending.current = settled;
  }

  function chooseLanguage(value: LanguagePreference) {
    setLanguagePreference(value);
    enqueue(() => saveLanguage(AsyncStorage, value));
  }

  function toggleFavoriteCode(code: string) {
    setFavorites(current => {
      const next = toggleFavorite(current, code);
      if (next !== current) enqueue(() => saveFavorites(AsyncStorage, next));
      return next;
    });
  }

  function moveFavoriteCode(code: string, direction: 'up' | 'down') {
    setFavorites(current => {
      const next = moveFavorite(current, code, direction);
      if (next !== current) enqueue(() => saveFavorites(AsyncStorage, next));
      return next;
    });
  }

  function persistAlerts(next: AlertRule[]) {
    enqueue(async () => {
      await saveAlerts(AsyncStorage, next);
      const mergedJson = await appInfo?.syncAlerts?.(JSON.stringify(next)).catch(() => undefined);
      if (typeof mergedJson === 'string') {
        const synced = parseNativeAlertsJson(mergedJson);
        if (synced) {
          setAlerts(current => {
            const {rules: reconciled, changed} = mergeAlertRules(current, synced);
            if (changed) saveAlerts(AsyncStorage, reconciled).catch(() => {});
            return changed ? reconciled : current;
          });
        }
      }
    });
  }

  async function upsertAlert(rule: AlertRule) {
    if (rule.enabled) {
      const granted = await requestNotificationPermissionIfNeeded();
      setNotificationDenied(!granted);
    }
    setAlerts(current => {
      const existing = current.find(item => item.id === rule.id);
      const configChanged = !existing ||
        existing.code !== rule.code ||
        existing.type !== rule.type ||
        existing.threshold !== rule.threshold;
      const stamped: AlertRule = configChanged
        ? {...rule, armed: true, configUpdatedAt: Date.now()}
        : rule;
      const next = existing ? current.map(item => item.id === rule.id ? stamped : item) : [...current, stamped];
      persistAlerts(next);
      return next;
    });
  }

  async function toggleAlertEnabled(id: string) {
    const target = alerts.find(item => item.id === id);
    if (target && !target.enabled) {
      const granted = await requestNotificationPermissionIfNeeded();
      setNotificationDenied(!granted);
    }
    setAlerts(current => {
      const next = current.map(item => item.id === id ? {...item, enabled: !item.enabled} : item);
      persistAlerts(next);
      return next;
    });
  }

  function removeAlert(id: string) {
    setAlerts(current => {
      const next = current.filter(item => item.id !== id);
      persistAlerts(next);
      return next;
    });
  }

  function chooseBackgroundInterval(minutes: BackgroundInterval) {
    setBackgroundInterval(minutes);
    enqueue(async () => {
      await saveBackgroundInterval(AsyncStorage, minutes);
      await appInfo?.syncSettings?.(language, 'system', minutes).catch(() => {});
    });
  }

  return {
    language,
    languagePreference,
    chooseLanguage,
    favorites,
    toggleFavorite: toggleFavoriteCode,
    moveFavorite: moveFavoriteCode,
    alerts,
    upsertAlert,
    toggleAlertEnabled,
    removeAlert,
    backgroundInterval,
    chooseBackgroundInterval,
    widgetCount,
    notificationDenied,
    t: STRINGS[language],
    ready,
    saveFailed,
  };
}

const PreferencesContext = createContext<ReturnType<typeof usePreferencesState> | null>(null);

export function PreferencesProvider({children}: React.PropsWithChildren) {
  const value = usePreferencesState();
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw Error('Missing PreferencesProvider');
  return value;
}
