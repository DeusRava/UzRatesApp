import {NativeModules} from 'react-native';

export const appInfo = NativeModules.UzRatesDevice as {
  versionName: string;
  copy(text: string): Promise<void>;
  setLightNavigation(darkIcons: boolean): void;
} | undefined;
