import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {appInfo} from './nativeInfo';
import {
  STRINGS, detectSystemLocale, resolveLanguage, type Language, type LanguagePreference,
} from './utils/i18n';
import {
  moveFavorite, readFavorites, readLanguage, saveFavorites, saveLanguage, toggleFavorite,
} from './utils/preferences';

function usePreferencesState() {
  const [languagePreference, setLanguagePreference] = useState<LanguagePreference>('system');
  const [systemLocale, setSystemLocale] = useState<string>(() => appInfo?.locale || detectSystemLocale());
  const [favorites, setFavorites] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    Promise.all([readLanguage(AsyncStorage), readFavorites(AsyncStorage)]).then(([lang, favs]) => {
      if (active) {
        setLanguagePreference(lang);
        setFavorites(favs);
        setReady(true);
      }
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
      }
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, []);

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

  const language: Language = resolveLanguage(languagePreference, systemLocale);
  return {
    language,
    languagePreference,
    chooseLanguage,
    favorites,
    toggleFavorite: toggleFavoriteCode,
    moveFavorite: moveFavoriteCode,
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
