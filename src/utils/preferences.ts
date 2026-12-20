import type {LanguagePreference} from './i18n.ts';

export const LANGUAGE_KEY = 'uzrates_language';
export const FAVORITES_KEY = 'uzrates_favorites';
export const LANGUAGE_KEYS: readonly LanguagePreference[] = ['system', 'ru', 'uz', 'en'];

type Reader = {getItem(key: string): Promise<string | null>};
type Writer = {setItem(key: string, value: string): Promise<void>};

export async function readLanguage(storage: Reader): Promise<LanguagePreference> {
  try {
    const saved = await storage.getItem(LANGUAGE_KEY);
    return LANGUAGE_KEYS.find(key => key === saved) ?? 'system';
  } catch {
    return 'system';
  }
}

export function saveLanguage(storage: Writer, value: LanguagePreference) {
  return storage.setItem(LANGUAGE_KEY, value);
}

export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const code = item.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && code !== 'UZS' && !seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }
  return result;
}

export async function readFavorites(storage: Reader): Promise<string[]> {
  try {
    const raw = await storage.getItem(FAVORITES_KEY);
    return raw ? sanitizeFavorites(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveFavorites(storage: Writer, codes: string[]) {
  return storage.setItem(FAVORITES_KEY, JSON.stringify(sanitizeFavorites(codes)));
}

export function toggleFavorite(favorites: string[], code: string): string[] {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized) || normalized === 'UZS') return favorites;
  return favorites.includes(normalized)
    ? favorites.filter(item => item !== normalized)
    : [...favorites, normalized];
}

export function moveFavorite(favorites: string[], code: string, direction: 'up' | 'down'): string[] {
  const index = favorites.indexOf(code);
  if (index === -1) return favorites;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= favorites.length) return favorites;
  const next = favorites.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function partitionFavorites<T extends {code: string}>(items: T[], favorites: string[]): {pinned: T[]; other: T[]} {
  if (!favorites.length) return {pinned: [], other: items};
  const byCode = new Map(items.map(item => [item.code, item]));
  const pinned: T[] = [];
  const pinnedSet = new Set<string>();
  for (const code of favorites) {
    const item = byCode.get(code);
    if (item && !pinnedSet.has(code)) {
      pinned.push(item);
      pinnedSet.add(code);
    }
  }
  const other = items.filter(item => !pinnedSet.has(item.code));
  return {pinned, other};
}
