// Settings shape, defaults and limits. Pure (no storage, no React) so it can be unit tested.

import type { SteerMode } from './steering';

export interface Settings {
  address: string; // PC address, e.g. 192.168.1.20 or 192.168.1.20:8765
  pin: string;
  steerMode: SteerMode;
  /** Tilt: phone rotation from center to full lock (total = 2x). */
  rangeDeg: number;
  /** On-screen wheel: rotation from center to full lock (total = 2x). */
  wheelRangeDeg: number;
  /** Tilt: rotation ignored around the center, in degrees. */
  deadzoneDeg: number;
  /** 0 = linear steering, higher = calmer around the center (full lock is unchanged). */
  steerSoftness: number;
  /** How fast the wheel / arrows return to center, in percent. 0 = stays where you leave it. */
  spring: number;
  /** Brake output with the pedal fully pressed, in percent. */
  brakeStrength: number;
  /** 0 = linear brake, higher = gentler light presses. */
  brakeSoftness: number;
  haptics: boolean;
  invert: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  address: '',
  pin: '',
  steerMode: 'tilt',
  rangeDeg: 135,
  wheelRangeDeg: 270,
  deadzoneDeg: 3,
  steerSoftness: 50,
  spring: 50,
  brakeStrength: 100,
  brakeSoftness: 40,
  haptics: true,
  invert: false,
};

export type NumericKey =
  | 'rangeDeg'
  | 'wheelRangeDeg'
  | 'deadzoneDeg'
  | 'steerSoftness'
  | 'spring'
  | 'brakeStrength'
  | 'brakeSoftness';

export const LIMITS: Record<NumericKey, { min: number; max: number; step: number }> = {
  rangeDeg: { min: 45, max: 180, step: 15 },
  wheelRangeDeg: { min: 90, max: 540, step: 45 },
  deadzoneDeg: { min: 0, max: 10, step: 1 },
  steerSoftness: { min: 0, max: 90, step: 10 },
  spring: { min: 0, max: 100, step: 10 },
  brakeStrength: { min: 30, max: 100, step: 10 },
  brakeSoftness: { min: 0, max: 90, step: 10 },
};

const NUMERIC_KEYS = Object.keys(LIMITS) as NumericKey[];
const STEER_MODES: SteerMode[] = ['tilt', 'touch', 'buttons'];

/** Value after pressing + (dir 1) or - (dir -1), kept inside the limits. */
export function stepSetting(s: Settings, key: NumericKey, dir: 1 | -1): Settings {
  const { min, max, step } = LIMITS[key];
  return { ...s, [key]: Math.max(min, Math.min(max, s[key] + dir * step)) };
}

/** Defaults for the steering / pedal feel; keeps the PC address, PIN and steering mode. */
export function resetTuning(s: Settings): Settings {
  return { ...DEFAULT_SETTINGS, address: s.address, pin: s.pin, steerMode: s.steerMode };
}

/** Merge stored JSON over the defaults, dropping anything missing, mistyped or out of range. */
export function sanitizeSettings(raw: unknown): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.address === 'string') out.address = r.address;
  if (typeof r.pin === 'string') out.pin = r.pin;
  if (typeof r.haptics === 'boolean') out.haptics = r.haptics;
  if (typeof r.invert === 'boolean') out.invert = r.invert;
  if (STEER_MODES.includes(r.steerMode as SteerMode)) out.steerMode = r.steerMode as SteerMode;
  for (const key of NUMERIC_KEYS) {
    const v = r[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    out[key] = Math.max(LIMITS[key].min, Math.min(LIMITS[key].max, v));
  }
  return out;
}
