# Итоговый отчёт предрелизной регрессии UzRatesApp v1.9.4

- **Дата:** 2026-12-20
- **Ветка / версия:** `dev/v1.9.4`, `versionName = 1.9.4`, `versionCode = 15`, `applicationId = com.temprn`
- **Артефакт:** `android/app/build/outputs/apk/arm64-preview/UzRates-1.9.4-arm64-v8a.apk` (`18 668 021` байт / `17.80 MiB`, SHA-256 `C2D8225F2DA70133B957315E2EB7D9028C594BA96F1390184AC8047868285C41`)
- **Устройство:** `android-test-device` (`arm64-v8a-device`, `arm64-v8a-target`, `arm64-v8a`)
- **Вердикт готовности к Google Play:** **NO-GO (Release Gate Фазы 4)** — все подтверждённые программные дефекты `P0-1`–`P0-5`, `P1-1`–`P1-7`, `P2-1`–`P2-5`, `P3-1`–`P3-3` устранены и покрыты автотестами, но остаются организационно-релизные блокеры (см. раздел 8).

Обозначения: **PASS** — подтверждено выполнением автотестов/сборки/ADB; **FAIL** — выявлен дефект; **BLOCKED** — заблокировано внешним условием/согласованием; **NOT TESTED** — не проверялось интерактивно на физическом устройстве.

---

## 1. Функциональная регрессия

| Сценарий | Статус | Доказательства |
| --- | --- | --- |
| Курсы ЦБ, поиск, избранное и пользовательский порядок | **PASS** | `npm run check`: `41/41` (`tests/rates.test.cjs` — поиск по полному снимку, `IDR` disambiguation, `favorites` pin/reorder/sanitize) |
| Точность конвертера, нормализация номинала, границы ввода | **PASS** | `tests/rates.test.cjs`: номинал в обе стороны, кросс-курс, малые значения, 15 значащих цифр, swap без округления отображения |
| Графики истории, статистика выборки, вытеснение кэша | **PASS** | `tests/rates.test.cjs`: валидация, обрезка 20×120, очередь записи `P1-7`, очистка `coveredPeriods`, пояснение `sampledDisclosure` |
| Курсы банков, свежесть, сортировка и изоляция отказов | **PASS** | Живая проверка `HTTP 200` (`Hamkorbank`, `SQB`, `Xalq Banki`, `CBU`) + `tests/rates.test.cjs` (`P0-2`, `P1-6`, `P0-6`, дедупликация, единый 8 с таймаут) |
| Калькулятор обмена: 4 режима, комиссии, округление, бюджет | **PASS** | `tests/rates.test.cjs` (`P0-1`, `P0-4`): сверка чека, `netUzs <= budget` в обратной покупке, `netUzs >= target` в обратной продаже, 4 знака для малых курсов, нет `−0%` |
| Локализация RU, UZ (латиница), EN | **PASS** | `tests/rates.test.cjs` (`P2`): полный паритет `203` ключей RU/UZ/EN, исправлены `Yoqilgan`/`O'chirilgan`, 4 формулировки экономии, `ЦБ`/`MB`/`CBU` в виджетах (`NativeSyncAndAlertParityTest`) |
| Темы System, Light, Dark, AMOLED | **PASS (логика) / NOT TESTED (визуально)** | Логика сохранения и переключения проверена в `tests/rates.test.cjs`; визуальный осмотр всех 4 тем на экране устройства не проводился |
| Сохранность данных при обновлении поверх (`adb install -r`) | **PASS** | `adb install -r` поверх `v1.9.3` (и ранее `v1.8.0 → v1.9.0 → v1.9.1 → v1.9.2 → v1.9.3 → v1.9.4`) без удаления данных — `Success`, `versionName=1.9.4`, `versionCode=15` |
| Офлайн-запуск, кэш и восстановление сети | **PASS (unit/mock) / NOT TESTED (авиарежим на устройстве)** | Проверено в `tests/rates.test.cjs` (legacy + новый кэш, офлайн-банки >48 ч, `selectNewerSnapshot`); ручной тест авиарежима на телефоне не выполнялся |

---

## 2. Нативная и фоновая надёжность

