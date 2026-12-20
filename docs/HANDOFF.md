# UzRatesApp 1.9.0 · передача (Фаза 0 стабилизации)

## Рабочее дерево

- Проект `<repo-root>`.
- Чекпоинт v1.8.0 и документов предрелизного аудита зафиксирован локальным коммитом `0ec0f34` в ветке `dev/v1.8.0` (без тега и push).
- Разработка v1.9.0 ведётся в ветке `dev/v1.9.0` (изменения Фазы 0 в рабочем дереве, без тега и push).

## Завершено в v1.9.0 (Фаза 0 · P0-1–P0-5)

- **P0-1 — Сравнение банков и формулировки выгоды** ([src/utils/exchangeCalculator.ts](../src/utils/exchangeCalculator.ts), [src/components/ExchangeCalculatorSheet.tsx](../src/components/ExchangeCalculatorSheet.tsx), [src/utils/i18n.ts](../src/utils/i18n.ts)):
  - `compareBankSavings` возвращает `null` для устаревших и неподтверждённых (`SQB`) котировок и корректно обрабатывает равенство курсов (`isSelectedBest: true`, `savings: 0`).
  - Разведены 4 финансово точные формулировки (`savingsBuyDirect`, `savingsBuyReverse`, `savingsSellDirect`, `savingsSellReverse`) во всех трёх локалях (RU, UZ латиница, EN).
- **P0-2 — Актуальность банковских курсов офлайн и после возврата из фона** ([src/screens/BanksScreen.tsx](../src/screens/BanksScreen.tsx), [src/utils/banks.ts](../src/utils/banks.ts)):
  - `nowMs` хранится в state на основе `Date.now()` и обновляется после восстановления кэша, после `load` (успех и офлайн-ошибка) и при `AppState === 'active'`.
  - `isQuoteComparableFresh` требует `updatedAt > 0`; `sanitizeBankSnapshot` понижает `timestampSource` до `'fetched'` при `updatedAt <= 0`.
- **P0-3 — Безопасная обработка повреждённого нативного JSON оповещений** ([src/utils/alerts.ts](../src/utils/alerts.ts), [src/PreferencesContext.tsx](../src/PreferencesContext.tsx)):
  - Добавлена `parseNativeAlertsJson`, возвращающая `null` при невалидном JSON без выброса исключений.
  - Стартовый `Promise.all` защищён `.catch(() => { if (active) setReady(true); })`; при повреждённом нативном JSON `syncAlerts` на старте не вызывается, чтобы не уничтожать потенциально восстанавливаемые данные в `SharedPreferences`.
- **P0-4 — Денежное округление, соблюдение бюджета, сверка чека и устранение `−0%`** ([src/utils/exchangeCalculator.ts](../src/utils/exchangeCalculator.ts), [src/utils/i18n.ts](../src/utils/i18n.ts)):
  - Компоненты чека (`grossUzs`, `percentFeeUzs`, `fixedFeeUzs`, `totalFeeUzs`, `netUzs`) согласованы во всех 4 режимах.
  - В обратной покупке применяется округление вниз (`floorForeign` + проверка `netUzs <= budgetUzs`); в обратной продаже — вверх (`ceilForeign` + проверка `netUzs >= targetNetUzs`).
  - Для малых курсов (`effectiveRate < 10`) сохраняются 4 знака; нормализуется `-0`, а `formatPercent` возвращает `'0%'` без знака при округлённом нуле.
- **P0-5 — Проверка принадлежности `appWidgetId` в `WidgetConfigActivity`** ([RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - Проверяются `provider?.packageName == packageName` и принадлежность `CompactRateWidgetProvider` / `ExtendedRatesWidgetProvider`; чужие и фиктивные ID немедленно отклоняются с `RESULT_CANCELED`.

## Проверки и APK

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `35/35` тестов Node (`tests/rates.test.cjs`) — пройдено.
- `git diff --check`: чисто (0 ошибок).
- Скан секретов и `console.log`: 0 совпадений.
- ARM64 Preview APK (версия `1.9.0`, `versionCode 11`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.9.0-arm64-v8a.apk`
  - Размер: `18 659 153` байт (`17.79 MiB`)
  - SHA-256: `70FEDACC57224DE290E76B95214A8DB52CB211DCB4DFAD6469592AD1F6957511`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат `9866aed2...`)
- **Проверка на физическом устройстве (`android-test-device`, `arm64-v8a-device`)**:
  - `adb install -r` поверх v1.8.0 — `Success` (данные и подпись сохранены, `versionName=1.9.0`, `versionCode=11`).
  - Холодный запуск `com.temprn/.MainActivity`: `Status: ok`, `LaunchState: COLD`, `TotalTime: 171 ms`, процесс активен (`PID=7634`), `logcat -b crash -d` пуст (0 фатальных исключений).
  - Живой тест P0-5: `adb shell am start -W -n com.temprn/.WidgetConfigActivity --ei appWidgetId 999999` — мгновенное завершение (`LaunchState: UNKNOWN (0)`), `WidgetConfigActivity` не остаётся на экране, 0 крэшей.

## Ограничения и оставшиеся проверки

- Ручная проверка UI калькулятора (все 4 режима и 3 языка), офлайн-банков (>48 ч) и добавления реальных виджетов на устройстве не выполнялась (выполнен только холодный smoke-запуск и ADB-тест отклонения `appWidgetId`).
- Фазы 1–4 плана стабилизации (`docs/audit/STABILIZATION-PLAN.md`, включая P1-1–P1-7, P2, P3 и Release Gate) не выполнялись по условиям задачи.

## Следующие шаги

1. Проверить вручную калькулятор обмена и офлайн-свежесть банков на устройстве.
2. По согласованию зафиксировать локальный коммит `dev/v1.9.0` и перейти к Фазе 1 (`P1-1`–`P1-7`).
