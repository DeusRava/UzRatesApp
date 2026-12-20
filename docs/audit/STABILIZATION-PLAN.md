# План стабилизации UzRatesApp перед релизом (v1.8.x → v2.0)

План составлен на основе [PRE-RELEASE-AUDIT.md](PRE-RELEASE-AUDIT.md) по принципу минимальных, локализованных правок без архитектурного переусложнения и новых зависимостей.

---

## Фаза 0 — Критические исправления v1.8.0 → v1.9.0 (P0) · **ВЫПОЛНЕНО в `dev/v1.9.0`**

Цель: устранить подтверждённые финансовые ошибки, риск пустого экрана при старте и дыру валидации `WidgetConfigActivity`.

> **Статус Фазы 0 (2026-12-20):** Все 5 шагов (`0.1`–`0.5`) реализованы в ветке `dev/v1.9.0` (версия `1.9.0`, `versionCode 11`), покрыты регрессионными тестами (`npm run check`: `35/35` pass), собраны в ARM64 Preview APK (`UzRates-1.9.0-arm64-v8a.apk`, `verify-android.py`, `zipalign`, `apksigner` OK), установлены через `adb install -r` на `android-test-device` и прошли холодный запуск (`171 ms`, 0 крэшей) + проверку отклонения фиктивного `appWidgetId=999999`. Остаётся ручная проверка сценариев калькулятора и офлайн-банков на устройстве. Фазы 1–4 не выполнялись.

| Шаг | Проблема | Файлы | Минимальное изменение | Критерий приёмки |
| --- | --- | --- | --- | --- |
| 0.1 | P0-1: Ложная «экономия 0 UZS» для `SQB`/равных ставок и инверсия EN-текста для `sellForeign` + `reverse` | `src/utils/exchangeCalculator.ts`, `src/components/ExchangeCalculatorSheet.tsx`, `src/utils/i18n.ts` | 1) Возвращать `null` из `compareBankSavings`, если `!isQuoteComparableFresh(selectedQuote, nowMs)`. 2) Считать `isSelectedBest = savingsUzs === 0 && savingsForeign === 0`. 3) Развести 4 локализованные строки выгоды для `(buy/sell) × (direct/reverse)` в RU, UZ, EN. | Тест: `SQB` и устаревшая котировка дают `null`; при равных курсах двух свежих банков оба получают `isSelectedBest: true`; в EN для `sellForeign` + `reverse` выводится экономия иностранной валюты («requires X less»), а не «offers X more». |
| 0.2 | P0-2: Офлайн-устаревание банков (>48 ч) не срабатывает из-за `snapshot.fetchedAt` | `src/screens/BanksScreen.tsx`, `src/utils/banks.ts` | 1) Заменить `const nowMs = snapshot.fetchedAt \|\| Date.now()` на `Date.now()` в state с обновлением при `AppState === 'active'` и после `load`. 2) В `isQuoteComparableFresh` требовать `quote.updatedAt > 0`; в `sanitizeBankSnapshot` не сохранять `'published'` при `updatedAt <= 0`. | Тест + проверка: кэш банков старше 48 ч при открытии офлайн получает бейдж «Устарело (>48 ч)», лишается бейджа «Лучшая» и показывает `staleRateWarning` в калькуляторе. |
| 0.3 | P0-3: Неперехваченный `JSON.parse` блокирует `setReady(true)` | `src/PreferencesContext.tsx` | Обернуть `JSON.parse(nativeStatus.alertsJson)` при инициализации в `try/catch` и добавить `.catch(() => { if (active) setReady(true); })` к стартовому `Promise.all`. | Повреждённый `alerts_json` в `SharedPreferences` не мешает запуску UI; правила безопасно сбрасываются к `AsyncStorage` / `[]`. |
| 0.4 | P0-4: Несогласованное округление, превышение бюджета в reverse-buy и `"−0%"` | `src/utils/exchangeCalculator.ts`, `src/utils/i18n.ts` | 1) В `formatPercent`: для округлённого нуля возвращать `'0%'` без знака. 2) В `calculateExchange`: согласовать `totalFeeUzs` и `netUzs` с округлёнными строками в `direct`; в `reverse` использовать `floor` (buy) и `ceil` (sell) до 4 знаков; для `effectiveRate < 10` сохранять 4 знака. | Тест: `formatPercent(0, 'ru') === '0%'`; `grossUzs + totalFeeUzs === netUzs` (buy direct); `foreignAmount * bankRate <= budget` (buy reverse); `IDR` `effectiveRate` сохраняет 4 знака. |
| 0.5 | P0-5: `WidgetConfigActivity` принимает чужой/фиктивный `appWidgetId` | `android/app/src/main/java/com/temprn/RateWidgets.kt` | Проверять `info?.provider?.className` на принадлежность `CompactRateWidgetProvider` или `ExtendedRatesWidgetProvider`; иначе `finish(); return`. | Запуск Activity с фиктивным `EXTRA_APPWIDGET_ID` немедленно закрывается без записи в `SharedPreferences`. |

