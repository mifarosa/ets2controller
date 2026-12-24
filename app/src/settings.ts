import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from './settingsModel';

const KEY = 'ets2wheel.settings.v1';

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Persisting is best-effort.
  }
}
