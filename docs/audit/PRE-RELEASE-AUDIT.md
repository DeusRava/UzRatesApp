# Предрелизный аудит UzRatesApp v1.8.0

- **Дата аудита:** 2026-12-20
- **Объект:** `<repo-root>` (ветка `dev/v1.8.0`, коммит базы `152c4fd` + незакоммиченные изменения v1.8.0, включая `src/utils/exchangeCalculator.ts` и `src/components/ExchangeCalculatorSheet.tsx`)
- **Формат:** независимый read-only аудит исходного кода, конфигурации сборки, итогового манифеста и автотестов (без сборок, без ADB, без сетевых обращений к внешним API)
- **Вердикт готовности к Google Play:** **NO-GO** (есть подтверждённые P0/P1-дефекты в v1.8.0 и v1.7.x, а также обязательные релизные блокеры: `applicationId`, production-подпись, `FOREGROUND_SERVICE` в merged manifest, отсутствие release AAB и ручной проверки v1.8.0)

---

## 1. Краткое резюме и разграничение статусов

Приложение выполняет все расчёты локально, не содержит рекламы, аналитики, трекеров, аккаунтов и не передаёт введённые пользователем суммы вовне. Базовая архитектура (один `RatesProvider`, строгая валидация ответа ЦБ в `src/utils/api.ts`, нормализация по номиналу `rate / nominal`, таймауты и ограничение параллелизма) в целом дисциплинирована.

Однако независимая проверка выявила **ряд подтверждённых дефектов**, которые не покрыты существующими 31 тестами (особенно в новом калькуляторе обмена v1.8.0, офлайн-проверке свежести банковских курсов и связке Kotlin↔JS для оповещений и виджетов v1.7.x).

### Разграничение выводов

- **Подтверждённые дефекты (Confirmed):** воспроизведены статическим анализом кода и/или точечным прогоном в Node (`v26.14.0`). Всего: **4 P0**, **7 P1**, **5 P2**, **3 P3**.
- **Подтверждённые релизные блокеры (Release Blockers):** `applicationId = com.temprn`, отсутствие production `signingConfig`, лишнее разрешение `FOREGROUND_SERVICE` в итоговом манифесте, отсутствие release AAB для v1.8.0.
- **Подозреваемые риски и непроверенное поведение (Suspected / Unverified):**
  - актуальность внешних контрактов банковских API (`Hamkorbank`, `SQB`, `Xalq Banki`), включая возможное появление `nominal > 1` или смену масштаба тийин/сум (живые HTTP-запросы не выполнялись);
  - поведение release AAB (multi-ABI) после R8 и на реальном устройстве с 16 КБ страницей памяти (проверялся только preview ARM64 APK v1.8.0 и старый AAB v1.2.0);
  - фактическая работа TalkBack, клавиатуры, `WidgetConfigActivity`, WorkManager Doze/App Standby и калькулятора обмена на физическом устройстве (для v1.8.0 по `docs/HANDOFF.md` проверен только холодный запуск).

### Сводка прогнанных локальных проверок (без изменения кода)

| Проверка | Результат | Примечание |
| --- | --- | --- |
| `tsc --noEmit` | OK (код 0) | Типы TS проходят |
| `eslint App.tsx src index.js` | OK (код 0) | Предупреждений/ошибок нет |
| `node tests/rates.test.cjs` | 31/31 pass | Только pure JS/TS логика; Kotlin-код не тестируется |
| Проверка паритета ключей `STRINGS` (`ru`/`uz`/`en`) | 204 / 204 / 204 | Пропущенных ключей нет; найден 1 смысловой дефект в UZ (`enable`/`disable`), 1 инверсия в EN (`savingsReceiveMore`) и 1 неиспользуемый ключ (`fetchedTimeNote`) |
| Точечная проверка граничных случаев в Node | Выявлены дефекты | Подтверждены P0-1, P0-2, P0-4 (`formatPercent(0)` = `"−0%"`, обратное округление, сравнение `SQB`) |

---

## 2. Находки P0 — Критические

### P0-1 · Исправлено в `dev/v1.9.0` (Фаза 0) · Финансово некорректное сравнение банков и инверсия текста при обратном расчёте продажи

- **Статус исправления:** **FIXED (v1.9.0, `dev/v1.9.0`)**
  - **Доказательства:** `compareBankSavings` возвращает `null` для несвежих/неподтверждённых котировок (`!isQuoteComparableFresh(selectedQuote, nowMs)`), считает `isSelectedBest` по нулевой разнице (корректная ничья), а в `src/utils/i18n.ts` и `src/components/ExchangeCalculatorSheet.tsx` разведены 4 локализованные формулировки (`savingsBuyDirect`, `savingsBuyReverse`, `savingsSellDirect`, `savingsSellReverse`) для RU, UZ и EN. Покрыто регрессионными тестами в `tests/rates.test.cjs` (`35/35 pass`).
  - **Оставшаяся проверка:** ручная проверка UI калькулятора во всех 3 языках на устройстве.

- **Серьёзность:** P0 (Critical — искажение финансового вывода в калькуляторе обмена)
- **Файлы и строки:**
  - `src/utils/exchangeCalculator.ts:154-199` (`compareBankSavings`)
  - `src/components/ExchangeCalculatorSheet.tsx:174-187`
  - `src/utils/i18n.ts:253-254, 459-460, 665-666`
- **Доказательства:**
  1. При открытии калькулятора на котировке с неподтверждённой свежестью (`SQB`, `timestampSource: 'fetched'`) или устаревшей (`>48 ч`) `compareBankSavings` фильтрует `freshPeers` (исключая саму `selectedQuote`), находит `best` среди остальных банков, получает `isSelectedBest = false` и вычисляет `Math.max(0, ...)`. Если курс `SQB` лучше или равен `best`, возвращается `{comparableCount: 2, bestBankId: 'hamkor', isSelectedBest: false, savingsUzs: 0, savingsForeign: 0}` (подтверждено запуском в Node). UI (`ExchangeCalculatorSheet.tsx:177-186`) выводит пользователю: **«Потенциальная экономия в Hamkorbank: 0,00 UZS»**.
  2. При равенстве курсов двух проверенных банков (`Hamkorbank` и `Xalq Banki` с одинаковым `sell = 12100`) `best` выбирается как `evaluated[0]`. При открытии калькулятора на втором банке `best.quote.bankId !== selectedQuote.bankId` даёт `isSelectedBest = false` и `savingsUzs = 0`, снова показывая «экономия 0,00 UZS».
  3. При `direction === 'sellForeign'` и `mode === 'reverse'` («хочу получить N UZS, сколько валюты нужно продать») лучший банк требует продать **меньше** иностранной валюты. Однако `ExchangeCalculatorSheet.tsx:181-185` для любого `reverse` вызывает `t.calculator.savingsReceiveMore(...)`, что в английской локали (`i18n.ts:666`) звучит как **`"${bank} offers ${amountText} ${unit} more"`** — прямо противоположно реальному финансовому смыслу. В `direct` + `sellForeign` используется `savingsPayMore` («Потенциальная экономия» / `"Potential savings"`), хотя при продаже валюты пользователь получает больше сумов, а не экономит.
- **Влияние на пользователя:** Вводит пользователя в заблуждение относительно выгодности обмена (особенно в EN при обратном расчёте продажи) и показывает фиктивную экономию `0,00 UZS` при равных ставках и на котировках `SQB`.
- **Способ воспроизведения / проверки:**
  - В Node вызвать `compareBankSavings` с `selectedQuote = sqb` (`sell: 12050`, `timestampSource: 'fetched'`) и `comparableQuotes = [hamkor(12100), xalq(12120), sqb]` -> возвращает `isSelectedBest: false, savingsUzs: 0`.
  - Открыть калькулятор на вкладке «Банки» -> переключить на «Продажа USD» -> «Сумма в UZS» -> на языке EN сравнить 2 банка с разным `buy`.
- **Минимальное рекомендуемое исправление:**
  - В `compareBankSavings` возвращать `null`, если `!isQuoteComparableFresh(selectedQuote, nowMs)`.
  - Считать `isSelectedBest = savingsUzs === 0 && savingsForeign === 0` (корректная обработка равенства курсов).
  - Разделить 4 формулировки экономии/выгоды по `(direction, mode)`: `buy+direct` (заплатите меньше UZS), `buy+reverse` (получите больше валюты), `sell+direct` (получите больше UZS), `sell+reverse` (понадобится продать меньше валюты).

---

