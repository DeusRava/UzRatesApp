# Готовность к Google Play

## Пакет и подпись (обновлено для v2.0.0 RC)

В `dev/v2.0.0` (`versionCode 16`) `applicationId` переведён на **`io.github.deusrava.uzrates`** с сохранением `namespace "com.temprn"` и Kotlin-пакета `com.temprn`. Новое приложение устанавливается отдельно рядом с прежним Preview-пакетом `com.temprn` (подтверждено на `android-test-device` без удаления `com.temprn`).

В `android/app/build.gradle` добавлена внешняя конфигурация `signingConfigs.release`, читающая параметры из gitignored-файла `android/keystore.properties` или переменных окружения (`UZRATES_STORE_FILE`, `UZRATES_STORE_PASSWORD`, `UZRATES_KEY_ALIAS`, `UZRATES_KEY_PASSWORD`). Без этих параметров `bundleRelease` собирает неподписанный AAB. Постоянный upload key и пароли в репозитории не создаются и не хранятся; пошаговая инструкция по генерации и резервному копированию приведена в [docs/google-play/RELEASE-CHECKLIST.md](google-play/RELEASE-CHECKLIST.md).

## Пакет документов Google Play

- Политика конфиденциальности (RU / UZ латиница / EN): [docs/google-play/PRIVACY-POLICY.md](google-play/PRIVACY-POLICY.md)
- Черновик анкеты Data Safety (по фактическим потокам данных): [docs/google-play/DATA-SAFETY.md](google-play/DATA-SAFETY.md)
- Описания магазина, release notes и чек-лист ассетов: [docs/google-play/STORE-LISTING.md](google-play/STORE-LISTING.md)
- Ручной чек-лист релиза и инструкция по upload key: [docs/google-play/RELEASE-CHECKLIST.md](google-play/RELEASE-CHECKLIST.md)

## Технические проверки

