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

export type SteerMode = 'tilt' | 'touch' | 'buttons';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface TouchWheelState {
  /** Current wheel angle in degrees (clockwise positive). */
  angle: number;
  /** Finger angle at the previous step, or null when not touching. */
  lastTouch: number | null;
}

/** Angle of a point around a center, clockwise from straight up, in degrees. */
export function angleAround(cx: number, cy: number, x: number, y: number): number {
  return Math.atan2(x - cx, -(y - cy)) * RAD2DEG;
}

/**
 * On-screen wheel: following the finger turns the wheel by the same angle
 * (so it can go past +-180 deg); after release it spring-returns to center.
 */
export function touchWheelStep(
  s: TouchWheelState,
  touchAngle: number | null,
  limitDeg: number,
  dt: number,
  returnDegPerSec = 540,
): TouchWheelState {
  if (touchAngle != null) {
    const delta = s.lastTouch == null ? 0 : wrapDeg(touchAngle - s.lastTouch);
    return { angle: clamp(s.angle + delta, -limitDeg, limitDeg), lastTouch: touchAngle };
  }
  const step = returnDegPerSec * dt;
  const angle = Math.abs(s.angle) <= step ? 0 : s.angle - Math.sign(s.angle) * step;
  return { angle, lastTouch: null };
}

/**
 * Left/right buttons: steering ramps toward the held side and springs back to
 * center when released. dir: -1 left, 1 right, 0 none.
 */
export function rampSteer(
  current: number,
  dir: -1 | 0 | 1,
  dt: number,
  riseRate = 1.6,
  returnRate = 3,
): number {
  if (dir !== 0) return clamp(current + dir * riseRate * dt, -1, 1);
  const step = returnRate * dt;
  return Math.abs(current) <= step ? 0 : current - Math.sign(current) * step;
}
