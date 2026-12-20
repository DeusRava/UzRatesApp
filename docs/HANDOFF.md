# UzRatesApp 1.9.2 · передача (завершение Фазы 1)

## Рабочее дерево

- Проект `<repo-root>`.
- `v1.9.1` зафиксирован локальным коммитом `15dacb7` в ветке `dev/v1.9.1` (без тега и push).
- Разработка `v1.9.2` ведётся в ветке `dev/v1.9.2` (изменения в рабочем дереве, без тега и push).

## Завершено в v1.9.2 (P1-5–P1-7 и верификация P0-6)

- **Навигация и deep link (`P1-5`)** ([App.tsx](../App.tsx), [RatesScreen.tsx](../src/screens/RatesScreen.tsx), [navigation.ts](../src/navigation.ts), [MainActivity.kt](../android/app/src/main/java/com/temprn/MainActivity.kt), [RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt)):
  - Обработка `consumePendingCurrency` перенесена в `App.tsx` на уровень `NavigationContainer` (`useNavigationContainerRef`), гарантируя переключение на вкладку `Rates` и открытие деталей нужной валюты при холодном старте, тёплом старте (`AppState === 'active'`) и `onNewIntent` в активном приложении (`DeviceEventEmitter`).
  - `MainActivity` нормализует и валидирует 3-буквенный код (`normalizeCurrencyCode`), отклоняя `UZS` и невалидные строки, и атомарно потребляет его (`@Synchronized`). `RatesScreen` дедуплицирует события по `openSeq` и игнорирует неизвестные коды.
  - Для `PendingIntent` виджетов добавлен уникальный `action` (`com.temprn.OPEN_WIDGET_<reqCode>_<code>`).
- **Надёжность банковских API (`P1-6`, `P0-6`)** ([banks.ts](../src/utils/banks.ts)):
  - Выполнена живая проверка официальных JSON API (`HTTP 200`): `Hamkorbank` (7 котировок, тийины `/100`, `sb_course`, `published`), `SQB` (18 котировок, `offline`/`juridic` `/100` + `unit`, `online` `/1`, `fetched`), `Xalq Banki` (12 котировок, сумы `/1`, `EQUIVAL` = курс ЦБ, `published`, подтверждён реальный спред `RUB cash 50/148`).
  - Добавлена `dedupeBankQuotes` по `(bankId, channel, currency)` с приоритетом `'published'` / более свежего `updatedAt` и отклонением конфликтующих дубликатов с одинаковой меткой времени.
  - В `fetchProvider` установлен единый 8-секундный `bounded` таймаут на `fetch` + `response.json()` + `parse`.
  - Отклоняются инвертированный спред (`buy > sell`), некорректный `unit` в SQB и аномалии масштаба (`< 0.1×` / `> 5×` к референсному курсу `sb_course` / `EQUIVAL`); будущие метки времени (`> +24 ч`) понижаются до `'fetched'`.
- **Кэш истории курсов (`P1-7`)** ([history.ts](../src/utils/history.ts), [HistoryChart.tsx](../src/components/HistoryChart.tsx)):
  - Добавлена сериализованная очередь записи `enqueueHistoryCacheUpdate` (перечитывает актуальный кэш перед слиянием и записью), устраняющая потерю обновлений при параллельных запросах валют и периодов.
  - Добавлена `pruneCoveredPeriods`, очищающая `coveredPeriods` для периодов, чьи старые точки были вытеснены лимитом в 120 записей.
  - `fetchSingleDate` использует единый 8 с таймаут и не ретраит `SyntaxError`; в `HistoryChart` сохранены и расширены пояснения о выборке (`period !== '7D' || points.length < 5`).

## Проверки и APK

- `npm.cmd run check`: TypeScript (`tsc --noEmit`), ESLint и `40/40` тестов Node (`tests/rates.test.cjs`) — пройдено.
- Kotlin JVM Unit Tests (`.\android\gradlew.bat -p android :app:testDebugUnitTest`): `6/6` passed (`0` failures, `0` skipped).
- `git diff --check`: чисто (0 замечаний).
- ARM64 Preview APK (версия `1.9.2`, `versionCode 13`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.9.2-arm64-v8a.apk`
  - Размер: `18 668 333` байт (`17.80 MiB`)
  - SHA-256: `97F2D3D07FBFAF36615962679D1D851007CC71CE9841E4FDC15DD9E8FACAC903`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат `9866aed2...`)
- **Проверка на физическом устройстве (`android-test-device`, `arm64-v8a-device`)**:
  - `adb install -r` поверх `v1.9.1` — `Success` (`versionName=1.9.2`, `versionCode=13`, данные сохранены).
  - Холодный запуск, cold deep link (`EUR`, `TotalTime: 168 ms`), warm deep link (`USD`, `WaitTime: 9 ms`, доставка в текущий экземпляр) и невалидный код (`UZS`) — без крэшей (`logcat -b crash -d` пуст).

## Ограничения и оставшиеся риски

- Фазы 2–4 (`P2-1`–`P2-5`, `P3`, Release Gate) не выполнялись по условиям задачи.
- Внешние банковские API не имеют формального SLA (при отказе срабатывают изоляция провайдера и офлайн-кэш).
- Визуальная проверка переключения вкладки по нажатию на реальный виджет на рабочем столе рекомендуется вручную.

## Следующие шаги

1. При необходимости вручную проверить переход по тапу с реального виджета при открытой вкладке «Банки».
2. Зафиксировать локальный коммит `dev/v1.9.2` и переходить к Фазе 2 (`P2-1`–`P2-5`).