| Сценарий | Статус | Доказательства |
| --- | --- | --- |
| Валидация `WidgetConfigActivity`, рендеринг, deep links | **PASS (unit + ADB) / NOT TESTED (ручной виджет)** | Kotlin JVM `7/7` (`deepLinkPendingCurrencyValidatesConsumesOnceAndSupportsRepeats`, `widgetCbuLabelIsLocalizedAcrossRuUzEn`), ADB `WidgetConfigActivity` (`appWidgetId=999999`) отклонён без крэша, ADB deep link (cold `EUR`, warm `USD`, invalid `UZS`) в `v1.9.2` без крэшей; добавление реального виджета с рабочего стола не выполнялось |
| WorkManager: планирование (`KEEP`/`UPDATE`) и отмена | **PASS (код/сборка) / NOT TESTED (Doze/reboot)** | `BackgroundScheduler.syncSchedule` проверен статически и скомпилирован под R8; реальный цикл Doze / перезагрузка устройства не проводились |
| Отказ в `POST_NOTIFICATIONS` и последующее одобрение | **PASS (unit) / NOT TESTED (Android 13+ UI)** | Проверено в Kotlin и TS по общей фикстуре `tests/fixtures/alert-parity.json` (`permission_denied_does_not_consume_trigger_or_shift_baseline`) |
| Перевзведение, дедупликация и сохранение `baselineUnitRate` | **PASS** | Общая фикстура `tests/fixtures/alert-parity.json` в Kotlin (`:app:testDebugUnitTest`: `7/7`) и TS (`41/41`) |
| Конкурентные обновления `NativeStore` ↔ RN (`syncAlerts`, `syncRatesSnapshot`, `CbuSyncWorker`) | **PASS** | `NativeStore.lock` + `.commit()` + `mergeAlertsForUserSync` / `mergeAlertRules` + `shouldAcceptSnapshot` покрыты Kotlin и TS unit-тестами |
| Отклонение невалидных, усечённых и устаревших снимков ЦБ | **PASS** | `NativeSyncAndAlertParityTest`: `parseCbuFeedRejectsInvalidAndAcceptsValidNominalRates`, `snapshotMonotonicityRejectsOlderAndTruncatedFeeds` + `tests/rates.test.cjs` |

---

## 3. Безопасность и приватность

| Проверка | Статус | Доказательства |
| --- | --- | --- |
| Аудит npm-зависимостей (`npm audit --omit=dev` и `--audit-level=high`) | **PASS** | `found 0 vulnerabilities` (код возврата 0 для prod и всех зависимостей) |
| Аудит Gradle prod-зависимостей | **PASS** | Только `react-android`, `hermes-android`, `androidx.work:work-runtime-ktx:2.10.0`; без рекламных, аналитических и сторонних сетевых SDK |
| Экспортированные компоненты и валидация Intent | **PASS** | Merged preview `AndroidManifest.xml`: `MainActivity` (валидация `EXTRA_OPEN_CURRENCY`), `WidgetConfigActivity` (валидация пакета и класса провайдера `P0-5`), 2 `AppWidgetProvider`, системные `SystemJobService` (`BIND_JOB_SERVICE`), `DiagnosticsReceiver`/`ProfileInstallReceiver` (`DUMP`); `allowBackup="false"` |
| Только HTTPS, валидация ввода, отсутствие секретов | **PASS** | `git grep` подтвердил только 4 публичных HTTPS-хоста (`cbu.uz`, `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz`), 0 совпадений секретов/ключей, 0 `console.log` |
| R8-конфигурация | **PASS** | Keep-правила для `WorkDatabase_Impl`, `RoomDatabase`, `ListenableWorker`, `Initializer` подтверждены тестом и R8-сборкой `assemblePreview` |
| Оценка необходимости `FOREGROUND_SERVICE` | **PASS (оценка завершена) / BLOCKED (удаление в Фазе 4)** | Разрешение приходит транзитивно из `work-runtime-ktx:2.10.0` (`SystemForegroundService`); `CbuSyncWorker` **не** вызывает `setForeground()`. Рекомендуется удалить через `tools:node="remove"` перед релизом AAB в Google Play |

---

## 4. Производительность (`android-test-device`, `v1.9.4`)

| Метрика | Результат | Статус |
| --- | --- | --- |
| Холодный запуск (серия замеров `am start -W`) | Замеры: `144, 156, 161, 171 ms` (при `0.9`) и `170 ms` (при `2.0`); **медиана = 158.5 ms** (по 4 нормальным; `161 ms` по всем 5), **p95 = 171 ms** | **PASS** |
| Рендеринг кадров (`dumpsys gfxinfo com.temprn`) | `119` кадров, `Janky frames: 2 (1.68%)`; CPU `p50=7ms`, `p90=9ms`, `p95=17ms`, `p99=44ms`; GPU `p50=2ms`, `p95=8ms`, `p99=8ms` | **PASS** |
| Память (`dumpsys meminfo com.temprn`) | `TOTAL PSS = 115 510 KB` (~`112.8 MiB`), `SWAP PSS = 554 KB` | **PASS** |
| Ошибки Fabric surface-stop / JS / AndroidRuntime | `logcat -d -s ReactNativeJS:E ReactNative:E FabricUIManager:E SurfaceMountingManager:E AndroidRuntime:E`: **`0` ошибок**; `logcat -b crash -d`: пуст | **PASS** |
| Размер ARM64 Preview APK | `18 668 021` байт (`17.80 MiB` < `20 MiB`) | **PASS** |

