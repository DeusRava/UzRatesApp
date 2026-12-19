# UzRates 1.1.0 · Android

Бесплатные справочные курсы [ЦБ Узбекистана](https://cbu.uz/ru/arkhiv-kursov-valyut/veb-masteram/), поиск по названию или коду и конвертер через UZS. Курс банка при обмене может отличаться.

При первом запуске нужен интернет. Затем приложение открывает последний сохранённый набор и запрашивает новый. Для ручного обновления потяните список вниз или откройте «О приложении». Перед расчётом проверьте дату ЦБ. Разделитель суммы — точка или запятая.

Нет регистрации, рекламы, аналитики и собственного сервера. Суммы обрабатываются на устройстве. ЦБ получает обычные сетевые метаданные HTTPS-запроса, включая IP. Флаги берутся из системного шрифта.

## Локальная сборка

Node 24+ с поддержкой встроенного запуска TypeScript, npm 11, JDK 17, ANDROID_HOME, Android SDK Platform 34, Build Tools 34.0.0 и 33.0.1. Первая сборка скачивает Gradle и Maven-артефакты.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run check
.\android\gradlew.bat -p android :app:assemblePreview :app:assembleRelease :app:bundleRelease :app:lintRelease --max-workers=3
```

В Linux замените npm.cmd на npm и вызовите bash android/gradlew. Для разработки используйте npm start и npm run android.

- Автономная тестовая сборка с локальной debug-подписью — `android/app/build/outputs/apk/preview/app-preview.apk`.
- Неподписанные артефакты — `android/app/build/outputs/apk/release/` и `android/app/build/outputs/bundle/release/`.

Для установки preview на тестовое устройство с ADB выполните `adb install -r android/app/build/outputs/apk/preview/app-preview.apk`. При конфликте подписей сохраните данные и используйте отдельный профиль или устройство. Не публикуйте preview.

[Архитектура](ARCHITECTURE.md) · [Аудит](docs/AUDIT.md) · [Проверки](docs/TEST-REPORT.md) · [Источники](docs/BANK-API-RESEARCH.md) · [План](ROADMAP.md) · [Изменения](CHANGELOG.md)
