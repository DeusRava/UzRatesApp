const test = require('node:test');
const assert = require('node:assert/strict');
const {convert, validate, readCache, refreshRates, parseAmount, inputNumber, formatNumber} =
  require('../src/utils/api.ts');

const usd = {Ccy: 'USD', Rate: '12000', Nominal: '1', Diff: '-1', Date: '19.12.2026'};
const data = [usd, {...usd, Ccy: 'IDR', Rate: '6.59', Nominal: '10'}];
const rates = validate(data);
const storage = {setItem: async () => {}};
const ok = () => Response.json(data);

test('nominal in both directions and cross rate', () => {
  assert.equal(convert(rates, 'USD', 'UZS', 1), 12000);
  assert.equal(convert(rates, 'UZS', 'USD', 12000), 1);
  assert.ok(Math.abs(convert(rates, 'IDR', 'UZS', 10) - 6.59) < 1e-12);
  assert.ok(Math.abs(convert(rates, 'UZS', 'IDR', 6.59) - 10) < 1e-12);
  assert.ok(Math.abs(convert(rates, 'IDR', 'USD', 10) - 6.59 / 12000) < 1e-12);
  assert.equal(convert(rates, 'USD', 'USD', 0), 0);
});

test('invalid price or amount is not a zero quote', () => {
  for (const n of [-1, NaN, Infinity, Number.MAX_VALUE]) assert.equal(convert(rates,'USD','UZS',n), null);
  assert.equal(convert(rates,'XXX','USD',0), null);
  assert.equal(convert(rates,'USD','XXX',1), null);
  assert.equal(convert([{...rates[0], nominal: 0}],'USD','UZS',1), null);
});

test('strict input and precision on swap', () => {
  for (const s of ['', '1,2.3','12abc','1e2','-1','Infinity','1234567890123456']) assert.equal(parseAmount(s),null);
  assert.equal(parseAmount('0,012'),0.012);
  for (const n of [0, 10, 1000.01, 1e-12, 1/12000]) {
    assert.ok(Math.abs(parseAmount(inputNumber(n)) - n) < 1e-15);
  }
  assert.equal(formatNumber(0.006),'0,006');
  assert.equal(formatNumber(null),'—');
  assert.equal(formatNumber(1e-10),'0,0000000001');
});

test('reject invalid snapshots', () => {
  for (const row of [{Rate:'0'}, {Rate:'12abc'}, {Nominal:'1.5'}, {Diff:null}, {Date:'31.02.2026'}, {Ccy:'UZS'}])
    assert.throws(() => validate([{...usd,...row}]));
  for (const bad of [null, [], {}, [usd,usd], [usd,{...data[1],Date:'18.12.2026'}]]) assert.throws(() => validate(bad));
});

test('legacy cache, stale snapshot and corrupt cache', async () => {
  const legacy = {getItem: async key => key.endsWith('timestamp') ? '1' : JSON.stringify(rates)};
  assert.deepEqual(await readCache(legacy), {rates, savedAt:1});
  await assert.rejects(readCache({getItem:async () => '{'}));
  await assert.rejects(readCache({getItem:async () => '[{}]'}));
});

test('one concurrent request, offline retry preserves saved rates', async t => {
  let saved;
  const disk = {setItem:async (_,v) => { saved=v; }, getItem:async () => saved};
  const fetch = t.mock.method(globalThis,'fetch',ok);
  const a = refreshRates(disk);
  assert.equal(a,refreshRates(disk));
  const result = await a;
  assert.equal(fetch.mock.callCount(),1);
  fetch.mock.mockImplementation(async () => { throw Error('offline'); });
  await assert.rejects(refreshRates(disk));
  assert.equal(fetch.mock.callCount(),3);
  assert.deepEqual(await readCache(disk),result);
});

test('no retries on malformed JSON, invalid rates or 404', async t => {
  const fetch = t.mock.method(globalThis,'fetch');
  for (const response of [new Response('{'), Response.json([]), new Response(null,{status:404})]) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(refreshRates(storage));
  }
  assert.equal(fetch.mock.callCount(),3);
});

test('503 recovers, disk failure keeps valid network data', async t => {
  const fetch = t.mock.method(globalThis,'fetch',ok);
  fetch.mock.mockImplementationOnce(async () => new Response(null,{status:503}));
  const before = Date.now();
  const result = await refreshRates({setItem:async () => {throw Error('full');}});
  assert.deepEqual(result.rates, rates);
  assert.equal(result.savedAt, 0);
  assert.ok(result.retrievedAt >= before && result.retrievedAt <= Date.now());
  assert.equal(fetch.mock.callCount(),2);
});

test('hung fetch terminates even if abort ignored', async t => {
  const fetch = t.mock.method(globalThis,'fetch',() => new Promise(() => {}));
  t.mock.method(globalThis,'setTimeout',fn => setImmediate(fn));
  await assert.rejects(refreshRates(storage),/Timeout/);
  assert.equal(fetch.mock.callCount(),2);
  assert.ok(fetch.mock.calls.every(c => c.arguments[1].signal.aborted));
});

test('older or truncated feed never replaces an existing snapshot', async t => {
  const disk = {setItem:t.mock.fn()};
  const fetch = t.mock.method(globalThis,'fetch');
  for (const rows of [[usd], data.map(row => ({...row, Date:'18.12.2026'}))]) {
    fetch.mock.mockImplementation(async () => Response.json(rows));
    await assert.rejects(refreshRates(disk,rates));
  }
  assert.equal(disk.setItem.mock.callCount(),0);
});

test('offline startup reads both persisted formats before attempting the network', async t => {
  const {restoreRates} = require('../src/utils/api.ts');
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline'); });
  const writes = t.mock.fn();
  for (const entry of [rates, {rates, savedAt: 1}]) {
    const storage = {
      getItem: async key => key === 'cbu_rates_cache' ? JSON.stringify(entry) : '1',
      setItem: writes,
    };
    const callsBeforeRestore = fetch.mock.callCount();
    const cached = await restoreRates(storage);
    assert.deepEqual(cached, {rates, savedAt: 1});
    assert.equal(fetch.mock.callCount(), callsBeforeRestore);
    await assert.rejects(refreshRates(storage, cached.rates), /offline/);
    assert.equal(convert(cached.rates, 'IDR', 'UZS', 1), 0.659);
  }
  assert.equal(writes.mock.callCount(), 0);
  assert.deepEqual(await restoreRates({getItem: async () => null}), {rates: [], savedAt: 0});
});

test('swapping a decimal amount uses the conversion value without display rounding', () => {
  const original = parseAmount('100,01');
  const converted = convert(rates, 'USD', 'IDR', original);
  const returned = convert(rates, 'IDR', 'USD', parseAmount(inputNumber(converted)));
  assert.ok(Math.abs(returned - original) < 1e-12);
  assert.equal(convert(rates, 'UZS', 'UZS', 999_999_999_999_999.75), null);
});

const {THEME_KEY, readTheme, resolveTheme, saveTheme} = require('../src/utils/themePreference.ts');
const {copyValue, conversionResult, currencyName, describeChange, filterRates, ratesStatus,
  reliablePercent, swapConversion, QUICK_AMOUNTS} = require('../src/utils/presentation.ts');

test('theme preference persists and system follows Android independently of explicit choices', async () => {
  const disk = new Map();
  const storage = {getItem: async key => disk.get(key), setItem: async (key, value) => { disk.set(key, value); }};
  assert.equal(await readTheme(storage), 'system');
  assert.equal(resolveTheme('system', 'light'), 'light');
  assert.equal(resolveTheme('system', 'dark'), 'dark');
  for (const choice of ['dark', 'light', 'amoled', 'system']) {
    await saveTheme(storage, choice);
    assert.equal(await readTheme({getItem: storage.getItem}), choice);
  }
  assert.equal(resolveTheme('amoled', 'light'), 'amoled');
  disk.set(THEME_KEY, 'broken');
  assert.equal(await readTheme(storage), 'system');
  assert.equal(await readTheme({getItem: async () => { throw Error('read failed'); }}), 'system');
  await assert.rejects(saveTheme({setItem: async () => { throw Error('write failed'); }}, 'dark'), /write failed/);
});

