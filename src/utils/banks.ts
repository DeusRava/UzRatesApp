export type BankChannel = 'cash' | 'card' | 'noncash';
export const BANK_CHANNELS: readonly BankChannel[] = ['cash', 'card', 'noncash'];
export type BankSort = 'bestBuy' | 'bestSell' | 'bank';
export const BANK_SORTS: readonly BankSort[] = ['bestBuy', 'bestSell', 'bank'];
export const BANKS_CACHE_KEY = 'uzrates_banks_cache_v1';

const NON_FIAT_CODES = new Set(['UZS', 'XAU', 'XAG', 'XPT', 'XPD', 'XDR']);
const STALE_AGE_MS = 48 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;
const STORAGE_TIMEOUT_MS = 2000;
const MAX_CONCURRENCY = 2;

export interface BankQuote {
  bankId: string;
  bankName: string;
  sourceHost: string;
  currency: string;
  channel: BankChannel;
  buy: number | null;
  sell: number | null;
  updatedAt: number;
  timestampSource: 'published' | 'fetched';
}

export interface BankProviderStatus {
  bankId: string;
  bankName: string;
  sourceHost: string;
  ok: boolean;
  fetchedAt: number;
}

export interface BankSnapshot {
  quotes: BankQuote[];
  statuses: BankProviderStatus[];
  savedAt: number;
  fetchedAt: number;
}

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

function positiveRate(value: unknown, divisor = 1): number | null {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) n = Number(value.trim());
  if (!Number.isFinite(n) || !(n > 0) || n > Number.MAX_SAFE_INTEGER) return null;
  const scaled = n / divisor;
  return Number.isFinite(scaled) && scaled > 0 ? Math.round(scaled * 10000) / 10000 : null;
}

function validFiatCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) && !NON_FIAT_CODES.has(code) ? code : null;
}