---

## 5. Доступность

| Проверка | Статус | Доказательства |
| --- | --- | --- |
| `accessibilityLabel`, `accessibilityRole="switch"`, `minHeight=48dp`, edge-to-edge | **PASS (код + unit)** | Проверено в `ExchangeCalculatorSheet.tsx`, `SettingsScreen.tsx`, `BanksScreen.tsx`, `RateWidgets.kt` и `tests/rates.test.cjs` |
| Запуск на устройстве при `font_scale=2.0` (200%) | **PASS (smoke) / NOT TESTED (интерактивные модалки + клавиатура)** | Холодный запуск при `2.0`: `Status: ok`, `170 ms`, `PID=20020`, `0` крэшей; исходный масштаб устройства `0.9` восстановлен и подтверждён |
| Проход с TalkBack на устройстве | **NOT TESTED** | Требуется ручной проход по экранам и модалкам с включённым TalkBack |

---

## 6. Сопровождаемость (Фаза 3 · `P3-1`–`P3-3`)

| Пункт | Статус | Доказательства |
| --- | --- | --- |
| Устранение дубликатов и мёртвого кода (`P3-1`) | **PASS** | Вынесена общая `bounded` в `src/utils/api.ts` (переиспользуется в `banks.ts` и `history.ts`), удалены неиспользуемые `banks.fetchedTimeNote` (`i18n.ts`) и `KEY_THEME` (`NativeStore.kt`) |
| Покрытие JS/TS и Kotlin тестами (`P3-2`) | **PASS** | `41/41` JS/TS тестов + `7/7` Kotlin JVM тестов + общая фикстура паритета `tests/fixtures/alert-parity.json` |
| Актуальность документации (`P3-3`) | **PASS** | Обновлены `ARCHITECTURE.md`, `docs/GOOGLE-PLAY-READINESS.md`, `PRE-RELEASE-AUDIT.md`, `STABILIZATION-PLAN.md`, `CHANGELOG.md`, `ROADMAP.md`, `HANDOFF.md` |

---

## 7. Сборка и верификация артефакта v1.9.4

- `npm.cmd run check` (`tsc --noEmit`, `eslint`, `node tests/rates.test.cjs`): **PASS (`41/41`)**
- `.\android\gradlew.bat -p android :app:testDebugUnitTest`: **PASS (`7/7`)**
- `.\android\gradlew.bat -p android :app:assemblePreview '-PreactNativeArchitectures=arm64-v8a'`: **PASS**
- `scripts/verify-android.py --arm64-only`: **PASS (`{'arm64-v8a': 13}`)**
- `zipalign -c -P 16 4`: **PASS (`exit 0`)**
- `apksigner verify --print-certs`: **PASS (`exit 0`, Preview debug cert `9866aed2...`)**
- `git diff --check`: **PASS**

---

## 8. Вердикт готовности к релизу и оставшиеся блокеры (Фаза 4 — Release Gate)

**Вердикт для Google Play: NO-GO** (готов к внутреннему Preview-тестированию; для публикации в Play требуется закрыть Фазу 4):

1. **Идентификатор пакета (`applicationId`):** требуется решение владельца (`com.temprn` vs `io.github.deusrava.uzrates`).
2. **Production-подпись и Play App Signing:** требуется отдельный upload key вне Git и сборка подписанного multi-ABI `release` AAB (`bundleRelease` + `bundletool validate` + проверка 16 КБ для всех ABI).
3. **Разрешение `FOREGROUND_SERVICE`:** удалить транзитивное разрешение WorkManager через `tools:node="remove"` и проверить на устройстве перед публикацией.
4. **Ручное устройство-тестирование (NOT TESTED выше):** интерактивный осмотр калькулятора и редактора оповещений при 200% шрифте + клавиатуре, TalkBack, добавление реальных виджетов `2×2`/`4×2`, отказ/возврат `POST_NOTIFICATIONS` и Doze/офлайн-сценарий.
5. **Privacy Policy и Data Safety:** опубликовать политику конфиденциальности с указанием 4 публичных HTTPS-источников (`cbu.uz`, `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz`).