test('search uses whole snapshot, preserves raw aliases and disambiguates IDR', () => {
  const named = rates.map(rate => ({...rate, nameRu: rate.code === 'IDR' ? 'Рупия' : 'Доллар США'}));
  assert.equal(currencyName('IDR', 'Рупия'), 'Индонезийская рупия');
  assert.deepEqual(filterRates(named, '   ', false).map(r => r.code), ['USD']);
  assert.deepEqual(filterRates(named, ' индонезийская  ', false).map(r => r.code), ['IDR']);
  assert.deepEqual(filterRates(named, 'рупия', false).map(r => r.code), ['IDR']);
  assert.deepEqual(filterRates(named, 'xxx', true), []);
  assert.deepEqual(filterRates(named, '', true), named);
});

test('financial UI preserves significant digits and explicit change signs', () => {
  assert.equal(describeChange(-0), 'Без изменения');
  assert.equal(describeChange(28.72), '+28,72');
  assert.equal(describeChange(-1e-10), '−0,0000000001');
  assert.match(formatNumber(999_999_999_999_999), /^999[\s\u00a0]999[\s\u00a0]999[\s\u00a0]999[\s\u00a0]999,00$/);
  assert.equal(reliablePercent(7837.14, 28.72), 0.4);
  assert.equal(reliablePercent(12118.67, -49.67), -0.4);
  assert.equal(reliablePercent(6.59, -0.01), null);
  assert.equal(reliablePercent(0.06, 0), null);
  assert.equal(reliablePercent(10, 10), null);
  assert.equal(reliablePercent(1, Infinity), null);
});

test('converter interaction helpers preserve nominal, quick input, swap and clipboard payload', () => {
  const selected = {from: 'IDR', to: 'UZS', amount: '10'};
  const result = conversionResult(rates, selected);
  assert.ok(Math.abs(result - 6.59) < 1e-12);
  assert.equal(copyValue(result, 'UZS'), '6,59 UZS');
  assert.equal(copyValue(0, 'UZS'), '0,00 UZS');
  const fullAmount = conversionResult(rates, {...selected, amount: '123456789012345'});
  assert.equal(copyValue(fullAmount, 'UZS')?.replace(/\s/g, ' '), '81 358 023 959 135,36 UZS');
  assert.equal(conversionResult(rates, {...selected, amount: '123\n456789012345'}), null);
  const swapped = swapConversion(rates, selected);
  assert.deepEqual(swapped, {from: 'UZS', to: 'IDR', amount: '6.59'});
  assert.ok(Math.abs(conversionResult(rates, swapped) - 10) < 1e-12);
  assert.equal(conversionResult(rates, {...selected, amount: String(QUICK_AMOUNTS[0])}), 65.9);
  assert.equal(copyValue(conversionResult(rates, {...selected, amount: '10e3'}), 'UZS'), null);
  assert.equal(swapConversion(rates, {...selected, amount: ''}).amount, '');
});

test('loading, empty and offline presentation retain the correct source status', () => {
  assert.equal(ratesStatus(false, true, false, ''), 'loading');
  assert.equal(ratesStatus(false, false, false, 'Сбой'), 'error');
  assert.equal(ratesStatus(true, true, true, ''), 'cached');
  assert.equal(ratesStatus(true, false, true, 'Сбой'), 'warning');
  assert.equal(ratesStatus(true, false, false, 'Ошибка записи'), 'warning');
  assert.equal(ratesStatus(true, false, false, ''), 'ready');
});

const {formatDate, formatPercent, resolveLanguage} = require('../src/utils/i18n.ts');
const {
  FAVORITES_KEY, LANGUAGE_KEY, moveFavorite, partitionFavorites,
  readFavorites, readLanguage, sanitizeFavorites, saveFavorites, saveLanguage, toggleFavorite,
} = require('../src/utils/preferences.ts');
const {localizedCurrencyName} = require('../src/utils/presentation.ts');

test('language preference persists and resolves system locales with manual override', async () => {
  const disk = new Map();
  const storage = {getItem: async key => disk.get(key) ?? null, setItem: async (key, value) => { disk.set(key, value); }};
  assert.equal(await readLanguage(storage), 'system');
  assert.equal(resolveLanguage('system', 'ru-RU'), 'ru');
  assert.equal(resolveLanguage('system', 'uz-Latn-UZ'), 'uz');
  assert.equal(resolveLanguage('system', 'uz_UZ'), 'uz');
  assert.equal(resolveLanguage('system', 'en-GB'), 'en');
  assert.equal(resolveLanguage('system', 'de-DE'), 'en');
  assert.equal(resolveLanguage('uz', 'ru-RU'), 'uz');
  for (const choice of ['ru', 'uz', 'en', 'system']) {
    await saveLanguage(storage, choice);
    assert.equal(await readLanguage(storage), choice);
  }
  disk.set(LANGUAGE_KEY, 'fr');
  assert.equal(await readLanguage(storage), 'system');
  assert.equal(await readLanguage({getItem: async () => { throw Error('read failed'); }}), 'system');
});

test('favorites persist, sanitize, pin in custom order and reorder cleanly', async () => {
  const disk = new Map();
  const storage = {getItem: async key => disk.get(key) ?? null, setItem: async (key, value) => { disk.set(key, value); }};
  assert.deepEqual(await readFavorites(storage), []);
  assert.deepEqual(sanitizeFavorites(['usd', 'EUR', 'USD', 'UZS', '12', null]), ['USD', 'EUR']);
  let favs = toggleFavorite([], 'IDR');
  favs = toggleFavorite(favs, 'USD');
  favs = toggleFavorite(favs, 'UZS');
  assert.deepEqual(favs, ['IDR', 'USD']);
  assert.deepEqual(moveFavorite(favs, 'USD', 'up'), ['USD', 'IDR']);
  assert.deepEqual(moveFavorite(favs, 'IDR', 'up'), ['IDR', 'USD']);
  assert.deepEqual(moveFavorite(favs, 'IDR', 'down'), ['USD', 'IDR']);
  assert.deepEqual(moveFavorite(favs, 'USD', 'down'), ['IDR', 'USD']);
  await saveFavorites(storage, ['IDR', 'USD']);
  assert.deepEqual(await readFavorites(storage), ['IDR', 'USD']);
  const {pinned, other} = partitionFavorites(rates, ['IDR', 'XXX']);
  assert.deepEqual(pinned.map(r => r.code), ['IDR']);
  assert.deepEqual(other.map(r => r.code), ['USD']);
  assert.deepEqual(toggleFavorite(favs, 'IDR'), ['USD']);
  disk.set(FAVORITES_KEY, '{broken');
  assert.deepEqual(await readFavorites(storage), []);
});

test('localized names, search, dates, numbers and backward-compatible Uzbek cache', async () => {
  const localizedFeed = [
    {...usd, CcyNm_RU: 'Доллар США', CcyNm_UZ: 'AQSH dollari', CcyNm_EN: 'US Dollar'},
    {...data[1], CcyNm_RU: 'Рупия', CcyNm_UZ: 'Indoneziya rupiyasi', CcyNm_EN: 'Rupiah'},
  ];
  const parsed = validate(localizedFeed);
  assert.equal(parsed[0].nameUz, 'AQSH dollari');
  const cachePayload = JSON.stringify({rates: parsed, savedAt: 1});
  const restored = await readCache({getItem: async () => cachePayload});
  assert.deepEqual(restored, {rates: parsed, savedAt: 1});

  assert.equal(localizedCurrencyName(parsed[0], 'ru'), 'Доллар США');
  assert.equal(localizedCurrencyName(parsed[0], 'uz'), 'AQSH dollari');
  assert.equal(localizedCurrencyName(parsed[0], 'en'), 'US Dollar');
  assert.equal(localizedCurrencyName(parsed[1], 'uz'), 'Indoneziya rupiyasi');
  assert.equal(localizedCurrencyName(parsed[1], 'en'), 'Indonesian Rupiah');
  // Legacy cache without nameUz falls back cleanly for Uzbek
  assert.equal(localizedCurrencyName(rates[0], 'uz'), 'AQSH dollari');

  assert.deepEqual(filterRates(parsed, 'aqsh', false).map(r => r.code), ['USD']);
  assert.deepEqual(filterRates(parsed, 'indonesian', false).map(r => r.code), ['IDR']);
  assert.deepEqual(filterRates(parsed, 'dollar', false).map(r => r.code), ['USD']);

  assert.equal(formatNumber(12345.67, 'en'), '12,345.67');
  assert.equal(formatNumber(1e-10, 'en'), '0.0000000001');
  assert.equal(formatNumber(1e-10, 'uz'), '0,0000000001');
  assert.equal(describeChange(0, 'uz'), "O'zgarishsiz");
  assert.equal(describeChange(0, 'en'), 'No change');
  assert.equal(describeChange(-12.5, 'en'), '−12.50');
  assert.equal(copyValue(1234.5, 'USD', 'en'), '1,234.50 USD');
  assert.equal(formatDate('19.12.2026', 'ru'), '19.12.2026');
  assert.equal(formatDate('19.12.2026', 'en'), '12/19/2026');
  assert.equal(formatPercent(-0.4, 'en'), '−0.4%');
});