function parseUzDateTime(value: unknown): number {
  if (typeof value !== 'string') return 0;
  const match = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim());
  if (match) {
    const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = match;
    const ms = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:00`);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  const isoMs = Date.parse(value.trim());
  return Number.isFinite(isoMs) && isoMs > 0 ? isoMs : 0;
}

const MAX_FUTURE_DRIFT_MS = 24 * 60 * 60 * 1000;

function validQuoteSpread(buy: number | null, sell: number | null): boolean {
  return !(buy !== null && sell !== null && buy > sell);
}

function plausibleVsReference(value: number | null, reference: number | null): boolean {
  if (value === null || reference === null || !(reference > 0)) return true;
  const ratio = value / reference;
  return ratio >= 0.1 && ratio <= 5;
}

function sanitizePublishedTimestamp(published: number, fetchedAt: number): {updatedAt: number; timestampSource: 'published' | 'fetched'} {
  if (published > 0 && (fetchedAt <= 0 || published <= fetchedAt + MAX_FUTURE_DRIFT_MS)) {
    return {updatedAt: published, timestampSource: 'published'};
  }
  return {updatedAt: fetchedAt, timestampSource: 'fetched'};
}

/**
 * Deduplicates quotes by (bankId, channel, currency).
 * Prefers 'published' over 'fetched', then newer updatedAt.
 * If two duplicates have identical timestampSource and updatedAt but different rates,
 * the key is rejected as ambiguous financial data.
 */
export function dedupeBankQuotes(quotes: BankQuote[]): BankQuote[] {
  const byKey = new Map<string, BankQuote | null>();
  for (const quote of quotes) {
    const key = `${quote.bankId}:${quote.channel}:${quote.currency}`;
    if (!byKey.has(key)) {
      byKey.set(key, quote);
      continue;
    }
    const existing = byKey.get(key);
    if (existing === null || existing === undefined) {
      // Previously conflicted at same timestamp; a strictly newer published timestamp may still supersede it? No, reject ambiguous duplicate set.
      continue;
    }
    if (existing.buy === quote.buy && existing.sell === quote.sell &&
        existing.updatedAt === quote.updatedAt && existing.timestampSource === quote.timestampSource) {
      continue;
    }
    const existingPublished = existing.timestampSource === 'published';
    const quotePublished = quote.timestampSource === 'published';
    if (quotePublished !== existingPublished) {
      if (quotePublished) byKey.set(key, quote);
      continue;
    }
    if (quote.updatedAt !== existing.updatedAt) {
      if (quote.updatedAt > existing.updatedAt) byKey.set(key, quote);
      continue;
    }
    // Same timestampSource & updatedAt with conflicting rates -> ambiguous, reject both.
    byKey.set(key, null);
  }
  const result: BankQuote[] = [];
  for (const value of byKey.values()) {
    if (value !== null) result.push(value);
  }
  return result;
}

export function parseHamkorbank(json: unknown, fetchedAt: number): BankQuote[] {
  if (!json || typeof json !== 'object') throw Error('Invalid Hamkorbank response');
  const body = json as Record<string, unknown>;
  if (body.status !== 'Success' || !Array.isArray(body.data)) throw Error('Invalid Hamkorbank payload');
  const quotes: BankQuote[] = [];
  for (const raw of body.data) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const currency = validFiatCode(row.currency_char);
    const dst = String(row.destination_code ?? '');
    const channel: BankChannel | null = dst === '2' ? 'cash' : dst === '7' ? 'card' : null;
    if (!currency || !channel) continue;
    // Verified live contract: Hamkorbank rates & sb_course are in tiyin (1/100 UZS) per 1 unit.
    const buy = positiveRate(row.buying_rate, 100);
    const sell = positiveRate(row.selling_rate, 100);
    if ((buy === null && sell === null) || !validQuoteSpread(buy, sell)) continue;
    const refRate = positiveRate(row.sb_course, 100);
    if (!plausibleVsReference(buy, refRate) || !plausibleVsReference(sell, refRate)) continue;
    const published = parseUzDateTime(row.begin_date) || parseUzDateTime(row.created_at);
    const ts = sanitizePublishedTimestamp(published, fetchedAt);
    quotes.push({
      bankId: 'hamkorbank',
      bankName: 'Hamkorbank',
      sourceHost: 'api-dbo.hamkorbank.uz',
      currency,
      channel,
      buy,
      sell,
      updatedAt: ts.updatedAt,
      timestampSource: ts.timestampSource,
    });
  }
  const deduped = dedupeBankQuotes(quotes);
  if (!deduped.length) throw Error('Empty Hamkorbank quotes');
  return deduped;
}

export function parseSqb(json: unknown, fetchedAt: number): BankQuote[] {
  if (!json || typeof json !== 'object') throw Error('Invalid SQB response');
  const data = (json as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') throw Error('Invalid SQB payload');
  const groups = data as Record<string, unknown>;
  // Verified live contract: offline & juridic are in tiyin (/100); online is in UZS (/1).
  const mapping: Array<[string, BankChannel, number]> = [
    ['offline', 'cash', 100],
    ['online', 'card', 1],
    ['juridic', 'noncash', 100],
  ];
  const quotes: BankQuote[] = [];
  for (const [key, channel, divisor] of mapping) {
    const list = groups[key];
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as Record<string, unknown>;
      const currency = validFiatCode(row.code);
      if (!currency) continue;
      let unit = 1;
      if (row.unit !== undefined && row.unit !== null) {
        const parsedUnit = positiveRate(row.unit, 1);
        if (parsedUnit === null || !Number.isSafeInteger(parsedUnit) || parsedUnit > 10000) continue;
        unit = parsedUnit;
      }
      const scale = divisor * unit;
      const buy = positiveRate(row.buy, scale);
      const sell = positiveRate(row.sell, scale);
      if ((buy === null && sell === null) || !validQuoteSpread(buy, sell)) continue;
      quotes.push({
        bankId: 'sqb',
        bankName: 'SQB',
        sourceHost: 'sqb.uz',
        currency,
        channel,
        buy,
        sell,
        updatedAt: fetchedAt,
        timestampSource: 'fetched',
      });
    }
  }
  const deduped = dedupeBankQuotes(quotes);
  if (!deduped.length) throw Error('Empty SQB quotes');
  return deduped;
}

export function parseXalqBank(json: unknown, fetchedAt: number): BankQuote[] {
  if (!Array.isArray(json)) throw Error('Invalid Xalq Banki response');
  const quotes: BankQuote[] = [];
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const currency = validFiatCode(row.title);
    const dst = Number(row.DESTINATION);
    const channel: BankChannel | null = dst === 2 ? 'cash' : dst === 5 ? 'noncash' : dst === 7 ? 'card' : null;
    if (!currency || !channel) continue;
    // Verified live contract: BUYING_RATE, SELLING_RATE & EQUIVAL (CBU ref) are in UZS (/1) per 1 unit.
    const buy = positiveRate(row.BUYING_RATE, 1);
    const sell = positiveRate(row.SELLING_RATE, 1);
    if ((buy === null && sell === null) || !validQuoteSpread(buy, sell)) continue;
    const refRate = positiveRate(row.EQUIVAL, 1);
    if (!plausibleVsReference(buy, refRate) || !plausibleVsReference(sell, refRate)) continue;
    const published = parseUzDateTime(row.DATE_BEGIN);
    const ts = sanitizePublishedTimestamp(published, fetchedAt);
    quotes.push({
      bankId: 'xalqbank',
      bankName: 'Xalq Banki',
      sourceHost: 'xb.uz',
      currency,
      channel,
      buy,
      sell,
      updatedAt: ts.updatedAt,
      timestampSource: ts.timestampSource,
    });
  }
  const deduped = dedupeBankQuotes(quotes);
  if (!deduped.length) throw Error('Empty Xalq Banki quotes');
  return deduped;
}

export interface BankProvider {
  bankId: string;
  bankName: string;
  sourceHost: string;
  url: string;
  parse(json: unknown, fetchedAt: number): BankQuote[];
}

export const BANK_PROVIDERS: readonly BankProvider[] = [
  {
    bankId: 'hamkorbank',
    bankName: 'Hamkorbank',
    sourceHost: 'api-dbo.hamkorbank.uz',
    url: 'https://api-dbo.hamkorbank.uz/webflow/v1/exchanges',
    parse: parseHamkorbank,
  },
  {
    bankId: 'sqb',
    bankName: 'SQB',
    sourceHost: 'sqb.uz',
    url: 'https://sqb.uz/api/site-kurs-api/',
    parse: parseSqb,
  },
  {
    bankId: 'xalqbank',
    bankName: 'Xalq Banki',
    sourceHost: 'xb.uz',
    url: 'https://xb.uz/api/v1/external/client/default?_f=json&_l=ru',
    parse: parseXalqBank,
  },
];

export function isQuoteStale(quote: BankQuote, nowMs: number): boolean {
  if (!quote.updatedAt || nowMs <= quote.updatedAt) return false;
  return nowMs - quote.updatedAt > STALE_AGE_MS;
}

export function isQuoteFreshnessUnverified(quote: BankQuote): boolean {
  return quote.timestampSource !== 'published';
}

export function isQuoteComparableFresh(quote: BankQuote, nowMs: number): boolean {
  return quote.timestampSource === 'published' && quote.updatedAt > 0 && !isQuoteStale(quote, nowMs);
}

export function findBestOffers(quotes: BankQuote[], nowMs: number): {bestBuy: number | null; bestSell: number | null} {
  const verifiedFresh = quotes.filter(q => isQuoteComparableFresh(q, nowMs));
  const buys = verifiedFresh.map(q => q.buy).filter((v): v is number => v !== null);
  const sells = verifiedFresh.map(q => q.sell).filter((v): v is number => v !== null);
  return {
    bestBuy: buys.length >= 2 ? Math.max(...buys) : null,
    bestSell: sells.length >= 2 ? Math.min(...sells) : null,
  };
}

export function filterAndSortBankQuotes(
  quotes: BankQuote[],
  channel: BankChannel,
  currency: string,
  search: string,
  sort: BankSort,
  nowMs: number,
): BankQuote[] {
  const q = search.trim().toUpperCase();
  const list = quotes.filter(item =>
    item.channel === channel &&
    item.currency === currency &&
    (!q || item.bankName.toUpperCase().includes(q) || item.sourceHost.toUpperCase().includes(q)),
  );
  function freshnessRank(item: BankQuote) {
    if (isQuoteStale(item, nowMs)) return 2;
    if (isQuoteFreshnessUnverified(item)) return 1;
    return 0;
  }
  return list.slice().sort((a, b) => {
    if (sort === 'bank') return a.bankName.localeCompare(b.bankName);
    const rankDiff = freshnessRank(a) - freshnessRank(b);
    if (rankDiff !== 0) return rankDiff;
    if (sort === 'bestBuy') {
      if (a.buy === null && b.buy === null) return a.bankName.localeCompare(b.bankName);
      if (a.buy === null) return 1;
      if (b.buy === null) return -1;
      return b.buy - a.buy || a.bankName.localeCompare(b.bankName);
    }
    if (a.sell === null && b.sell === null) return a.bankName.localeCompare(b.bankName);
    if (a.sell === null) return 1;
    if (b.sell === null) return -1;
    return a.sell - b.sell || a.bankName.localeCompare(b.bankName);
  });
}

export function availableBankCurrencies(quotes: BankQuote[], channel: BankChannel, priority: readonly string[]): string[] {
  const set = new Set<string>();
  for (const item of quotes) {
    if (item.channel === channel) set.add(item.currency);
  }
  return Array.from(set).sort((a, b) => {
    const ia = priority.indexOf(a);
    const ib = priority.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

async function bounded<T>(work: Promise<T>, ms: number, controller?: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('Timeout'));
        controller?.abort();
      }, ms);
    })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function sanitizeBankSnapshot(raw: unknown): BankSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.quotes)) return null;
  const quotes: BankQuote[] = [];
  for (const item of obj.quotes) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const currency = validFiatCode(r.currency);
    const channel = BANK_CHANNELS.find(c => c === r.channel);
    const buy = r.buy === null ? null : positiveRate(r.buy, 1);
    const sell = r.sell === null ? null : positiveRate(r.sell, 1);
    if (!currency || !channel || (buy === null && sell === null) || !validQuoteSpread(buy, sell)) continue;
    if (typeof r.bankId !== 'string' || typeof r.bankName !== 'string' || typeof r.sourceHost !== 'string') continue;
    const updatedAt = typeof r.updatedAt === 'number' && Number.isSafeInteger(r.updatedAt) && r.updatedAt > 0 ? r.updatedAt : 0;
    const timestampSource = r.timestampSource === 'published' && updatedAt > 0 ? 'published' : 'fetched';
    quotes.push({bankId: r.bankId, bankName: r.bankName, sourceHost: r.sourceHost, currency, channel, buy, sell, updatedAt, timestampSource});
  }
  const deduped = dedupeBankQuotes(quotes);
  if (!deduped.length) return null;
  const savedAt = typeof obj.savedAt === 'number' && Number.isSafeInteger(obj.savedAt) && obj.savedAt > 0 ? obj.savedAt : 0;
  const fetchedAt = typeof obj.fetchedAt === 'number' && Number.isSafeInteger(obj.fetchedAt) && obj.fetchedAt > 0 ? obj.fetchedAt : savedAt;
  const statuses: BankProviderStatus[] = Array.isArray(obj.statuses)
    ? obj.statuses
      .filter((s): s is BankProviderStatus => Boolean(s && typeof s === 'object' && typeof (s as BankProviderStatus).bankId === 'string'))
      .map(s => ({
        bankId: s.bankId,
        bankName: typeof s.bankName === 'string' ? s.bankName : s.bankId,
        sourceHost: typeof s.sourceHost === 'string' ? s.sourceHost : '',
        ok: Boolean(s.ok),
        fetchedAt: typeof s.fetchedAt === 'number' && Number.isSafeInteger(s.fetchedAt) ? s.fetchedAt : 0,
      }))
    : [];
  return {quotes: deduped, statuses, savedAt, fetchedAt};
}

export async function restoreBankRates(storage: Storage): Promise<BankSnapshot> {
  try {
    const raw = await bounded(storage.getItem(BANKS_CACHE_KEY), STORAGE_TIMEOUT_MS);
    const parsed = raw ? sanitizeBankSnapshot(JSON.parse(raw)) : null;
    return parsed ?? {quotes: [], statuses: [], savedAt: 0, fetchedAt: 0};
  } catch {
    return {quotes: [], statuses: [], savedAt: 0, fetchedAt: 0};
  }
}

async function fetchProvider(provider: BankProvider): Promise<{quotes: BankQuote[]; status: BankProviderStatus}> {
  const controller = new AbortController();
  const fetchedAt = Date.now();
  try {
    const quotes = await bounded((async () => {
      const response = await fetch(provider.url, {signal: controller.signal, headers: {Accept: 'application/json'}});
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const json = await response.json();
      return provider.parse(json, fetchedAt);
    })(), REQUEST_TIMEOUT_MS, controller);
    return {
      quotes,
      status: {bankId: provider.bankId, bankName: provider.bankName, sourceHost: provider.sourceHost, ok: true, fetchedAt},
    };
  } catch {
    return {
      quotes: [],
      status: {bankId: provider.bankId, bankName: provider.bankName, sourceHost: provider.sourceHost, ok: false, fetchedAt: 0},
    };
  }
}

let pendingBanksRefresh: Promise<BankSnapshot> | undefined;

export function refreshBankRates(
  storage: Storage,
  previous: BankSnapshot = {quotes: [], statuses: [], savedAt: 0, fetchedAt: 0},
  providers: readonly BankProvider[] = BANK_PROVIDERS,
): Promise<BankSnapshot> {
  if (pendingBanksRefresh) return pendingBanksRefresh;
  pendingBanksRefresh = (async () => {
    const results: Array<{quotes: BankQuote[]; status: BankProviderStatus}> = new Array(providers.length);
    let cursor = 0;
    async function worker() {
      while (cursor < providers.length) {
        const index = cursor++;
        results[index] = await fetchProvider(providers[index]);
      }
    }
    const count = Math.min(MAX_CONCURRENCY, providers.length);
    await Promise.all(Array.from({length: count}, () => worker()));

    const anyOk = results.some(r => r.status.ok);
    if (!anyOk) throw Error('All bank providers unavailable');

    const now = Date.now();
    // Preserve previous cached quotes ONLY for providers that failed independently, keeping their original timestamps.
    const quotes: BankQuote[] = [];
    for (const res of results) {
      if (res.status.ok) {
        quotes.push(...res.quotes);
      } else {
        quotes.push(...previous.quotes.filter(q => q.bankId === res.status.bankId));
      }
    }
    const statuses = results.map(r => r.status);
    const snapshot: BankSnapshot = {quotes, statuses, savedAt: now, fetchedAt: now};
    try {
      await bounded(storage.setItem(BANKS_CACHE_KEY, JSON.stringify(snapshot)), STORAGE_TIMEOUT_MS);
      return snapshot;
    } catch {
      return {...snapshot, savedAt: 0};
    }
  })().finally(() => {
    pendingBanksRefresh = undefined;
  });
  return pendingBanksRefresh;
}
