import test from 'node:test';
import assert from 'node:assert/strict';
import { Strider, Reacher } from '../src/runmoves.js';

// A pretend player: the height of each hand above the shoulders, in body sizes.
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function poseAt({ left = -1.2, right = -1.2 }, size, top = 0.4) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), set = (i, Y) => { const y = top - (Y + (rnd() - 0.5) * 0.06) * size; p[i] = { x: 0.5, y, visibility: y < -0.02 ? 0.1 : 0.95 }; };
  set(11, 0); set(12, 0); set(15, left); set(13, left / 2); set(16, right); set(14, right / 2);
  return { raw: p, points: p };
}
function watch(at, seconds, { size = 0.16, fps = 30, top } = {}) {
  const r = new Reacher(); let out = '';
  for (let i = 0; i < seconds * fps; i++) { const t = i / fps; r.feed(poseAt(at(t), size, top), size, t * 1000 + 1); const f = r.take(); if (f.left) out += 'L'; if (f.right) out += 'R'; }
  return out;
}
/** Climbing: arms take turns, each cycle `s` seconds. */
const climb = (s, lo = -1, hi = 1.2) => (t) => { const w = Math.sin((t / s) * Math.PI * 2 - 0.5), m = (lo + hi) / 2, a = (hi - lo) / 2; return { right: m + a * w, left: m - a * w }; };

test('climbing arms are read in turn, quick or slow, near or far', () => {
  for (const size of [0.07, 0.16, 0.28]) for (const fps of [15, 30]) for (const s of [0.9, 1.6, 3]) { const got = watch(climb(s), s * 4, { size, fps }); assert.match(got, /^(RL)+R?$/, `${got} (size ${size}, ${fps} fps, ${s} s)`); assert.ok(got.length >= 7, got); }
});
test('small, high climbing with both hands staying up counts too', () => assert.match(watch(climb(1.4, 0.3, 1.2), 6), /^L?(RL){3,}R?$/));
test('hands out of the top of the picture still count', () => assert.match(watch(climb(1.6, -1, 1.4), 6.4, { size: 0.2, top: 0.2 }), /^(RL){3,}R?$/));
test('standing, fidgeting and arms swinging low are not reaching', () => {
  assert.equal(watch(() => ({}), 6), ''); assert.equal(watch(() => ({ left: 1, right: 1 }), 6), '', 'held up');
  assert.equal(watch((t) => ({ left: -0.6 + Math.sin(t * 7) * 0.7, right: -0.6 - Math.sin(t * 7) * 0.7 }), 6), '');
});

// ---- the body
const ASPECT = 16 / 9;
function bodyAt({ x = 0, y = 0, crouch = 0, arms = 0 }, size) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), j = () => (rnd() - 0.5) * 0.05;
  const set = (i, X, Y) => { p[i] = { x: 0.5 + ((X + j()) * size) / ASPECT, y: 0.35 + (Y + j()) * size, visibility: 0.95 }; }, sh = y + crouch - arms * 0.15;
  set(11, x - 0.45, sh); set(12, x + 0.45, sh); set(23, x - 0.3, 1.25 + y + crouch * 0.7); set(24, x + 0.3, 1.25 + y + crouch * 0.7);
  for (const [i, s] of [[15, -1], [16, 1]]) set(i, x + s * 0.5, sh + 1.2 - arms * 2.5);
  return { raw: p, points: p };
}
function watchBody(at, seconds, size) {
  const b = new Strider(); let jumps = 0, ducks = 0, n = 0, lane = 0;
  for (let i = 0; i < seconds * 30; i++) { const t = i / 30; b.feed(bodyAt(at(t), size), t * 1000 + 1, ASPECT, t < 1); if (b.takeJump()) jumps++; if (t > 1) { n++; ducks += b.duck; lane += b.lane; } }
  return { jumps, ducks: ducks / n, lane: lane / n };
}
for (const size of [0.07, 0.16, 0.26]) {
  test(`jumps, ducks and leans are told apart (size ${size})`, () => {
    const hop = watchBody((t) => ({ y: t > 1 && t % 2 < 0.5 ? -Math.sin((t % 2) * 2 * Math.PI) * 0.5 : 0 }), 9, size); assert.equal(hop.jumps, 4); assert.equal(hop.ducks, 0);
    const duck = watchBody((t) => ({ crouch: t > 1 && t % 2 > 1 ? 0.7 : 0 }), 9, size); assert.equal(duck.jumps, 0); assert.ok(duck.ducks > 0.35);
    const still = watchBody(() => ({}), 6, size); assert.equal(still.jumps, 0); assert.equal(still.ducks, 0); assert.ok(Math.abs(still.lane) < 0.15);
    assert.ok(watchBody((t) => ({ x: t > 1 ? 0.7 : 0 }), 5, size).lane > 0.7);
    assert.equal(watchBody((t) => ({ arms: t % 2 > 1 ? 1 : 0 }), 9, size).jumps, 0, 'arms up is not a jump');
  });
}