const {
  HISTORY_CACHE_KEY, HISTORY_PERIODS, buildSampleDates, computeHistoryStats,
  loadCurrencyHistory, normalizeHistoryRecord, readHistoryCache, sanitizeHistoryCache,
} = require('../src/utils/history.ts');

test('history validation normalizes by nominal and rejects invalid records', () => {
  const idr10 = normalizeHistoryRecord({Ccy: 'IDR', Rate: '6.59', Nominal: '10', Date: '19.12.2026'}, 'IDR');
  assert.ok(idr10 && Math.abs(idr10.unitRate - 0.659) < 1e-12);
  assert.equal(idr10.iso, '2026-12-19');
  const idr100 = normalizeHistoryRecord({Ccy: 'IDR', Rate: '70.00', Nominal: '100', Date: '01.12.2026'}, 'IDR');
  assert.ok(idr100 && Math.abs(idr100.unitRate - 0.7) < 1e-12);

  for (const bad of [
    null,
    {Ccy: 'USD', Rate: '12000', Nominal: '1', Date: '19.12.2026'}, // wrong code
    {Ccy: 'IDR', Rate: '0', Nominal: '10', Date: '19.12.2026'},
    {Ccy: 'IDR', Rate: '-5', Nominal: '10', Date: '19.12.2026'},
    {Ccy: 'IDR', Rate: '6.59', Nominal: '1.5', Date: '19.12.2026'},
    {Ccy: 'IDR', Rate: '6.59', Nominal: '10', Date: '31.02.2026'},
    {Ccy: 'UZS', Rate: '1', Nominal: '1', Date: '19.12.2026'},
  ]) {
    assert.equal(normalizeHistoryRecord(bad, 'IDR'), null);
  }

  const stats = computeHistoryStats([idr100, idr10]);
  assert.equal(stats.min.iso, '2026-12-19');
  assert.equal(stats.max.iso, '2026-12-01');
  assert.ok(Math.abs(stats.average - 0.6795) < 1e-12);
  assert.ok(Math.abs(stats.absChange - (0.659 - 0.7)) < 1e-12);
  assert.ok(Math.abs(stats.pctChange - ((0.659 - 0.7) / 0.7) * 100) < 1e-10);
});

test('history sample dates are bounded and skip weekends', () => {
  for (const period of HISTORY_PERIODS) {
    const dates = buildSampleDates('2026-12-19', period);
    assert.ok(dates.length >= 2 && dates.length <= 16);
    assert.equal(dates[dates.length - 1], '2026-12-19');
    assert.deepEqual(dates, [...dates].sort());
  }
  const week = buildSampleDates('2026-12-18', '7D');
  assert.ok(week.every(iso => {
    const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
    return day !== 0 && day !== 6;
  }));
});

test('history cache is bounded, handles corruption and supports offline fallback', async t => {
  const big = {};
  for (let i = 0; i < 25; i++) {
    const code = `C${String.fromCharCode(65 + Math.floor(i / 10))}${String.fromCharCode(65 + (i % 10))}`;
    big[code] = {
      updatedAt: 1000 + i,
      points: [{iso: '2026-12-19', date: '19.12.2026', rate: 100, nominal: 1, unitRate: 100}],
    };
  }
  const sanitized = sanitizeHistoryCache(big);
  assert.equal(Object.keys(sanitized).length, 20);
  assert.deepEqual(await readHistoryCache({getItem: async () => '{broken', setItem: async () => {}}), {});

  const disk = new Map();
  const memStorage = {
    getItem: async key => disk.get(key) ?? null,
    setItem: async (key, value) => { disk.set(key, value); },
  };

  // Mock CBU responses: holiday collapses to earlier published Date, concurrent calls deduplicate.
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    const iso = url.split('/').filter(Boolean).pop();
    const mappedDate = iso === '2026-12-16' ? '15.12.2026' : iso.split('-').reverse().join('.');
    const rateVal = iso === '2026-12-14' ? '11900.00' : '11950.00';
    return Response.json([{Ccy: 'USD', Rate: rateVal, Nominal: '1', Diff: '0', Date: mappedDate}]);
  });

  const anchor = {code: 'USD', rate: 12000, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 50, date: '19.12.2026'};
  const [r1, r2] = await Promise.all([
    loadCurrencyHistory(memStorage, anchor, '7D'),
    loadCurrencyHistory(memStorage, anchor, '7D'),
  ]);
  assert.deepEqual(r1, r2);
  assert.equal(r1.stale, false);
  assert.equal(r1.points.filter(pt => pt.iso === '2026-12-15').length, 1);
  assert.ok(disk.has(HISTORY_CACHE_KEY));
  const callsAfterFirst = fetch.mock.callCount();
  assert.ok(callsAfterFirst > 0 && callsAfterFirst <= 6);

  // Subsequent load for same covered period uses cache with zero network calls.
  const cachedRes = await loadCurrencyHistory(memStorage, anchor, '7D');
  assert.equal(fetch.mock.callCount(), callsAfterFirst);
  assert.equal(cachedRes.fromCache, true);
  assert.equal(cachedRes.points.length, r1.points.length);

  // Offline force-refresh falls back to cached points without fabricating data.
  fetch.mock.mockImplementation(async () => { throw Error('offline'); });
  t.mock.method(globalThis, 'setTimeout', fn => setImmediate(fn));
  const offlineRes = await loadCurrencyHistory(memStorage, anchor, '7D', true);
  assert.equal(offlineRes.stale, true);
  assert.equal(offlineRes.partialError, true);
  assert.equal(offlineRes.points.length, r1.points.length);
});

const {
  BANKS_CACHE_KEY, availableBankCurrencies, filterAndSortBankQuotes, findBestOffers,
  isQuoteStale, parseHamkorbank, parseSqb, parseXalqBank, refreshBankRates, restoreBankRates,
} = require('../src/utils/banks.ts');

