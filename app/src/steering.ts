// Pure steering math: accelerometer gravity vector -> steering value in [-1, 1].

const RAD2DEG = 180 / Math.PI;

export interface SteerConfig {
  /** Wheel rotation (degrees from center) that maps to full lock. */
  rangeDeg: number;
  /** Rotation ignored around the center. */
  deadzoneDeg: number;
  invert: boolean;
}

/** Wrap an angle into [-180, 180). */
export function wrapDeg(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/**
 * Roll angle of the phone about the axis perpendicular to its screen.
 * `sign` (+1 / -1) is captured at calibration from the x gravity component so
 * both landscape orientations give the same turning direction.
 */
export function rollDeg(x: number, y: number, sign: 1 | -1): number {
  return Math.atan2(y * sign, x * sign) * RAD2DEG;
}

export function steerFrom(angleDeg: number, centerDeg: number, cfg: SteerConfig): number {
  let d = wrapDeg(angleDeg - centerDeg);
  if (cfg.invert) d = -d;
  const a = Math.abs(d);
  if (a <= cfg.deadzoneDeg) return 0;
  // Rescale so the output starts at 0 right after the deadzone.
  const scaled = (a - cfg.deadzoneDeg) / Math.max(1, cfg.rangeDeg - cfg.deadzoneDeg);
  return Math.sign(d) * Math.min(1, scaled);
}

/** Exponential smoothing. alpha=1 means no smoothing. */
export function smooth(prev: number, next: number, alpha: number): number {
  return prev + (next - prev) * alpha;
}
