import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  angleAround,
  brakeOutput,
  rampSteer,
  rollDeg,
  smooth,
  soften,
  springRate,
  steerFrom,
  touchWheelStep,
  wrapDeg,
} from '../src/steering.ts';
import { DEFAULT_SETTINGS, LIMITS, resetTuning, sanitizeSettings, stepSetting } from '../src/settingsModel.ts';
import { TouchRouter } from '../src/touchRouter.ts';
import type { Zone } from '../src/layout.ts';

const cfg = { rangeDeg: 90, deadzoneDeg: 3, invert: false };

test('wrapDeg wraps into [-180,180)', () => {
  assert.equal(wrapDeg(190), -170);
  assert.equal(wrapDeg(-190), 170);
  assert.equal(wrapDeg(0), 0);
});

test('steerFrom deadzone, scaling, clamp, invert', () => {
  assert.equal(steerFrom(2, 0, cfg), 0);
  assert.equal(steerFrom(90, 0, cfg), 1);
  assert.equal(steerFrom(500, 0, cfg), 1);
  assert.ok(Math.abs(steerFrom(46.5, 0, cfg) - 0.5) < 1e-9);
  assert.equal(steerFrom(-90, 0, cfg), -1);
  assert.equal(steerFrom(90, 0, { ...cfg, invert: true }), -1);
  // wrap-around across +-180 relative to the center
  assert.equal(steerFrom(-175, 175, cfg) > 0, true);
});

test('rollDeg is the same turn in both landscape orientations', () => {
  const a = 20 * (Math.PI / 180);
  const left = rollDeg(Math.cos(a), Math.sin(a), 1);
  const right = rollDeg(-Math.cos(a), -Math.sin(a), -1);
  assert.ok(Math.abs(left - 20) < 1e-9);
  assert.ok(Math.abs(right - 20) < 1e-9);
});

test('smooth', () => {
  assert.equal(smooth(0, 1, 1), 1);
  assert.equal(smooth(0, 1, 0.5), 0.5);
});

const zones: Zone[] = [
  { id: 'gas', kind: 'pedal', label: '', rect: { x: 100, y: 0, w: 50, h: 100 } },
  { id: 'brake', kind: 'pedal', label: '', rect: { x: 0, y: 0, w: 50, h: 100 } },
  { id: 'horn', kind: 'btn', label: '', rect: { x: 200, y: 0, w: 50, h: 50 } },
  { id: 'exit', kind: 'ui', label: '', rect: { x: 300, y: 0, w: 50, h: 50 } },
];

test('router: simultaneous gas + button, pedal value from finger height', () => {
  const r = new TouchRouter(zones);
  const s = r.update([
    { identifier: '1', pageX: 120, pageY: 25 }, // near top of gas -> 0.75
    { identifier: '2', pageX: 220, pageY: 10 },
  ]);
  assert.equal(s.gas, 0.75);
  assert.equal(s.brake, 0);
  assert.deepEqual([...s.down], ['horn']);
});

test('router: touch keeps its zone when dragged outside; releases cleanly', () => {
  const r = new TouchRouter(zones);
  r.update([{ identifier: '1', pageX: 120, pageY: 50 }]);
  const moved = r.update([{ identifier: '1', pageX: 800, pageY: 300 }]);
  assert.equal(moved.gas, 0); // below the pedal rect -> clamped to 0
  const up = r.update([]);
  assert.equal(up.gas, 0);
  assert.equal(up.down.size, 0);
});

test('router: ui press fires once per touch', () => {
  const r = new TouchRouter(zones);
  const p = { identifier: '5', pageX: 310, pageY: 10 };
  assert.deepEqual(r.update([p]).uiPressed, ['exit']);
  assert.deepEqual(r.update([p]).uiPressed, []);
  r.update([]);
  assert.deepEqual(r.update([p]).uiPressed, ['exit']);
});

test('angleAround is clockwise from the top', () => {
  assert.equal(Math.round(angleAround(0, 0, 0, -10)), 0);
  assert.equal(Math.round(angleAround(0, 0, 10, 0)), 90);
  assert.equal(Math.round(angleAround(0, 0, 0, 10)), 180);
  assert.equal(Math.round(angleAround(0, 0, -10, 0)), -90);
});