test('bank parsers validate contracts, scale tiyin vs UZS and separate channels', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  const hamkor = parseHamkorbank({
    status: 'Success',
    data: [
      {currency_char: 'USD', destination_code: '2', buying_rate: 1206000, selling_rate: 1217000, begin_date: '2026-12-19T00:00:00+05:00'},
      {currency_char: 'USD', destination_code: '7', buying_rate: 1207000, selling_rate: 1216000, begin_date: '2026-12-19T00:00:00+05:00'},
      {currency_char: 'XAU', destination_code: '7', buying_rate: 160000000, selling_rate: 170000000},
    ],
  }, now);
  assert.equal(hamkor.length, 2);
  assert.equal(hamkor[0].channel, 'cash');
  assert.equal(hamkor[0].buy, 12060);
  assert.equal(hamkor[0].sell, 12170);
  assert.equal(hamkor[1].channel, 'card');
  assert.equal(hamkor[1].buy, 12070);

  const sqb = parseSqb({
    data: {
      offline: [{code: 'USD', buy: 1206000, sell: 1217000}, {code: 'RUB', buy: 0, sell: 14600}],
      online: [{code: 'USD', buy: 12080, sell: 12150}],
      juridic: [{code: 'USD', buy: 1210100, sell: 1216100}],
    },
  }, now);
  assert.equal(sqb.find(q => q.channel === 'cash' && q.currency === 'USD').buy, 12060);
  assert.equal(sqb.find(q => q.channel === 'cash' && q.currency === 'RUB').buy, null);
  assert.equal(sqb.find(q => q.channel === 'cash' && q.currency === 'RUB').sell, 146);
  assert.equal(sqb.find(q => q.channel === 'card' && q.currency === 'USD').buy, 12080);
  assert.equal(sqb.find(q => q.channel === 'noncash' && q.currency === 'USD').buy, 12101);

  const xb = parseXalqBank([
    {title: 'USD', DESTINATION: 2, BUYING_RATE: '12065', SELLING_RATE: '12130', DATE_BEGIN: '19.12.2026 09:00:00'},
    {title: 'EUR', DESTINATION: 7, BUYING_RATE: '12000', SELLING_RATE: '0', DATE_BEGIN: '02.06.2026 09:00:00'},
  ], now);
  assert.equal(xb[0].channel, 'cash');
  assert.equal(xb[0].buy, 12065);
  assert.equal(xb[1].channel, 'card');
  assert.equal(xb[1].sell, null);
  assert.equal(isQuoteStale(xb[0], now), false);
  assert.equal(isQuoteStale(xb[1], now), true);

  assert.throws(() => parseHamkorbank({status: 'Error', data: []}, now));
  assert.throws(() => parseSqb({data: {}}, now));
  assert.throws(() => parseXalqBank([], now));
});

test('bank comparison isolates channels, excludes stale quotes and sorts reliably', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  const staleTime = Date.parse('2026-12-10T09:00:00+05:00');
  const quotes = [
    {bankId: 'a', bankName: 'Alpha', sourceHost: 'a.uz', currency: 'USD', channel: 'cash', buy: 12050, sell: 12150, updatedAt: now, timestampSource: 'published'},
    {bankId: 'b', bankName: 'Beta', sourceHost: 'b.uz', currency: 'USD', channel: 'cash', buy: 12080, sell: 12130, updatedAt: now, timestampSource: 'published'},
    {bankId: 'c', bankName: 'OldBank', sourceHost: 'c.uz', currency: 'USD', channel: 'cash', buy: 12999, sell: 11000, updatedAt: staleTime, timestampSource: 'published'},
    {bankId: 'd', bankName: 'CardBank', sourceHost: 'd.uz', currency: 'USD', channel: 'card', buy: 12200, sell: 12100, updatedAt: now, timestampSource: 'published'},
  ];
  const cashUsd = filterAndSortBankQuotes(quotes, 'cash', 'USD', '', 'bestBuy', now);
  assert.deepEqual(cashUsd.map(q => q.bankId), ['b', 'a', 'c']);
  const best = findBestOffers(cashUsd, now);
  assert.deepEqual(best, {bestBuy: 12080, bestSell: 12130});
  const bySell = filterAndSortBankQuotes(quotes, 'cash', 'USD', '', 'bestSell', now);
  assert.deepEqual(bySell.map(q => q.bankId), ['b', 'a', 'c']);
  const searchFiltered = filterAndSortBankQuotes(quotes, 'cash', 'USD', 'alpha', 'bank', now);
  assert.deepEqual(searchFiltered.map(q => q.bankId), ['a']);
  assert.deepEqual(availableBankCurrencies(quotes, 'card', ['USD', 'EUR']), ['USD']);
});

test('bank refresh isolates independent provider failures and persists offline cache', async t => {
  const disk = new Map();
  const memStorage = {
    getItem: async key => disk.get(key) ?? null,
    setItem: async (key, value) => { disk.set(key, value); },
  };
  const providers = [
    {
      bankId: 'hamkorbank', bankName: 'Hamkorbank', sourceHost: 'api-dbo.hamkorbank.uz', url: 'https://example.test/hamkor',
      parse: parseHamkorbank,
    },
    {
      bankId: 'sqb', bankName: 'SQB', sourceHost: 'sqb.uz', url: 'https://example.test/sqb',
      parse: parseSqb,
    },
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/hamkor')) {
      return Response.json({
        status: 'Success',
        data: [{currency_char: 'USD', destination_code: '2', buying_rate: 1206000, selling_rate: 1217000, begin_date: '2026-12-19T00:00:00+05:00'}],
      });
    }
    return new Response(null, {status: 503});
  });

  const snap = await refreshBankRates(memStorage, undefined, providers);
  assert.equal(snap.quotes.length, 1);
  assert.equal(snap.statuses.find(s => s.bankId === 'hamkorbank').ok, true);
  assert.equal(snap.statuses.find(s => s.bankId === 'sqb').ok, false);
  assert.ok(disk.has(BANKS_CACHE_KEY));
  const restored = await restoreBankRates(memStorage);
  assert.equal(restored.quotes.length, 1);
  assert.equal(restored.quotes[0].buy, 12060);

  fetch.mock.mockImplementation(async () => { throw Error('offline'); });
  await assert.rejects(refreshBankRates(memStorage, restored, providers));
});

const {
  DEFAULT_BG_INTERVAL, evaluateAlerts, isSnapshotStaleForAlerts, mergeAlertRules, parseNativeAlertsJson,
  readAlerts, readBackgroundInterval, sanitizeAlerts, saveAlerts, saveBackgroundInterval,
} = require('../src/utils/alerts.ts');

test('alerts normalize by nominal, deduplicate triggers and rearm after crossing back', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const day1 = [
    {code: 'USD', rate: 12100, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 100, date: '19.12.2026'},
    {code: 'IDR', rate: 6.59, nominal: 10, name: 'Rupiah', nameRu: 'Рупия', diff: -0.01, date: '19.12.2026'},
  ];
  const rules = [
    {id: 'r1', code: 'USD', type: 'above', threshold: 12050, enabled: true, armed: true},
    {id: 'r2', code: 'IDR', type: 'below', threshold: 0.66, enabled: true, armed: true},
    {id: 'r3', code: 'USD', type: 'above', threshold: 10000, enabled: false, armed: true},
  ];

  // First evaluation triggers r1 (USD >= 12050) and r2 (1 IDR = 0.659 <= 0.66), skips disabled r3.
  const pass1 = evaluateAlerts(rules, day1, now, now);
  assert.deepEqual(pass1.triggers.map(t => t.rule.id), ['r1', 'r2']);
  assert.equal(pass1.updatedRules[0].armed, false);
  assert.equal(pass1.updatedRules[0].lastTriggeredDate, '19.12.2026');

  // Repeated evaluation on same CBU date produces zero duplicate triggers.
  const pass2 = evaluateAlerts(pass1.updatedRules, day1, now, now + 60_000);
  assert.equal(pass2.triggers.length, 0);

  // Price drops below threshold on next day -> rearms r1 without triggering.
  const day2Now = Date.parse('2026-12-20T12:00:00Z');
  const day2 = [{...day1[0], rate: 12000, date: '20.12.2026'}, {...day1[1], rate: 6.70, date: '20.12.2026'}];
  const pass3 = evaluateAlerts(pass2.updatedRules, day2, day2Now, day2Now);
  assert.equal(pass3.triggers.length, 0);
  assert.equal(pass3.updatedRules[0].armed, true);
  assert.equal(pass3.updatedRules[1].armed, true);

  // Crossing above again on a new CBU date triggers r1 cleanly.
  const day3Now = Date.parse('2026-12-21T12:00:00Z');
  const day3 = [{...day1[0], rate: 12060, date: '21.12.2026'}, {...day1[1], rate: 6.70, date: '21.12.2026'}];
  const pass4 = evaluateAlerts(pass3.updatedRules, day3, day3Now, day3Now);
  assert.deepEqual(pass4.triggers.map(t => t.rule.id), ['r1']);
});

