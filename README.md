# UzRates 1.3.0 · Android Preview

Бесплатные справочные курсы [ЦБ Узбекистана](https://cbu.uz/ru/arkhiv-kursov-valyut/veb-masteram/), поиск по названию или коду и конвертер через UZS. Курс банка при обмене может отличаться.

При первом запуске нужен интернет. Затем приложение открывает последний сохранённый набор и запрашивает новый. Для ручного обновления потяните список вниз или откройте «Настройки». Дата действия курса ЦБ, время последнего успешного получения и время сохранения на устройстве показаны отдельно. Разделитель суммы — точка или запятая.

Нет регистрации, рекламы, аналитики и собственного сервера. Суммы обрабатываются на устройстве. ЦБ получает обычные сетевые метаданные HTTPS-запроса, включая IP. Флаги входят в приложение и доступны офлайн. Если для валюты нет изображения, остаются ISO-код и название.

Доступны системная, тёмная, светлая и AMOLED-темы. Выбор сохраняется на устройстве. В деталях курса есть переход в конвертер с опубликованным номиналом. В конвертере можно поменять валюты местами, выбрать быструю сумму или скопировать результат.

## Локальная сборка

Node 24.3+ (ветка 24 LTS), npm 11, JDK 17, ANDROID_HOME, Android SDK 37.0, Build Tools 36.0.0 и 37.0.0, NDK 28.2.13676358 и CMake 3.22.1. Приложение нацелено на API 36 и требует Android 7.0 или новее. Первая сборка скачивает Gradle и Maven-артефакты.

```powershell
npm.cmd ci --ignore-scripts --strict-peer-deps
npm.cmd run check
.\android\gradlew.bat -p android :app:assemblePreview :app:assembleRelease :app:bundleRelease :app:lintRelease --max-workers=3
```

В Linux замените npm.cmd на npm и вызовите bash android/gradlew. Для разработки используйте npm start и npm run android.

- Автономная тестовая сборка с локальной debug-подписью — `android/app/build/outputs/apk/preview/app-preview.apk`.
- Неподписанные артефакты — `android/app/build/outputs/apk/release/` и `android/app/build/outputs/bundle/release/`.

Для установки preview на тестовое устройство с ADB выполните `adb install -r android/app/build/outputs/apk/preview/app-preview.apk`. При конфликте подписей сохраните данные и используйте отдельный профиль или устройство. Не публикуйте preview.

[Архитектура](ARCHITECTURE.md) · [Аудит](docs/AUDIT.md) · [Проверки](docs/TEST-REPORT.md) · [Источники](docs/BANK-API-RESEARCH.md) · [План](ROADMAP.md) · [Изменения](CHANGELOG.md)

См. [матрицу совместимости](docs/COMPATIBILITY-MATRIX.md), [миграцию и откат](docs/MIGRATION-V1.2.md), [готовность к Google Play](docs/GOOGLE-PLAY-READINESS.md).

## Preview только для ARM64

Для устройств с ABI arm64-v8a можно собрать APK с тем же пакетом и тестовой подписью, но без библиотек остальных архитектур. Перед сборкой сохраните универсальный preview, потому что обе команды используют один путь вывода.

```powershell
.\android\gradlew.bat -p android :app:assemblePreview :app:lintPreview '-PreactNativeArchitectures=arm64-v8a' --max-workers=3
$apk = 'android/app/build/outputs/apk/preview/app-preview.apk'
python scripts/verify-android.py --arm64-only $apk
& "$env:ANDROID_HOME/build-tools/37.0.0/zipalign.exe" -c -P 16 4 $apk
& "$env:ANDROID_HOME/build-tools/37.0.0/apksigner.bat" verify $apk
```

Для универсального preview запустите assemblePreview без переопределения reactNativeArchitectures. Release AAB по умолчанию сохраняет все ABI и поддерживает разделение по устройствам.

Проверенная копия ARM64 Preview v1.3.0 сохранена как `android/app/build/outputs/apk/arm64-preview/UzRates-1.3.0-arm64-v8a.apk`. Сведения о подписи, SHA-256 и шаги проверки на телефоне приведены в [отчёте](docs/TEST-REPORT.md).
