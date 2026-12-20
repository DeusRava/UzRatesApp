<div align="center">

# UzRates

**Приватное Android-приложение для курсов ЦБ Узбекистана, сравнения коммерческих банков и расчёта обмена**

[English](README.md) · **Русский** · [Политика конфиденциальности](https://github.com/DeusRava/UzRatesApp/blob/main/docs/google-play/PRIVACY-POLICY.md) · [История изменений](CHANGELOG.md)

</div>

> **Статус Release Candidate:** `v2.0.0-rc.1` (`io.github.deusrava.uzrates`, `versionCode 16`) — предварительный релиз-кандидат для тестирования. Приложение **не** прошло публикацию/одобрение в Google Play, не подписано постоянным upload key, и часть ручной регрессии на устройстве ещё не завершена (подробнее см. в [README.md](README.md#verified-test-results) и [docs/HANDOFF.md](docs/HANDOFF.md)).

---

## Возможности

- **Курсы ЦБ Узбекистана:** все публикуемые валюты с точной нормализацией номинала (`Rate / Nominal`), дневными изменениями, поиском, избранным с пользовательским порядком и офлайн-кэшем.
- **История курсов:** интерактивные графики (`7D`, `30D`, `3M`, `6M`, `1Y`) по официальному архиву ЦБ с минимумом/максимумом/средним и локальным кэшем (`20` валют × `120` дат).
- **Курсы коммерческих банков:** прямые HTTPS-запросы к проверенным официальным JSON API (**Hamkorbank**, **SQB**, **Xalq Banki**) с разделением по каналам (`Наличные`, `Карта`, `Безналичные`), изоляцией отказов и контролем свежести (`>48 ч` и котировки без времени публикации исключаются из рейтинга «Лучшая»).
- **Калькулятор обмена:** покупка/продажа, прямой и обратный расчёт, ручные фиксированные и процентные комиссии, сверка чека, сравнение с курсом ЦБ и расчёт экономии.
- **Офлайн-конвертер:** расчёт через `UZS` без промежуточного округления, быстрые суммы и копирование результата.
- **Виджеты и оповещения:** виджеты Android `2×2` и `4×2`, правила оповещений по порогу и проценту, фоновая синхронизация через WorkManager только при активных виджетах или правилах.
- **Темы и языки:** `Системная`, `Тёмная`, `Светлая`, `AMOLED`; локализация на **русский**, **узбекский (латиница)** и **английский**.
- **Приватность:** без аккаунтов, рекламы, аналитики и собственного сервера — все суммы и настройки хранятся только на устройстве.

## Скриншоты (`v2.0.0-rc.1`, ADB)

| Курсы ЦБ | Детали и история | Банки | Конвертер | Настройки |
| :---: | :---: | :---: | :---: | :---: |
| ![Курсы ЦБ](docs/screenshots/01-rates.png) | ![Детали валюты](docs/screenshots/02-currency-details.png) | ![Курсы банков](docs/screenshots/03-banks.png) | ![Конвертер](docs/screenshots/04-converter.png) | ![Настройки](docs/screenshots/05-settings.png) |

## Установка (ARM64 Preview APK)

Начиная с `v2.0.0-rc.1` используется пакет `io.github.deusrava.uzrates` — он устанавливается отдельно рядом с прежним Preview-пакетом `com.temprn` без затрагивания его данных.

1. Скачайте `UzRates-2.0.0-arm64-v8a.apk` и `UzRates-2.0.0-arm64-v8a.apk.sha256` со страницы [пре-релиза v2.0.0-rc.1](https://github.com/DeusRava/UzRatesApp/releases/tag/v2.0.0-rc.1).
2. Проверьте контрольную сумму SHA-256:
   ```powershell
   Get-FileHash -Algorithm SHA256 UzRates-2.0.0-arm64-v8a.apk
   ```
3. Установите на устройство `arm64-v8a` (Android 7.0+):
   ```powershell
   adb install -r UzRates-2.0.0-arm64-v8a.apk
   ```

*Неподписанный multi-ABI Release AAB в GitHub Releases не загружается.*

## Сборка и проверки

Требования: Node `24.3+`, npm `11`, JDK `17`, Android SDK `37.0`, Build Tools `36.0.0`/`37.0.0`, NDK `28.2.13676358`, CMake `3.22.1`.

```powershell
npm.cmd ci --ignore-scripts --strict-peer-deps
npm.cmd run check
.\android\gradlew.bat -p android :app:testDebugUnitTest --max-workers=3
.\android\gradlew.bat -p android :app:assemblePreview '-PreactNativeArchitectures=arm64-v8a' --max-workers=3
```

Подтверждённые проверки `v2.0.0-rc.1`: `npm run check` (`41/41` Node-тестов, `tsc`, `eslint`), Kotlin JVM `7/7`, `npm audit` (`0` уязвимостей), `bundletool 1.18.3 validate` и `PAGE_ALIGNMENT_16K` (PASS), `verify-android.py` (52 библиотеки / 4 ABI), `zipalign -c -P 16 4` и ADB-проверка запуска на `arm64-v8a-device` (холодный старт `178–185 ms`, `0` крэшей). Ручной проход TalkBack, модалок при `200%`, реальных виджетов и Doze/авиарежима ещё требуется перед публикацией в Google Play.

## Источники данных и документация

Прямые HTTPS GET-запросы выполняются только к 4 официальным публичным источникам: `cbu.uz`, `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz`.

- [Полный README на английском](README.md)
- [Политика конфиденциальности (RU / UZ / EN)](https://github.com/DeusRava/UzRatesApp/blob/main/docs/google-play/PRIVACY-POLICY.md)
- [Архитектура](ARCHITECTURE.md) · [История изменений](CHANGELOG.md) · [План версий](ROADMAP.md) · [Готовность к Google Play](docs/GOOGLE-PLAY-READINESS.md) · [Отчёт регрессии](docs/testing/FINAL-REGRESSION.md)