### P0-2 · Исправлено в `dev/v1.9.0` (Фаза 0) · Офлайн-детекция устаревших банковских курсов (>48 ч) не работает

- **Статус исправления:** **FIXED (v1.9.0, `dev/v1.9.0`)**
  - **Доказательства:** В `src/screens/BanksScreen.tsx` `nowMs` хранится в state (`Date.now()`) и обновляется при восстановлении кэша, завершении `load` (успех и офлайн-ошибка) и возврате из фона (`AppState === 'active'`). В `src/utils/banks.ts` `isQuoteComparableFresh` требует `quote.updatedAt > 0`, а `sanitizeBankSnapshot` понижает `timestampSource` до `'fetched'` при `updatedAt <= 0`. Покрыто регрессионным тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** ручная проверка офлайн-сценария на устройстве с кэшем старше 48 ч.

- **Серьёзность:** P0 (Critical — устаревшие котировки выдаются за актуальные и получают бейдж «Лучшая»)
- **Файлы и строки:**
  - `src/screens/BanksScreen.tsx:76`
  - `src/utils/banks.ts:207-218, 289`
- **Доказательства:**
  - В `BanksScreen.tsx:76`: `const nowMs = snapshot.fetchedAt || Date.now();`.
  - При офлайн-запуске (или когда все провайдеры недоступны) `restoreBankRates` загружает кэш, где `snapshot.fetchedAt` равен времени *последней успешной загрузки* (например, 5 дней назад). `refreshBankRates` выбрасывает ошибку, и `snapshot.fetchedAt` остаётся старым.
  - Так как `snapshot.fetchedAt` ненулевой, `nowMs` «замораживается» в прошлом. Проверка `isQuoteStale(item, nowMs)` считает `fetchedAt - updatedAt` (например, 1 час) вместо `Date.now() - updatedAt` (5 дней) и возвращает **`false`** (подтверждено в Node: `staleVsFetchedAt: false`, `staleVsRealNow: true`).
  - Дополнительно в `src/utils/banks.ts:289` `sanitizeBankSnapshot` разрешает `updatedAt: 0` при `timestampSource: 'published'`, а `isQuoteStale` (строка 208) возвращает `false` при `!quote.updatedAt` — запись с `updatedAt: 0` проходит `isQuoteComparableFresh`.
- **Влияние на пользователя:** В офлайне котировки недельной/месячной давности отображаются без предупреждения `>48 ч`, получают подсветку «Лучшая», не показывают `staleRateWarning` в калькуляторе и участвуют в расчёте экономии.
- **Способ воспроизведения / проверки:** Сохранить валидный `uzrates_banks_cache_v1` с `fetchedAt` и `updatedAt` 5 дней назад, отключить сеть и открыть вкладку «Банки» -> бейдж устаревания отсутствует, бейдж «Лучшая» активен.
- **Минимальное рекомендуемое исправление:**
  - В `BanksScreen.tsx:76` использовать реальное текущее время (`Date.now()` с обновлением при `AppState === 'active'` и завершении `load`, например `const [nowMs, setNowMs] = useState(() => Date.now())`).
  - В `src/utils/banks.ts`: в `isQuoteComparableFresh` требовать `quote.updatedAt > 0`, а в `sanitizeBankSnapshot` сбрасывать `timestampSource` в `'fetched'` при `updatedAt <= 0`.

---

### P0-3 · Исправлено в `dev/v1.9.0` (Фаза 0) · Неперехваченный `JSON.parse` при старте способен навсегда заблокировать запуск UI

- **Статус исправления:** **FIXED (v1.9.0, `dev/v1.9.0`)**
  - **Доказательства:** Выделена функция `parseNativeAlertsJson` в `src/utils/alerts.ts`, возвращающая `null` при повреждённом JSON без исключений. В `src/PreferencesContext.tsx` добавлены безопасный парсинг, `.catch(() => { if (active) setReady(true); })` на стартовом `Promise.all` и защита от перезаписи `SharedPreferences` (`syncAlerts` не вызывается при старте, если нативный JSON повреждён). Покрыто тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** интеграционная проверка с искусственно повреждённым `alerts_json` в `SharedPreferences` на устройстве (при необходимости).

- **Серьёзность:** P0 (Critical — зависание на пустом экране без восстановления)
- **Файлы и строки:**
  - `src/PreferencesContext.tsx:52-60`
  - `App.tsx:79`
- **Доказательства:**
  - В `PreferencesContext.tsx:52`:
    ```ts
    const nativeAlerts = nativeStatus?.alertsJson ? sanitizeAlerts(JSON.parse(nativeStatus.alertsJson)) : [];
    ```
    Вызов `JSON.parse` не обёрнут в `try/catch` (в отличие от обработчика `AppState` в строках `78-86`, где `try/catch` есть), а у `Promise.all(...).then(...)` нет `.catch(...)`.
  - При любом повреждении `alerts_json` в `SharedPreferences` промис падает с unhandled rejection до `setReady(true)` (строка 60).
  - В `App.tsx:79` навигатор рендерится только при `ready && preferencesReady`. При `preferencesReady === false` пользователь навсегда видит пустой экран без сообщений об ошибке.
- **Влияние на пользователя:** Полная неработоспособность приложения при повреждении локальной строки `alerts_json` до ручной очистки данных приложения в настройках Android.
- **Способ воспроизведения / проверки:** Записать невалидный JSON (например, `"{"`) в `uzrates_native_store` -> `alerts_json` и перезапустить приложение.
- **Минимальное рекомендуемое исправление:** Обернуть `JSON.parse(nativeStatus.alertsJson)` на строке 52 в `try/catch` (или выделить общую функцию `parseNativeAlerts(raw?: string): AlertRule[]`) и добавить `.catch(() => { if (active) setReady(true); })` к стартовому `Promise.all`.

---

### P0-4 · Исправлено в `dev/v1.9.0` (Фаза 0) · Несогласованное округление, превышение бюджета в обратном расчёте и `"−0%"`

- **Статус исправления:** **FIXED (v1.9.0, `dev/v1.9.0`)**
  - **Доказательства:** В `src/utils/exchangeCalculator.ts` компоненты чека (`grossUzs`, `percentFeeUzs`, `fixedFeeUzs`, `totalFeeUzs`, `netUzs`) согласованы с точностью до копейки во всех 4 режимах; в `reverse`-покупке применяется округление вниз (`floorForeign` + проверка `netUzs <= budgetUzs`), в `reverse`-продаже — вверх (`ceilForeign` + проверка `netUzs >= targetNetUzs`); для `effectiveRate < 10` сохраняются 4 знака; `-0` нормализуется в `0`. В `src/utils/i18n.ts` `formatPercent` возвращает `'0%'` без знака при округлённом нуле. Покрыто тестами в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** ручная проверка чеков расчёта на устройстве (включая валюты с номиналом >1, напр. `IDR`).

- **Серьёзность:** P0/P1 (Critical — финансовая точность и отображение расчётов)
- **Файлы и строки:**
  - `src/utils/exchangeCalculator.ts:10-16, 74-138`
  - `src/utils/i18n.ts:77-84`
  - `src/components/ExchangeCalculatorSheet.tsx:168-171`
- **Доказательства:**
  1. `roundUzs` / `roundForeign` прибавляют `Number.EPSILON` (~`2.22e-16`), что не оказывает никакого эффекта для значений `>= 1` (ULP для `100 000` составляет `~1.45e-11`).
  2. Поля `grossUzs`, `percentFeeUzs`, `fixedFeeUzs`, `totalFeeUzs`, `netUzs` округляются независимо. Пример: `grossRaw = 100.004`, `percentFeeRaw = 1.004`, `fixedFee = 0` -> `grossUzs = 100.00`, `totalFeeUzs = 1.00`, `netUzs = 101.01`, т.е. `100.00 + 1.00 ≠ 101.01` в чеке расчёта.
  3. В обратном расчёте покупки (`buyForeign`, `reverse`, бюджет `1 000 000 UZS`, `sell = 12345.67`, комиссии `0`): `foreignRaw = 81.00005913...` округляется вверх до `81.0001`. Фактическая стоимость `81.0001 × 12345.67 = 1 000 000.50 UZS` — **превышает заданный бюджет** (подтверждено в Node).
  4. `effectiveRate` округляется до 2 знаков (`roundUzs`), что для валют с низким курсом за 1 единицу (`IDR ≈ 0.78 UZS`) даёт погрешность >1%, при том что `cbuUnitRate` не округляется.
  5. `formatPercent(0, lang)` (`src/utils/i18n.ts:83`) проверяет `n > 0 ? '+' : '−'` и для `0` возвращает **`"−0%"`**, а для `0.01` возвращает **`"+0%"`** (подтверждено в Node). При совпадении курса банка с ЦБ калькулятор выводит `0,00 UZS (−0%)`.
