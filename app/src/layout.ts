// Screen layout for the wheel UI. Pure so it can be unit tested and shared by
// rendering and touch hit-testing.

import type { SteerMode } from './steering';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ZoneKind = 'pedal' | 'btn' | 'ui' | 'hold' | 'wheel';

export interface Zone {
  id: string; // pedal: 'gas' | 'brake'; btn: protocol button id; ui: action name
  kind: ZoneKind;
  label: string;
  rect: Rect;
}

export interface Layout {
  zones: Zone[];
  /** Where the wheel picture is drawn. */
  wheel: Rect;
  /** Where the connection status text goes. */
  status: Rect;
}

export const MODES: SteerMode[] = ['tilt', 'touch', 'buttons'];
export const MODE_LABEL: Record<SteerMode, string> = {
  tilt: 'Tilt',
  touch: 'Wheel',
  buttons: 'Arrows',
};

interface Cell {
  id: string;
  kind: 'btn' | 'ui';
  label: string;
}
const b = (id: string, label: string): Cell => ({ id, kind: 'btn', label });

const center: Cell = { id: 'center', kind: 'ui', label: 'Center' };

// Protocol button ids; the PC side maps them to keys or gamepad buttons
// (server/mapper.py). 12 slots per page, row-major. The grid has 4 columns in
// tilt mode and 3 otherwise, so -/+ pairs sit in slots (0,1), (4,5) or (6,7),
// which share a row in both.
export const PAGES: (Cell | null)[][] = [
  [
    b('lights', 'Lights'), b('highBeam', 'High beam'), b('wipers', 'Wipers'), b('engine', 'Engine'),
    b('gearDown', 'Gear −'), b('gearUp', 'Gear +'), b('retarderDown', 'Retarder −'), b('retarderUp', 'Retarder +'),
    b('parkBrake', 'Park'), b('engineBrake', 'Engine brake'), b('cruise', 'Cruise'), center,
  ],
  [
    b('lookLeft', '◀ Look'), b('lookRight', 'Look ▶'), b('lightFlash', 'Flash'), b('airHorn', 'Air horn'),
    b('cruiseDown', 'Cruise −'), b('cruiseUp', 'Cruise +'), b('trailer', 'Trailer'), b('liftAxle', 'Lift axle'),
    b('diffLock', 'Diff lock'), b('beacon', 'Beacon'), b('dashDisplay', 'Dash'), center,
  ],
  [
    b('cam1', 'Cam 1'), b('cam2', 'Cam 2'), b('cam3', 'Cam 3'), b('cam4', 'Cam 4'),
    b('cam5', 'Cam 5'), b('cam6', 'Cam 6'), b('cam7', 'Cam 7'), b('cam8', 'Cam 8'),
    b('mirrors', 'Mirrors'), b('map', 'Map'), b('cbRadio', 'CB talk'), center,
  ],
];
export const PAGE_COUNT = PAGES.length;

/** True for the always-visible buttons next to the pedals (drawn with their own style). */
export const isQuick = (id: string): boolean => id in QUICK;

// Always-visible buttons placed right next to the pedals, where the thumbs rest.
const QUICK: Record<string, string> = {
  blinkerLeft: '◀ Signal',
  blinkerRight: 'Signal ▶',
  horn: 'Horn',
  hazard: '⚠ Hazard',
};

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface LayoutOptions {
  mode: SteerMode;
  page: number;
  /** Safe-area insets (notch / Dynamic Island / home indicator). */
  insets?: Insets;
}

/** Apple HIG minimum touch target. */
export const MIN_TARGET = 44;

