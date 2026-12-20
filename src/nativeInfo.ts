import {NativeModules} from 'react-native';

export const appInfo = NativeModules.UzRatesDevice as {
  versionName: string;
  locale?: string;
  getLocale?: () => Promise<string>;
  copy(text: string): Promise<void>;
  setLightNavigation(darkIcons: boolean): void;
  syncRatesSnapshot?(json: string): Promise<void>;
  syncAlerts?(json: string): Promise<void>;
  syncSettings?(language: string, theme: string, intervalMinutes: number): Promise<void>;
  getNativeStatus?(): Promise<{widgetCount: number; alertsJson: string}>;
  consumePendingCurrency?(): Promise<string | null>;
} | undefined;
