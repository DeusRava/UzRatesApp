export type Language = 'ru' | 'uz' | 'en';
export type LanguagePreference = Language | 'system';

export const LOCALE_TAGS: Record<Language, string> = {
  ru: 'ru-RU',
  uz: 'uz-Latn-UZ',
  en: 'en-US',
};

export function resolveLanguage(preference: LanguagePreference, systemLocale?: string | null): Language {
  if (preference !== 'system') return preference;
  const tag = (systemLocale || '').trim().toLowerCase().replace(/_/g, '-');
  if (tag.startsWith('ru')) return 'ru';
  if (tag.startsWith('uz')) return 'uz';
  if (tag.startsWith('en')) return 'en';
  return 'en';
}

export function detectSystemLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch {
    return 'en-US';
  }
}

const dateFormatters: Partial<Record<Language, Intl.DateTimeFormat>> = {};
const dateTimeFormatters: Partial<Record<Language, Intl.DateTimeFormat>> = {};
const integerFormatters: Partial<Record<Language, Intl.NumberFormat>> = {};
const percentFormatters: Partial<Record<Language, Intl.NumberFormat>> = {};

export function formatDate(cbuDate: string, lang: Language): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cbuDate);
  if (!match) return cbuDate;
  const [, dd, mm, yyyy] = match;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  if (Number.isNaN(date.getTime())) return cbuDate;
  try {
    let fmt = dateFormatters[lang];
    if (!fmt) {
      fmt = new Intl.DateTimeFormat(LOCALE_TAGS[lang], {
        day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
      });
      dateFormatters[lang] = fmt;
    }
    return fmt.format(date);
  } catch {
    return cbuDate;
  }
}

export function formatDateTime(timestampMs: number, lang: Language): string {
  if (!timestampMs) return '—';
  try {
    let fmt = dateTimeFormatters[lang];
    if (!fmt) {
      fmt = new Intl.DateTimeFormat(LOCALE_TAGS[lang], {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
      dateTimeFormatters[lang] = fmt;
    }
    return fmt.format(timestampMs);
  } catch {
    return '—';
  }
}

export function formatInteger(n: number, lang: Language): string {
  let fmt = integerFormatters[lang];
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE_TAGS[lang], {maximumFractionDigits: 0});
    integerFormatters[lang] = fmt;
  }
  return fmt.format(n);
}

export function formatPercent(n: number, lang: Language): string {
  let fmt = percentFormatters[lang];
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE_TAGS[lang], {maximumFractionDigits: 1});
    percentFormatters[lang] = fmt;
  }
  return `${n > 0 ? '+' : '−'}${fmt.format(Math.abs(n))}%`;
}