- **Влияние на пользователя:** Несходящиеся суммы в строках калькулятора, завышенный результат валюты в обратном расчёте и некорректный знак `"−0%"` в сравнении с ЦБ и деталях валюты.
- **Способ воспроизведения / проверки:**
  - Node: `formatPercent(0, 'ru')` -> `"−0%"`; `calculateExchange({quote: {sell: 12345.67, ...}, direction: 'buyForeign', mode: 'reverse', amount: 1_000_000, fixedFeeUzs: 0, percentFee: 0})` -> `foreignAmount: 81.0001`.
- **Минимальное рекомендуемое исправление:**
  - В `formatPercent`: для `Math.abs(n) < 0.05` (или после округления до 1 знака === `0`) возвращать `'0%'` без знака.
  - В `calculateExchange`: вычислять `totalFeeUzs = roundUzs(percentFeeUzs + fixedFeeUzs)` и согласовывать `netUzs` с округлёнными слагаемыми в `direct`-режиме; в `reverse`-режиме для `buyForeign` использовать `Math.floor(foreignRaw * 10000) / 10000` (не превышать бюджет), для `sellForeign` — `Math.ceil(foreignRaw * 10000) / 10000` (достаточно для получения целевой суммы); для `effectiveRate < 10` сохранять 4 знака.

---

### P0-5 · Исправлено в `dev/v1.9.0` (Фаза 0) · Невалидируемый `appWidgetId` в экспортируемой `WidgetConfigActivity`

- **Статус исправления:** **FIXED (v1.9.0, `dev/v1.9.0`)**
  - **Доказательства:** В `android/app/src/main/java/com/temprn/RateWidgets.kt` `WidgetConfigActivity.onCreate` проверяет `provider?.packageName == packageName` и принадлежность `CompactRateWidgetProvider` или `ExtendedRatesWidgetProvider`, иначе немедленно вызывает `finish(); return` с `RESULT_CANCELED`. Подтверждено статическим тестом в `tests/rates.test.cjs` и живым запуском через ADB на устройстве `android-test-device` (`am start -W -n com.temprn/.WidgetConfigActivity --ei appWidgetId 999999` — мгновенное завершение без крэша).
  - **Оставшаяся проверка:** ручное добавление реальных виджетов `2×2` и `4×2` с рабочего стола устройства.

- **Серьёзность:** P0 (Critical — Android Manifest / exported component validation)
- **Файлы и строки:**
  - `android/app/src/main/AndroidManifest.xml:25-31`
  - `android/app/src/main/java/com/temprn/RateWidgets.kt:264-275, 365-374`
- **Доказательства:**
  - `WidgetConfigActivity` объявлена с `android:exported="true"` (требуется для системного лаунчера).
  - В `onCreate` проверяется только `appWidgetId != INVALID_APPWIDGET_ID`. Вызов `val info = manager.getAppWidgetInfo(appWidgetId)` может вернуть `null` (если `appWidgetId` фиктивный или принадлежит другому приложению), но `info == null` не отклоняется — `isExtended` молча становится `false`, открывается экран настройки, и нажатие «Сохранить» пишет в `SharedPreferences` произвольные ключи `widget_codes_<id>` / `widget_theme_<id>` и вызывает `BackgroundScheduler.syncSchedule`.
- **Влияние на пользователя:** Стороннее приложение может запустить экспортированную Activity с произвольным `appWidgetId`, засорить `SharedPreferences` и спровоцировать побочные вызовы `AppWidgetManager`/`WorkManager`.
- **Способ воспроизведения / проверки:** Запустить `WidgetConfigActivity` через `Intent` с `EXTRA_APPWIDGET_ID = 999999` (несуществующий ID).
- **Минимальное рекомендуемое исправление:** Проверить `val providerClass = info?.provider?.className` и немедленно завершить Activity (`finish(); return`), если `providerClass` не равен `CompactRateWidgetProvider::class.java.name` и не равен `ExtendedRatesWidgetProvider::class.java.name`.

---

### P0-6 · Проверено по живым API и защищено в `dev/v1.9.2` (Фаза 1) · Контракты банковских API (номинал и деление на 100)

- **Статус:** **VERIFIED & HARDENED (v1.9.2, `dev/v1.9.2`)**
  - **Живая проверка официальных JSON API (2026-12-20, HTTP 200):**
    - `Hamkorbank` (`api-dbo.hamkorbank.uz/webflow/v1/exchanges`): 7 котировок (`cash`, `card`), `buying_rate`, `selling_rate` и `sb_course` в тийинах (`/100`) за 1 единицу валюты, `timestampSource: 'published'`.
    - `SQB` (`sqb.uz/api/site-kurs-api/`): 18 котировок (`cash` `/100` с полем `unit: 1`, `card` `/1`, `noncash` `/100`), `timestampSource: 'fetched'`.
    - `Xalq Banki` (`xb.uz/api/v1/external/client/default?_f=json&_l=ru`): 12 котировок (`cash`, `card`, `noncash`), `BUYING_RATE`, `SELLING_RATE` и `EQUIVAL` (курс ЦБ) в сумах (`/1`) за 1 единицу, `timestampSource: 'published'`; подтверждён реальный широкий спред по наличному `RUB` (`50 / 148 UZS`).
  - **Доказательства защиты:** В `src/utils/banks.ts` добавлены нормализация по `unit` в SQB, отклонение инвертированного спреда (`buy > sell`), проверка аномалий порядка величины (`< 0.1×` или `> 5×` относительно `sb_course` / `EQUIVAL`) и ограничение будущих меток времени (`+24 ч`). Покрыто тестом в `tests/rates.test.cjs` (`40/40 pass`).
  - **Остаточный риск:** внешние банковские API не имеют формального SLA и могут изменить формат без предупреждения (при отказе срабатывает изоляция провайдера и офлайн-кэш).

- **Серьёзность:** P0 (Unverified External Contract Risk — финансовая точность)
- **Файлы и строки:** `src/utils/banks.ts:83-84, 108-112, 151-152`
- **Доказательства:** Парсеры `Hamkorbank` (`/100`), `SQB` (`offline`/`juridic` `/100`, `online` `/1`) и `Xalq Banki` (`/1`) не читают поле номинала и не выполняют кросс-проверку порядка величины курса относительно курса ЦБ (`cbuUnitRate`). Если банк изменит масштаб ответа (тийин ↔ сум) или опубликует валюту за 10/100 единиц (напр. `JPY`, `KZT`, `IDR`), расчёт в калькуляторе будет неверен в 10–100 раз.
- **Минимальное рекомендуемое исправление:** При наличии курса ЦБ добавить предупреждение или отклонение аномальных котировок (например, отклонение >50% / кратность ~100× относительно `unitRate(cbu)`), либо явно валидировать единицы ответа при изменении контрактов.

---

## 3. Находки P1 — Надёжность

### P1-1 · Исправлено в `dev/v1.9.1` (Фаза 1) · Потеря перевзведения оповещений (`armed: true`) и неполная синхронизация `AsyncStorage` ↔ `SharedPreferences`

- **Статус исправления:** **FIXED (v1.9.1, `dev/v1.9.1`)**
  - **Доказательства:** Введены явные правила владения (JS владеет составом правил и пользовательской конфигурацией `code`/`type`/`threshold`/`enabled`/`configUpdatedAt`; нативный `AlertEngine` владеет runtime-полями `armed`/`lastTriggeredDate`/`lastTriggeredAt`/`baselineUnitRate`/`runtimeUpdatedAt`) и симметричная функция слияния (`NativeStore.mergeAlertsForUserSync` в Kotlin и `mergeAlertRules` в `src/utils/alerts.ts`). `AlertEngine` обновляет `runtimeUpdatedAt` как при срабатывании, так и при перевзведении; `PreferencesContext` сохраняет слитый список обратно в `AsyncStorage` на старте, при `AppState === 'active'` и после ответа `syncAlerts`. Покрыто Kotlin unit-тестами (`5/5 pass`) и TS-тестами (`38/38 pass`).
  - **Оставшаяся проверка:** сквозная ручная проверка перевзведения правила через реальный WorkManager в фоне на устройстве.

