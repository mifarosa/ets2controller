import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rollDeg, smooth, steerFrom, wrapDeg } from '../src/steering.ts';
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