---

## Фаза 1 — Надёжность фона, оповещений, виджетов и кэша (P1) · **ВЫПОЛНЕНО в `dev/v1.9.1`–`dev/v1.9.2`**

Цель: исключить гонки, потерю состояния оповещений, дубли уведомлений и расхождения Kotlin↔JS.

> **Статус Фазы 1 (2026-12-20):** Все шаги Фазы 1 (`1.1`–`1.7`: `P1-1`–`P1-7` и живая верификация + защита `P0-6`) выполнены в ветках `dev/v1.9.1` (`15dacb7`) и `dev/v1.9.2` (`1.9.2`, `versionCode 13`). Пройдены `npm run check` (`40/40`), JVM Kotlin unit-тесты (`:app:testDebugUnitTest`: `6/6`), сборка и верификация ARM64 Preview APK (`UzRates-1.9.2-arm64-v8a.apk`) и smoke/deep-link проверка на `android-test-device`. Фазы 2–4 не выполнялись.

| Шаг | Проблема | Файлы | Минимальное изменение | Критерий приёмки |
| --- | --- | --- | --- | --- |
| 1.1 | P1-1 & P1-2: Потеря перевзведения `armed: true`, несохранение в `AsyncStorage`, гонка `CbuSyncWorker` / `syncRatesSnapshot` / `syncAlerts` | `android/app/src/main/java/com/temprn/NativeStore.kt`, `BackgroundSync.kt`, `DevicePackage.kt`, `src/PreferencesContext.tsx` | 1) Добавить общий `synchronized` lock на чтение/запись `KEY_ALERTS` и `KEY_RATES` в `NativeStore`/`AlertEngine`. 2) При слиянии в `PreferencesContext` переносить из натива `armed`, `lastTriggeredDate`, `lastTriggeredAt`, `baselineUnitRate` (при наличии `lastStateUpdatedAt` или сохранении runtime-полей) и записывать слитый список обратно в `AsyncStorage`. 3) Не вызывать `syncAlerts` поверх свежего нативного состояния без слияния. | Перевзведение правила в фоне сохраняется после перезапуска приложения; одновременный запуск `CbuSyncWorker` и старт приложения не создают дублей уведомлений. |
| 1.2 | P1-3: Разоружение правила при отсутствии `POST_NOTIFICATIONS` | `android/app/src/main/java/com/temprn/BackgroundSync.kt` | Проверять разрешение `POST_NOTIFICATIONS` до мутации правил в `evaluateAndNotify` (и фиксировать срабатывание только если `notifyRule` успешно отправил уведомление). | При запрещённых уведомлениях правило остаётся `armed = true` и не меняет `baselineUnitRate`/`lastTriggeredDate`. |
| 1.3 | P1-4: Расхождения Kotlin↔TS и откат свежего фонового снимка при старте офлайн | `android/app/src/main/java/com/temprn/NativeStore.kt`, `BackgroundSync.kt`, `DevicePackage.kt`, `src/RatesContext.tsx` | 1) В `NativeStore` не перезаписывать снимок, если новый старше по дате ЦБ или усечён (`size == 1 && prev.size > 1`). 2) В `CbuSyncWorker` возвращать `Result.failure()` на `JSONException`/`IllegalArgumentException` и `Result.retry()` только на сетевые/5xx/408. 3) Добавить проверку верхних границ порогов в `AlertEngine`. 4) В `RatesContext` при старте брать более свежий снимок из `AsyncStorage` / `NativeStore`. | Фоновое обновление виджетов не откатывается при открытии приложения в авиарежиме; битый ответ ЦБ не вызывает цикл ретраев воркера. |
| 1.4 | P1-5: Deep link с виджета/уведомления не переключает вкладку на `Rates` | `src/screens/RatesScreen.tsx` (или `App.tsx`), `RateWidgets.kt`, `BackgroundSync.kt` | Переключать навигацию на `Rates` перед открытием карточки `pendingCurrencyCode`; задавать уникальные `action` у `Intent` для `PendingIntent` виджетов и уведомлений. | Тап по виджету/уведомлению при активной вкладке «Банки» переключает на «Курсы» и открывает детали выбранной валюты. |
| 1.5 | P1-6: Дубликаты в банковских парсерах и 16-секундный таймаут | `src/utils/banks.ts` | Дедуплицировать котировки по `${channel}:${currency}` (оставлять самую свежую `updatedAt`); оборачивать `fetch` + `response.json()` единым `bounded(..., 8000, controller)`. | Тест: 2 строки одного банка для `USD/cash` схлопываются в 1; `findBestOffers` не награждает один банк. |
| 1.6 | P1-7: Гонка записи `HistoryCacheStore` и обрезка `coveredPeriods` | `src/utils/history.ts`, `src/components/HistoryChart.tsx` | Сериализовать чтение-слияние-запись кэша истории; сбрасывать `coveredPeriods` для периодов, чьё окно старше первой точки после обрезки до 120; не ретраить `SyntaxError` в `fetchSingleDate`; показывать предупреждение неполной выборки и при `< 5` точек в `7D`. | Параллельная загрузка 2 периодов не теряет кэш; `1Y` после обрезки догружает недостающие старые точки. |
| 1.7 | P0-6 (защитный слой): Sanity-проверка аномалий банковских курсов | `src/utils/banks.ts` / `src/components/ExchangeCalculatorSheet.tsx` | Если `cbuUnitRate` доступен и курс банка отличается более чем в 2× (например, ошибка тийин/сум или номинал >1), показывать явное предупреждение в калькуляторе и не участвовать в «Лучшей». | При искусственном сдвиге масштаба ответа банка в 100× пользователь предупреждён, а рейтинг не ломается. |

