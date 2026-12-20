# UzRatesApp 1.9.1 · передача (Фаза 1 · синхронизация, WorkManager и оповещения)

## Рабочее дерево

- Проект `<repo-root>`.
- Чекпоинт v1.9.0 (Фаза 0) зафиксирован локальным коммитом `a30ec00` в ветке `dev/v1.9.0` (без тега и push).
- Разработка v1.9.1 ведётся в ветке `dev/v1.9.1` (изменения Фазы 1 в рабочем дереве, без тега и push).

## Завершено в v1.9.1 (Фаза 1 · P1-1–P1-4)

- **Синхронизация и явные правила владения (`P1-1`, `P1-2`)** ([NativeStore.kt](../android/app/src/main/java/com/temprn/NativeStore.kt), [DevicePackage.kt](../android/app/src/main/java/com/temprn/DevicePackage.kt), [alerts.ts](../src/utils/alerts.ts), [PreferencesContext.tsx](../src/PreferencesContext.tsx)):
  - Все read-modify-write операции над `SharedPreferences` сериализованы под `NativeStore.lock` с `.commit()`.
  - Установлены правила владения: JS владеет составом правил и пользовательской конфигурацией (`code`, `type`, `threshold`, `enabled`, `configUpdatedAt`), нативный `AlertEngine` — runtime-полями (`armed`, `lastTriggeredDate`, `lastTriggeredAt`, `baselineUnitRate`, `runtimeUpdatedAt`).
  - `UzRatesDevice.syncAlerts` выполняет `NativeStore.syncAlertsFromUser` (слияние вместо слепой перезаписи) и возвращает объединённый JSON; `PreferencesContext` дозаписывает слитое состояние в `AsyncStorage` на старте, при `AppState === 'active'` и после ответа натива.
  - Убран дублирующий стартовый вызов `syncSettings`; `BackgroundScheduler.syncSchedule` использует `ExistingPeriodicWorkPolicy.KEEP`, если интервал не изменился.
- **Разрешение на уведомления (`P1-3`)** ([BackgroundSync.kt](../android/app/src/main/java/com/temprn/BackgroundSync.kt)):
  - `AlertEngine.evaluateAndNotify` проверяет `hasNotificationPermission(context)` до мутации правил: при отсутствии `POST_NOTIFICATIONS` триггеры не списываются и `baselineUnitRate` не сдвигается (перевзведение при возврате курса за порог сохранено).
- **Монотонность снимков ЦБ и паритет Kotlin ↔ TypeScript (`P1-4`)** ([NativeStore.kt](../android/app/src/main/java/com/temprn/NativeStore.kt), [BackgroundSync.kt](../android/app/src/main/java/com/temprn/BackgroundSync.kt), [api.ts](../src/utils/api.ts), [RatesContext.tsx](../src/RatesContext.tsx)):
  - В `NativeStore` усилен строгий парсинг чисел (`MAX_SAFE_INTEGER`, без научной нотации) и добавлен `shouldAcceptSnapshot` / `saveSnapshotIfNewer`, отклоняющий устаревшие даты ЦБ, усечённые фиды (1 валюта поверх списка) и более старые `savedAt`.
  - `CbuSyncWorker` возвращает `Result.failure()` на `JSONException`/`IllegalArgumentException` и `Result.retry()` только на сетевые `IOException` / `5xx` / `408`.
  - `getNativeStatus` возвращает `ratesSnapshotJson`; `RatesContext` выбирает более свежий снимок через `selectNewerSnapshot` и синхронизирует `AsyncStorage`, не перезаписывая свежий фоновый снимок старым кэшем.
- **Общие фикстуры и нативные unit-тесты** ([alert-parity.json](../tests/fixtures/alert-parity.json), [NativeSyncAndAlertParityTest.kt](../android/app/src/test/java/com/temprn/NativeSyncAndAlertParityTest.kt), [rates.test.cjs](../tests/rates.test.cjs)):
  - Добавлены JVM Kotlin unit-тесты (`junit:4.13.2`, `org.json:20250107` из локального Gradle-кэша, только `testImplementation`), проверяющие `AlertEngine.evaluateRules`, `NativeStore.parseCbuFeed`, `shouldAcceptSnapshot` и `mergeAlertsForUserSync` на тех же фикстурах, что и Node TS-тесты.

## Проверки и APK

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `38/38` тестов Node (`tests/rates.test.cjs`) — пройдено.
- Kotlin JVM Unit Tests (`.\android\gradlew.bat -p android :app:testDebugUnitTest`): `5/5` passed (`0` failures, `0` skipped).
- `git diff --check`: чисто (0 замечаний).
- ARM64 Preview APK (версия `1.9.1`, `versionCode 12`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.9.1-arm64-v8a.apk`
  - Размер: `18 662 741` байт (`17.80 MiB`)
  - SHA-256: `79F65D2613EB3BAE78905B164536733DC18C13C72C973E5CC4F14012B1311F81`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат `9866aed2...`)
- **Проверка на физическом устройстве (`android-test-device`, `arm64-v8a-device`)**:
  - `adb install -r` поверх v1.9.0 — `Success` (данные и подпись сохранены, `versionName=1.9.1`, `versionCode=12`).
  - Холодный запуск `com.temprn/.MainActivity`: `Status: ok`, `LaunchState: COLD`, `TotalTime: 207 ms`, процесс активен (`PID=9333`), `logcat -b crash -d` пуст (0 фатальных исключений).

## Ограничения и оставшиеся риски

- Остальные пункты плана стабилизации (`P1-5` deep link на вкладку `Rates`, `P1-6` дедупликация банков и единый 8 с таймаут, `P1-7` гонка кэша истории, `P0-6` sanity-проверка банковских API, Фазы 2–4) не выполнялись по условиям задачи.
- Сквозной сценарий WorkManager в Doze/App Standby и отзыв/возврат `POST_NOTIFICATIONS` на реальном устройстве не прогонялись вручную (логика проверена JVM Kotlin unit-тестами).

## Следующие шаги

1. При необходимости выполнить ручную проверку оповещений (включая отказ в `POST_NOTIFICATIONS`) и офлайн-запуска после фоновой синхронизации на устройстве.
2. Зафиксировать локальный коммит `dev/v1.9.1` и перейти к оставшимся пунктам Фазы 1 (`P1-5`–`P1-7`) или Фазе 2.