test('touch wheel follows the finger past 180 deg and springs back', () => {
  let s = { angle: 0, lastTouch: null as number | null };
  // finger sweeps clockwise 0 -> 170 -> -160 (= 200) in steps
  for (const a of [0, 60, 120, 170, -160]) s = touchWheelStep(s, a, 270, 0.016);
  assert.equal(Math.round(s.angle), 200);
  s = touchWheelStep(s, 100, 270, 0.016); // clamps at the limit
  s = touchWheelStep(s, -170, 270, 0.016);
  assert.ok(s.angle <= 270);
  const released = touchWheelStep({ angle: 100, lastTouch: 5 }, null, 270, 0.1);
  assert.equal(released.angle, 100 - 54);
  assert.equal(touchWheelStep({ angle: 3, lastTouch: null }, null, 270, 0.1).angle, 0);
});

test('rampSteer rises while held and returns when released', () => {
  assert.ok(Math.abs(rampSteer(0, 1, 0.1) - 0.16) < 1e-9);
  assert.equal(rampSteer(0.95, 1, 0.5), 1);
  assert.equal(rampSteer(-0.9, 0, 1), 0);
  assert.ok(Math.abs(rampSteer(0.5, 0, 0.1) - 0.2) < 1e-9);
});

import { layoutZones, PAGE_COUNT } from '../src/layout.ts';

test('layout: every mode has pedals, tabs, exit and 12-slot pages inside the screen', () => {
  for (const mode of ['tilt', 'touch', 'buttons'] as const) {
    for (let page = 0; page < PAGE_COUNT; page++) {
      const { zones } = layoutZones(844, 390, { mode, page });
      const ids = new Set(zones.map((z) => z.id));
      for (const id of ['gas', 'brake', 'exit', 'mode', 'settings', 'center', 'page0', 'blinkerLeft', 'blinkerRight', 'horn', 'hazard']) assert.ok(ids.has(id), `${mode}/${page} ${id}`);
      assert.equal(ids.has('wheel'), mode === 'touch');
      assert.equal(ids.has('steerLeft'), mode === 'buttons');
      assert.equal(ids.size, zones.length, 'unique ids');
      for (const z of zones) {
        assert.ok(z.rect.x >= 0 && z.rect.y >= 0 && z.rect.x + z.rect.w <= 844 && z.rect.y + z.rect.h <= 390, `${mode} ${z.id} in bounds`);
        assert.ok(z.rect.w > 20 && z.rect.h > 20, `${mode} ${z.id} big enough`);
      }
    }
  }
});

test('router: a finger resting on the mode tab does not re-fire after a layout change', () => {
  const a = layoutZones(844, 390, { mode: 'tilt', page: 0 });
  const r = new TouchRouter(a.zones);
  const mode = a.zones.find((z) => z.id === 'mode')!;
  const p = { identifier: '1', pageX: mode.rect.x + 5, pageY: mode.rect.y + 5 };
  assert.deepEqual(r.update([p]).uiPressed, ['mode']);
  r.setZones(layoutZones(844, 390, { mode: 'touch', page: 0 }).zones);
  assert.deepEqual(r.update([p]).uiPressed, []);
});

test('router: wheel touch and hold zones', () => {
  const { zones } = layoutZones(844, 390, { mode: 'touch', page: 0 });
  const w = zones.find((z) => z.id === 'wheel')!;
  const r = new TouchRouter(zones);
  const s = r.update([{ identifier: '1', pageX: w.rect.x + 10, pageY: w.rect.y + 10 }]);
  assert.deepEqual(s.wheelTouch, { x: w.rect.x + 10, y: w.rect.y + 10 });
  const z2 = layoutZones(844, 390, { mode: 'buttons', page: 0 }).zones;
  const l = z2.find((z) => z.id === 'steerLeft')!;
  const r2 = new TouchRouter(z2);
  assert.deepEqual([...r2.update([{ identifier: '1', pageX: l.rect.x + 5, pageY: l.rect.y + 5 }]).hold], ['steerLeft']);
});

