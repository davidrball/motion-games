// Run with: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { diveStep, subStep, nextStop, trailTo, floorAt, bedAt, STOPS, JELLIES, ROCKS, EDGE, SURFACE, LEAKY } from '../src/reef.js';

const DT = 1 / 60;
const diver = (x = 0, z = 42, heading = 0) => ({ x, z, y: bedAt(x, z) + 7, heading, bank: 0, vy: 0, speed: 2 });
const go = (f, seconds, m = {}, aim = null) => { for (let i = 0; i < seconds * 60; i++) diveStep(f, { pace: 0, steer: 0, rise: 0, ...m }, DT, aim); return f; };

test('strokes swim faster than drifting, and leaning turns', () => {
  const slow = go(diver(), 3), fast = go(diver(), 3, { pace: 1 });
  assert.ok(42 - slow.z > 5); assert.ok(42 - fast.z > (42 - slow.z) * 2.5);
  assert.ok(go(diver(), 1.5, { steer: 1 }).heading > 0.7); assert.ok(go(diver(), 1.5, { steer: -1 }).heading < -0.7);
});
test('arms up reaches the surface and arms down reaches the sand', () => {
  assert.ok(go(diver(), 8, { rise: 1 }).y > SURFACE - 2); const f = go(diver(), 5, { rise: -1 }); assert.ok(f.y - floorAt(f.x, f.z) < 4);
});
test('just drifting still gets to the treasure', () => {
  for (const h of [0, 1.5, -1.5, 3]) { const f = diver(0, 42, h), s = STOPS[0], at = { x: s.x, z: s.z, y: bedAt(s.x, s.z) + s.y }; let ok = false; for (let i = 0; i < 40 * 60 && !ok; i++) { diveStep(f, { pace: 0, steer: 0, rise: 0 }, DT, at); ok = Math.hypot(f.x - at.x, f.z - at.z, (f.y - at.y) * 0.8) < s.r; } assert.ok(ok, `heading ${h}: ${f.x},${f.z}`); }
});
test('never through the sand, out of the water or off the reef, whatever the arms do', () => {
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 30; run++) {
    const f = diver(0, 42, random() * 6);
    for (let s = 0; s < 120; s++) {
      const m = { pace: random(), steer: random() * 2 - 1, rise: random() * 2 - 1 };
      for (let i = 0; i < 60; i++) { diveStep(f, m, DT); assert.ok(f.y > floorAt(f.x, f.z) + 1.3 && f.y < SURFACE); assert.ok(Math.hypot(f.x, f.z) < EDGE + 25, `${f.x},${f.z}`); }
    }
  }
});
test('every place can be reached, and nothing is on top of anything else', () => {
  for (const s of STOPS) {
    assert.ok(Math.hypot(s.x, s.z) < EDGE); if (s.kind === 'chest') assert.ok(floorAt(s.x, s.z) < bedAt(s.x, s.z) + 0.6, `chest ${s.id} is inside something`);
    for (const o of STOPS) if (o !== s) assert.ok(Math.hypot(s.x - o.x, s.z - o.z) > 14, `${s.id} ${o.id}`);
    for (const r of ROCKS) assert.ok(Math.hypot(s.x - r.x, s.z - r.z) > r.r * 1.5, `stop ${s.id} in a rock`);
    for (const j of JELLIES) assert.ok(Math.hypot(s.x - j.x, s.z - j.z) > 9, `stop ${s.id} under jelly ${j.x}`);
  }
});
test('there is always somewhere next, and creatures and chests take turns', () => {
  const f = { ...diver(), lastKind: null }, done = new Set(), kinds = [];
  for (let i = 0; i < 8; i++) { const s = nextStop(f, (o) => !done.has(o)); assert.ok(s); kinds.push(s.kind); done.add(s); f.x = s.x; f.z = s.z; f.lastKind = s.kind; }
  assert.ok(kinds.filter((k) => k !== 'chest').length >= 3, kinds.join());
});
test('coin trails set off ahead and stay in the water', () => {
  for (const s of STOPS) for (const h of [0, 2, 4]) { const f = diver(0, 42, h); for (const o of trailTo(f, { x: s.x, z: s.z, y: bedAt(s.x, s.z) + s.y })) assert.ok(o.y > floorAt(o.x, o.z) + 2 && o.y < SURFACE); }
});
test('the submarine stays ahead, then can be caught even by a gentle paddler', () => {
  for (let run = 0; run < 12; run++) {
    const f = diver(0, 30, run), r = { x: f.x + Math.sin(run) * 13, z: f.z - Math.cos(run) * 13, y: 14, base: 13, heading: run, bank: 0, speed: 6, phase: run, t: 0 }; let caught = null;
    for (let i = 0; i < 18 * 60 && caught === null; i++) { diveStep(f, { pace: 0.3, steer: 0, rise: 0 }, DT, r); subStep(r, f, DT); assert.ok(r.y > floorAt(r.x, r.z)); if (Math.hypot(r.x - f.x, r.y - f.y, r.z - f.z) < 5 && r.t > 1.5) caught = r.t; }
    assert.ok(caught !== null, `run ${run}`); assert.ok(caught > LEAKY - 4, `caught at ${caught}`);
  }
});
