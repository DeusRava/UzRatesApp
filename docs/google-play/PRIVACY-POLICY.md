# Политика конфиденциальности / Maxfiylik siyosati / Privacy Policy — UzRates

**Дата вступления в силу / Kuchga kirish sanasi / Effective date:** 2026-12-20  
**Пакет приложения / Ilova paketi / Application ID:** `io.github.deusrava.uzrates`

---

## Русский (RU)

### 1. Общие положения
**UzRates** — бесплатное справочное приложение для просмотра курсов валют Центрального банка Республики Узбекистан и коммерческих банков Узбекистана, локальной конвертации и расчёта обмена. Приложение не требует регистрации, не содержит рекламы, аналитики и сторонних трекеров.

### 2. Какие данные обрабатываются
- **Локальные данные на устройстве:** введённые вами суммы в конвертере и калькуляторе, выбранная тема, язык, список избранных валют, настройки виджетов, правила оповещений и кэш курсов хранятся **исключительно локально** на вашем устройстве (`AsyncStorage` и `SharedPreferences`) и не передаются разработчику или третьим лицам.
- **Сетевые запросы:** для загрузки актуальных курсов приложение выполняет прямые HTTPS GET-запросы к четырём публичным официальным источникам:
  1. `https://cbu.uz` — Центральный банк Республики Узбекистан (текущие курсы, история курсов и фоновое обновление через Android WorkManager при активных виджетах или оповещениях);
  2. `https://api-dbo.hamkorbank.uz` — АО «Hamkorbank» (курсы обмена);
  3. `https://sqb.uz` — АКБ «Узпромстройбанк» (SQB, курсы обмена);
  4. `https://xb.uz` — АК «Халк банки» (курсы обмена).
- При выполнении HTTPS-запросов указанные серверы получают стандартные технические метаданные сетевого соединения (включая IP-адрес и заголовки HTTP-запроса), регулируемые их собственными политиками. Приложение **не** передаёт введённые суммы, избранное, правила оповещений или идентификаторы рекламы.

### 3. Разрешения Android
- `INTERNET` — загрузка курсов по HTTPS.
- `POST_NOTIFICATIONS` (Android 13+, опционально) — показ локальных уведомлений при срабатывании созданных вами правил оповещений.
- Системные разрешения WorkManager (`ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`) — фоновая синхронизация курсов ЦБ только при наличии активных виджетов или включённых оповещений.

### 4. Удаление данных и контакты
Вы можете удалить все локальные данные приложения в любой момент через настройки Android («Приложения → UzRates → Хранилище → Очистить данные») или удалив приложение. По вопросам конфиденциальности: репозиторий проекта `https://github.com/DeusRava/UzRatesApp`.

---

## O‘zbekcha (lotin, UZ)

### 1. Umumiy qoidalar
**UzRates** — O‘zbekiston Respublikasi Markaziy banki va tijorat banklarining valyuta kurslarini ko‘rish, mahalliy konvertatsiya va ayirboshlash kalkulyatori uchun bepul ma’lumotnoma ilovasi. Ilova ro‘yxatdan o‘tishni talab qilmaydi, reklama, analitika va uchinchi tomon trekerlarini o‘z ichiga olmaydi.

### 2. Qanday ma’lumotlar qayta ishlanadi
- **Qurilmadagi mahalliy ma’lumotlar:** konvertor va kalkulyatorda kiritilgan summalar, tanlangan mavzu, til, saralangan valyutalar, vidjet sozlamalari, bildirishnoma qoidalari va kurslar keshi **faqat qurilmangizda** (`AsyncStorage` va `SharedPreferences`) saqlanadi hamda ishlab chiquvchiga yoki uchinchi shaxslarga yuborilmaydi.
- **Tarmoq so‘rovlari:** dolzarb kurslarni yuklash uchun ilova 4 ta rasmiy ochiq manbaga to‘g‘ridan-to‘g‘ri HTTPS GET so‘rovlarini yuboradi:
  1. `https://cbu.uz` — O‘zbekiston Respublikasi Markaziy banki (joriy kurslar, tarix va vidjet/bildirishnomalar faol bo‘lganda WorkManager orqali fonda yangilash);
  2. `https://api-dbo.hamkorbank.uz` — «Hamkorbank» ATB;
  3. `https://sqb.uz` — «O‘zsanoatqurilishbank» ATB (SQB);
  4. `https://xb.uz` — AT «Xalq banki».
- HTTPS so‘rovlari vaqtida ushbu serverlar standart texnik tarmoq metama’lumotlarini (jumladan IP-manzil va HTTP sarlavhalarini) oladi. Ilova kiritilgan summalar, qoidalar yoki reklama identifikatorlarini yubormaydi.

### 3. Android ruxsatlari
- `INTERNET` — HTTPS orqali kurslarni yuklash.
- `POST_NOTIFICATIONS` (Android 13+, ixtiyoriy) — yaratilgan qoidalar ishga tushganda mahalliy bildirishnomalarni ko‘rsatish.
- WorkManager tizim ruxsatlari (`ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`) — faqat faol vidjetlar yoki yoqilgan bildirishnomalar mavjud bo‘lganda MB kurslarini fonda yangilash.

### 4. Ma’lumotlarni o‘chirish va aloqa
Barcha mahalliy ma’lumotlarni istalgan vaqtda Android sozlamalari orqali («Ilovalar → UzRates → Xotira → Ma’lumotlarni tozalash») yoki ilovani o‘chirish orqali o‘chirishingiz mumkin. Aloqa: `https://github.com/DeusRava/UzRatesApp`.

---

## English (EN)

### 1. Overview
**UzRates** is a free reference app for Central Bank of Uzbekistan (CBU) and commercial bank exchange rates, offline currency conversion, and an exchange calculator. It requires no account, contains no ads, no analytics SDKs, and no third-party trackers.

### 2. Data Handling
- **On-device local data:** amounts you enter in the converter or exchange calculator, theme, language, favorites, widget preferences, alert rules, and cached rates are stored **exclusively on your device** (`AsyncStorage` and `SharedPreferences`) and are never transmitted to the developer or third parties.
- **Network requests:** to fetch public exchange rates, the app sends direct HTTPS GET requests to four public official endpoints:
  1. `https://cbu.uz` — Central Bank of Uzbekistan (current rates, rate history, and periodic WorkManager background sync only when widgets or alerts are active);
  2. `https://api-dbo.hamkorbank.uz` — Hamkorbank;
  3. `https://sqb.uz` — SQB (Uzpromstroybank);
  4. `https://xb.uz` — Xalq Banki.
- These public servers receive standard network transport metadata (such as IP address and standard HTTP request headers) under their own policies. The app **never** transmits user-entered amounts, favorites, alert rules, or advertising IDs.

### 3. Android Permissions
- `INTERNET` — fetch public exchange rates over HTTPS.
- `POST_NOTIFICATIONS` (Android 13+, optional) — display local notifications when your configured rate alerts trigger.
- WorkManager system permissions (`ACCESS_NETWORK_STATE`, `WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`) — schedule periodic CBU background sync only when at least one widget or enabled alert exists.

### 4. Data Deletion & Contact
You may delete all local app data at any time via Android Settings ("Apps → UzRates → Storage → Clear data") or by uninstalling the app. Contact / source repository: `https://github.com/DeusRava/UzRatesApp`.
