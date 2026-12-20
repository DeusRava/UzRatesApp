export type PaletteName = 'dark' | 'light' | 'amoled';
export type ThemePreference = PaletteName | 'system';
export const THEME_KEY = 'uzrates_theme';
export const THEME_OPTIONS = [
  ['system', 'Системная'],
  ['dark', 'Тёмная'],
  ['light', 'Светлая'],
  ['amoled', 'AMOLED'],
] as const;

export async function readTheme(storage: {getItem(key: string): Promise<string | null>}): Promise<ThemePreference> {
  try {
    const saved = await storage.getItem(THEME_KEY);
    return THEME_OPTIONS.find(([key]) => key === saved)?.[0] ?? 'system';
  } catch {
    return 'system';
  }
}

export function saveTheme(storage: {setItem(key: string, value: string): Promise<void>}, value: ThemePreference) {
  return storage.setItem(THEME_KEY, value);
}

export function resolveTheme(preference: ThemePreference, scheme: 'light' | 'dark' | null | undefined): PaletteName {
  return preference === 'system' ? (scheme === 'light' ? 'light' : 'dark') : preference;
}