test('percentage alerts track baseline, reject stale snapshots and persist settings', async () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const freshRates = [{code: 'USD', rate: 12240, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 240, date: '19.12.2026'}];
  const pctRule = [{id: 'p1', code: 'USD', type: 'percentChange', threshold: 2, baselineUnitRate: 12000, enabled: true, armed: true}];

  // Stale savedAt (>24h) or stale CBU date (>7d) never triggers alerts.
  assert.equal(isSnapshotStaleForAlerts(freshRates, now - 25 * 3600 * 1000, now), true);
  assert.equal(evaluateAlerts(pctRule, freshRates, now - 25 * 3600 * 1000, now).triggers.length, 0);
  assert.equal(evaluateAlerts(pctRule, [{...freshRates[0], date: '01.12.2026'}], now, now).triggers.length, 0);

  // Fresh +2.0% move triggers and shifts baseline to 12240.
  const res = evaluateAlerts(pctRule, freshRates, now, now);
  assert.equal(res.triggers.length, 1);
  assert.ok(Math.abs(res.triggers[0].percentDelta - 2) < 1e-12);
  assert.equal(res.updatedRules[0].baselineUnitRate, 12240);

  // Next day small move (+0.5% from new baseline 12240) does not trigger.
  const day2Now = Date.parse('2026-12-20T12:00:00Z');
  const res2 = evaluateAlerts(res.updatedRules, [{...freshRates[0], rate: 12300, date: '20.12.2026'}], day2Now, day2Now);
  assert.equal(res2.triggers.length, 0);

  // Persistence & sanitization.
  const disk = new Map();
  const mem = {getItem: async k => disk.get(k) ?? null, setItem: async (k, v) => { disk.set(k, v); }};
  assert.equal(await readBackgroundInterval(mem), DEFAULT_BG_INTERVAL);
  await saveBackgroundInterval(mem, 60);
  assert.equal(await readBackgroundInterval(mem), 60);
  assert.equal(sanitizeAlerts([{id: 'bad', code: 'UZS', type: 'above', threshold: 1}]).length, 0);
  await saveAlerts(mem, res.updatedRules);
  assert.equal((await readAlerts(mem)).length, 1);
});

test('proguard rules retain WorkManager RoomDatabase_Impl and ListenableWorker constructors', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const rules = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'proguard-rules.pro'), 'utf8');
  assert.match(rules, /WorkDatabase_Impl/);
  assert.match(rules, /extends androidx\.room\.RoomDatabase/);
  assert.match(rules, /extends androidx\.work\.ListenableWorker/);
  assert.match(rules, /implements androidx\.startup\.Initializer/);
});

const {calculateExchange, compareBankSavings} = require('../src/utils/exchangeCalculator.ts');
const {dedupeBankQuotes, isQuoteComparableFresh, isQuoteFreshnessUnverified, sanitizeBankSnapshot} = require('../src/utils/banks.ts');
const {pruneCoveredPeriods} = require('../src/utils/history.ts');
const {STRINGS} = require('../src/utils/i18n.ts');

test('exchange calculator handles buy/sell, direct/reverse, fees, rounding and CBU nominal normalization', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  const quote = {
    bankId: 'hamkorbank', bankName: 'Hamkorbank', sourceHost: 'api-dbo.hamkorbank.uz',
    currency: 'USD', channel: 'cash', buy: 12060, sell: 12170, updatedAt: now, timestampSource: 'published',
  };
  const cbuUsd = {code: 'USD', rate: 12118.67, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 0, date: '19.12.2026'};

  // Buy 100 USD with 1% + 5000 UZS manual fees.
  const buyDirect = calculateExchange({
    quote, direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 5000, percentFee: 1, cbuRate: cbuUsd,
  });
  assert.equal(buyDirect.ok, true);
  assert.equal(buyDirect.grossUzs, 1217000);
  assert.equal(buyDirect.percentFeeUzs, 12170);
  assert.equal(buyDirect.totalFeeUzs, 17170);
  assert.equal(buyDirect.netUzs, 1234170);
  assert.equal(buyDirect.effectiveRate, 12341.7);
  assert.equal(buyDirect.cbuUnitRate, 12118.67);
  assert.equal(buyDirect.diffVsCbuUzs, 22303);

  // Reverse buy with exact netUzs budget recovers 100 USD.
  const buyReverse = calculateExchange({
    quote, direction: 'buyForeign', mode: 'reverse', amount: 1234170, fixedFeeUzs: 5000, percentFee: 1, cbuRate: cbuUsd,
  });
  assert.equal(buyReverse.ok, true);
  assert.equal(buyReverse.foreignAmount, 100);
  assert.equal(buyReverse.grossUzs, 1217000);

  // Sell 100 USD with 0.5% + 2000 UZS manual fees -> net payout.
  const sellDirect = calculateExchange({
    quote, direction: 'sellForeign', mode: 'direct', amount: 100, fixedFeeUzs: 2000, percentFee: 0.5, cbuRate: cbuUsd,
  });
  assert.equal(sellDirect.ok, true);
  assert.equal(sellDirect.grossUzs, 1206000);
  assert.equal(sellDirect.totalFeeUzs, 8030);
  assert.equal(sellDirect.netUzs, 1197970);

  // Reverse sell for target 1197970 UZS recovers 100 USD.
  const sellReverse = calculateExchange({
    quote, direction: 'sellForeign', mode: 'reverse', amount: 1197970, fixedFeeUzs: 2000, percentFee: 0.5, cbuRate: cbuUsd,
  });
  assert.equal(sellReverse.ok, true);
  assert.equal(sellReverse.foreignAmount, 100);

  // Nominal > 1 CBU normalization (10 IDR = 6.59 UZS -> 0.659 per 1 IDR).
  const idrQuote = {...quote, currency: 'IDR', buy: 0.64, sell: 0.70};
  const cbuIdr = {code: 'IDR', rate: 6.59, nominal: 10, name: 'Rupiah', nameRu: 'Рупия', diff: 0, date: '19.12.2026'};
  const idrBuy = calculateExchange({
    quote: idrQuote, direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 0, percentFee: 0, cbuRate: cbuIdr,
  });
  assert.equal(idrBuy.ok, true);
  assert.ok(Math.abs(idrBuy.cbuUnitRate - 0.659) < 1e-12);
  assert.equal(idrBuy.cbuEquivalentUzs, 65.9);
  assert.equal(idrBuy.diffVsCbuUzs, 4.1);

  // Error boundaries.
  assert.deepEqual(calculateExchange({quote, direction: 'buyForeign', mode: 'reverse', amount: 1000, fixedFeeUzs: 5000, percentFee: 0}), {ok: false, error: 'feesExceedAmount'});
  assert.deepEqual(calculateExchange({quote, direction: 'sellForeign', mode: 'direct', amount: 1, fixedFeeUzs: 0, percentFee: 100}), {ok: false, error: 'invalidFee'});
  assert.deepEqual(calculateExchange({quote: {...quote, buy: null}, direction: 'sellForeign', mode: 'direct', amount: 10, fixedFeeUzs: 0, percentFee: 0}), {ok: false, error: 'rateUnavailable'});
});

