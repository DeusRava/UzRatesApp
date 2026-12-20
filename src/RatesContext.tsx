import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {appInfo} from './nativeInfo';
import {usePreferences} from './PreferencesContext';
import {announce, Status} from './ui';
import {parseNativeSnapshot, refreshRates, restoreRates, saveSnapshotCache, selectNewerSnapshot, type Snapshot} from './utils/api';
import {ratesStatus} from './utils/presentation';

type MessageKey = '' | 'ratesLoadedUnsaved' | 'ratesFailedSaved' | 'ratesFailedLatest' | 'ratesFailedOffline';

function useRatesState() {
  const {t} = usePreferences();
  const [snapshot, setSnapshot] = useState<Snapshot>({rates: [], savedAt: 0});
  const [refreshing, setRefreshing] = useState(true);
  const [messageKey, setMessageKey] = useState<MessageKey>('');
  const [cached, setCached] = useState(false);
  const active = useRef(false);
  const stringsRef = useRef(t);
  stringsRef.current = t;

  async function load(previous: Snapshot, manual = false) {
    if (active.current) return;
    active.current = true;
    setRefreshing(true);
    setMessageKey('');
    try {
      const data = await refreshRates(AsyncStorage, previous.rates);
      setSnapshot(data);
      setCached(false);
      appInfo?.syncRatesSnapshot?.(JSON.stringify({rates: data.rates, savedAt: data.savedAt || data.retrievedAt || 0})).catch(() => {});
      if (!data.savedAt) setMessageKey('ratesLoadedUnsaved');
      if (manual) {
        const s = stringsRef.current.common;
        announce(data.savedAt ? s.ratesUpdated : s.ratesLoadedUnsaved);
      }
    } catch {
      setMessageKey(previous.rates.length
        ? (cached || !manual ? 'ratesFailedSaved' : 'ratesFailedLatest')
        : 'ratesFailedOffline');
    } finally {
      active.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    async function start() {
      const [local, nativeStatus] = await Promise.all([
        restoreRates(AsyncStorage),
        appInfo?.getNativeStatus?.().catch(() => null) ?? Promise.resolve(null),
      ]);
      if (!mounted) return;
      const {snapshot: initial, fromNative} = selectNewerSnapshot(
        local,
        parseNativeSnapshot(nativeStatus?.ratesSnapshotJson),
      );
      setSnapshot(initial);
      setCached(initial.rates.length > 0);
      if (fromNative) {
        saveSnapshotCache(AsyncStorage, initial).catch(() => {});
      } else if (initial.rates.length > 0) {
        appInfo?.syncRatesSnapshot?.(JSON.stringify({rates: initial.rates, savedAt: initial.savedAt})).catch(() => {});
      }
      await load(initial);
    }
    start();
    return () => { mounted = false; };
  }, []);

  const message = messageKey ? t.common[messageKey] : '';
  return {
    ...snapshot, lastRetrievedAt: snapshot.retrievedAt ?? snapshot.savedAt, refreshing,
    refresh: () => { if (!refreshing) return load(snapshot, true); }, cached, message,
  };
}

const RatesContext = createContext<ReturnType<typeof useRatesState> | null>(null);

export function RatesProvider({children}: React.PropsWithChildren) {
  const value = useRatesState();
  return <RatesContext.Provider value={value}>{children}</RatesContext.Provider>;
}

export function useRates() {
  const value = useContext(RatesContext);
  if (!value) throw Error('Missing RatesProvider');
  return value;
}

export function NoRates() {
  const {refreshing, refresh, message} = useRates();
  const {t} = usePreferences();
  const loading = ratesStatus(false, refreshing, false, message) === 'loading';
  return <Status loading={loading} title={loading ? t.common.loadingRates : t.common.ratesUnavailable}
    message={loading ? undefined : message} onRetry={loading ? undefined : refresh}/>;
}
