# UzRatesApp 2.0.0 RC · передача (Release Candidate)

## Рабочее дерево

- Проект `<repo-root>`.
- `v1.9.4` зафиксирован локальным коммитом `970970e` в ветке `dev/v1.9.4` (без тега и push).
- Release Candidate `v2.0.0` (`versionCode 16`) зафиксирован локальным коммитом в ветке `dev/v2.0.0` (без тега, без push и без генерации постоянных ключей).

## Завершено в v2.0.0 RC

- **Миграция `applicationId` и манифест** ([build.gradle](../android/app/build.gradle), [AndroidManifest.xml](../android/app/src/main/AndroidManifest.xml), [BackgroundSync.kt](../android/app/src/main/java/com/temprn/BackgroundSync.kt), [RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - `applicationId` переведён на `io.github.deusrava.uzrates` при сохранении `namespace "com.temprn"`. Приложение устанавливается отдельно рядом с `com.temprn` без затрагивания его данных.
  - Удалены неиспользуемые транзитивные `FOREGROUND_SERVICE` и `SystemForegroundService` через `tools:node="remove"`; проверен итоговый release-манифест (`package="io.github.deusrava.uzrates"`, `versionCode="16"`, `versionName="2.0.0"`, `authorities="io.github.deusrava.uzrates.androidx-startup"`, `allowBackup="false"`, `extractNativeLibs="false"`).
- **Конфигурация подписи** ([build.gradle](../android/app/build.gradle), [.gitignore](../.gitignore)):
  - Добавлена внешняя `signingConfigs.release` через `android/keystore.properties` (добавлен в `.gitignore`) или переменные окружения `UZRATES_STORE_FILE` / `UZRATES_STORE_PASSWORD` / `UZRATES_KEY_ALIAS` / `UZRATES_KEY_PASSWORD`. Без ключей `bundleRelease` собирает неподписанный AAB.
- **Документация Google Play** ([docs/google-play/](google-play/)):
  - [PRIVACY-POLICY.md](google-play/PRIVACY-POLICY.md) (RU, UZ латиница, EN)
  - [DATA-SAFETY.md](google-play/DATA-SAFETY.md) (по фактическим потокам данных и 4 HTTPS-источникам)
  - [STORE-LISTING.md](google-play/STORE-LISTING.md) (описания, release notes, чек-лист ассетов)
  - [RELEASE-CHECKLIST.md](google-play/RELEASE-CHECKLIST.md) (ручной чек-лист + генерация/бэкап/восстановление upload key)

## Артефакты и проверки

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `41/41` тестов Node — PASS.
- Kotlin JVM Unit Tests (`:app:testDebugUnitTest`): `7/7` PASS.
- **Multi-ABI Release AAB (неподписанный, готов к подписи upload key):**
  - Путь: `android\app\build\outputs\bundle\release\app-release.aab`
  - Размер: `42 199 084` байт (`40.24 MiB`)
  - SHA-256: `ECE50E5EC9E114016B7EA6AE15D24676EFAB0E19F582D0E91CEC5141879A075B`
  - `scripts/verify-android.py`: `{'arm64-v8a': 13, 'armeabi-v7a': 13, 'x86': 13, 'x86_64': 13}` (52 библиотеки, 16 КБ ELF для 64-bit, Hermes-бандл OK).
  - `bundletool 1.18.3` (официальный релиз Google, проверен `SHA-256: a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29`):
    - `bundletool validate`: **PASS** (`exit 0`).
    - `bundletool dump config`: `uncompressNativeLibraries.alignment = PAGE_ALIGNMENT_16K` (PASS).
    - `bundletool dump manifest`: `io.github.deusrava.uzrates`, `versionCode=16`, `versionName=2.0.0`, без `FOREGROUND_SERVICE` и `SystemForegroundService`.
    - `bundletool build-apks --connected-device` (временная debug-подпись) + `get-size total`: `7 424 011` байт (`7.08 MiB`); все 4 split APK (`base-master`, `base-arm64_v8a`, `base-ru`, `base-xxhdpi`) прошли `zipalign -c -P 16 4` (`0` ошибок).
    - `bundletool install-apks` на `android-test-device`: **PASS** (`com.temprn` не затронут), холодный запуск `io.github.deusrava.uzrates/com.temprn.MainActivity` — `185 ms` (`PID=22492`, `logcat -b crash -d` пуст).
- **ARM64 Preview APK (для проверки на устройстве, `io.github.deusrava.uzrates`):**
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-2.0.0-arm64-v8a.apk`
  - Размер: `18 667 913` байт (`17.80 MiB`)
  - SHA-256: `8653E2FE6069FB25323AC0D5A1C8E042C434B433F90AA6885D459D602AD3A2E9`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (PASS); `zipalign -c -P 16 4`: PASS; `apksigner verify`: PASS (`9866aed2...`).
- **Проверка на устройстве (`android-test-device`, `arm64-v8a-device`):**
  - Установлен рядом с `com.temprn` (оба пакета активны, `com.temprn` не удалялся).
  - Виджет-провайдеры зарегистрированы под новым пакетом: `io.github.deusrava.uzrates/com.temprn.CompactRateWidgetProvider` и `ExtendedRatesWidgetProvider`.
  - Холодный запуск (`178 ms`), cold/warm/invalid deep links и `WidgetConfigActivity` (`appWidgetId=999999`) — без крэшей (`logcat -b crash -d` пуст).

## Оставшиеся шаги до публикации в Google Play

1. Сгенерировать upload key по [RELEASE-CHECKLIST.md](google-play/RELEASE-CHECKLIST.md) (вне Git) и собрать подписанный `app-release.aab`.
2. Пройти ручной чек-лист на устройстве (TalkBack, модалки при 200%, реальные виджеты, Doze/офлайн).
3. Подготовить графические ассеты (`512×512`, `1024×500`, скриншоты), опубликовать URL политики конфиденциальности и загрузить подписанный AAB в Internal / Closed Testing Google Play Console.