- **Серьёзность:** P1 (Reliability — отказ повторного срабатывания оповещений и дубли)
- **Файлы и строки:**
  - `src/PreferencesContext.tsx:52-63, 75-86`
  - `android/app/src/main/java/com/temprn/BackgroundSync.kt:133-135, 146-148`
- **Доказательства:**
  1. Когда `AlertEngine` в Kotlin перевзводит правило (`armed: false -> true`, курс вернулся за порог), `lastTriggeredAt` не меняется (`BackgroundSync.kt:133-135, 146-148`).
  2. При запуске приложения `PreferencesContext.tsx:53-56` сливает правила по условию `(nativeMatch.lastTriggeredAt ?? 0) > (rule.lastTriggeredAt ?? 0)`. Для перевзведённого правила это условие `false` -> берётся старое правило из `AsyncStorage` (`armed: false`) и строка 62 (`syncAlerts`) **перезаписывает нативное `SharedPreferences` обратно в `armed: false`**.
  3. Даже при срабатывании в фоне (`nativeMatch.lastTriggeredAt > rule.lastTriggeredAt`) `PreferencesContext` обновляет только React-state `setAlerts(mergedAlerts)`, но **не сохраняет `mergedAlerts` в `AsyncStorage`**. При следующем перезапуске (если нативное состояние недоступно или перетёрлось) `AsyncStorage` вернёт устаревшее `armed: true` -> возможен повторный показ уведомления.
- **Влияние на пользователя:** Правила `above`/`below` могут перестать срабатывать после возврата курса за порог или выдать повторное уведомление после перезапуска.
- **Способ воспроизведения / проверки:** Срабатывание правила в фоне -> возврат курса ниже порога (`AlertEngine` ставит `armed = true`) -> перезапуск приложения -> `PreferencesContext` возвращает `armed = false` в `SharedPreferences`.
- **Минимальное рекомендуемое исправление:** Сделать `NativeStore` (или единую версионированную структуру с `updatedAt`/`stateSeq`) источником истины для runtime-полей (`armed`, `lastTriggeredDate`, `lastTriggeredAt`, `baselineUnitRate`), сохранять слитый массив `mergedAlerts` обратно в `AsyncStorage`, и при слиянии переносить runtime-поля из натива, если правило не редактировалось пользователем.

---

### P1-2 · Исправлено в `dev/v1.9.1` (Фаза 1) · Состояние гонки между `CbuSyncWorker`, `syncRatesSnapshot` и `syncAlerts` (дубли и потеря состояния)

- **Статус исправления:** **FIXED (v1.9.1, `dev/v1.9.1`)**
  - **Доказательства:** Введён общий `NativeStore.lock` (`synchronized`) с синхронным `.commit()` для всех read-modify-write операций над `KEY_RATES`, `KEY_ALERTS`, настройками и конфигами виджетов; `AlertEngine.evaluateAndNotify` сериализует чтение-оценку-запись под `NativeStore.lock` до отправки уведомлений; `UzRatesDevice.syncAlerts` выполняет конфликт-резолв `syncAlertsFromUser` под замком вместо слепой перезаписи; `BackgroundScheduler.syncSchedule` использует `ExistingPeriodicWorkPolicy.KEEP` при неизменном интервале; убран дублирующий стартовый `syncSettings` в `PreferencesContext`. Покрыто Kotlin и TS тестами.
  - **Оставшаяся проверка:** стресс-проверка параллельного запуска WorkManager и холодного старта на устройстве.

- **Серьёзность:** P1 (Reliability — race conditions & duplicate notifications)
- **Файлы и строки:**
  - `android/app/src/main/java/com/temprn/DevicePackage.kt:63-84`
  - `android/app/src/main/java/com/temprn/BackgroundSync.kt:79-82, 102-167`
  - `src/RatesContext.tsx:30, 52`
  - `src/PreferencesContext.tsx:62`
- **Доказательства:**
  1. `CbuSyncWorker.doWork()` (фоновый поток WorkManager) и `UzRatesDevice.syncRatesSnapshot` / `syncAlerts` (поток нативных модулей RN) параллельно читают и перезаписывают `KEY_ALERTS` и `KEY_RATES` в `SharedPreferences` **без какой-либо синхронизации (`synchronized`)**.
  2. На старте приложения `RatesContext` и `PreferencesContext` запускаются параллельно: `RatesContext` вызывает `syncRatesSnapshot`, внутри которого сразу выполняется `AlertEngine.evaluateAndNotify()` (выдаёт уведомление и ставит `armed = false`), а `PreferencesContext` следом вызывает `syncAlerts` с прочитанным до этого списком правил, затирая `armed = false`.
- **Влияние на пользователя:** Дублирующиеся push-уведомления на одну и ту же дату ЦБ; потеря изменений правил, сделанных пользователем одновременно с фоновой синхронизацией.
- **Способ воспроизведения / проверки:** Включить правило на текущий курс, запустить `CbuSyncWorker` одновременно с холодным стартом приложения.
- **Минимальное рекомендуемое исправление:** Ввести единый `private val lock = Any()` в `NativeStore` / `AlertEngine` для всех read-modify-write операций над `KEY_ALERTS` и `KEY_RATES`; использовать `commit()` (или сериализованную запись внутри lock) при обновлении состояния оповещений; не вызывать `syncAlerts` поверх свежего нативного состояния без слияния.

---

### P1-3 · Исправлено в `dev/v1.9.1` (Фаза 1) · Разоружение правила и сдвиг `baselineUnitRate` при отсутствии `POST_NOTIFICATIONS`

- **Статус исправления:** **FIXED (v1.9.1, `dev/v1.9.1`)**
  - **Доказательства:** `AlertEngine.hasNotificationPermission(context)` проверяется до оценки триггеров в `evaluateAndNotify` и передаётся как `canNotify` в `AlertEngine.evaluateRules`. При `canNotify == false` триггеры не списываются (`armed`, `lastTriggeredDate`, `lastTriggeredAt` и `baselineUnitRate` не изменяются), тогда как перевзведение при возврате курса за порог продолжает работать. Покрыто общей фикстурой `tests/fixtures/alert-parity.json` в Kotlin и TS тестах.
  - **Оставшаяся проверка:** ручная проверка с отозванным `POST_NOTIFICATIONS` на Android 13+.

- **Серьёзность:** P1 (Reliability — тихая потеря оповещения)
- **Файлы и строки:** `android/app/src/main/java/com/temprn/BackgroundSync.kt:124-166, 185-189`
- **Доказательства:** В `AlertEngine.evaluateAndNotify` правило помечается сработавшим (`armed = false`, `lastTriggeredDate = rate.date`, `baselineUnitRate = currentUnit`, `changed = true`) **до** вызова `notifyRule(...)`. Внутри `notifyRule` (строки 185-189) при отсутствии `POST_NOTIFICATIONS` на Android 13+ выполняется ранний `return`, но изменённый JSON всё равно сохраняется на строке 166.
- **Влияние на пользователя:** Пользователь не видит уведомление, но в настройках отображается «Последнее срабатывание», правило разоружено, а базовый курс для `percentChange` сдвинут. Даже после выдачи разрешения в настройках Android пользователь не получит пропущенное оповещение.
- **Способ воспроизведения / проверки:** Запретить уведомления на Android 13+, создать правило, навести курс выше порога -> уведомления нет, но `lastTriggeredDate` заполняется и `armed` становится `false`.
- **Минимальное рекомендуемое исправление:** Проверять `hasNotificationPermission(context)` в начале `evaluateAndNotify` (и возвращать `Boolean` из `notifyRule`) — фиксировать срабатывание и сдвигать `baselineUnitRate` только если уведомление действительно отправлено.

---

### P1-4 · Исправлено в `dev/v1.9.1` (Фаза 1) · Расхождение логики Kotlin и TypeScript; перезапись свежего фонового снимка старым кэшем при старте

- **Статус исправления:** **FIXED (v1.9.1, `dev/v1.9.1`)**
  - **Доказательства:** В `NativeStore` добавлены строгий парсинг чисел (`MAX_SAFE_INTEGER`, строгий regex без экспоненты), монотонная проверка `shouldAcceptSnapshot` (отклонение старых дат ЦБ, усечённых фидов из 1 валюты и старых `savedAt`) и `saveSnapshotIfNewer`; `CbuSyncWorker` возвращает `Result.failure()` на `JSONException`/`IllegalArgumentException` и `Result.retry()` только на сетевые `IOException`/5xx/408; `getNativeStatus` возвращает `ratesSnapshotJson`, а `RatesContext` выбирает более свежий снимок через `selectNewerSnapshot` и дозаписывает его в `AsyncStorage`. Добавлены проверки верхних границ порогов в Kotlin `AlertEngine` и общие JSON-фикстуры паритета (`tests/fixtures/alert-parity.json`), прогоняемые в JVM Kotlin unit-тестах (`:app:testDebugUnitTest`, `5/5 pass`) и Node TS-тестах (`38/38 pass`).
  - **Оставшаяся проверка:** ручной тест офлайн-запуска после фонового обновления WorkManager на устройстве.

