import React, {createContext, useContext, useEffect, useState} from 'react';
import {Button, Text, ActivityIndicator, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {readCache, refreshRates, Snapshot} from './utils/api';
import {COLORS} from './utils/theme';

function useRatesState() {
  const [snapshot, setSnapshot] = useState<Snapshot>({rates: [], savedAt: 0});
  const [refreshing, setRefreshing] = useState(true);
  const [message, setMessage] = useState('');
  const [cached, setCached] = useState(false);

  async function load(previous: Snapshot) {
    setRefreshing(true);
    setMessage('');
    try {
      const data = await refreshRates(AsyncStorage, previous.rates);
      setSnapshot(data);
      setCached(false);
      if (!data.savedAt) setMessage('Курсы загружены, но не сохранены на устройстве.');
    } catch {
      setMessage(previous.rates.length
        ? 'Не удалось обновить. Показаны предыдущие курсы, проверьте дату.'
        : 'Проверьте соединение или повторите позже.');
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    async function start() {
      let initial = snapshot;
      try {
        initial = await readCache(AsyncStorage);
        setSnapshot(initial);
        setCached(true);
      } catch {
        // Missing or corrupt cache must not prevent a network request.
      }
      await load(initial);
    }
    start();
  }, []);

  return {...snapshot, refreshing, refresh: () => load(snapshot), cached, message};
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
  return (
    <View style={{flex: 1, justifyContent: 'center', padding: 24, backgroundColor: COLORS.bg}}>
      {refreshing ? <ActivityIndicator size="large" color={COLORS.accent}/> : (
        <>
          <Text style={{color: COLORS.text}}>Нет доступных курсов. {message}</Text>
          <Button title="Повторить" onPress={refresh}/>
        </>
      )}
    </View>
  );
}
