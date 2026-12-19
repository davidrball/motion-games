// Lock-on checks with made-up people. Run: node tests/lock.test.mjs
import { PlayerLock } from '../src/lock.js';
import assert from 'node:assert';
// Fake detection: centre (mirrored) cx, cy and size.
const det = (cx, cy, size, tag) => {
  const raw = Array.from({ length: 33 }, () => ({ x: 1 - cx, y: cy, visibility: 1 }));
  raw[11] = { x: 1 - cx - size / 2, y: cy, visibility: 1 }; raw[12] = { x: 1 - cx + size / 2, y: cy, visibility: 1 };
  raw[23] = { x: 1 - cx, y: cy + size, visibility: 1 }; raw[24] = { x: 1 - cx, y: cy + size, visibility: 1 };
  return { raw, cx, cy, size, tag };
};
const L = new PlayerLock();
let t = 0;
// Kid alone, locked from setup box.
L.set(0, det(0.5, 0.4, 0.08, 'kid'), t, { handSize: 50 });
// Parent walks in front, bigger and closer, from the right, across the kid.
for (let i = 0; i < 30; i++) {
  t += 33;
  const kid = det(0.5 + Math.sin(i / 5) * 0.02, 0.4, 0.08, 'kid');
  const dad = det(0.95 - i * 0.03, 0.35, 0.16, 'dad');
  const out = L.select([dad, kid], 1, t);
  assert.equal(out.length, 1); assert.equal(out[0].tag, 'kid', `frame ${i}`);
}
// Kid hidden behind dad briefly: dad not taken.
for (let i = 0; i < 20; i++) { t += 33; const out = L.select([det(0.5, 0.35, 0.16, 'dad')], 1, t); assert.equal(out.length, 0); }
// Kid back.
t += 33; assert.equal(L.select([det(0.52, 0.4, 0.08, 'kid'), det(0.3, 0.35, 0.16, 'dad')], 1, t)[0].tag, 'kid');
// Kid leaves for 5 s, dad alone: still not taken (calibrated, size differs).
for (let i = 0; i < 150; i++) { t += 33; assert.equal(L.select([det(0.5, 0.35, 0.16, 'dad')], 1, t).length, 0); }
// Kid returns somewhere else: taken back.
t += 33; assert.equal(L.select([det(0.3, 0.35, 0.16, 'dad'), det(0.7, 0.42, 0.075, 'kid')], 1, t)[0].tag, 'kid');
// Without calibration, first seen biggest becomes the player.
const M = new PlayerLock();
assert.equal(M.select([det(0.5, 0.4, 0.08, 'kid'), det(0.2, 0.4, 0.12, 'mid')], 1, 0)[0].tag, 'mid');
// Two players keep their order.
const P = new PlayerLock();
P.set(0, det(0.3, 0.4, 0.08, 'a'), 0); P.set(1, det(0.7, 0.4, 0.09, 'b'), 0);
const o = P.select([det(0.69, 0.4, 0.09, 'b'), det(0.5, 0.3, 0.15, 'dad'), det(0.31, 0.4, 0.08, 'a')], 2, 33);
assert.deepEqual(o.map((d) => d.tag), ['a', 'b']);
// Disabled: biggest.
P.enabled = false; assert.deepEqual(P.select([det(0.69, 0.4, 0.09, 'b'), det(0.5, 0.3, 0.15, 'dad')], 1, 66).map(d=>d.tag), ['dad']);
console.log('lock tests OK');
