// Run with: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWings, Wings, Wiggle } from '../src/wings.js';

const ASPECT = 16 / 9;
/** A player in the middle. `deg`: lean of the arms, + = their right hand lower. `raise`: both hands up, in picture heights. */
function pose({ deg = 0, raise = 0, reach = 0.26, hide = null } = {}) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const at = (x, y) => ({ x: 0.5 + x / ASPECT, y, visibility: 1 });
  points[11] = at(-0.08, 0.4); points[12] = at(0.08, 0.4); points[23] = at(-0.05, 0.6); points[24] = at(0.05, 0.6);
  const a = (deg * Math.PI) / 180, hand = (k) => at(k * Math.cos(a) * reach, 0.4 + k * Math.sin(a) * reach - raise);
  const hands = { left: hand(-1), right: hand(1) };
  if (hide) hands[hide].visibility = 0.1;
  return { points, hands };
}
const armsDown = () => { const p = pose(); p.hands.left = { x: 0.44, y: 0.63, visibility: 1 }; p.hands.right = { x: 0.56, y: 0.63, visibility: 1 }; return p; };

test('level arms fly straight; tilting turns that way', () => {
  assert.equal(readWings(pose(), ASPECT).tilt, 0);
  assert.equal(readWings(pose({ deg: 3 }), ASPECT).tilt, 0);
  assert.ok(readWings(pose({ deg: 20 }), ASPECT).tilt > 0.4);
  assert.ok(readWings(pose({ deg: -20 }), ASPECT).tilt < -0.4);
  assert.equal(readWings(pose({ deg: 45 }), ASPECT).tilt, 1);
});

test('arms hanging down are not wings', () => {
  assert.equal(readWings(armsDown(), ASPECT).out, false);
  assert.equal(readWings(pose(), ASPECT).out, true);
});

test('one hidden hand still steers', () => {
  for (const hide of ['left', 'right']) assert.ok(readWings(pose({ deg: 25, hide }), ASPECT).tilt > 0.5);
  assert.equal(readWings({ ...pose(), hands: { left: { visibility: 0 }, right: { visibility: 0 } } }, ASPECT).out, false);
});

test('raising both arms climbs, and dropping them levels off', () => {
  const w = new Wings();
  const run = (p, s) => { for (let i = 0; i < s * 60; i++) w.update(p, 1 / 60, ASPECT); };
  run(pose(), 1); assert.ok(Math.abs(w.lift) < 0.3);
  run(pose({ raise: 0.15 }), 1); assert.ok(w.lift > 0.5);
  run(armsDown(), 1); assert.ok(Math.abs(w.lift) < 0.05 && Math.abs(w.tilt) < 0.05 && w.downFor > 0.9);
});

test('wiggling adds up but jitter does not', () => {
  const still = new Wiggle(), big = new Wiggle();
  for (let i = 0; i < 600; i++) still.add(Math.sin(i) * 0.05, 0);
  assert.equal(still.total, 0);
  for (let i = 0; i < 120; i++) big.add(Math.sin(i / 10) * 0.8, 0);
  assert.ok(big.total > 2.6);
});
