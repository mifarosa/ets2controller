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

// Protocol button ids; the PC side maps them to keys (server/keys.json) or
// gamepad buttons (server/mapper.py). 12 slots per page, row-major.
export const PAGES: (Cell | null)[][] = [
  [
    b('blinkerLeft', '◀ Left'), b('hazard', '⚠ Hazard'), b('blinkerRight', 'Right ▶'), b('horn', 'Horn'),
    b('lights', 'Lights'), b('highBeam', 'High beam'), b('wipers', 'Wipers'), b('engine', 'Engine'),
    b('gearDown', 'Gear −'), b('gearUp', 'Gear +'), b('parkBrake', 'Park'), { id: 'center', kind: 'ui', label: 'Center' },
  ],
  [
    b('airHorn', 'Air horn'), b('lightFlash', 'Flash'), b('cruise', 'Cruise'), b('trailer', 'Trailer'),
    b('beacon', 'Beacon'), b('cabLight', 'Cab light'), null, null,
    null, null, null, { id: 'center', kind: 'ui', label: 'Center' },
  ],
  [
    b('cam1', 'Cam 1'), b('cam2', 'Cam 2'), b('cam3', 'Cam 3'), b('cam4', 'Cam 4'),
    b('cam5', 'Cam 5'), b('cam6', 'Cam 6'), null, null,
    null, null, null, { id: 'center', kind: 'ui', label: 'Center' },
  ],
];
export const PAGE_COUNT = PAGES.length;

export interface LayoutOptions {
  mode: SteerMode;
  page: number;
  sideInset?: number;
}

export function layoutZones(width: number, height: number, opts: LayoutOptions): Layout {
  const { mode, page, sideInset = 32 } = opts;
  const gap = 12;
  const top = height * 0.06;
  const bottom = height * 0.94;
  const barH = Math.max(34, height * 0.1);
  const zones: Zone[] = [];

  // Top bar: status text on the left, page tabs / mode / exit on the right.
  let x = width - sideInset;
  const bar = (id: string, label: string, w: number) => {
    x -= w;
    zones.push({ id, kind: 'ui', label, rect: { x, y: top, w, h: barH } });
    x -= 6;
  };
  bar('exit', 'Exit', 60);
  bar('mode', MODE_LABEL[mode], 70);
  for (let i = PAGE_COUNT - 1; i >= 0; i--) bar(`page${i}`, String(i + 1), 36);
  const status: Rect = { x: sideInset, y: top, w: Math.max(60, x - sideInset), h: barH };

  const yc = top + barH + gap;
  const contentH = bottom - yc;
  const cols = mode === 'tilt' ? 4 : 3;
  let gridRect: Rect;
  let wheel: Rect;

  if (mode === 'tilt') {
    // [brake][ wheel picture + button grid ][gas]
    const pedalW = Math.max(90, width * 0.16);
    const brake: Rect = { x: sideInset, y: yc, w: pedalW, h: contentH };
    const gas: Rect = { x: width - sideInset - pedalW, y: yc, w: pedalW, h: contentH };
    zones.push({ id: 'brake', kind: 'pedal', label: 'BRAKE', rect: brake });
    zones.push({ id: 'gas', kind: 'pedal', label: 'GAS', rect: gas });
    const midX = brake.x + pedalW + gap;
    const midW = gas.x - gap - midX;
    const gridH = contentH * 0.64;
    gridRect = { x: midX, y: bottom - gridH, w: midW, h: gridH };
    const regionH = contentH - gridH - gap;
    const size = Math.max(40, Math.min(midW * 0.5, regionH));
    wheel = { x: midX + (midW - size) / 2, y: yc + (regionH - size) / 2, w: size, h: size };
  } else {
    // [steering area][button grid][brake][gas]
    const pedalW = Math.max(70, width * 0.12);
    const gas: Rect = { x: width - sideInset - pedalW, y: yc, w: pedalW, h: contentH };
    const brake: Rect = { x: gas.x - gap - pedalW, y: yc, w: pedalW, h: contentH };
    zones.push({ id: 'brake', kind: 'pedal', label: 'BRAKE', rect: brake });
    zones.push({ id: 'gas', kind: 'pedal', label: 'GAS', rect: gas });
    const steer: Rect = { x: sideInset, y: yc, w: width * 0.36, h: contentH };
    const gx = steer.x + steer.w + gap;
    gridRect = { x: gx, y: yc, w: brake.x - gap - gx, h: contentH };
    const size = Math.min(steer.w, contentH);
    if (mode === 'touch') {
      zones.push({ id: 'wheel', kind: 'wheel', label: '', rect: steer });
      wheel = { x: steer.x + (steer.w - size) / 2, y: yc + (contentH - size) / 2, w: size, h: size };
    } else {
      const half = steer.w / 2 - 4;
      zones.push({ id: 'steerLeft', kind: 'hold', label: '◀', rect: { ...steer, w: half } });
      zones.push({ id: 'steerRight', kind: 'hold', label: '▶', rect: { ...steer, x: steer.x + steer.w - half, w: half } });
      const s = size * 0.5;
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