- **Серьёзность:** P1 (Reliability — консистентность хранилищ и сетевых проверок)
- **Файлы и строки:**
  - `src/RatesContext.tsx:48-54`
  - `android/app/src/main/java/com/temprn/BackgroundSync.kt:61-87`
  - `android/app/src/main/java/com/temprn/NativeStore.kt:82-120`
  - `src/utils/api.ts:98-115, 169-187`
  - `src/utils/alerts.ts:49-50, 126-194`
- **Доказательства:**
  1. **Откат свежего фонового снимка:** `CbuSyncWorker` сохраняет свежие курсы ЦБ только в `NativeStore` (`SharedPreferences`), а `RatesContext` при старте читает только `AsyncStorage` (`cbu_rates_cache`) и на строке 52 немедленно вызывает `syncRatesSnapshot(initial)` -> если устройство затем оказалось офлайн, **старый кэш из `AsyncStorage` затирает более свежий фоновый снимок в `NativeStore` и на виджетах**.
  2. **Нет защиты от отката даты/усечённого фида в `CbuSyncWorker`:** В `api.ts:183-187` отклоняются ответы со старой датой (`newDate < oldDate`) или усечённые до 1 валюты; в `BackgroundSync.kt:77-80` этой проверки нет.
  3. **Бесконечные ретраи на битом JSON в `CbuSyncWorker`:** `catch (_: Exception)` всегда возвращает `Result.retry()`, даже на `JSONException`/`IllegalArgumentException` (в `api.ts` это `PermanentError` без ретраев), а на HTTP `429` возвращает `Result.failure()` вместо backoff/пропуска.
  4. **Разная валидация чисел и порогов:** `NativeStore.parseRatesArray` использует `toDoubleOrNull()` (допускает экспоненту/пробелы, нет проверки `<= MAX_SAFE_INTEGER`); `AlertEngine` не проверяет верхнюю границу порога (`> 1000` для `%` и `> 999_999_999_999` для курса).
  5. `evaluateAlerts` в `src/utils/alerts.ts` нигде не вызывается в приложении — все 31 теста проверяют TS-копию, а не реальный Kotlin-движок.
- **Влияние на пользователя:** Виджеты откатываются к старым курсам при открытии приложения офлайн после фонового обновления; фоновый воркер может перезаписать кэш усечённым фидом или тратить батарею на ретраи невалидного ответа.
- **Способ воспроизведения / проверки:** Обновить курсы через `CbuSyncWorker` -> перевести устройство в авиарежим -> открыть приложение -> `RatesContext` восстановит старый `AsyncStorage` и вызовет `syncRatesSnapshot`, откатив виджеты.
- **Минимальное рекомендуемое исправление:**
  - В `NativeStore.saveSnapshotJson` / `saveSnapshot` принимать снимок только если его дата ЦБ `>=` текущей и `savedAt >=` текущего (и отклонять усечённый фид `size == 1 && prev.size > 1`).
  - Разделить в `CbuSyncWorker` сетевые исключения (`IOException` -> `Result.retry()`) и ошибки формата (`JSONException`, `IllegalArgumentException` -> `Result.failure()`).
  - На старте `RatesContext` сравнивать кэш `AsyncStorage` с `NativeStore` (через `getNativeStatus`) и брать более свежий валидный снимок.

---

### P1-5 · Исправлено в `dev/v1.9.2` (Фаза 1) · Непереключение вкладки при deep link из виджета/уведомления и потенциальные коллизии `PendingIntent`

- **Статус исправления:** **FIXED (v1.9.2, `dev/v1.9.2`)**
  - **Доказательства:** Обработка `consumePendingCurrency()` поднята в `App.tsx` (`NavigationContainer` ref) с переключением на вкладку `Rates` (`navigationRef.navigate('Rates', {openCode, openSeq})`) при холодном старте, возврате из фона (`AppState === 'active'`) и доставке `onNewIntent` в активном приложении (`DeviceEventEmitter`); `MainActivity` нормализует и валидирует 3-буквенный код (отклоняя `UZS` и невалидные строки) и атомарно потребляет его (`@Synchronized`); `RatesScreen` игнорирует неизвестные коды и дубли по `openSeq`; в `RateWidgets.kt` и `BackgroundSync.kt` заданы уникальные `action` у `PendingIntent`. Покрыто Kotlin unit-тестом (`6/6 pass`) и живым ADB-тестом (cold EUR, warm USD, invalid UZS).
  - **Оставшаяся проверка:** ручной клик по реальному виджету на рабочем столе и по уведомлению при открытой вкладке «Банки».

- **Серьёзность:** P1 (Reliability — навигация из виджетов и уведомлений)
- **Файлы и строки:**
  - `src/screens/RatesScreen.tsx:132-144`
  - `android/app/src/main/java/com/temprn/MainActivity.kt:15-28`
  - `android/app/src/main/java/com/temprn/RateWidgets.kt:55-65, 118, 180`
  - `android/app/src/main/java/com/temprn/BackgroundSync.kt:234-243`
- **Доказательства:**
  - `consumePendingCurrency()` вызывается только внутри `RatesScreen`. Если приложение было свёрнуто на вкладке `Banks`, `Converter` или `Settings`, нажатие на виджет или уведомление возвращает пользователя на старую вкладку (не переключая `navigation.navigate('Rates')`), причём `RatesScreen` (оставаясь смонтированным в BottomTabNavigator) открывает `Modal` поверх чужой вкладки, а после закрытия модалки пользователь остаётся не на «Курсах». Если же `RatesScreen` не был смонтирован (редкий сценарий), deep link вообще не сработает до ручного перехода на вкладку.
  - `PendingIntent` в `RateWidgets.kt:118, 180` использует `requestCode = widgetId * 10 + i + 2`, что потенциально пересекается с `ruleId.hashCode()` в `BackgroundSync.kt:238` (и `hashCode()` для строковых ID правил теоретически может совпадать между разными правилами).
- **Влияние на пользователя:** Непредсказуемая навигация при переходе из виджета или уведомления, если активна другая вкладка.
- **Способ воспроизведения / проверки:** Открыть вкладку «Банки», свернуть приложение, нажать на виджет «EUR» -> после закрытия карточки валюты пользователь остаётся на вкладке «Банки» (либо карточка открывается поверх «Банков»).
- **Минимальное рекомендуемое исправление:** Вызывать `navigation.navigate('Rates')` перед `setCode(pendingCode)` (или поднять обработку `consumePendingCurrency` на уровень `NavigationContainer` / `ThemedApp`), а для `PendingIntent` использовать уникальные префиксы `action` (`"com.temprn.OPEN_WIDGET_${widgetId}_$i"` / `"com.temprn.OPEN_ALERT_$ruleId"`).

---

### P1-6 · Исправлено в `dev/v1.9.2` (Фаза 1) · Отсутствие дедупликации банковских котировок и двойной таймаут провайдеров

- **Статус исправления:** **FIXED (v1.9.2, `dev/v1.9.2`)**
  - **Доказательства:** В `src/utils/banks.ts` добавлена `dedupeBankQuotes` по ключу `(bankId, channel, currency)` (приоритет `'published'` и более свежего `updatedAt`; конфликтующие дубликаты с одинаковым временем и разными курсами отклоняются как неоднозначные), применяемая во всех парсерах и в `sanitizeBankSnapshot`. В `fetchProvider` вся связка `fetch` + `response.json()` + `parse` обёрнута в единый 8-секундный `bounded(..., REQUEST_TIMEOUT_MS, controller)`. Покрыто тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** нет (логика полностью покрыта unit-тестами и проверкой живых API).

- **Серьёзность:** P1 (Reliability — парсинг банковских API и целостность рейтингов)
- **Файлы и строки:**
  - `src/utils/banks.ts:69-166, 313-325`
  - `src/screens/BanksScreen.tsx:116`
