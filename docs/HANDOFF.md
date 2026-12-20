# UzRatesApp 1.6.0 · передача

## Рабочее дерево

- Проект `<repo-root>`.
- Локальный чекпоинт v1.5.0 сохранён коммитом `1bca7f8` в ветке `dev/v1.5.0` (без тега, без push и без отметки проверки на устройстве).
- Разработка v1.6.0 ведётся в ветке `dev/v1.6.0` (изменения в рабочем дереве, без коммита и push).

## Покрытие проверенных банковских провайдеров

| Банк | Статус | Источник / причина | Каналы | Единицы и время |
| --- | --- | --- | --- | --- |
| Hamkorbank | Включён | `https://api-dbo.hamkorbank.uz/webflow/v1/exchanges` (200 JSON) | Наличные (`2`), Карта (`7`) | Тийины (`/100`), `begin_date` / `created_at` |
| SQB | Включён | `https://sqb.uz/api/site-kurs-api/` (200 JSON) | Наличные (`offline`), Карта (`online`), Безнал (`juridic`) | `offline`/`juridic` `/100`, `online` UZS; время загрузки |
| Xalq Banki | Включён | `https://xb.uz/api/v1/external/client/default?_f=json&_l=ru` (200 JSON) | Наличные (`2`), Безнал (`5`), Карта (`7`) | UZS, `DATE_BEGIN` (устаревшие >48ч помечаются) |
| Kapitalbank | Исключён | `403` на сайте, нет открытого JSON API | — | — |
| Ipak Yuli | Исключён | Только HTML-сайт, `404` на API-путях | — | — |
| NBU | Исключён | Старый `/exchange-rates/json/` возвращает `404` | — | — |
| Asakabank / Ipoteka / Davr | Исключён | Блокировка WAF (`500 Web Page Blocked`), OAuth2 для Open Banking | — | — |
| Anorbank | Исключён | Таймаут / нет открытого JSON API | — | — |
| TBC Bank | Исключён | `415` / `404` на публичных API-путях | — | — |
| InfinBank | Исключён | `401 Unauthorized` на API, HTML-сайт | — | — |
| MKBank / Aloqabank / Agrobank / др. | Исключён | `403` / `404` / только HTML без открытого JSON API | — | — |

## Завершено в v1.6.0

- **Курсы банков** ([src/utils/banks.ts](../src/utils/banks.ts), [src/screens/BanksScreen.tsx](../src/screens/BanksScreen.tsx)): вкладка «Банки», строгое разделение каналов, выбор валюты, поиск, сортировка, подсветка лучших сопоставимых актуальных курсов покупки/продажи, независимые отказы провайдеров, ограниченный параллелизм (до 2) и офлайн-кэш `uzrates_banks_cache_v1`.
- **Иконка приложения**: векторные адаптивная (`ic_launcher_foreground.xml`), монохромная (`ic_launcher_monochrome.xml`), фон `#101216` (`ic_launcher_background.xml`), `mipmap-anydpi-v26/ic_launcher*.xml` и 10 legacy PNG (`mipmap-mdpi`..`xxxhdpi`). `AndroidManifest.xml` ссылается на `@mipmap/ic_launcher` и `@mipmap/ic_launcher_round`.
- **Уточнение истории**: локализованное пояснение на RU, UZ и EN для выборочных периодов (`30D`–`1Y`), что минимум, максимум и среднее рассчитаны по доступным опорным датам ЦБ.

## Проверки и APK

- `npm.cmd run check`: TypeScript, ESLint и `26/26` тестов Node (включая тесты парсинга, валидации, сравнения, устаревших курсов и кэша банков с имитацией сети) — пройдено.
- ARM64 Preview APK (версия `1.6.0`, `versionCode 7`, `com.temprn`):
  - Путь: `android\app\build\outputs\apk\arm64-preview\UzRates-1.6.0-arm64-v8a.apk`
  - Размер: `18 450 578` байт (`17.60 MiB`)
  - SHA-256: `1F91C92920046C5435AE87B7B42AD5FE1CD147F5716D11E8320DDFAEC34651BD`
  - `verify-android.py --arm64-only`: `{'arm64-v8a': 13}` (OK)
  - `zipalign -c -P 16 4`: OK (выравнивание 16 КБ)
  - `apksigner verify --print-certs`: OK (совместимый Preview-сертификат)
- Проверки на физическом устройстве / ADB не выполнялись.

## Следующие шаги

1. Установить `UzRates-1.6.0-arm64-v8a.apk` поверх существующей Preview-установки и проверить новую иконку запуска (включая тематическую монохромную), вкладку «Банки» (каналы, сортировка, поиск, офлайн) и пояснение выборки на графиках истории.
2. После подтверждения на устройстве зафиксировать коммит v1.6.0.
