# UzRatesApp 1.9.3 · передача (Фаза 2 · доступность, локализация, 200% шрифт и виджеты)

## Рабочее дерево

- Проект `<repo-root>`.
- `v1.9.2` зафиксирован локальным коммитом `8d1279b` в ветке `dev/v1.9.2` (без тега и push).
- Разработка `v1.9.3` ведётся в ветке `dev/v1.9.3` (изменения в рабочем дереве, без тега и push).

## Завершено в v1.9.3 (Фаза 2 · P2-1–P2-5)

- **P2-1 — `WidgetConfigActivity` edge-to-edge и тема** ([RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - Применены `WindowCompat.setDecorFitsSystemWindows(window, false)` и `ViewCompat.setOnApplyWindowInsetsListener` с `systemBars() or displayCutout()` для `targetSdk 36`.
  - Палитра и контраст иконок статус-бара/навигации адаптированы к системной светлой/тёмной теме; для элементов управления задана высота не менее `48dp`.
- **P2-2 — Доступность (TalkBack)** ([ExchangeCalculatorSheet.tsx](../src/components/ExchangeCalculatorSheet.tsx), [SettingsScreen.tsx](../src/screens/SettingsScreen.tsx), [BanksScreen.tsx](../src/screens/BanksScreen.tsx)):
  - Добавлены `accessibilityLabel` ко всем 3 `TextInput` калькулятора, к полю порога и поиску валют в редакторе оповещений, контекстные `accessibilityLabel` к кнопкам калькулятора на карточках банков и строкам правил, а также `accessibilityRole="switch"` + `accessibilityState={{checked: rule.enabled}}` для переключателей правил.
- **P2-3 — Локализация RU/UZ/EN и виджеты** ([i18n.ts](../src/utils/i18n.ts), [RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - Исправлены узбекские подписи состояния переключателя оповещений (`Yoqilgan` / `O'chirilgan`), подтверждён паритет всех `206` ключей RU/UZ/EN.
  - В виджетах локализован префикс `ЦБ` / `MB` / `CBU` (`WidgetRenderer.cbuLabel`).
- **P2-4 — Масштаб 200% и полный список валют в оповещениях** ([ExchangeCalculatorSheet.tsx](../src/components/ExchangeCalculatorSheet.tsx), [SettingsScreen.tsx](../src/screens/SettingsScreen.tsx), [widget_extended.xml](../android/app/src/main/res/layout/widget_extended.xml)):
  - Удалено ограничение `.slice(0, 18)` в `AlertEditorSheet`, добавлен поиск по коду и локализованному названию по всем валютам ЦБ.
  - В калькуляторе и редакторе оповещений добавлены перенос `flexWrap: 'wrap'` и вертикальный стекинг полей/строк/кнопок при `width < 360 || fontScale > 1.25`.
  - В `widget_extended.xml` для `row0_diff`–`row3_diff` заданы `wrap_content`, `minWidth="48dp"` и `ellipsize="end"`.
- **P2-5 — Оптимизация обновления виджетов** ([RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - `WidgetRenderer.updateAllWidgets` читает снимок ЦБ и язык один раз на весь цикл обновления виджетов.

## Проверки и APK

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `41/41` тестов Node (`tests/rates.test.cjs`) — пройдено.
- Kotlin JVM Unit Tests (`.\android\gradlew.bat -p android :app:testDebugUnitTest`): `7/7` passed (`0` failures, `0` skipped).
- `git diff --check`: чисто (0 замечаний).
- ARM64 Preview APK (версия `1.9.3`, `versionCode 14`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.9.3-arm64-v8a.apk`
  - Размер: `18 670 029` байт (`17.81 MiB`)
  - SHA-256: `3B2F6EFE5A30911777EEC58E2AE09556862D97D80BB8A4C7E8DDE387286A61E7`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат `9866aed2...`)
- **Проверка на физическом устройстве (`android-test-device`, `arm64-v8a-device`)**:
  - Исходный масштаб шрифта устройства сохранён: `font_scale=0.9`.
  - `adb install -r` поверх `v1.9.2` — `Success` (`versionName=1.9.3`, `versionCode=14`, данные сохранены).
  - Холодный запуск при `0.9` (`178 ms`, `PID=17392`), холодный запуск при `font_scale=2.0` (`198 ms`, `PID=17641`) и проверка отклонения `WidgetConfigActivity` (`appWidgetId=999999`) при `2.0` — 0 крэшей (`logcat -b crash -d` пуст).
  - Исходный масштаб шрифта устройства восстановлен и подтверждён: `font_scale=0.9`.

## Ограничения и оставшиеся проверки

- Фазы 3 и 4 плана стабилизации (`P3` сопровождаемость/документация и Release Gate Google Play) не выполнялись по условиям задачи.
- Интерактивный визуальный осмотр открытых модалок (клавиатура + 200% шрифт), TalkBack и добавление реального виджета с рабочего стола рекомендуются вручную на устройстве.

## Следующие шаги

1. При необходимости выполнить короткий ручной осмотр калькулятора, редактора оповещений и добавления виджета на устройстве.
2. Зафиксировать локальный коммит `dev/v1.9.3` и переходить к Фазе 3 (`P3`) и затем к Фазе 4 (Release Gate).