- [Target API Google Play](https://developer.android.com/google/play/requirements/target-sdk) требует API 36 для новых приложений и обновлений. Устаревшие версии Android ограничены новым минимумом API 24.
- [16 КБ](https://developer.android.com/guide/practices/page-sizes) требуют совместимых ELF и упаковки APK, получаемых из AAB. Результаты проверки артефактов приведены в TEST-REPORT.md.
- **Проверка Release AAB (`v2.0.0`, `versionCode 16`, `io.github.deusrava.uzrates`):**
  - `bundletool 1.18.3` (`SHA-256: a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29`) `validate` — **PASS**; `dump config` подтвердил `uncompressNativeLibraries.alignment = PAGE_ALIGNMENT_16K`; `dump manifest` подтвердил отсутствие `FOREGROUND_SERVICE` и `SystemForegroundService`.
  - `scripts/verify-android.py` подтвердил 16 КБ выравнивание ELF для 64-bit (`arm64-v8a`, `x86_64`) и 4 КБ для 32-bit (`armeabi-v7a`, `x86`) по всем 52 библиотекам + непустой Hermes-бандл.
  - `bundletool build-apks` + `install-apks` (временная debug-подпись для устройства `android-test-device`): оценка сжатой загрузки `7 424 011` байт (`7.08 MiB`), установка и холодный запуск `185 ms` (`PID=22492`, 0 крэшей) рядом с `com.temprn` без перезаписи.
- **Разрешения в итоговом release-манифесте (`v2.0.0`, `io.github.deusrava.uzrates`):**
  - `INTERNET`, `POST_NOTIFICATIONS` (Android 13+, опционально), `WAKE_LOCK`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`.
  - Транзитивные `FOREGROUND_SERVICE` и `SystemForegroundService` (из `work-runtime-ktx:2.10.0`) **удалены** через `tools:node="remove"` и отсутствуют в итоговом release-манифесте (`CbuSyncWorker` не использует `setForeground()`).
- **Внешние HTTPS-источники и Data Safety:** все расчёты и суммы остаются на устройстве; рекламы, аналитики и аккаунтов нет. Приложение выполняет HTTPS GET-запросы к 4 публичным официальным источникам: `cbu.uz` (включая фоновый WorkManager при активных виджетах/оповещениях), `api-dbo.hamkorbank.uz`, `sqb.uz`, `xb.uz`, передавая только стандартные сетевые метаданные (IP/User-Agent). Отразить все 4 источника в политике конфиденциальности и декларации [Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469).

## До загрузки

Получить APK ранее распространённой версии для сверки пакета и подписи, подтвердить in-place обновление и кэш на POCO, пройти запуск на 16 КБ. Определить идентификатор, подготовить закрытое тестирование, описание и политику конфиденциальности. Без производственной подписи и учётных данных загрузка заблокирована.

Исходный APK найден в списке артефактов [успешной сборки №15](https://github.com/DeusRava/UzRatesApp/actions/runs/50538614814). Незарегистрированный просмотр показывает метаданные архива, но скачать APK для сверки не удалось. Совместимость сертификата с этим артефактом остаётся открытой.

Локальные проверки v1.2 подтвердили API 36 и выравнивание ELF, обоих APK и 258 split APK из AAB. AAB прошёл bundletool validate. Вывод о создании и упаковке проверен локально. Владелец подтвердил успешную ручную регрессию v1.2.0 на Android 16 arm64-v8a test device с Android 16. Размер страницы памяти и обновление поверх исходного APK с сохранением кэша остаются отдельными проверками. Для публикации решение — NO-GO до получения подписи, выбора пакета и проверок релиза.

## Переход на io.github.deusrava.uzrates после согласования

Android и Google Play воспринимают новый applicationId как отдельное приложение. Обе версии могут стоять одновременно. Песочница и база AsyncStorage RKStorage прежнего приложения остаются у com.temprn. Совпадающая подпись и имена ключей не дают доступ к старой базе. Удаление прежнего приложения удалит его локальный кэш. Новый пакет начнёт с пустого кэша и получит справочные курсы при первом запуске с интернетом. История пользовательских операций и персональные данные в базе не хранятся. Перенос публичных курсов отдельным механизмом не планируется.

1. Проверить, существует ли карточка или обязательство обновлять com.temprn, а также доступен ли новый ID в Play Console. Если нужна доставка обновления существующим пользователям, сохранить старый ID и использовать прежний сертификат или поддерживаемую цепочку смены ключа. При первой публикации с новым ID предупредить тестировщиков об отдельной установке и первом запуске с интернетом.
2. После согласования поменять только applicationId в android/app/build.gradle. Сохранить namespace и Kotlin-пакет com.temprn, имя RN-компонента и ключи cbu_rates_cache / cbu_rates_timestamp. Namespace и applicationId имеют разные назначения. Проверить итоговый манифест, разрешение AndroidX, запускаемую Activity, идентификатор в APK и AAB и versionCode выше предыдущей загрузки в выбранную карточку.
3. На тестовом устройстве оставить старое приложение установленным, установить новый пакет и проверить запуск обоих, пустой кэш в авиарежиме, загрузку в сети и последующий запуск офлайн. При проблемах вернуться к v1.2.0 со старым ID. Не удалять старую установку для проверки нового пакета.

Документация [applicationId и namespace](https://developer.android.com/build/configure-app-module).

## План выпуска и подписи

1. После утверждения ID и владельца релиза включить Play App Signing на выбранной карточке. Для нового приложения предпочтителен ключ подписи, созданный и защищённый Google. Если требуется совместимость со старым каналом распространения, сначала сверить сертификат исходного APK. Существующий ключ подписи переносить только при подтверждённом владении и по процедуре Play Console.
2. Для загрузок создать отдельный upload key после явного согласования. Keystore держать в отдельном защищённом хранилище вне репозитория с шифрованной резервной копией. Пароль хранить отдельно в менеджере секретов. Ограничить доступ к релизным операторам. Не вводить секреты в командную строку, Git, логи и артефакты CI. Раздельно записать открытые SHA-256 сертификатов upload key и ключа подписи Play.
3. Собирать неподписанный AAB из подтверждённого тега. Подписывать в контролируемой среде с передачей пароля через защищённый механизм. Проверить AAB через bundletool validate, подпись через jarsigner, отпечаток upload key, applicationId и versionCode. Убедиться, что подпись preview не используется для загрузки.
4. Перед публичным выпуском загрузить AAB во внутренний тестовый трек после отдельного разрешения. Проверить сертификат доставляемого Play APK, установку и обновление, Data Safety и размер на устройстве. При утрате upload key запросить его сброс через Play Console. Ключ подписи, которым Google подписывает устанавливаемые APK, при таком сбросе сохраняется.

Документация [Play App Signing](https://developer.android.com/studio/publish/app-signing).
