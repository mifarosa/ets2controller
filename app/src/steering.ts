// Pure steering math: accelerometer gravity vector -> steering value in [-1, 1].

const RAD2DEG = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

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

/**
 * Response curve for a value in [-1, 1]. softness 0 = linear; towards 100 the
 * middle gets calmer while 0 and full lock stay exactly where they are.
 * Blending with a cubic keeps some response at the center (a plain power curve
 * is flat there and feels like an extra deadzone).
 */
export function soften(value: number, softness: number): number {
  const e = clamp(softness, 0, 100) / 100;
  return (1 - e) * value + e * value * value * value;
}

/** Pedal position (0..1) -> brake output (0..1). */
export function brakeOutput(pedal: number, strength: number, softness: number): number {
  return soften(clamp(pedal, 0, 1), softness) * (clamp(strength, 0, 100) / 100);
}

/** Return-to-center speed for a spring setting of 0..100, in full locks per second. */
export function springRate(spring: number): number {
  return (clamp(spring, 0, 100) / 100) * 4;
}

/** Exponential smoothing. alpha=1 means no smoothing. */
export function smooth(prev: number, next: number, alpha: number): number {
  return prev + (next - prev) * alpha;
}

export type SteerMode = 'tilt' | 'touch' | 'buttons';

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
  return { angle: clamp(angle, -limitDeg, limitDeg), lastTouch: null };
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
