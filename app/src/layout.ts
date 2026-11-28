// Screen layout for the wheel UI. Pure so it can be unit tested and shared by
// rendering and touch hit-testing.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ZoneKind = 'pedal' | 'btn' | 'ui';

export interface Zone {
  id: string; // pedal: 'gas' | 'brake'; btn: protocol button id; ui: action name
  kind: ZoneKind;
  label: string;
  rect: Rect;
}

export interface Layout {
  zones: Zone[];
  wheel: Rect;
  status: Rect;
}

// Protocol button ids (must match server/mapper.py DEFAULT_BUTTON_NAMES).
const GRID: { id: string; kind: ZoneKind; label: string }[][] = [
  [
    { id: 'blinkerLeft', kind: 'btn', label: '◀ Left' },
    { id: 'hazard', kind: 'btn', label: '⚠ Hazard' },
    { id: 'blinkerRight', kind: 'btn', label: 'Right ▶' },
    { id: 'horn', kind: 'btn', label: 'Horn' },
  ],
  [
    { id: 'lights', kind: 'btn', label: 'Lights' },
    { id: 'highBeam', kind: 'btn', label: 'High beam' },
    { id: 'wipers', kind: 'btn', label: 'Wipers' },
    { id: 'engine', kind: 'btn', label: 'Engine' },
  ],
  [
    { id: 'gearDown', kind: 'btn', label: 'Gear −' },
    { id: 'gearUp', kind: 'btn', label: 'Gear +' },
    { id: 'parkBrake', kind: 'btn', label: 'Park' },
    { id: 'center', kind: 'ui', label: 'Center' },
  ],
];

export function layoutZones(width: number, height: number, sideInset = 32): Layout {
  const pedalW = Math.max(90, width * 0.16);
  const top = height * 0.08;
  const pedalH = height * 0.84;
  const brake: Zone = {
    id: 'brake',
    kind: 'pedal',
    label: 'BRAKE',
    rect: { x: sideInset, y: top, w: pedalW, h: pedalH },
  };
  const gas: Zone = {
    id: 'gas',
    kind: 'pedal',
    label: 'GAS',
    rect: { x: width - sideInset - pedalW, y: top, w: pedalW, h: pedalH },
  };

  const gap = 12;
  const midX = brake.rect.x + pedalW + gap;
  const midW = gas.rect.x - gap - midX;

  const statusH = Math.max(34, height * 0.1);
  const status: Rect = { x: midX, y: top, w: midW - 84, h: statusH };
  const exit: Zone = {
    id: 'exit',
    kind: 'ui',
    label: 'Exit',
    rect: { x: midX + midW - 76, y: top, w: 76, h: statusH },
  };

  const gridH = height * 0.46;
  const gridTop = top + pedalH - gridH;
  const rows = GRID.length;
  const cols = GRID[0].length;
  const cellW = (midW - gap * (cols - 1)) / cols;
  const cellH = (gridH - gap * (rows - 1)) / rows;
  const zones: Zone[] = [brake, gas, exit];
  GRID.forEach((row, r) =>
    row.forEach((cell, c) =>
      zones.push({
        ...cell,
        rect: {
          x: midX + c * (cellW + gap),
          y: gridTop + r * (cellH + gap),
          w: cellW,
          h: cellH,
        },
      }),
    ),
  );

  const wheelTop = top + statusH + gap;
  const wheelSize = Math.max(40, Math.min(midW * 0.5, gridTop - gap - wheelTop));
  const wheel: Rect = {
    x: midX + (midW - wheelSize) / 2,
    y: wheelTop + (gridTop - gap - wheelTop - wheelSize) / 2,
    w: wheelSize,
    h: wheelSize,
  };

  return { zones, wheel, status };
}