- **Доказательства:**
  1. Ни один из парсеров (`parseHamkorbank`, `parseSqb`, `parseXalqBank`) не дедуплицирует строки по `(currency, channel)`. При двух записях одного банка (например, две записи `begin_date` у Hamkorbank) `FlatList` получает дублирующиеся ключи (`${bankId}:${channel}:${currency}`), а `findBestOffers` (`buys.length >= 2`) и `compareBankSavings` (`evaluated.length >= 2`) принимают один банк за два разных предложения.
  2. `fetchProvider` (`banks.ts:316-322`) применяет `bounded(..., 8000)` отдельно к `fetch()` и отдельно к `response.json()` -> фактический таймаут до **16 секунд** вместо заявленных 8 с (то же в `src/utils/history.ts:249-256`).
- **Влияние на пользователя:** При дублирующейся записи в фиде одного банка ломается рендер списка, и единственный банк ошибочно получает бейдж «Лучшая» и сравнение экономии сам с собой.
- **Способ воспроизведения / проверки:** Передать в `parseHamkorbank` массив с двумя записями `USD` + `destination_code: '2'` -> `quotes.length === 2` -> `findBestOffers(quotes, now)` вернёт `bestBuy`/`bestSell` по одному банку.
- **Минимальное рекомендуемое исправление:** В каждом парсере схлопывать записи по ключу `${channel}:${currency}`, оставляя запись с наибольшим `updatedAt` (или последнюю). В `fetchProvider` и `fetchSingleDate` оборачивать единым `bounded(..., 8000, controller)` всю пару `fetch` + `response.json()`.

---

### P1-7 · Исправлено в `dev/v1.9.2` (Фаза 1) · Гонка записи кэша истории и неконсистентность `coveredPeriods` при обрезке до 120 точек

- **Статус исправления:** **FIXED (v1.9.2, `dev/v1.9.2`)**
  - **Доказательства:** В `src/utils/history.ts` добавлена сериализованная очередь записи `enqueueHistoryCacheUpdate` (перечитывает актуальный кэш, сливает точки и `coveredPeriods`, затем записывает); добавлена `pruneCoveredPeriods` (инвалидирует `coveredPeriods` для периодов, чьё начало вытеснено обрезкой до 120 точек); `fetchSingleDate` использует единый 8 с таймаут и не ретраит `SyntaxError`; в `HistoryChart.tsx` пояснение `sampledDisclosure` показывается и для `7D` при `< 5` точек. Покрыто тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** нет (конкурентная запись и вытеснение покрыты автотестами).

- **Серьёзность:** P1 (Reliability — история курсов и офлайн-кэш)
- **Файлы и строки:**
  - `src/utils/history.ts:201, 301-361`
  - `src/components/HistoryChart.tsx:232-234`
- **Доказательства:**
  1. `loadCurrencyHistory` читает весь `HistoryCacheStore` до начала сетевых запросов (строка 301) и перезаписывает весь объект после их завершения (строки 355-360) без очереди записи. При быстром переключении валют/периодов завершающийся позже запрос перезапишет кэш первого.
  2. При накоплении `>120` точек (`MAX_ENTRIES_PER_CURRENCY`) старые точки обрезаются с начала (`merged.slice(-120)`), но `coveredPeriods['1Y'] = anchorIso` сохраняется. При повторном открытии `1Y` из кэша вернётся неполный диапазон без догрузки старых опорных дат.
  3. В `fetchSingleDate` (`history.ts:258-262`) ошибка парсинга `response.json()` (невалидный JSON) вызывает повторный запрос вместо немедленного отказа.
  4. `HistoryChart.tsx:232` скрывает `sampledDisclosure` для `7D`, хотя из-за праздников или частичного сбоя сети за `7D` также может быть неполная выборка.
- **Влияние на пользователя:** Потеря части закэшированной истории при переключении периодов и потенциально неполный график `1Y` из кэша.
- **Способ воспроизведения / проверки:** Быстро переключить `7D` -> `30D` -> `1Y` на новой валюте; или заполнить 125 точек за разные даты и запросить `1Y`.
- **Минимальное рекомендуемое исправление:** Перечитывать актуальный `store` непосредственно перед `writeHistoryCache` внутри сериализованной очереди; очищать `coveredPeriods` для периодов, чьё окно старше самой ранней оставшейся точки после обрезки до 120; не ретраить `SyntaxError` при `response.json()`.

---

## 4. Находки P2 — Качество (Локализация, Доступность, UI, Производительность)

### P2-1 · Исправлено в `dev/v1.9.3` (Фаза 2) · `WidgetConfigActivity` не учитывает edge-to-edge на Android 15/16 (`targetSdk 36`) и игнорирует тему

- **Статус исправления:** **FIXED (v1.9.3, `dev/v1.9.3`)**
  - **Доказательства:** В `RateWidgets.kt` включены `WindowCompat.setDecorFitsSystemWindows(window, false)`, `ViewCompat.setOnApplyWindowInsetsListener` с отступами `WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()`, адаптация цветов и системных иконок под системную светлую/тёмную тему (`uiMode`) и `minHeight = 48dp` для интерактивных контролов. Покрыто тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** ручное добавление реального виджета `2×2`/`4×2` с рабочего стола в светлой и тёмной теме.

- **Серьёзность:** P2 (Quality / UI breakage on targetSdk 36)
- **Файлы и строки:** `android/app/src/main/java/com/temprn/RateWidgets.kt:258-378`
- **Доказательства:** На `targetSdkVersion = 36` Android принудительно включает edge-to-edge для всех Activity. `WidgetConfigActivity` наследуется от `Activity`, задаёт фиксированный `padding = 16dp` без `ViewCompat.setOnApplyWindowInsetsListener` / `fitsSystemWindows = true` и жёстко задаёт тёмный фон `#181B1A`. Верхний заголовок заходит под статус-бар/вырез камеры, а нижняя кнопка «Сохранить» — под системную панель навигации.
- **Влияние на пользователя:** На устройствах с Android 15/16 кнопку «Сохранить» в настройке виджета может быть трудно или невозможно нажать.
- **Способ воспроизведения / проверки:** Добавить виджет `2×2` или `4×2` на устройстве/эмуляторе с Android 15/16 (gesture или 3-button navigation).
- **Минимальное рекомендуемое исправление:** Включить `root.fitsSystemWindows = true` (или добавить `setOnApplyWindowInsetsListener` для системных отступов `systemBars`) и выбирать цвета фона/текста с учётом системной темы (`uiMode`).

---

### P2-2 · Исправлено в `dev/v1.9.3` (Фаза 2) · Пробелы доступности (TalkBack) в калькуляторе обмена, оповещениях и карточках банков

- **Статус исправления:** **FIXED (v1.9.3, `dev/v1.9.3`)**
  - **Доказательства:** Добавлены `accessibilityLabel` ко всем 3 `TextInput` в `ExchangeCalculatorSheet`, к полю порога и поиску валют в `AlertEditorSheet`, контекстные `accessibilityLabel` к кнопкам калькулятора в `BanksScreen` и строкам правил в `SettingsScreen`, а также `accessibilityRole="switch"` + `accessibilityState={{checked: rule.enabled}}` к переключателям правил. Покрыто тестом в `tests/rates.test.cjs`.
  - **Оставшаяся проверка:** ручной проход с включённым TalkBack на устройстве.

- **Серьёзность:** P2 (Quality — Accessibility / TalkBack)
- **Файлы и строки:**
  - `src/components/ExchangeCalculatorSheet.tsx:112-146`
  - `src/screens/SettingsScreen.tsx:98-108, 194-198`
  - `src/screens/BanksScreen.tsx:225`
  - `src/components/HistoryChart.tsx:184-189`
- **Доказательства:**
  - Все 3 `TextInput` в `ExchangeCalculatorSheet` и `TextInput` порога в `AlertEditorSheet` не имеют `accessibilityLabel`.
  - Кнопка включения/выключения правила в `SettingsScreen.tsx:194-198` не имеет `accessibilityRole="switch"`, `accessibilityState={{checked: rule.enabled}}` и контекстного `accessibilityLabel` (озвучивается просто «Вкл» / «Выкл» без указания валюты).
  - Кнопка «Калькулятор обмена» в `BanksScreen.tsx:225` не включает название банка в `accessibilityLabel`.
- **Влияние на пользователя:** Пользователи TalkBack не понимают, к какому полю относится ввод в калькуляторе и какое правило/банк активируется кнопкой.
- **Способ воспроизведения / проверки:** Пройти экраны «Банки», «Калькулятор обмена» и «Настройки -> Оповещения» с включённым TalkBack.
- **Минимальное рекомендуемое исправление:** Добавить `accessibilityLabel` ко всем 4 `TextInput`, контекстные `accessibilityLabel` к кнопкам карточек банков и `accessibilityRole="switch"` + `accessibilityState={{checked: rule.enabled}}` к переключателям правил.