test('comparable bank rankings and savings exclude unverified freshness (SQB) and stale quotes', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  const staleTime = Date.parse('2026-12-10T09:00:00+05:00');
  const hamkor = {bankId: 'hamkorbank', bankName: 'Hamkorbank', sourceHost: 'api-dbo.hamkorbank.uz', currency: 'USD', channel: 'cash', buy: 12060, sell: 12170, updatedAt: now, timestampSource: 'published'};
  const xalq = {bankId: 'xalqbank', bankName: 'Xalq Banki', sourceHost: 'xb.uz', currency: 'USD', channel: 'cash', buy: 12070, sell: 12130, updatedAt: now, timestampSource: 'published'};
  const sqb = {bankId: 'sqb', bankName: 'SQB', sourceHost: 'sqb.uz', currency: 'USD', channel: 'cash', buy: 12500, sell: 11900, updatedAt: now, timestampSource: 'fetched'};
  const old = {bankId: 'old', bankName: 'OldBank', sourceHost: 'old.uz', currency: 'USD', channel: 'cash', buy: 12900, sell: 11800, updatedAt: staleTime, timestampSource: 'published'};

  assert.equal(isQuoteFreshnessUnverified(sqb), true);
  assert.equal(isQuoteComparableFresh(sqb, now), false);
  assert.equal(isQuoteComparableFresh(old, now), false);
  assert.equal(isQuoteComparableFresh(xalq, now), true);

  // Best offers ignore both SQB (unverified freshness) and OldBank (stale).
  assert.deepEqual(findBestOffers([hamkor, xalq, sqb, old], now), {bestBuy: 12070, bestSell: 12130});

  // Buying 100 USD at Hamkorbank (12170) vs Xalq Banki (12130) saves 4000 UZS (SQB excluded).
  const savings = compareBankSavings({
    selectedQuote: hamkor,
    comparableQuotes: [hamkor, xalq, sqb, old],
    direction: 'buyForeign',
    mode: 'direct',
    amount: 100,
    fixedFeeUzs: 0,
    percentFee: 0,
    nowMs: now,
  });
  assert.ok(savings);
  assert.equal(savings.comparableCount, 2);
  assert.equal(savings.bestBankName, 'Xalq Banki');
  assert.equal(savings.isSelectedBest, false);
  assert.equal(savings.savingsUzs, 4000);

  // P0-1: Unverified (SQB) or stale selected quote must not produce a savings comparison.
  assert.equal(compareBankSavings({
    selectedQuote: sqb, comparableQuotes: [hamkor, xalq, sqb, old],
    direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 0, percentFee: 0, nowMs: now,
  }), null);
  assert.equal(compareBankSavings({
    selectedQuote: old, comparableQuotes: [hamkor, xalq, sqb, old],
    direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 0, percentFee: 0, nowMs: now,
  }), null);

  // P0-1: Equal rates among verified fresh banks mark both as best with zero savings.
  const tiedXalq = {...xalq, sell: hamkor.sell, buy: hamkor.buy};
  for (const selected of [hamkor, tiedXalq]) {
    const tie = compareBankSavings({
      selectedQuote: selected, comparableQuotes: [hamkor, tiedXalq],
      direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 0, percentFee: 0, nowMs: now,
    });
    assert.ok(tie);
    assert.equal(tie.isSelectedBest, true);
    assert.equal(tie.savingsUzs, 0);
    assert.equal(tie.savingsForeign, 0);
  }

  // P0-1: All locales define all 4 direction/mode savings strings with correct financial polarity.
  for (const lang of ['ru', 'uz', 'en']) {
    const calc = STRINGS[lang].calculator;
    assert.ok(calc.savingsBuyDirect('Bank', '100').includes('Bank'));
    assert.ok(calc.savingsBuyReverse('Bank', '1', 'USD').includes('USD'));
    assert.ok(calc.savingsSellDirect('Bank', '100').includes('UZS'));
    assert.ok(calc.savingsSellReverse('Bank', '1', 'USD').includes('USD'));
  }
  assert.match(STRINGS.en.calculator.savingsSellReverse('Xalq', '2.5', 'USD'), /less/i);
  assert.doesNotMatch(STRINGS.en.calculator.savingsSellReverse('Xalq', '2.5', 'USD'), /more/i);
});

test('P0-2: offline bank freshness uses actual time and rejects zero-timestamp published quotes', () => {
  const fiveDaysAgo = Date.parse('2026-12-14T12:00:00+05:00');
  const actualNow = Date.parse('2026-12-19T12:00:00+05:00');
  const cachedSnap = sanitizeBankSnapshot({
    fetchedAt: fiveDaysAgo,
    savedAt: fiveDaysAgo,
    statuses: [],
    quotes: [
      {bankId: 'hamkorbank', bankName: 'Hamkorbank', sourceHost: 'api-dbo.hamkorbank.uz', currency: 'USD', channel: 'cash', buy: 12060, sell: 12170, updatedAt: fiveDaysAgo, timestampSource: 'published'},
      {bankId: 'xalqbank', bankName: 'Xalq Banki', sourceHost: 'xb.uz', currency: 'USD', channel: 'cash', buy: 12070, sell: 12130, updatedAt: fiveDaysAgo, timestampSource: 'published'},
      {bankId: 'zero', bankName: 'ZeroTime', sourceHost: 'zero.uz', currency: 'USD', channel: 'cash', buy: 12080, sell: 12120, updatedAt: 0, timestampSource: 'published'},
    ],
  });
  assert.ok(cachedSnap);
  // Zero-timestamp quote is downgraded to 'fetched' and excluded from comparable freshness.
  const zeroQuote = cachedSnap.quotes.find(q => q.bankId === 'zero');
  assert.equal(zeroQuote.timestampSource, 'fetched');
  assert.equal(isQuoteComparableFresh(zeroQuote, actualNow), false);

  // Evaluated against actual current time (not old snapshot.fetchedAt), 5-day-old quotes are stale and get no best badges.
  for (const q of cachedSnap.quotes.filter(x => x.bankId !== 'zero')) {
    assert.equal(isQuoteStale(q, actualNow), true);
    assert.equal(isQuoteComparableFresh(q, actualNow), false);
  }
  assert.deepEqual(findBestOffers(cachedSnap.quotes, actualNow), {bestBuy: null, bestSell: null});
});

test('P0-3: malformed native alerts JSON is detected without throwing', () => {
  assert.deepEqual(parseNativeAlertsJson(undefined), []);
  assert.deepEqual(parseNativeAlertsJson(''), []);
  assert.equal(parseNativeAlertsJson('{'), null);
  assert.equal(parseNativeAlertsJson('not-json'), null);
  assert.equal(parseNativeAlertsJson('{"id":"x"}'), null);
  const valid = parseNativeAlertsJson(JSON.stringify([
    {id: 'a1', code: 'USD', type: 'above', threshold: 12500, enabled: true, armed: true},
  ]));
  assert.ok(Array.isArray(valid) && valid.length === 1 && valid[0].id === 'a1');
});

test('P0-4: monetary rounding reconciles receipts, respects reverse-buy budget and avoids negative zero', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  // Receipt reconciliation on fractional rounding boundary (100.004 + 1.004).
  const fracQuote = {
    bankId: 'b', bankName: 'Bank', sourceHost: 'bank.uz',
    currency: 'USD', channel: 'cash', buy: 100.004, sell: 100.004, updatedAt: now, timestampSource: 'published',
  };
  const buyFrac = calculateExchange({
    quote: fracQuote, direction: 'buyForeign', mode: 'direct', amount: 1, fixedFeeUzs: 0, percentFee: 1.00396,
  });
  assert.equal(buyFrac.ok, true);
  assert.equal(Math.round((buyFrac.grossUzs + buyFrac.totalFeeUzs) * 100) / 100, buyFrac.netUzs);
  assert.equal(Math.round((buyFrac.percentFeeUzs + buyFrac.fixedFeeUzs) * 100) / 100, buyFrac.totalFeeUzs);

  const sellFrac = calculateExchange({
    quote: fracQuote, direction: 'sellForeign', mode: 'direct', amount: 1, fixedFeeUzs: 0, percentFee: 1.00396,
  });
  assert.equal(sellFrac.ok, true);
  assert.equal(Math.round((sellFrac.grossUzs - sellFrac.totalFeeUzs) * 100) / 100, sellFrac.netUzs);

  // Reverse buy never exceeds budget.
  const quote = {...fracQuote, buy: 12345.67, sell: 12345.67};
  const revBuy = calculateExchange({
    quote, direction: 'buyForeign', mode: 'reverse', amount: 1_000_000, fixedFeeUzs: 0, percentFee: 0,
  });
  assert.equal(revBuy.ok, true);
  assert.equal(revBuy.foreignAmount, 81);
  assert.ok(revBuy.netUzs <= 1_000_000);
  assert.equal(Math.round((revBuy.grossUzs + revBuy.totalFeeUzs) * 100) / 100, revBuy.netUzs);

  const revBuyFees = calculateExchange({
    quote, direction: 'buyForeign', mode: 'reverse', amount: 1_000_000, fixedFeeUzs: 5000, percentFee: 1.5,
  });
  assert.equal(revBuyFees.ok, true);
  assert.ok(revBuyFees.netUzs <= 1_000_000);
  assert.equal(Math.round((revBuyFees.grossUzs + revBuyFees.totalFeeUzs) * 100) / 100, revBuyFees.netUzs);

  // Reverse sell meets or exceeds target payout and reconciles.
  const revSell = calculateExchange({
    quote, direction: 'sellForeign', mode: 'reverse', amount: 1_000_000, fixedFeeUzs: 5000, percentFee: 1.5,
  });
  assert.equal(revSell.ok, true);
  assert.ok(revSell.netUzs >= 1_000_000);
  assert.equal(Math.round((revSell.grossUzs - revSell.totalFeeUzs) * 100) / 100, revSell.netUzs);

  // Low unit rate currency keeps 4 decimal places for effectiveRate.
  const idr = calculateExchange({
    quote: {...fracQuote, currency: 'IDR', sell: 0.7035},
    direction: 'buyForeign', mode: 'direct', amount: 100, fixedFeeUzs: 0, percentFee: 0,
    cbuRate: {code: 'IDR', rate: 7.035, nominal: 10, name: 'Rupiah', nameRu: 'Рупия', diff: 0, date: '19.12.2026'},
  });
  assert.equal(idr.ok, true);
  assert.equal(idr.effectiveRate, 0.7035);
  assert.equal(Object.is(idr.diffVsCbuUzs, -0), false);
  assert.equal(Object.is(idr.diffVsCbuPct, -0), false);

  // Zero and near-zero percent values never render as −0% or +0%.
  assert.equal(formatPercent(0, 'ru'), '0%');
  assert.equal(formatPercent(-0, 'en'), '0%');
  assert.equal(formatPercent(-0.04, 'ru'), '0%');
  assert.equal(formatPercent(0.04, 'uz'), '0%');
  assert.equal(formatPercent(0.05, 'en'), '+0.1%');
});

