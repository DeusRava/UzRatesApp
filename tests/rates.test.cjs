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
  assert.deepEqual(await refreshRates({setItem:async () => {throw Error('full');}}), {rates,savedAt:0});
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