---

## Фаза 2 — Качество интерфейса, доступность и оптимизация (P2) · **ВЫПОЛНЕНО в `dev/v1.9.3`**

> **Статус Фазы 2 (2026-12-20):** Все шаги Фазы 2 (`2.1`–`2.5`: `P2-1`–`P2-5`) реализованы в ветке `dev/v1.9.3` (`1.9.3`, `versionCode 14`). Пройдены `npm run check` (`41/41`), JVM Kotlin unit-тесты (`:app:testDebugUnitTest`: `7/7`), сборка и верификация ARM64 Preview APK (`UzRates-1.9.3-arm64-v8a.apk`) и проверка на устройстве `android-test-device` включая запуск при `font_scale=2.0` (0 крэшей, исходный масштаб `0.9` восстановлен). Фазы 3–4 не выполнялись.

| Шаг | Проблема | Файлы | Минимальное изменение | Критерий приёмки |
| --- | --- | --- | --- | --- |
| 2.1 | P2-1: Edge-to-edge перекрытие в `WidgetConfigActivity` на Android 15/16 | `android/app/src/main/java/com/temprn/RateWidgets.kt` | Добавить обработку системных отступов (`fitsSystemWindows` / `OnApplyWindowInsetsListener`) и адаптацию цветов к светлой/тёмной теме. | На Android 15/16 заголовок и кнопка «Сохранить» полностью видны и не перекрываются системными панелями. |
| 2.2 | P2-2: Пробелы TalkBack | `ExchangeCalculatorSheet.tsx`, `SettingsScreen.tsx`, `BanksScreen.tsx` | Добавить `accessibilityLabel` ко всем 4 `TextInput`, контекстный label к кнопке калькулятора, `accessibilityRole="switch"` + `accessibilityState` к переключателю правил. | TalkBack однозначно озвучивает каждое поле ввода и кнопку. |
| 2.3 | P2-3: Инверсия `enable`/`disable` в UZ и хардкод `CBU` в виджетах | `src/utils/i18n.ts`, `RateWidgets.kt` | Заменить `uz` на `'Yoqilgan'` / `"O'chirilgan"`; локализовать `ЦБ` / `MB` / `CBU` в `WidgetRenderer`. | В UZ включённое правило отображается как «Yoqilgan»; виджеты соответствуют выбранному языку. |
| 2.4 | P2-4: Масштаб 200% и лимит 18 валют в оповещениях | `ExchangeCalculatorSheet.tsx`, `SettingsScreen.tsx`, `widget_extended.xml` | `flexWrap: 'wrap'` + стекинг `feeRow` при `fontScale > 1.25`; убрать `.slice(0, 18)` (добавить поиск/полный список); `wrap_content` + `ellipsize` для `row*_diff`. | Калькулятор читаем при 200% шрифте; оповещения доступны для всех валют ЦБ. |
| 2.5 | P2-5: Двойной `syncSettings` и повторный парсинг в `updateAllWidgets` | `PreferencesContext.tsx`, `BackgroundSync.kt`, `RateWidgets.kt` | Убрать дублирующий `syncSettings` со строки 63; читать `snapshot` один раз на `updateAllWidgets`; использовать `KEEP` при неизменном интервале WorkManager. | На холодном старте `syncSettings` вызывается ровно 1 раз. |

---

## Фаза 3 — Сопровождаемость, тесты и документация (P3) · **ВЫПОЛНЕНО в `dev/v1.9.4`**