export function layoutZones(width: number, height: number, opts: LayoutOptions): Layout {
  const { mode, page, insets = { top: 0, bottom: 0, left: 0, right: 0 } } = opts;
  const gap = 10;
  const margin = 12;
  const sideL = insets.left + margin;
  const sideR = insets.right + margin;
  const top = insets.top + margin;
  const bottom = height - insets.bottom - margin;
  const barH = MIN_TARGET;
  const zones: Zone[] = [];

  // Top bar: status text on the left, page tabs / mode / exit on the right.
  let x = width - sideR;
  const bar = (id: string, label: string, w: number) => {
    x -= w;
    zones.push({ id, kind: 'ui', label, rect: { x, y: top, w, h: barH } });
    x -= 6;
  };
  bar('exit', 'Exit', 64);
  bar('settings', 'Settings', 80);
  bar('mode', MODE_LABEL[mode], 76);
  for (let i = PAGE_COUNT - 1; i >= 0; i--) bar(`page${i}`, String(i + 1), MIN_TARGET);
  const status: Rect = { x: sideL, y: top, w: Math.max(60, x - sideL), h: barH };

  const yc = top + barH + gap;
  const contentH = bottom - yc;

  // Stack the given quick buttons evenly inside a column.
  const addQuick = (ids: string[], col: Rect) => {
    const h = (col.h - gap * (ids.length - 1)) / ids.length;
    ids.forEach((id, i) => {
      zones.push({ id, kind: 'btn', label: QUICK[id], rect: { x: col.x, y: col.y + i * (h + gap), w: col.w, h } });
    });
  };
  const cols = mode === 'tilt' ? 4 : 3;
  let gridRect: Rect;
  let wheel: Rect;

  if (mode === 'tilt') {
    // [brake][ wheel picture + button grid ][gas]
    const pedalW = Math.max(90, width * 0.15);
    const brake: Rect = { x: sideL, y: yc, w: pedalW, h: contentH };
    const gas: Rect = { x: width - sideR - pedalW, y: yc, w: pedalW, h: contentH };
    zones.push({ id: 'brake', kind: 'pedal', label: 'BRAKE', rect: brake });
    zones.push({ id: 'gas', kind: 'pedal', label: 'GAS', rect: gas });
    const quickW = Math.max(MIN_TARGET + 8, width * 0.09);
    addQuick(['blinkerLeft', 'horn'], { x: brake.x + pedalW + gap, y: yc, w: quickW, h: contentH });
    addQuick(['blinkerRight', 'hazard'], { x: gas.x - gap - quickW, y: yc, w: quickW, h: contentH });
    const midX = brake.x + pedalW + gap + quickW + gap;
    const midW = gas.x - gap - quickW - gap - midX;
    const gridH = contentH * 0.7;
    gridRect = { x: midX, y: bottom - gridH, w: midW, h: gridH };
    const regionH = contentH - gridH - gap;
    const size = Math.max(40, Math.min(midW * 0.5, regionH));
    wheel = { x: midX + (midW - size) / 2, y: yc + (regionH - size) / 2, w: size, h: size };
  } else {
    // [steering area][button grid][brake][gas]
    const pedalW = Math.max(70, width * 0.11);
    const gas: Rect = { x: width - sideR - pedalW, y: yc, w: pedalW, h: contentH };
    const brake: Rect = { x: gas.x - gap - pedalW, y: yc, w: pedalW, h: contentH };
    zones.push({ id: 'brake', kind: 'pedal', label: 'BRAKE', rect: brake });
    zones.push({ id: 'gas', kind: 'pedal', label: 'GAS', rect: gas });
    // [steering][grid][signals/horn][brake][gas]: right thumb reaches the quick column from the pedals.
    const quickW = Math.max(MIN_TARGET + 8, width * 0.085);
    const quick: Rect = { x: brake.x - gap - quickW, y: yc, w: quickW, h: contentH };
    addQuick(['blinkerLeft', 'blinkerRight', 'horn', 'hazard'], quick);
    const steer: Rect = { x: sideL, y: yc, w: width * 0.3, h: contentH };
    const gx = steer.x + steer.w + gap;
    gridRect = { x: gx, y: yc, w: quick.x - gap * 1.6 - gx, h: contentH };
    const size = Math.min(steer.w, contentH);
    if (mode === 'touch') {
      zones.push({ id: 'wheel', kind: 'wheel', label: '', rect: steer });
      wheel = { x: steer.x + (steer.w - size) / 2, y: yc + (contentH - size) / 2, w: size, h: size };
    } else {
      // Narrow side buttons leave the middle free for the wheel picture.
      const half = steer.w * 0.31;
      zones.push({ id: 'steerLeft', kind: 'hold', label: '◀', rect: { ...steer, w: half } });
      zones.push({ id: 'steerRight', kind: 'hold', label: '▶', rect: { ...steer, x: steer.x + steer.w - half, w: half } });
      const s = Math.max(40, Math.min(size * 0.5, steer.w - 2 * half - 12));
      wheel = { x: steer.x + (steer.w - s) / 2, y: yc + (contentH - s) / 2, w: s, h: s };
    }
  }

  const rows = 12 / cols;
  const cellW = (gridRect.w - gap * (cols - 1)) / cols;
  const cellH = (gridRect.h - gap * (rows - 1)) / rows;
  (PAGES[Math.max(0, Math.min(PAGE_COUNT - 1, page))] ?? []).forEach((cell, i) => {
    if (!cell) return;
    const r = Math.floor(i / cols);
    const c = i % cols;
    zones.push({
      ...cell,
      rect: { x: gridRect.x + c * (cellW + gap), y: gridRect.y + r * (cellH + gap), w: cellW, h: cellH },
    });
  });

  return { zones, wheel, status };
}
