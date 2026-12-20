# UzRatesApp 1.7.1 · передача

## Рабочее дерево

- Проект `<repo-root>`.
- Изменения v1.6.0 зафиксированы локальным коммитом `1001edb` в ветке `dev/v1.6.0` (без тега и push; полная регрессия отложена).
- Разработка v1.7.0 / хотфикс v1.7.1 находятся в рабочем дереве ветки `dev/v1.7.0` (без коммита и push).

## Исправление P0-крэша (v1.7.1)

- **Причина**: в R8-минифицированной сборке `preview` удалялся конструктор по умолчанию `androidx.work.impl.WorkDatabase_Impl.<init>()`, вызываемый рефлексией в `WorkManagerInitializer` (`androidx.startup.InitializationProvider`).
- **Исправление**: в `android/app/proguard-rules.pro` добавлены keep-правила для `androidx.work.impl.WorkDatabase_Impl`, `RoomDatabase`, `ListenableWorker` и `androidx.startup.Initializer`; добавлен регрессионный тест в `tests/rates.test.cjs`.

## Завершено в v1.7.0

- **Виджеты Android** ([RateWidgets.kt](../android/app/src/main/java/com/temprn/RateWidgets.kt), `widget_compact.xml`, `widget_extended.xml`, `widget_*_info.xml`):
  - Компактный `2×2` (1 настраиваемая валюта) и расширенный `4×2` (до 4 валют), независимые экземпляры через `WidgetConfigActivity`, поддержка `reconfigurable`, изменения размера и `onRestored`.
  - Официальные курсы ЦБ, номинал, изменение, дата действия, темы `System`/`Dark`/`Light` в графитово-мятной палитре, явная пометка устаревшего/офлайн кэша (>24 ч) и открытие деталей нужной валюты по тапу (`MainActivity` + `RatesScreen`).
- **Оповещения о курсах** ([alerts.ts](../src/utils/alerts.ts), [BackgroundSync.kt](../android/app/src/main/java/com/temprn/BackgroundSync.kt), [SettingsScreen.tsx](../src/screens/SettingsScreen.tsx)):
  - Правила `above`, `below` и `percentChange` с нормализацией по номиналу (`rate / nominal`), созданием/редактированием/отключением/удалением, защитой от дублей по `lastTriggeredDate`, перевзводом пороговых правил и сдвигом базового курса для `%`-правил.
  - Блокировка срабатываний на невалидных или устаревших данных (>24 ч с сохранения или >7 дней с даты ЦБ). Запрос `POST_NOTIFICATIONS` выполняется только при создании/включении правила. Уведомления локализованы на RU, UZ (латиница) и EN.
- **Фоновое обновление WorkManager**:
  - Подключена единственная необходимая зависимость `androidx.work:work-runtime-ktx:2.10.0`.
  - Интервалы `30 мин`, `1 ч`, `3 ч` (по умолчанию), `6 ч`, `24 ч` с ограничением `NetworkType.CONNECTED`, уникальной задачей `uzrates_cbu_sync` и автоматической отменой при отсутствии активных виджетов и правил. В настройках явно указано, что фоновое расписание Android приблизительно.

## Проверки и APK

- `npm.cmd run check`: TypeScript, ESLint и `29/29` тестов Node — пройдено.
- ARM64 Preview APK (версия `1.7.1`, `versionCode 9`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.7.1-arm64-v8a.apk`
  - Размер: `18 636 453` байт (`17.77 MiB`)
  - SHA-256: `F1D61F385353385FB67B492B951B086787523E77FEDC8E7D68CCC08687D9A2B6`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат)
- **Проверка на физическом устройстве (`android-test-device`)**:
  - `adb install -r` поверх v1.7.0 — `Success` (без удаления приложения и без очистки данных).
  - Холодный запуск `com.temprn/.MainActivity`: `Status: ok`, `TotalTime: 193 ms`, процесс активен (`PID=30363`), буфер `logcat -b crash` пуст (0 фатальных исключений).

## Следующие шаги

1. Проверить виджеты `2×2` и `4×2`, оповещения и фоновое обновление на физическом устройстве.
2. После подтверждения зафиксировать коммит v1.7.1.