---

### P2-3 · Исправлено в `dev/v1.9.3` (Фаза 2) · Инверсия текста в узбекской локализации для переключателя оповещений и нелокализованный «CBU» в виджетах

- **Статус исправления:** **FIXED (v1.9.3, `dev/v1.9.3`)**
  - **Доказательства:** В `src/utils/i18n.ts` (`uz`) значения заменены на `enable: 'Yoqilgan'` и `disable: "O'chirilgan"` (проверен паритет всех `206` ключей RU/UZ/EN); в `RateWidgets.kt` добавлена `WidgetRenderer.cbuLabel(lang)` (`ЦБ` / `MB` / `CBU`). Покрыто тестами в `tests/rates.test.cjs` и `NativeSyncAndAlertParityTest.kt` (`7/7 pass`).
  - **Оставшаяся проверка:** нет.

- **Серьёзность:** P2 (Quality — RU/UZ/EN Localization)
- **Файлы и строки:**
  - `src/utils/i18n.ts:485-486`
  - `src/screens/SettingsScreen.tsx:196`
  - `android/app/src/main/java/com/temprn/RateWidgets.kt:102, 146`
- **Доказательства:**
  - В `SettingsScreen.tsx:196` выводится `rule.enabled ? t.alerts.enable : t.alerts.disable` — это индикатор **текущего состояния** (в RU: `'Вкл'` / `'Выкл'`, в EN: `'On'` / `'Off'`). В UZ (`i18n.ts:485-486`) заданы глаголы действия: `enable: 'Yoqish'` («Включить») и `disable: "O'chirish"` («Выключить»). В итоге на активном правиле написано «Включить», на выключенном — «Выключить».
  - В виджетах (`RateWidgets.kt:102, 146`) захардкожено `"CBU · ${rate.date}"` и `"UzRates · CBU"` для всех языков вместо локализованных `"ЦБ"` (RU) и `"MB"` (UZ).
- **Влияние на пользователя:** Пользователи UZ-локализации видят перепутанные состояния переключателей оповещений.
- **Способ воспроизведения / проверки:** Переключить язык на «O‘zbek (lotin)» и создать правило в «Настройках».
- **Минимальное рекомендуемое исправление:** Заменить в `i18n.ts` (`uz`) на `'Yoqilgan'` / `"O'chirilgan"` (или `'Yoniq'` / `"O'chiq"`), а в `RateWidgets.kt` локализовать префикс `ЦБ` / `MB` / `CBU`.

---

### P2-4 · Исправлено в `dev/v1.9.3` (Фаза 2) · Риски переполнения при масштабе шрифта 200% и ограничение 18 валют в редакторе оповещений

- **Статус исправления:** **FIXED (v1.9.3, `dev/v1.9.3`)**
  - **Доказательства:** В `ExchangeCalculatorSheet` добавлены `flexWrap: 'wrap'` для сегмент-переключателей и вертикальный стекинг `feeRow` и строк результата при `width < 360 || fontScale > 1.25`; в `SettingsScreen` (`AlertEditorSheet`) удалено `.slice(0, 18)` и добавлен встроенный поиск по коду и локализованному названию среди всех валют ЦБ с закреплением выбранной валюты и стекингом кнопок при крупном шрифте; в `widget_extended.xml` для `row0_diff`–`row3_diff` заданы `wrap_content`, `minWidth="48dp"` и `ellipsize="end"`. Выполнен smoke-запуск при `font_scale=2.0` на `android-test-device` (0 крэшей, настройка восстановлена до `0.9`).
  - **Оставшаяся проверка:** визуальный осмотр открытых модалок калькулятора и редактора оповещений при 200% шрифте и активной клавиатуре.

- **Серьёзность:** P2 (Quality — 200% font scaling & UX completeness)
- **Файлы и строки:**
  - `src/components/ExchangeCalculatorSheet.tsx:83-108, 123-147, 193-198`
  - `android/app/src/main/res/layout/widget_extended.xml` (`row*_diff`)
  - `src/screens/SettingsScreen.tsx:66`
- **Доказательства:**
  - В `ExchangeCalculatorSheet` контейнеры `segmented` и `feeRow` используют `flexDirection: 'row'` без `flexWrap: 'wrap'` и без переключения в столбец при `fontScale > 1.25` (в отличие от `BanksScreen` и `ConverterScreen`). При 200% масштабе текста на 360dp кнопки «Покупка USD» / «Продажа USD» и два поля комиссий сжимаются.
  - В `widget_extended.xml` колонка `row*_diff` имеет фиксированную ширину `64dp` без `ellipsize`, что при крупном шрифте обрезает изменения курса.
  - В `SettingsScreen.tsx:66` список валют для оповещений обрезан `codes.slice(0, 18)` — ~56 валют ЦБ недоступны для создания правил.
- **Влияние на пользователя:** Неудобная вёрстка калькулятора при 200% шрифте; невозможность создать оповещение для валют вне первых 18.
- **Способ воспроизведения / проверки:** Включить масштаб текста 200% в Android и открыть калькулятор обмена; попытаться создать оповещение для `UZS`-пары с валютой из конца списка ЦБ (напр. `SAR`, `PLN`).
- **Минимальное рекомендуемое исправление:** В `ExchangeCalculatorSheet` добавить `flexWrap: 'wrap'` к `segmented` и переключать `feeRow` в `column` при `width < 360 || fontScale > 1.25`; в `AlertEditorSheet` убрать `.slice(0, 18)` (или добавить переиспользуемый `CurrencyPicker`/поиск); в `widget_extended.xml` использовать `wrap_content` + `minWidth` и `ellipsize="end"`.

---

### P2-5 · Исправлено в `dev/v1.9.1`–`dev/v1.9.3` (Фазы 1–2) · Лишний двойной вызов `syncSettings` и повторное пересоздание `WorkManager` / чтение JSON на старте

- **Статус исправления:** **FIXED (v1.9.1 / v1.9.3)**
  - **Доказательства:** Дублирующий `syncSettings` удалён и `ExistingPeriodicWorkPolicy.KEEP` добавлен в `v1.9.1`; в `v1.9.3` `WidgetRenderer.updateAllWidgets` читает `snapshot` и `language` один раз на весь цикл обновления виджетов (и пропускает чтение при отсутствии виджетов).
  - **Оставшаяся проверка:** нет.

- **Серьёзность:** P2 (Quality — battery, WorkManager & rendering efficiency)
- **Файлы и строки:**
  - `src/PreferencesContext.tsx:62-63, 98-101`
  - `android/app/src/main/java/com/temprn/BackgroundSync.kt:41-56`
  - `android/app/src/main/java/com/temprn/RateWidgets.kt:190-198`
- **Доказательства:**
  - На каждом холодном старте `PreferencesContext` вызывает `syncAlerts` (строка 62), `syncSettings` (строка 63), а затем сразу же срабатывает `useEffect([ready, language, backgroundInterval])` (строка 100), снова вызывая `syncSettings`. Итого на одном запуске **3 раза** вызывается `BackgroundScheduler.syncSchedule` (`enqueueUniquePeriodicWork(..., UPDATE, ...)`) и **2 раза** `WidgetRenderer.updateAllWidgets`.
  - `WidgetRenderer.updateAllWidgets` читает и парсит JSON снимка ЦБ с диска отдельно для каждого виджета в цикле.
  - В `BanksScreen.tsx` и `RatesScreen.tsx` функции фильтрации/разбиения (`filterRates`, `partitionFavorites`) и инлайн-`renderItem` пересоздаются на каждом рендере при вводе в поиск (объём ~75 элементов, влияние малое, но легко устранить).
- **Влияние на пользователя:** Избыточная работа UI/диска/WorkManager при каждом запуске приложения.
- **Способ воспроизведения / проверки:** Проследить вызовы `UzRatesDevice.syncSettings` и `BackgroundScheduler.syncSchedule` при холодном старте.
- **Минимальное рекомендуемое исправление:** Убрать дублирующий `syncSettings` со строки 63 (оставить единый `useEffect` после `ready`), передавать уже прочитанный `snapshot` внутрь `updateCompact`/`updateExtended`, и вызывать `enqueueUniquePeriodicWork` с `KEEP`, когда интервал не менялся (и `UPDATE` только при смене интервала).

---

## 5. Находки P3 — Сопровождаемость

### P3-1 · Исправлено в `dev/v1.9.4` (Фаза 3) · Мёртвый код и дублирование утилит