test('P0-5: WidgetConfigActivity validates appWidgetId ownership before editing config', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'com', 'temprn', 'RateWidgets.kt'), 'utf8');
  assert.match(src, /provider\?\.packageName == packageName/);
  assert.match(src, /CompactRateWidgetProvider::class\.java\.name/);
  assert.match(src, /ExtendedRatesWidgetProvider::class\.java\.name/);
  assert.match(src, /if \(!isCompact && !isExtended\)/);
});

const {parseNativeSnapshot, selectNewerSnapshot} = require('../src/utils/api.ts');

test('P1 parity: TypeScript evaluateAlerts matches shared alert-parity.json fixture', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'alert-parity.json'), 'utf8'));
  assert.ok(fixture.cases.length >= 5);
  for (const tc of fixture.cases) {
    const res = evaluateAlerts(tc.rules, tc.rates, tc.savedAt, tc.nowMs, tc.canNotify);
    assert.deepEqual(res.triggers.map(t => t.rule.id), tc.expectedTriggerIds, `${tc.name}: trigger ids`);
    assert.equal(res.updatedRules.length, tc.expectedRules.length, `${tc.name}: rules count`);
    for (let i = 0; i < tc.expectedRules.length; i++) {
      const exp = tc.expectedRules[i];
      const act = res.updatedRules[i];
      assert.equal(act.id, exp.id, `${tc.name}: id`);
      assert.equal(act.armed, exp.armed, `${tc.name}: armed`);
      if ('lastTriggeredDate' in exp) {
        assert.equal(act.lastTriggeredDate, exp.lastTriggeredDate, `${tc.name}: lastTriggeredDate`);
      } else {
        assert.equal(act.lastTriggeredDate, undefined, `${tc.name}: no lastTriggeredDate`);
      }
      if ('baselineUnitRate' in exp) {
        assert.equal(act.baselineUnitRate, exp.baselineUnitRate, `${tc.name}: baselineUnitRate`);
      }
      if ('runtimeUpdatedAt' in exp) {
        assert.equal(act.runtimeUpdatedAt, exp.runtimeUpdatedAt, `${tc.name}: runtimeUpdatedAt`);
      }
    }
  }
});

test('P1-1/P1-2: mergeAlertRules preserves native rearming, triggers, baselines and user edits', () => {
  const stored = [
    {id: 'rearmed', code: 'USD', type: 'above', threshold: 12050, enabled: true, armed: false, lastTriggeredDate: '19.12.2026', lastTriggeredAt: 1000, runtimeUpdatedAt: 1000},
    {id: 'triggered', code: 'EUR', type: 'below', threshold: 13000, enabled: false, armed: true},
    {id: 'edited', code: 'USD', type: 'above', threshold: 12500, enabled: true, armed: true, configUpdatedAt: 4000},
    {id: 'legacy', code: 'GBP', type: 'above', threshold: 15000, enabled: true, armed: false, lastTriggeredDate: '19.12.2026', lastTriggeredAt: 1000},
  ];
  const native = [
    {id: 'rearmed', code: 'USD', type: 'above', threshold: 12050, enabled: true, armed: true, lastTriggeredDate: '19.12.2026', lastTriggeredAt: 1000, runtimeUpdatedAt: 2000},
    {id: 'triggered', code: 'EUR', type: 'below', threshold: 13000, enabled: true, armed: false, lastTriggeredDate: '20.12.2026', lastTriggeredAt: 3000, runtimeUpdatedAt: 3000},
    {id: 'edited', code: 'USD', type: 'above', threshold: 12050, enabled: true, armed: false, lastTriggeredDate: '19.12.2026', lastTriggeredAt: 1000, runtimeUpdatedAt: 2000},
    {id: 'legacy', code: 'GBP', type: 'above', threshold: 15000, enabled: true, armed: true, lastTriggeredDate: '19.12.2026', lastTriggeredAt: 1000},
  ];
  const {rules, changed} = mergeAlertRules(stored, native);
  assert.equal(changed, true);
  assert.equal(rules[0].armed, true);
  assert.equal(rules[0].runtimeUpdatedAt, 2000);
  // User enabled=false is preserved while native trigger history is adopted.
  assert.equal(rules[1].enabled, false);
  assert.equal(rules[1].armed, false);
  assert.equal(rules[1].lastTriggeredDate, '20.12.2026');
  // User config change is not overwritten by stale native runtime state.
  assert.equal(rules[2].threshold, 12500);
  assert.equal(rules[2].armed, true);
  // Legacy rearm (without runtimeUpdatedAt) is preserved.
  assert.equal(rules[3].armed, true);
});

test('P1-4: selectNewerSnapshot prefers newer native snapshot and rejects regressive or truncated feeds', () => {
  const local = {
    savedAt: 1000,
    rates: [
      {code: 'USD', rate: 12100, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 0, date: '19.12.2026'},
      {code: 'EUR', rate: 13100, nominal: 1, name: 'Euro', nameRu: 'Евро', diff: 0, date: '19.12.2026'},
    ],
  };
  const newerNativeJson = JSON.stringify({
    savedAt: 2000,
    rates: [
      {code: 'USD', rate: 12200, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 100, date: '20.12.2026'},
      {code: 'EUR', rate: 13200, nominal: 1, name: 'Euro', nameRu: 'Евро', diff: 100, date: '20.12.2026'},
    ],
  });
  const parsedNative = parseNativeSnapshot(newerNativeJson);
  assert.ok(parsedNative);
  const picked = selectNewerSnapshot(local, parsedNative);
  assert.equal(picked.fromNative, true);
  assert.equal(picked.snapshot.rates[0].date, '20.12.2026');

  // Older native snapshot does not overwrite newer local snapshot.
  const olderNative = {
    savedAt: 5000,
    rates: [
      {code: 'USD', rate: 12000, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 0, date: '18.12.2026'},
      {code: 'EUR', rate: 13000, nominal: 1, name: 'Euro', nameRu: 'Евро', diff: 0, date: '18.12.2026'},
    ],
  };
  assert.equal(selectNewerSnapshot(local, olderNative).fromNative, false);

  // Truncated 1-currency native snapshot does not overwrite multi-currency local snapshot.
  const truncatedNative = {
    savedAt: 5000,
    rates: [{code: 'USD', rate: 12200, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 100, date: '20.12.2026'}],
  };
  assert.equal(selectNewerSnapshot(local, truncatedNative).fromNative, false);
  assert.equal(parseNativeSnapshot('{bad'), null);
});

