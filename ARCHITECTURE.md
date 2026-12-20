# Архитектура UzRatesApp v1.9

`index.js` регистрирует `UzRatesApp`. `App.tsx` размещает `ThemeProvider`, `PreferencesProvider` и единый `RatesProvider` выше `NavigationContainer` с четырьмя вкладками Bottom Tabs (`Rates`, `Banks`, `Converter`, `Settings`). Обработка deep link с виджетов и уведомлений (`consumePendingCurrency` / `uzrates:openCurrency`) выполняется на уровне `NavigationContainer`, переключая вкладку на `Rates` и передавая `openCode` / `openSeq`.

## Поток данных и хранилище

1. **Курсы ЦБ (`src/RatesContext.tsx`, `src/utils/api.ts`):**
   - При старте параллельно читаются `AsyncStorage` (`cbu_rates_cache`, с обратной совместимостью legacy-ключа `cbu_rates_timestamp`) и нативный снимок из `NativeStore` (`rates_snapshot_json`). Через `selectNewerSnapshot` выбирается более свежий валидный снимок (без отката даты ЦБ и без усечения).
   - `api.ts` запрашивает JSON ЦБ по HTTPS (`https://cbu.uz/ru/arkhiv-kursov-valyut/json/`) с общим `Promise` для параллельных вызовов, таймаутом 8 с (`bounded`), одним повтором через 500 мс только для сетевых ошибок, таймаута, 408 или 5xx, и строгой валидацией кодов, `USD`, единой даты, положительных курсов (`<= MAX_SAFE_INTEGER`), целых номиналов и конечных `diff`.
2. **История курсов (`src/utils/history.ts`, `src/components/HistoryChart.tsx`):**
   - Периоды `7D`, `30D`, `3M`, `6M`, `1Y` загружаются по официальному API ЦБ (`/json/{CODE}/{YYYY-MM-DD}/`) с ограничением параллелизма (до 3), единым таймаутом 8 с и дедупликацией запросов.
   - Кэш (`uzrates_history_cache_v1`, до 20 валют × 120 дат) обновляется через сериализованную очередь записи `enqueueHistoryCacheUpdate` с очисткой `coveredPeriods` при вытеснении старых точек (`pruneCoveredPeriods`).
3. **Курсы коммерческих банков и калькулятор (`src/utils/banks.ts`, `src/utils/exchangeCalculator.ts`):**
   - Три проверенных официальных открытых JSON API по HTTPS: `Hamkorbank` (`api-dbo.hamkorbank.uz`), `SQB` (`sqb.uz`), `Xalq Banki` (`xb.uz`). Ограничение параллелизма до 2, единый таймаут 8 с на `fetch + json + parse`, независимая изоляция отказов, дедупликация `(bankId, channel, currency)` с отклонением конфликтующих дубликатов, проверка спреда (`buy <= sell`) и масштаба, офлайн-кэш (`uzrates_banks_cache_v1`).
   - Свежесть котировок вычисляется относительно фактического текущего времени (`Date.now()` с обновлением при `AppState === 'active'`). Котировки старше 48 ч и без времени публикации (`SQB`, `timestampSource: 'fetched'`) исключаются из рейтингов «Лучшая» и расчёта экономии.
   - Калькулятор обмена поддерживает покупку/продажу × прямой/обратный расчёт, ручные комиссии, сверку чека (`gross ± fees = net`), бюджет-безопасную обратную покупку (`floor`) и сравнение с нормализованным курсом ЦБ (`rate / nominal`).
4. **Нативное хранилище, оповещения, виджеты и WorkManager (`android/app/src/main/java/com/temprn/`):**
   - `NativeStore` сериализует доступ к `SharedPreferences` (`uzrates_native_store`) через `NativeStore.lock` и `.commit()`.
   - **Правила владения:** JS владеет составом правил оповещений и пользовательской конфигурацией (`code`, `type`, `threshold`, `enabled`, `configUpdatedAt`), нативный `AlertEngine` — runtime-состоянием (`armed`, `lastTriggeredDate`, `lastTriggeredAt`, `baselineUnitRate`, `runtimeUpdatedAt`). Слияние (`mergeAlertsForUserSync` / `mergeAlertRules`) сохраняет перевзведение и историю срабатываний; при отказе в `POST_NOTIFICATIONS` триггеры не списываются.
   - `BackgroundScheduler` планирует `CbuSyncWorker` (WorkManager `2.10.0`, ограничение `NetworkType.CONNECTED`, политика `KEEP` при неизменном интервале) только при наличии активных виджетов или включённых оповещений и отменяет задачу при их отсутствии.
   - `WidgetConfigActivity` проверяет принадлежность `appWidgetId` провайдерам текущего пакета, учитывает edge-to-edge отступы (`targetSdk 36`) и системную тему.

## Расчёт и приватность

- В конвертере цена единицы в сумах равна `Rate / Nominal` (для `UZS` — `1`), без промежуточного округления; в калькуляторе обмена применяется согласованное денежное округление (`UZS` до 2 знаков, валюта до 4 знаков, без `−0%`).
- Все пользовательские суммы и настройки обрабатываются исключительно на устройстве; реклама, аналитика, аккаунты и встроенные ключи отсутствуют.

## Android

React Native New Architecture (Fabric, ReactHost, Hermes), `minSdk 24`, `targetSdk 36`, `compileSdk 37`, выравнивание ELF/ZIP под страницы 16 КБ (`extractNativeLibs="false"`), R8-минификация с keep-правилами для WorkManager/Room/Startup.
