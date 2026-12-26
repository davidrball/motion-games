// Run with: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { flyStep, raccoonStep, groundAt, forward, turnTo, headingTo, THERMALS, STORMS, EDGE, CEILING, LAND_R } from '../src/island.js';

const DT = 1 / 60;
const plane = (x, z, y = 20, heading = 0) => ({ x, y, z, heading, bank: 0, vy: 0 });
const fly = (f, seconds, tilt = 0, lift = 0, each = () => {}) => { for (let i = 0; i < seconds * 60; i++) { flyStep(f, tilt, lift, DT); each(f); } return f; };

test('tilting right turns right, tilting left turns left', () => {
  assert.ok(fly(plane(0, 0), 1, 1).heading > 0.5);
  assert.ok(fly(plane(0, 0), 1, -1).heading < -0.5);
});

test('raising both arms climbs and lowering them dives', () => {
  assert.ok(fly(plane(0, 90, 25), 2, 0, 1).y > 30);
  assert.ok(fly(plane(0, 90, 25), 2, 0, -1).y < 20);
});

test('every thermal carries a level plane up, every storm pushes it down', () => {
  for (const t of THERMALS) assert.ok(fly(plane(t.x, t.z + t.r, 18), 3).y > 28, `thermal at ${t.x},${t.z}`);
  for (const s of STORMS) assert.ok(fly(plane(s.x, s.z + s.r, 32), 2.2).y < 24, `storm at ${s.x},${s.z}`);
  for (const t of THERMALS) for (const s of STORMS) assert.ok(Math.hypot(t.x - s.x, t.z - s.z) > t.r + s.r);
});

test('never through the ground, over the ceiling or away from the island, whatever the arms do', () => {
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 30; run++) {
    const f = plane(0, 72, 16, random() * 6); let tilt = 0, lift = 0;
    for (let s = 0; s < 90; s++) {
      if (random() < 0.4) { tilt = random() * 2 - 1; lift = run % 3 ? random() * 2 - 1 : -1; }
      fly(f, 1, tilt, lift, () => {
        assert.ok(f.y >= Math.max(0, groundAt(f.x, f.z)) + 1.5 && f.y <= CEILING);
        assert.ok(Math.hypot(f.x, f.z) < EDGE + 40);
      });
    }
  }
});

test('the island is land in the middle and sea outside', () => {
  assert.ok(groundAt(0, 0) > 0);
  for (let a = 0; a < 6.3; a += 0.1) assert.ok(groundAt(Math.cos(a) * (LAND_R + 5), Math.sin(a) * (LAND_R + 5)) < 0);
  assert.ok(Math.abs(turnTo(3, -3) - 0.283) < 0.01);
});

test('the raccoon stays in clear sky, close enough to follow, and can be caught in the end', () => {
  for (let run = 0; run < 24; run++) {
    const a = run * 0.7, f = { ...plane(Math.cos(a) * 60, Math.sin(a) * 60, 18, a + 2), boost: 0 }, v = forward(f.heading);
    const r = { x: f.x + v.x * 18, z: f.z + v.z * 18, y: 24, heading: f.heading, bank: 0, vy: 0, speed: 15, base: 18, phase: run, t: 0 };
    f.charge = 0.5;
    let near = Infinity, far = 0;
    for (let i = 0; i < 17 * 60; i++) {
      raccoonStep(r, f, DT);
      assert.ok(r.y > Math.max(0, groundAt(r.x, r.z)) + 1.5 && Math.hypot(r.x, r.z) < EDGE + 15);
      const off = turnTo(f.heading, headingTo(f, r));   // a player who simply steers at her
      f.boost = 0.6;
      flyStep(f, Math.max(-1, Math.min(1, off * 2)), 0, DT, r);
      const d = Math.hypot(r.x - f.x, r.y - f.y, r.z - f.z); far = Math.max(far, d); if (i > 120) near = Math.min(near, d);
    }
    assert.ok(near < 5.5 && far < 50, `run ${run}: near ${near.toFixed(1)}, far ${far.toFixed(1)}`);
  }
});