test('P1-6/P0-6: bank parsers deduplicate quotes, resolve conflicts safely, normalize units and reject anomalies', () => {
  const now = Date.parse('2026-12-19T12:00:00+05:00');
  // Duplicate Hamkorbank USD rows with different timestamps -> keeps newer published row only.
  const hamkorDup = parseHamkorbank({
    status: 'Success',
    data: [
      {currency_char: 'USD', destination_code: '2', buying_rate: 1205000, selling_rate: 1216000, sb_course: 1211867, begin_date: '2026-12-18T09:00:00+05:00'},
      {currency_char: 'USD', destination_code: '2', buying_rate: 1206000, selling_rate: 1217000, sb_course: 1211867, begin_date: '2026-12-19T09:00:00+05:00'},
      // Inverted spread (buy > sell) -> rejected.
      {currency_char: 'EUR', destination_code: '2', buying_rate: 1350000, selling_rate: 1300000, sb_course: 1310000, begin_date: '2026-12-19T09:00:00+05:00'},
      // 100x scale anomaly vs sb_course -> rejected.
      {currency_char: 'GBP', destination_code: '2', buying_rate: 15000, selling_rate: 16000, sb_course: 1550000, begin_date: '2026-12-19T09:00:00+05:00'},
    ],
  }, now);
  assert.equal(hamkorDup.length, 1);
  assert.equal(hamkorDup[0].currency, 'USD');
  assert.equal(hamkorDup[0].buy, 12060);
  // Single bank cannot win best-offer badges against itself.
  assert.deepEqual(findBestOffers(hamkorDup, now), {bestBuy: null, bestSell: null});

  // Conflicting duplicate quotes at the exact same timestamp are rejected as ambiguous.
  const conflict = dedupeBankQuotes([
    {bankId: 'x', bankName: 'X', sourceHost: 'x.uz', currency: 'USD', channel: 'cash', buy: 12000, sell: 12100, updatedAt: now, timestampSource: 'published'},
    {bankId: 'x', bankName: 'X', sourceHost: 'x.uz', currency: 'USD', channel: 'cash', buy: 12050, sell: 12150, updatedAt: now, timestampSource: 'published'},
  ]);
  assert.equal(conflict.length, 0);

  // SQB honors unit > 1 nominal scaling and rejects invalid unit.
  const sqbScaled = parseSqb({
    data: {
      offline: [
        {code: 'IDR', unit: 10, buy: 640, sell: 700},
        {code: 'USD', unit: 0, buy: 1206000, sell: 1217000},
      ],
    },
  }, now);
  assert.equal(sqbScaled.length, 1);
  assert.equal(sqbScaled[0].currency, 'IDR');
  assert.equal(sqbScaled[0].buy, 0.64);
  assert.equal(sqbScaled[0].sell, 0.7);

  // Xalq Banki preserves real wide RUB spread (50/148 vs EQUIVAL 147.47) while rejecting 100x scale corruption.
  const xb = parseXalqBank([
    {title: 'RUB', DESTINATION: 2, BUYING_RATE: 50, SELLING_RATE: 148, EQUIVAL: 147.47, DATE_BEGIN: '19.12.2026'},
    {title: 'USD', DESTINATION: 2, BUYING_RATE: 1206000, SELLING_RATE: 1217000, EQUIVAL: 12118.67, DATE_BEGIN: '19.12.2026'},
  ], now);
  assert.equal(xb.length, 1);
  assert.equal(xb[0].currency, 'RUB');
  assert.equal(xb[0].buy, 50);
});

test('P1-7: concurrent history cache writes preserve all currencies and prune evicted coveredPeriods', async t => {
  const disk = new Map();
  const memStorage = {
    getItem: async key => disk.get(key) ?? null,
    setItem: async (key, value) => {
      // Simulate async disk latency to expose read-modify-write races.
      await new Promise(resolve => setTimeout(resolve, 10));
      disk.set(key, value);
    },
  };
  const usd = {code: 'USD', rate: 12100, nominal: 1, name: 'US Dollar', nameRu: 'Доллар США', diff: 0, date: '19.12.2026'};
  const eur = {code: 'EUR', rate: 13100, nominal: 1, name: 'Euro', nameRu: 'Евро', diff: 0, date: '19.12.2026'};

  t.mock.method(globalThis, 'fetch', async url => {
    const m = /\/json\/([A-Z]{3})\/(\d{4}-\d{2}-\d{2})\//.exec(String(url));
    if (!m) return new Response(null, {status: 404});
    const [, code, iso] = m;
    const [y, mo, d] = iso.split('-');
    return Response.json([{Ccy: code, Rate: code === 'USD' ? '12050' : '13050', Nominal: '1', Date: `${d}.${mo}.${y}`}]);
  });

  await Promise.all([
    loadCurrencyHistory(memStorage, usd, '7D'),
    loadCurrencyHistory(memStorage, eur, '7D'),
  ]);

  const saved = await readHistoryCache(memStorage);
  assert.ok(saved.USD && saved.USD.points.length >= 2, 'USD history preserved');
  assert.ok(saved.EUR && saved.EUR.points.length >= 2, 'EUR history preserved');
  assert.equal(saved.USD.coveredPeriods?.['7D'], '2026-12-19');
  assert.equal(saved.EUR.coveredPeriods?.['7D'], '2026-12-19');

  // Eviction of older points invalidates 1Y coverage while keeping 7D coverage intact.
  const recentPoints = [
    {iso: '2026-12-12', date: '12.12.2026', rate: 12000, nominal: 1, unitRate: 12000},
    {iso: '2026-12-19', date: '19.12.2026', rate: 12100, nominal: 1, unitRate: 12100},
  ];
  const pruned = pruneCoveredPeriods(recentPoints, {'7D': '2026-12-19', '1Y': '2026-12-19'});
  assert.equal(pruned['7D'], '2026-12-19');
  assert.equal(pruned['1Y'], undefined);
});

test('P2: localization parity, Uzbek alert state labels, accessibility and widget edge-to-edge invariants', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  function collectKeys(obj, prefix = '') {
    return Object.entries(obj).flatMap(([k, v]) =>
      v && typeof v === 'object' ? collectKeys(v, `${prefix}${k}.`) : [`${prefix}${k}:${typeof v}`],
    ).sort();
  }
  const ruKeys = collectKeys(STRINGS.ru);
  assert.deepEqual(collectKeys(STRINGS.uz), ruKeys);
  assert.deepEqual(collectKeys(STRINGS.en), ruKeys);
  // Uzbek alert toggle state labels are states ('Yoqilgan'/'O'chirilgan'), not action verbs colliding with deleteRule.
  assert.equal(STRINGS.uz.alerts.enable, 'Yoqilgan');
  assert.equal(STRINGS.uz.alerts.disable, "O'chirilgan");
  assert.notEqual(STRINGS.uz.alerts.disable, STRINGS.uz.alerts.deleteRule);

  // SettingsScreen has no 18-currency cap and exposes switch role on alert toggles.
  const settingsSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'screens', 'SettingsScreen.tsx'), 'utf8');
  assert.doesNotMatch(settingsSrc, /\.slice\(0,\s*18\)/);
  assert.match(settingsSrc, /accessibilityRole="switch"/);

  // ExchangeCalculatorSheet labels all inputs and adapts to large fontScale.
  const calcSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'ExchangeCalculatorSheet.tsx'), 'utf8');
  assert.match(calcSrc, /accessibilityLabel=\{amountLabel\}/);
  assert.match(calcSrc, /accessibilityLabel=\{t\.calculator\.fixedFeeLabel\}/);
  assert.match(calcSrc, /accessibilityLabel=\{t\.calculator\.percentFeeLabel\}/);
  assert.match(calcSrc, /fontScale > 1\.25/);

  // WidgetConfigActivity applies systemBars + displayCutout insets for targetSdk 36.
  const widgetSrc = fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'com', 'temprn', 'RateWidgets.kt'), 'utf8');
  assert.match(widgetSrc, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(widgetSrc, /WindowInsetsCompat\.Type\.displayCutout\(\)/);
});