- **Статус исправления:** **FIXED (v1.9.4, `dev/v1.9.4`)**
  - **Доказательства:** Экспортирована общая `bounded` из `src/utils/api.ts` и переиспользована в `src/utils/banks.ts` и `src/utils/history.ts`; удалены неиспользуемые `banks.fetchedTimeNote` (`src/utils/i18n.ts`) и `KEY_THEME` (`NativeStore.kt`). `evaluateAlerts` сохранена и используется для паритетного тестирования по общей фикстуре `tests/fixtures/alert-parity.json`.

- **Серьёзность:** P3 (Maintainability)
- **Файлы и строки:**
  - `src/utils/alerts.ts:126-194` (`evaluateAlerts` используется только в тестах, в runtime не вызывается)
  - `android/app/src/main/java/com/temprn/NativeStore.kt:34, 155` и `src/PreferencesContext.tsx:63, 100, 178` (`KEY_THEME` пишется как `'system'`, но нигде не читается)
  - `src/utils/i18n.ts:221, 427, 633` (`banks.fetchedTimeNote` нигде не используется после v1.8.0)
  - `src/utils/api.ts:132`, `src/utils/banks.ts:263`, `src/utils/history.ts:174` (три копии `bounded()`)
- **Влияние на пользователя:** Нет прямого влияния, но повышает риск расхождений (что уже проявилось в P1-4 и P1-6).
- **Минимальное рекомендуемое исправление:** Удалить неиспользуемые `KEY_THEME`/`fetchedTimeNote`, вынести общую утилиту `bounded`, явно задокументировать статус `evaluateAlerts` (или покрыть Kotlin `AlertEngine` отдельными JUnit-тестами).

---

### P3-2 · Исправлено в `dev/v1.9.1`–`dev/v1.9.4` (Фазы 1–3) · Полное отсутствие нативных Kotlin/Android-тестов и пробелы в JS-тестах

- **Статус исправления:** **FIXED (v1.9.1–v1.9.4)**
  - **Доказательства:** Добавлены JVM Kotlin unit-тесты (`android/app/src/test/java/com/temprn/NativeSyncAndAlertParityTest.kt`, `7/7 pass`), общая фикстура паритета (`tests/fixtures/alert-parity.json`) и расширен набор JS/TS тестов (`tests/rates.test.cjs`, `41/41 pass`).

- **Серьёзность:** P3 (Maintainability / QA)
- **Файлы и строки:** `tests/rates.test.cjs`, `android/app/src/` (отсутствует `src/test/`)
- **Доказательства:** Весь нативный слой (~1050 строк Kotlin: `NativeStore`, `BackgroundSync`/`AlertEngine`, `RateWidgets`, `DevicePackage`, `MainActivity`) не имеет ни одного автотеста. В `tests/rates.test.cjs` отсутствуют регрессионные тесты для `compareBankSavings` с `SQB`/равенством ставок, `formatPercent(0)`, дубликатов в банковских парсерах и офлайн-проверки `nowMs`.
- **Минимальное рекомендуемое исправление:** Добавить недостающие кейсы в `tests/rates.test.cjs` и минимальный набор JVM unit-тестов (`android/app/src/test/java/com/temprn/`) для `NativeStore.parseCbuFeed` и логики `AlertEngine`.

---

### P3-3 · Исправлено в `dev/v1.9.4` (Фаза 3) · Устаревшая документация и устаревший неподписанный release APK в `outputs/`

- **Статус исправления:** **FIXED (v1.9.4, `dev/v1.9.4`)**
  - **Доказательства:** Актуализированы `ARCHITECTURE.md` (под v1.9: 4 вкладки, 4 HTTPS-источника, WorkManager, виджеты, оповещения, `NativeStore.lock`) и `docs/GOOGLE-PLAY-READINESS.md` (фактические разрешения, оценка `FOREGROUND_SERVICE` и 4 источника). Создан итоговый отчёт `docs/testing/FINAL-REGRESSION.md`.

- **Серьёзность:** P3 (Maintainability / Documentation Accuracy)
- **Файлы и строки:**
  - `ARCHITECTURE.md:1-18` (заголовок v1.1, утверждает «трёх вкладок» и «Фоновых заданий нет»)
  - `docs/GOOGLE-PLAY-READINESS.md:14` (указывает только разрешение `INTERNET`)
  - `android/app/build/outputs/apk/release/app-release-unsigned.apk` (от `02:58`, не соответствует v1.8.0)
- **Влияние на пользователя:** Дезинформация при подготовке релиза и заполнении деклараций Google Play.
- **Минимальное рекомендуемое исправление:** Актуализировать `ARCHITECTURE.md` и `docs/GOOGLE-PLAY-READINESS.md` под v1.8.0 (4 вкладки, 4 внешних хоста, WorkManager, виджеты, оповещения, фактический список разрешений).

---

## 6. Оценка готовности к Google Play (Release Readiness)

| Критерий | Текущее состояние (v1.8.0) | Статус | Комментарий / Блокер |
| --- | --- | --- | --- |
| **Target / Compile / Min SDK** | `targetSdk 36`, `compileSdk 37`, `minSdk 24` | Условно OK | Соответствует требованиям Play (API 36), но на API 35/36 сломаны insets в `WidgetConfigActivity` (P2-1) |
| **16 KB page size** | `extractNativeLibs="false"`, NDK `28.2.13676358`, preview ARM64 APK проверен `zipalign -c -P 16 4` | Частично / Не проверено для AAB | Необходимо пересобрать и проверить production multi-ABI **AAB** (`bundletool` + ELF alignment + запуск на 16 KB устройстве/эмуляторе) |
| **Application ID** | `com.temprn` | **BLOCKER** | Временный пакет; требуется окончательное решение (миграция на `io.github.deusrava.uzrates` или сохранение) |
| **Подпись (Signing)** | Только debug-ключ в `preview`; `release` не подписан | **BLOCKER** | Нужен upload key вне Git + включённый Play App Signing |
| **R8 / ProGuard** | Keep-правила для `WorkDatabase_Impl`, `RoomDatabase`, `ListenableWorker`, `Initializer` добавлены | Условно OK | Проверен только `preview` ARM64 (холодный старт). Нужна проверка всех сценариев (виджеты, WorkManager, оповещения, калькулятор) в `release` AAB |
| **Итоговый AndroidManifest (разрешения)** | `INTERNET`, `POST_NOTIFICATIONS`, `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, **`FOREGROUND_SERVICE`** | **BLOCKER (высокий риск ревью)** | `FOREGROUND_SERVICE` транзитивно подтянут WorkManager (`SystemForegroundService`), но приложение не использует foreground-сервисы. Рекомендуется явно удалить `FOREGROUND_SERVICE` (и `SystemForegroundService` при отсутствии `setForeground`) через `tools:node="remove"` во избежание отклонения по Foreground Service Policy на API 34+ |
| **Экспортированные компоненты** | `MainActivity`, `WidgetConfigActivity`, 2 `AppWidgetProvider`, системные WorkManager/ProfileInstaller receivers | Требует фикса | Закрыть валидацию `appWidgetId` в `WidgetConfigActivity` (P0-5) |
| **Приватность / Data Safety** | Нет аналитики, рекламы, аккаунтов, ключей, передачи сумм. Исходящий HTTPS на 4 хоста: `cbu.uz`, `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz` (плюс фон на `cbu.uz`) | Требует обновления | Описать все 4 источника и фоновые запросы в Privacy Policy и Play Data Safety (сетевые метаданные / IP) |
| **Воспроизводимость и зависимости** | RN `0.89.1`, React `19.3.0`, AsyncStorage `2.2.1`, WorkManager `2.10.0`, Gradle `9.4.1` (`distributionSha256Sum` задан), `package-lock.json` присутствует | Условно OK | Зависимости минимальны и без сторонних SDK. `npm audit` в офлайн-аудите не запускался — выполнить перед релизом AAB |
| **Проверка на устройстве v1.8.0** | По `HANDOFF.md`: только `adb install -r` и холодный запуск | **BLOCKER** | Функционал v1.8.0 (калькулятор, комиссии, экономия, офлайн) и TalkBack / 200% font scale на устройстве не проверялись |

---

## 7. Итог

До коммита стабильной версии v1.8.x необходимо закрыть подтверждённые **P0-1 — P0-5** и ключевые **P1-1 — P1-6**. Подробный пошаговый план исправлений и критерии приёмки приведены в [STABILIZATION-PLAN.md](STABILIZATION-PLAN.md).
