import AsyncStorage from '@react-native-async-storage/async-storage';

import type { SteerMode } from './steering';

export interface Settings {
  address: string; // PC address, e.g. 192.168.1.20 or 192.168.1.20:8765
  pin: string;
  rangeDeg: number; // wheel rotation from center to full lock (total = 2x)
  steerMode: SteerMode;
  invert: boolean;
}

export const DEFAULT_SETTINGS: Settings = { address: '', pin: '', rangeDeg: 135, steerMode: 'tilt', invert: false };

const KEY = 'ets2wheel.settings.v1';

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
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
