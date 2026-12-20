# Чек-лист релиза и инструкция по Upload Key (UzRates v2.0.0)

> **Важно:** `io.github.deusrava.uzrates` устанавливается как **отдельное приложение** рядом с прежним Preview-пакетом `com.temprn` и имеет собственную песочницу данных.

---

## 1. Генерация и резервное копирование Upload Key (выполняется владельцем локально)

**Никогда не помещайте `.jks`/`.keystore`, `keystore.properties` или пароли в Git, логи или чат.**

### Шаг 1. Сгенерировать отдельный Upload Key (PKCS12, RSA 4096)
Выполните в защищённой локальной папке **вне** репозитория (например, `<keystore-dir>\`):

```powershell
keytool -genkeypair -v `
  -keystore <keystore-dir>\uzrates-upload.jks `
  -storetype PKCS12 `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -alias uzrates-upload
```

### Шаг 2. Зафиксировать открытый отпечаток SHA-256 и экспортировать сертификат
```powershell
keytool -list -v -keystore <keystore-dir>\uzrates-upload.jks -alias uzrates-upload
keytool -export -rfc -keystore <keystore-dir>\uzrates-upload.jks -alias uzrates-upload -file <keystore-dir>\uzrates-upload-cert.pem
```

### Шаг 3. Настроить сборку через `android/keystore.properties` (уже в `.gitignore`) или переменные окружения
Вариант А — локальный файл `android/keystore.properties` (не отслеживается Git):
```properties
storeFile=<keystore-dir>/uzrates-upload.jks
storePassword=<пароль_хранилища>
keyAlias=uzrates-upload
keyPassword=<пароль_ключа>
```
Вариант Б — переменные окружения в текущей сессии CI/сборки:
`UZRATES_STORE_FILE`, `UZRATES_STORE_PASSWORD`, `UZRATES_KEY_ALIAS`, `UZRATES_KEY_PASSWORD`.

### Шаг 4. Сборка и проверка подписанного Release AAB
```powershell
.\android\gradlew.bat -p android :app:bundleRelease --max-workers=3
python scripts/verify-android.py android/app/build/outputs/bundle/release/app-release.aab
jarsigner -verify -verbose -certs android/app/build/outputs/bundle/release/app-release.aab
```

### Шаг 5. Резервное копирование и восстановление
1. Сохраните зашифрованную копию `uzrates-upload.jks` минимум в двух независимых оффлайн/защищённых местах, а пароли — в менеджере паролей отдельно от файла ключа.
2. Включите **Play App Signing** в Google Play Console (ключ подписи приложения хранит Google; ваш `uzrates-upload.jks` используется только как upload key).
3. При утрате или компрометации upload key запросите **Upload key reset** в Play Console (`Setup → App signing → Request upload key reset`), загрузив новый `uzrates-upload-cert.pem`; ключ подписи приложения для пользователей сохранится.

---

## 2. Ручной предрелизный чек-лист на физическом устройстве

Выполнить на `io.github.deusrava.uzrates` (`v2.0.0`, `versionCode 16`) перед загрузкой в Internal Testing:

- [ ] **Сосуществование:** `com.temprn` и `io.github.deusrava.uzrates` установлены одновременно, данные `com.temprn` не затронуты.
- [ ] **Курсы и поиск:** загрузка ЦБ, поиск по коду/названию (RU/UZ/EN), закрепление избранных и смена их порядка, сохранение после закрытия процесса.
- [ ] **История курсов:** периоды `7D`, `30D`, `3M`, `6M`, `1Y`, выбор точек касанием и кнопками, отображение пояснения о выборке.
- [ ] **Конвертер:** обе стороны конвертации, валюта с номиналом > 1 (`IDR`, `JPY`), swap, быстрые суммы, копирование.
- [ ] **Банки и калькулятор:** каналы `Наличные`/`Карта`/`Безналичные`, все 4 режима калькулятора (`buy/sell` × `direct/reverse`), комиссии, проверка `netUzs <= budget` в обратной покупке, сравнение с ЦБ и экономия (`SQB` без «Лучшей» и без экономии).
- [ ] **Виджеты и deep links:** добавить `2×2` и `4×2` с рабочего стола (светлая и тёмная тема, edge-to-edge отступы в `WidgetConfigActivity`), нажать на виджет при открытой вкладке «Банки» → переключается на «Курсы» и открывает детали валюты.
- [ ] **Оповещения и WorkManager:** отказ в `POST_NOTIFICATIONS` (правило не разоружается), последующая выдача разрешения, срабатывание, защита от дубля, перевзвод.
- [ ] **Доступность и 200% шрифт:** проход с TalkBack по калькулятору, редактору оповещений (поиск валют за пределами 18) и банкам; ввод с клавиатуры в модалках при 200% шрифте.
- [ ] **Офлайн-сценарий:** включить авиарежим → приложение открывает кэш ЦБ, банков и истории без крэшей; устаревшие банки (>48 ч) помечены предупреждением.
- [ ] **Темы и языки:** проверить `System`, `Light`, `Dark`, `AMOLED` и `RU`, `UZ (lotin)`, `EN`.