test('layout: all tappable zones are at least 44pt on small and large phones, inside the safe area', () => {
  const phones = [
    { w: 667, h: 375, insets: { top: 0, bottom: 21, left: 0, right: 0 } }, // iPhone SE / 8 landscape
    { w: 844, h: 390, insets: { top: 0, bottom: 21, left: 47, right: 47 } }, // iPhone 14 landscape
    { w: 932, h: 430, insets: { top: 0, bottom: 21, left: 59, right: 59 } }, // Pro Max landscape
  ];
  for (const ph of phones) {
    for (const mode of ['tilt', 'touch', 'buttons'] as const) {
      for (let page = 0; page < PAGE_COUNT; page++) {
        const { zones } = layoutZones(ph.w, ph.h, { mode, page, insets: ph.insets });
        for (const z of zones) {
          const where = `${ph.w}x${ph.h} ${mode} p${page} ${z.id} ${Math.round(z.rect.w)}x${Math.round(z.rect.h)}`;
          assert.ok(z.rect.w >= 44 && z.rect.h >= 44, `too small: ${where}`);
          assert.ok(z.rect.x >= ph.insets.left && z.rect.x + z.rect.w <= ph.w - ph.insets.right, `outside safe area (x): ${where}`);
          assert.ok(z.rect.y >= ph.insets.top && z.rect.y + z.rect.h <= ph.h - ph.insets.bottom, `outside safe area (y): ${where}`);
        }
      }
    }
  }
});

test('soften: linear at 0, calmer in the middle, same end points, symmetric, monotonic', () => {
  assert.equal(soften(0.3, 0), 0.3);
  for (const e of [0, 50, 90]) {
    assert.equal(soften(0, e), 0);
    assert.ok(Math.abs(soften(1, e) - 1) < 1e-9);
    assert.ok(Math.abs(soften(-0.4, e) + soften(0.4, e)) < 1e-9);
    for (let v = 0; v < 1; v += 0.05) assert.ok(soften(v + 0.05, e) > soften(v, e));
  }
  assert.ok(soften(0.25, 50) < 0.15 && soften(0.25, 50) > 0.1);
});

test('brakeOutput: strength caps a full press, softness only bends light presses', () => {
  assert.equal(brakeOutput(1, 100, 40), 1);
  assert.ok(Math.abs(brakeOutput(1, 60, 40) - 0.6) < 1e-9);
  assert.ok(brakeOutput(0.3, 100, 40) < 0.3);
  assert.equal(brakeOutput(0, 100, 40), 0);
});

test('spring 0 leaves the wheel where it is', () => {
  assert.equal(springRate(0), 0);
  assert.equal(touchWheelStep({ angle: 100, lastTouch: 5 }, null, 270, 0.1, springRate(0) * 270).angle, 100);
  // a smaller wheel range chosen in the settings also applies to a parked wheel
  assert.equal(touchWheelStep({ angle: 500, lastTouch: null }, null, 270, 0.1, 0).angle, 270);
});

test('settings: old or damaged storage falls back to sane values', () => {
  const old = sanitizeSettings({ address: '192.168.1.20', pin: '1234', rangeDeg: 90, steerMode: 'touch', invert: true });
  assert.deepEqual(old, { ...DEFAULT_SETTINGS, address: '192.168.1.20', pin: '1234', rangeDeg: 90, steerMode: 'touch', invert: true });
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  const bad = sanitizeSettings({ rangeDeg: 0, spring: 'x', steerSoftness: NaN, steerMode: 'fly', brakeStrength: 900 });
  assert.deepEqual(bad, { ...DEFAULT_SETTINGS, rangeDeg: LIMITS.rangeDeg.min });
});

test('settings: steps stay inside the limits; reset keeps the connection', () => {
  let s = { ...DEFAULT_SETTINGS, address: 'pc', pin: '9' };
  for (let i = 0; i < 50; i++) s = stepSetting(s, 'steerSoftness', 1);
  assert.equal(s.steerSoftness, LIMITS.steerSoftness.max);
  for (let i = 0; i < 50; i++) s = stepSetting(s, 'deadzoneDeg', -1);
  assert.equal(s.deadzoneDeg, 0);
  assert.deepEqual(resetTuning(s), { ...DEFAULT_SETTINGS, address: 'pc', pin: '9' });
});

test('layout: -/+ pairs are side by side in every mode', () => {
  const pairs = [['gearDown', 'gearUp'], ['retarderDown', 'retarderUp'], ['cruiseDown', 'cruiseUp'], ['lookLeft', 'lookRight']];
  for (const mode of ['tilt', 'touch', 'buttons'] as const) {
    const all = [0, 1, 2].flatMap((page) => layoutZones(844, 390, { mode, page }).zones);
    for (const [a, c] of pairs) {
      const [l, r] = [a, c].map((id) => all.find((z) => z.id === id)!.rect);
      assert.equal(l.y, r.y, `${mode} ${a}/${c} on one row`);
      assert.ok(l.x < r.x);
    }
  }
});