export const STRINGS = {
  ru: {
    tabs: {Rates: 'Курсы', Converter: 'Конвертер', Settings: 'Настройки'},
    common: {
      close: 'Закрыть',
      retry: 'Повторить',
      searchPlaceholder: 'Код или название валюты',
      clearSearch: 'Очистить поиск',
      noChange: 'Без изменения',
      cbuSince: (date: string) => `ЦБ Узбекистана · с ${date}`,
      savedRates: 'Сохранённые курсы',
      ratesLoadedUnsaved: 'Курсы загружены, но не сохранены на устройстве',
      ratesUpdated: 'Курсы обновлены',
      ratesFailedSaved: 'Курсы не обновились. Показаны сохранённые данные',
      ratesFailedLatest: 'Курсы не обновились. Показаны последние загруженные данные',
      ratesFailedOffline: 'Проверьте соединение или повторите позже',
      loadingRates: 'Загружаем курсы',
      ratesUnavailable: 'Курсы недоступны',
      preferencesSaveFailed: 'Настройки изменены, но не сохранены на устройстве',
    },
    rates: {
      title: 'Курсы валют',
      refreshAction: 'Обновить курсы',
      searchResults: (count: number) => `Результаты поиска: ${count}`,
      main: 'Основные',
      all: (count: number) => `Все (${count})`,
      favorites: 'Избранные',
      reorder: 'Порядок',
      reorderTitle: 'Порядок избранных',
      reorderHint: 'Закреплённые валюты показаны вверху списка курсов и конвертера',
      moveUp: (code: string) => `Поднять ${code}`,
      moveDown: (code: string) => `Опустить ${code}`,
      removeFavorite: (code: string) => `Убрать ${code} из избранного`,
      addFavorite: 'Закрепить в избранном',
      inFavorites: 'Убрать из избранного',
      addedToFavorites: (code: string) => `${code} добавлена в избранное`,
      removedFromFavorites: (code: string) => `${code} убрана из избранного`,
      movedFavorite: (code: string) => `Порядок ${code} изменён`,
      currencyCol: 'Валюта',
      rateAndDiffCol: 'Курс и изменение · UZS',
      vsPreviousCbu: 'К предыдущему курсу ЦБ',
      emptyTitle: 'Валюты не найдены',
      emptySearch: 'Попробуйте другой код или название',
      rateForNominal: (nominal: string) => `Курс за ${nominal}`,
      convert: 'Конвертировать',
      openDetailsHint: 'Открывает детали курса',
      rowAccessibility: (name: string, nominal: number, code: string, rateText: string, diff: number, diffText: string) =>
        `${name}, ${nominal} ${code}, ${rateText} сум, ${diff === 0
          ? 'без изменения' : `${diff > 0 ? 'рост' : 'снижение'} на ${diffText} сум`} к предыдущему курсу ЦБ`,
    },
    converter: {
      title: 'Конвертер',
      pickCurrency: 'Выберите валюту',
      amount: 'Сумма',
      amountIn: (code: string) => `Сумма в ${code}`,
      result: 'Результат',
      resultUnavailable: 'Результат недоступен',
      fromCurrency: 'Исходная валюта',
      toCurrency: 'Валюта результата',
      invalidAmount: 'Введите неотрицательное число до 15 значащих цифр',
      unavailableOrLarge: 'Курс недоступен или сумма слишком велика',
      swap: 'Поменять валюты',
      copyResult: 'Скопировать результат',
      copied: 'Результат скопирован',
      copyFailed: 'Не удалось скопировать результат',
      cbuQuote: (nominal: number, code: string, rateText: string) => `Котировка ЦБ · ${nominal} ${code} = ${rateText} UZS`,
      quickInput: 'Быстрый ввод',
      quickInputA11y: (amount: string, code: string) => `Ввести ${amount} ${code}`,
      crossRate: 'Кросс-курс',
      selectedCurrency: (code: string) => `Выбрана валюта ${code}`,
    },
    settings: {
      title: 'Настройки',
      themeSection: 'Тема оформления',
      themes: {system: 'Системная', dark: 'Тёмная', light: 'Светлая', amoled: 'AMOLED'},
      selected: 'Выбрана',
      selectedLang: 'Выбран',
      themeSaveFailed: 'Тема изменена, но не сохранена на устройстве',
      languageSection: 'Язык',
      languages: {system: 'Системный', ru: 'Русский', uz: "O'zbekcha", en: 'English'},
      cbuSection: 'Данные ЦБ',
      effectiveDate: 'Дата действия курсов',
      lastRetrieved: 'Последнее получение данных',
      savedOnDevice: 'Сохранено на устройстве',
      availableCurrencies: 'Доступно валют',
      pinnedCurrencies: 'Избранных валют',
      requestPolicy: 'Запрос курсов',
      requestPolicyValue: 'При запуске и вручную',
      refreshing: 'Обновляем курсы',
      refresh: 'Обновить курсы',
      aboutSection: 'О приложении',
      aboutDesc: 'Справочные курсы ЦБ Узбекистана',
      aboutSource: 'Источник данных · JSON-архив ЦБ',
      cbuSite: 'Сайт ЦБ Узбекистана',
      cbuSiteUrl: 'https://cbu.uz/ru/arkhiv-kursov-valyut/',
      linkFailed: 'Не удалось открыть сайт ЦБ',
    },
    history: {
      sectionTitle: 'История курса',
      unitCaption: (code: string) => `Нормализовано за 1 ${code} · UZS`,
      periods: {'7D': '7Д', '30D': '30Д', '3M': '3М', '6M': '6М', '1Y': '1Г'},
      loading: 'Загружаем историю ЦБ',
      empty: 'Недостаточно фактических дат ЦБ за этот период',
      error: 'Не удалось загрузить историю ЦБ',
      staleCache: 'Показаны сохранённые или частичные данные ЦБ',
      cacheSaveFailed: 'История загружена, но не сохранена на устройстве',
      pointsCaption: (count: number) => `Фактических дат ЦБ: ${count}`,
      rawNominalNote: (nominal: number, code: string, rateText: string) => `ЦБ: ${nominal} ${code} = ${rateText} UZS`,
      prevPoint: 'Предыдущая дата',
      nextPoint: 'Следующая дата',
      min: 'Минимум',
      max: 'Максимум',
      avg: 'Средний',
      change: 'Изменение',
    },
  },
  uz: {
    tabs: {Rates: 'Kurslar', Converter: 'Konverter', Settings: 'Sozlamalar'},
    common: {
      close: 'Yopish',
      retry: 'Qayta urinish',
      searchPlaceholder: 'Valyuta kodi yoki nomi',
      clearSearch: 'Qidiruvni tozalash',
      noChange: "O'zgarishsiz",
      cbuSince: (date: string) => `O'zbekiston MB · ${date} dan`,
      savedRates: 'Saqlangan kurslar',
      ratesLoadedUnsaved: 'Kurslar yuklandi, lekin qurilmada saqlanmadi',
      ratesUpdated: 'Kurslar yangilandi',
      ratesFailedSaved: "Kurslar yangilanmadi. Saqlangan ma'lumotlar ko'rsatilmoqda",
      ratesFailedLatest: "Kurslar yangilanmadi. Oxirgi yuklangan ma'lumotlar ko'rsatilmoqda",
      ratesFailedOffline: "Internet aloqasini tekshiring yoki keyinroq urinib ko'ring",
      loadingRates: 'Kurslar yuklanmoqda',
      ratesUnavailable: 'Kurslar mavjud emas',
      preferencesSaveFailed: "Sozlamalar o'zgartirildi, lekin qurilmada saqlanmadi",
    },
    rates: {
      title: 'Valyuta kurslari',
      refreshAction: 'Kurslarni yangilash',
      searchResults: (count: number) => `Qidiruv natijalari: ${count}`,
      main: 'Asosiy',
      all: (count: number) => `Barchasi (${count})`,
      favorites: 'Tanlanganlar',
      reorder: 'Tartib',
      reorderTitle: 'Tanlanganlar tartibi',
      reorderHint: "Qadalgan valyutalar kurslar va konverter ro'yxatining yuqorisida ko'rsatiladi",
      moveUp: (code: string) => `${code} ni yuqoriga surish`,
      moveDown: (code: string) => `${code} ni pastga surish`,
      removeFavorite: (code: string) => `${code} ni tanlanganlardan olib tashlash`,
      addFavorite: 'Tanlanganlarga qadash',
      inFavorites: 'Tanlanganlardan olib tashlash',
      addedToFavorites: (code: string) => `${code} tanlanganlarga qo'shildi`,
      removedFromFavorites: (code: string) => `${code} tanlanganlardan olib tashlandi`,
      movedFavorite: (code: string) => `${code} tartibi o'zgartirildi`,
      currencyCol: 'Valyuta',
      rateAndDiffCol: "Kurs va o'zgarish · UZS",
      vsPreviousCbu: 'Avvalgi MB kursiga nisbatan',
      emptyTitle: 'Valyutalar topilmadi',
      emptySearch: "Boshqa kod yoki nomni kiriting",
      rateForNominal: (nominal: string) => `${nominal} uchun kurs`,
      convert: 'Konvertatsiya qilish',
      openDetailsHint: 'Kurs tafsilotlarini ochadi',
      rowAccessibility: (name: string, nominal: number, code: string, rateText: string, diff: number, diffText: string) =>
        `${name}, ${nominal} ${code}, ${rateText} so'm, avvalgi MB kursiga nisbatan ${diff === 0
          ? "o'zgarishsiz" : `${diffText} so'mga ${diff > 0 ? 'oshdi' : 'pasaydi'}`}`,
    },
    converter: {
      title: 'Konverter',
      pickCurrency: 'Valyutani tanlang',
      amount: 'Summa',
      amountIn: (code: string) => `${code} dagi summa`,
      result: 'Natija',
      resultUnavailable: 'Natija mavjud emas',
      fromCurrency: 'Boshlang‘ich valyuta',
      toCurrency: 'Natija valyutasi',
      invalidAmount: "15 ta ahamiyatli raqamgacha manfiy bo'lmagan son kiriting",
      unavailableOrLarge: 'Kurs mavjud emas yoki summa juda katta',
      swap: 'Valyutalarni almashtirish',
      copyResult: 'Natijani nusxalash',
      copied: 'Natija nusxalandi',
      copyFailed: 'Natijani nusxalab bo‘lmadi',
      cbuQuote: (nominal: number, code: string, rateText: string) => `MB kursi · ${nominal} ${code} = ${rateText} UZS`,
      quickInput: 'Tezkor kiritish',
      quickInputA11y: (amount: string, code: string) => `${amount} ${code} kiritish`,
      crossRate: 'Kross-kurs',
      selectedCurrency: (code: string) => `${code} valyutasi tanlandi`,
    },
    settings: {
      title: 'Sozlamalar',
      themeSection: 'Mavzu',
      themes: {system: 'Tizim', dark: 'Tungi', light: 'Kunduzgi', amoled: 'AMOLED'},
      selected: 'Tanlangan',
      selectedLang: 'Tanlangan',
      themeSaveFailed: "Mavzu o'zgartirildi, lekin qurilmada saqlanmadi",
      languageSection: 'Til',
      languages: {system: 'Tizim', ru: 'Русский', uz: "O'zbekcha", en: 'English'},
      cbuSection: "MB ma'lumotlari",
      effectiveDate: 'Kurslar amal qilish sanasi',
      lastRetrieved: 'Oxirgi yuklash vaqti',
      savedOnDevice: 'Qurilmada saqlangan',
      availableCurrencies: 'Mavjud valyutalar',
      pinnedCurrencies: 'Tanlangan valyutalar',
      requestPolicy: "Kurslarni so'rash",
      requestPolicyValue: "Ilova ochilganda va qo'lda",
      refreshing: 'Kurslar yangilanmoqda',
      refresh: 'Kurslarni yangilash',
      aboutSection: 'Ilova haqida',
      aboutDesc: "O'zbekiston MB ma'lumot kurslari",
      aboutSource: 'Manba · MB JSON-arxivi',
      cbuSite: "O'zbekiston MB sayti",
      cbuSiteUrl: 'https://cbu.uz/uz/arkhiv-kursov-valyut/',
      linkFailed: "MB saytini ochib bo'lmadi",
    },
    history: {
      sectionTitle: 'Kurs tarixi',
      unitCaption: (code: string) => `1 ${code} uchun normallashtirilgan · UZS`,
      periods: {'7D': '7K', '30D': '30K', '3M': '3O', '6M': '6O', '1Y': '1Y'},
      loading: 'MB tarixi yuklanmoqda',
      empty: 'Ushbu davr uchun yetarli MB sanalari topilmadi',
      error: "MB tarixini yuklab bo'lmadi",
      staleCache: "Saqlangan yoki qisman MB ma'lumotlari ko'rsatilmoqda",
      cacheSaveFailed: 'Tarix yuklandi, lekin qurilmada saqlanmadi',
      pointsCaption: (count: number) => `Haqiqiy MB sanalari: ${count}`,
      rawNominalNote: (nominal: number, code: string, rateText: string) => `MB: ${nominal} ${code} = ${rateText} UZS`,
      prevPoint: 'Oldingi sana',
      nextPoint: 'Keyingi sana',
      min: 'Minimum',
      max: 'Maksimum',
      avg: "O'rtacha",
      change: "O'zgarish",
    },
  },
  en: {
    tabs: {Rates: 'Rates', Converter: 'Converter', Settings: 'Settings'},
    common: {
      close: 'Close',
      retry: 'Retry',
      searchPlaceholder: 'Currency code or name',
      clearSearch: 'Clear search',
      noChange: 'No change',
      cbuSince: (date: string) => `CBU · since ${date}`,
      savedRates: 'Saved rates',
      ratesLoadedUnsaved: 'Rates loaded, but could not be saved on device',
      ratesUpdated: 'Rates updated',
      ratesFailedSaved: 'Could not refresh rates. Showing saved data',
      ratesFailedLatest: 'Could not refresh rates. Showing latest loaded data',
      ratesFailedOffline: 'Check your connection or try again later',
      loadingRates: 'Loading rates',
      ratesUnavailable: 'Rates unavailable',
      preferencesSaveFailed: 'Preferences changed, but could not be saved on device',
    },
    rates: {
      title: 'Exchange rates',
      refreshAction: 'Refresh rates',
      searchResults: (count: number) => `Search results: ${count}`,
      main: 'Main',
      all: (count: number) => `All (${count})`,
      favorites: 'Favorites',
      reorder: 'Order',
      reorderTitle: 'Favorites order',
      reorderHint: 'Pinned currencies appear at the top of rates and converter lists',
      moveUp: (code: string) => `Move ${code} up`,
      moveDown: (code: string) => `Move ${code} down`,
      removeFavorite: (code: string) => `Remove ${code} from favorites`,
      addFavorite: 'Pin to favorites',
      inFavorites: 'Remove from favorites',
      addedToFavorites: (code: string) => `${code} pinned to favorites`,
      removedFromFavorites: (code: string) => `${code} removed from favorites`,
      movedFavorite: (code: string) => `${code} order updated`,
      currencyCol: 'Currency',
      rateAndDiffCol: 'Rate and change · UZS',
      vsPreviousCbu: 'Vs previous CBU rate',
      emptyTitle: 'No currencies found',
      emptySearch: 'Try another code or name',
      rateForNominal: (nominal: string) => `Rate for ${nominal}`,
      convert: 'Convert',
      openDetailsHint: 'Opens rate details',
      rowAccessibility: (name: string, nominal: number, code: string, rateText: string, diff: number, diffText: string) =>
        `${name}, ${nominal} ${code}, ${rateText} UZS, ${diff === 0
          ? 'no change' : `${diff > 0 ? 'up' : 'down'} by ${diffText} UZS`} vs previous CBU rate`,
    },
    converter: {
      title: 'Converter',
      pickCurrency: 'Select currency',
      amount: 'Amount',
      amountIn: (code: string) => `Amount in ${code}`,
      result: 'Result',
      resultUnavailable: 'Result unavailable',
      fromCurrency: 'Source currency',
      toCurrency: 'Target currency',
      invalidAmount: 'Enter a non-negative number up to 15 significant digits',
      unavailableOrLarge: 'Rate unavailable or amount too large',
      swap: 'Swap currencies',
      copyResult: 'Copy result',
      copied: 'Result copied',
      copyFailed: 'Could not copy result',
      cbuQuote: (nominal: number, code: string, rateText: string) => `CBU quote · ${nominal} ${code} = ${rateText} UZS`,
      quickInput: 'Quick amounts',
      quickInputA11y: (amount: string, code: string) => `Enter ${amount} ${code}`,
      crossRate: 'Cross rate',
      selectedCurrency: (code: string) => `Selected ${code}`,
    },
    settings: {
      title: 'Settings',
      themeSection: 'Appearance',
      themes: {system: 'System', dark: 'Dark', light: 'Light', amoled: 'AMOLED'},
      selected: 'Selected',
      selectedLang: 'Selected',
      themeSaveFailed: 'Theme changed, but could not be saved on device',
      languageSection: 'Language',
      languages: {system: 'System', ru: 'Русский', uz: "O'zbekcha", en: 'English'},
      cbuSection: 'CBU data',
      effectiveDate: 'Effective rate date',
      lastRetrieved: 'Last fetched',
      savedOnDevice: 'Saved on device',
      availableCurrencies: 'Available currencies',
      pinnedCurrencies: 'Pinned currencies',
      requestPolicy: 'Rate updates',
      requestPolicyValue: 'On launch and manual',
      refreshing: 'Refreshing rates',
      refresh: 'Refresh rates',
      aboutSection: 'About',
      aboutDesc: 'Reference rates by Central Bank of Uzbekistan',
      aboutSource: 'Data source · CBU JSON archive',
      cbuSite: 'CBU website',
      cbuSiteUrl: 'https://cbu.uz/en/arkhiv-kursov-valyut/',
      linkFailed: 'Could not open CBU website',
    },
    history: {
      sectionTitle: 'Rate history',
      unitCaption: (code: string) => `Normalized per 1 ${code} · UZS`,
      periods: {'7D': '7D', '30D': '30D', '3M': '3M', '6M': '6M', '1Y': '1Y'},
      loading: 'Loading CBU history',
      empty: 'Not enough actual CBU dates for this period',
      error: 'Could not load CBU history',
      staleCache: 'Showing cached or partial CBU history',
      cacheSaveFailed: 'History loaded, but could not be saved on device',
      pointsCaption: (count: number) => `Actual CBU dates: ${count}`,
      rawNominalNote: (nominal: number, code: string, rateText: string) => `CBU: ${nominal} ${code} = ${rateText} UZS`,
      prevPoint: 'Previous date',
      nextPoint: 'Next date',
      min: 'Min',
      max: 'Max',
      avg: 'Average',
      change: 'Change',
    },
  },
} as const;