> **Статус Фазы 3 (2026-12-20):** Все пункты Фазы 3 (`P3-1`, `P3-2`, `P3-3`) и комплексная предрелизная регрессия выполнены в ветке `dev/v1.9.4` (`1.9.4`, `versionCode 15`). Подробности и статусы (`PASS`/`BLOCKED`/`NOT TESTED`) зафиксированы в [docs/testing/FINAL-REGRESSION.md](../testing/FINAL-REGRESSION.md). Остаётся только Фаза 4 (Release Gate).

1. **Удалить мёртвый код и дубли:**
   - Вынести общую функцию `bounded` (например, в `src/utils/async.ts` или `api.ts`).
   - Удалить неиспользуемые `banks.fetchedTimeNote` (`src/utils/i18n.ts`) и `KEY_THEME` (`NativeStore.kt`, параметр `theme` в `syncSettings`).
2. **Закрыть пробелы в тестах:**
   - Добавить в `tests/rates.test.cjs` регрессионные тесты для всех исправлений Фаз 0–1 (`P0-1`, `P0-2`, `P0-4`, `P1-6`, `P1-7`).
   - Добавить JVM unit-тесты Kotlin в `android/app/src/test/java/com/temprn/` для `NativeStore.parseCbuFeed`, защиты от отката даты/усечения и ключевых сценариев `AlertEngine`.
3. **Обновить документацию:**
   - Привести `ARCHITECTURE.md` в соответствие с v1.8.x (4 вкладки, банковский кэш, история, WorkManager, виджеты, оповещения).
   - Обновить `docs/GOOGLE-PLAY-READINESS.md` по фактическому списку разрешений и 4 внешним HTTPS-источникам.

---

## Фаза 4 — Гейт готовности к Google Play (v2.0 Release Gate)

Все пункты ниже требуют явного согласования владельца проекта перед выполнением:

1. **Удаление лишнего разрешения `FOREGROUND_SERVICE`:**
   - В `android/app/src/main/AndroidManifest.xml` добавить `tools:node="remove"` для `android.permission.FOREGROUND_SERVICE` (и проверить, что `SystemForegroundService` не запрашивается WorkManager, т.к. `setForeground` не используется).
   - Перепроверить итоговый `merged_manifest` для `release`.
2. **Идентификатор пакета и подпись:**
   - Утвердить финальный `applicationId` (`com.temprn` vs `io.github.deusrava.uzrates`).
   - Настроить Play App Signing и отдельный upload key (keystore и пароли строго вне Git).
3. **Сборка и валидация production `release` AAB:**
   - Выполнить `npm run check`, `git diff --check`, `npm audit` (при наличии сети).
   - Собрать подписанный `release` AAB (`bundleRelease`).
   - Проверить `bundletool validate`, извлечённые split APK (`zipalign -c -P 16 4`, `verify-android.py` для всех ABI, `apksigner verify`).
4. **Обязательная ручная проверка на физическом устройстве (и 16 КБ среде):**
   - Калькулятор обмена: покупка/продажа, прямой/обратный, комиссии (0 / фикс / % / > суммы), сравнение с ЦБ (включая номинал >1, напр. `IDR`/`JPY`), экономия (свежие vs `SQB` vs устаревшие).
   - Офлайн-сценарий: кэш банков старше 48 ч, авиарежим после фонового обновления WorkManager.
   - Оповещения: запрос `POST_NOTIFICATIONS`, срабатывание, защита от дубля, перевзвод после возврата за порог, поведение при отказе в разрешении.
   - Виджеты `2×2` и `4×2`: добавление и `WidgetConfigActivity` на Android 15/16 (edge-to-edge), ресайз, офлайн-бейдж «Кэш», deep link из другой вкладки.
   - Доступность: TalkBack + масштаб шрифта 200% + все 3 локали (RU, UZ латиница, EN) + 3 темы (System/Dark/Light/AMOLED).
5. **Privacy Policy и Play Console Data Safety:**
   - Опубликовать политику конфиденциальности с указанием всех 4 публичных HTTPS-источников (`cbu.uz`, `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz`), фоновой синхронизации WorkManager и отсутствия сбора персональных данных/сумм.

---

## Матрица Go / No-Go

- **Для коммита v1.8.0 (Preview):** закрыть **Фазу 0** целиком + добавить тесты в `tests/rates.test.cjs` + пройти ручную проверку калькулятора на устройстве.
- **Для публичного релиза v2.0 (Google Play):** закрыть **Фазы 0, 1, 2, 3, 4** без исключений, с чистым `release` AAB, проверенным merged manifest и подтверждённым прогоном на устройстве и 16 КБ.
