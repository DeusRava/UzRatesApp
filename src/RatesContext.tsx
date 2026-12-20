import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {announce, Status} from './ui';
import {restoreRates, refreshRates, type Snapshot} from './utils/api';
import {ratesStatus} from './utils/presentation';

function useRatesState() {
  const [snapshot, setSnapshot] = useState<Snapshot>({rates: [], savedAt: 0});
  const [refreshing, setRefreshing] = useState(true);
  const [message, setMessage] = useState('');
  const [cached, setCached] = useState(false);
  const active = useRef(false);

  async function load(previous: Snapshot, manual = false) {
    if (active.current) return;
    active.current = true;
    setRefreshing(true);
    setMessage('');
    try {
      const data = await refreshRates(AsyncStorage, previous.rates);
      setSnapshot(data);
      setCached(false);
      if (!data.savedAt) setMessage('Курсы загружены, но не сохранены на устройстве');
      if (manual) announce(data.savedAt ? 'Курсы обновлены' : 'Курсы загружены, но не сохранены на устройстве');
    } catch {
      setMessage(previous.rates.length
        ? (cached || !manual ? 'Курсы не обновились. Показаны сохранённые данные' : 'Курсы не обновились. Показаны последние загруженные данные')
        : 'Проверьте соединение или повторите позже');
    } finally {
      active.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => {
    async function start() {
      const initial = await restoreRates(AsyncStorage);
      setSnapshot(initial);
      setCached(initial.rates.length > 0);
      await load(initial);
    }
    start();
  }, []);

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
  const loading = ratesStatus(false, refreshing, false, message) === 'loading';
  return <Status loading={loading} title={loading ? 'Загружаем курсы' : 'Курсы недоступны'}
    message={loading ? undefined : message} onRetry={loading ? undefined : refresh}/>;
}
