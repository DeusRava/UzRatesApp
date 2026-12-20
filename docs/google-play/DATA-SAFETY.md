# Google Play Data Safety — черновик декларации (UzRates v2.0.0)

Составлен строго на основе аудита исходного кода (`src/`, `android/app/src/`), `package.json`, `android/app/build.gradle` и итогового `AndroidManifest.xml`.

## 1. Аудит фактических потоков данных

| Источник / Компонент | Что отправляется | Назначение | Хранение на сервере разработчика |
| --- | --- | --- | --- |
| `https://cbu.uz/ru/arkhiv-kursov-valyut/json/` и `/json/{CODE}/{YYYY-MM-DD}/` | Стандартный HTTPS GET (IP, HTTP-заголовки, код валюты и дата для истории) | Получение официальных курсов и истории ЦБ (в т.ч. WorkManager при активных виджетах/оповещениях) | Нет (собственного бэкенда нет) |
| `https://api-dbo.hamkorbank.uz/webflow/v1/exchanges` | Стандартный HTTPS GET | Получение публичных курсов Hamkorbank | Нет |
| `https://sqb.uz/api/site-kurs-api/` | Стандартный HTTPS GET | Получение публичных курсов SQB | Нет |
| `https://xb.uz/api/v1/external/client/default?_f=json&_l=ru` | Стандартный HTTPS GET | Получение публичных курсов Xalq Banki | Нет |
| Локальное хранилище (`AsyncStorage`, `SharedPreferences`) | Кэш курсов, избранное, язык, тема, правила оповещений, настройки виджетов | Офлайн-работа и персонализация на устройстве | Не покидает устройство (`android:allowBackup="false"`) |
| Вводимые пользователем суммы (Конвертер, Калькулятор обмена) | **Никуда не передаются** | Локальный расчёт в JS/Hermes | Не покидает устройство |
| Сторонние SDK (реклама, аналитика, crash reporting, auth) | **Отсутствуют** | — | — |

## 2. Рекомендуемые ответы в Google Play Console (Data Safety)

- **Does your app collect or share any of the required user data types?**
  - **No** — приложение не собирает пользовательские данные в определении Google Play (нет собственного сервера, нет аккаунтов, нет аналитики/рекламы/краш-репортеров, суммы и настройки обрабатываются исключительно локально; обращения к публичным официальным API курсов валют носят справочный анонимный характер без пользовательских идентификаторов).
  - *Примечание для владельца:* в политике конфиденциальности ([PRIVACY-POLICY.md](PRIVACY-POLICY.md)) явно раскрыто, что внешние серверы ЦБ и 3 банков получают стандартные сетевые метаданные HTTPS-соединения (IP-адрес). Если политика ревью Play потребует декларировать технические IP-адреса при обращении к публичным API, переключить на **Yes → Device or other IDs / Approximate location (IP): Ephemeral, App functionality only, Encrypted in transit, Not shared**.
- **Is all of the user data collected by your app encrypted in transit?** — **Yes** (все 4 источника работают исключительно по HTTPS; в коде нет `http://`-запросов).
- **Do you provide a way for users to request that their data is deleted?** — Не применимо при `No` (данные хранятся только локально и удаляются очисткой данных / удалением приложения).
- **Target audience & content:** справочно-финансовое приложение (без совершения платежей, переводов и банковских операций).
- **Advertising ID declaration:** **No** (приложение не использует `AD_ID` и не содержит рекламы).
