import test from 'node:test';
import assert from 'node:assert/strict';
import { Climber, newSwinger, swingStep, flightFrom, vineEnd, ENOUGH, SUPER, vineX, GAP } from '../src/vines.js';

// A pretend player: body sway and each hand from the shoulders, in body sizes (y goes down).
const ASPECT = 16 / 9;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function poseAt({ x = 0, left = [-0.5, 1.2], right = [0.5, 1.2], top = 0.35 }, size, noise = 0.03) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), j = () => (rnd() - 0.5) * 2 * noise;
  const set = (i, X, Y) => { const y = top + (Y + j()) * size; p[i] = { x: 0.5 + ((X + j()) * size) / ASPECT, y, visibility: y < -0.02 ? 0.1 : 0.95 }; };
  set(11, x - 0.45, 0); set(12, x + 0.45, 0); set(23, x - 0.3, 1.25); set(24, x + 0.3, 1.25);
  for (const [w, e, s, h] of [[15, 13, -0.45, left], [16, 14, 0.45, right]]) { set(w, x + h[0], h[1]); set(e, x + (s + h[0]) / 2, h[1] / 2); }
  return { raw: p, points: p };
}
function watch(at, seconds, { size = 0.16, fps = 30, noise } = {}) {
  const c = new Climber(); let throws = 0, beats = 0, pace = 0, n = 0;
  for (let i = 0; i < seconds * fps; i++) {
    const t = i / fps;
    c.feed(poseAt(at(t), size, noise), t * 1000 + 1, ASPECT);
    if (c.takeThrow()) throws++;
    if (t > 1.5) { n++; pace += c.rock.pace; if (c.chest.beating) beats++; }
  }
  return { throws, beats: beats / n, pace: pace / n };
}
const HANG = [[-0.5, 1.2], [0.5, 1.2]], HIGH = [[-0.4, -1.3], [0.4, -1.3]];
const every = (s, up) => (t) => { const k = Math.max(0, Math.min(1, Math.min((t % s) - s / 2, s - (t % s)) / up)), m = (a, b) => a.map((v, i) => v + (b[i] - v) * k); return { left: m(HANG[0], HIGH[0]), right: m(HANG[1], HIGH[1]) }; };

test('throwing both arms up lets go once each time, quick or slow, near or far', () => {
  for (const size of [0.07, 0.16, 0.28]) for (const fps of [15, 30]) for (const up of [0.15, 0.6]) assert.equal(watch(every(3, up), 12, { size, fps }).throws, 4, `size ${size}, ${fps} fps, ${up} s`);
});
test('hands going out of the top of the picture still count', () => {
  assert.equal(watch((t) => ({ ...every(3, 0.2)(t), top: 0.2 }), 12, { size: 0.2 }).throws, 4);
});
test('one arm, waving about, or arms swinging while rocking never let go', () => {
  assert.equal(watch((t) => ({ left: every(3, 0.2)(t).left }), 12).throws, 0, 'one arm');
  assert.equal(watch((t) => ({ left: [-1.2, 0.2 + Math.sin(t * 9) * 0.6], right: [1.2, 0.2 - Math.sin(t * 9) * 0.6] }), 12).throws, 0, 'flapping');
  assert.equal(watch((t) => { const s = Math.sin(t * 6); return { x: s * 0.5, left: [-0.5 + s * 0.6, 0.9 - Math.max(0, -s) * 0.7], right: [0.5 + s * 0.6, 0.9 - Math.max(0, s) * 0.7] }; }, 12).throws, 0, 'rocking');
});
test('arms held up after grabbing a vine do not let go again until they come down', () => {
  assert.equal(watch((t) => (t < 1 ? {} : { left: HIGH[0], right: HIGH[1] }), 8).throws, 1);
});
test('thumping the chest is a gorilla; standing, rocking and arms up are not', () => {
  const thump = (t) => ({ left: [-0.25, 0.45 + Math.sin(t * 16) * 0.25], right: [0.25, 0.45 - Math.sin(t * 16) * 0.25] });
  assert.ok(watch(thump, 6).beats > 0.9);
  assert.equal(watch(() => ({}), 6).beats, 0);
  assert.equal(watch((t) => ({ x: Math.sin(t * 5) * 0.5 }), 6).beats, 0);
  assert.equal(watch(() => ({ left: [-0.2, 0.4], right: [0.2, 0.4] }), 6).beats, 0, 'hands resting on the chest');
});

const DT = 1 / 60;
/** Plays for `seconds`; `input(f, t)` is the player. Returns what happened. */
function ride(input, seconds) {
  const f = newSwinger(), seen = { grab: 0, bounce: 0, go: 0, kinds: [] };
  let biggest = 0;
  for (let t = 0; t < seconds; t += DT) {
    const was = { x: f.x, y: f.y }, what = swingStep(f, input(f, t), DT);
    if (what) { seen[what]++; if (what === 'go') seen.kinds.push(f.flight.kind); }
    biggest = Math.max(biggest, Math.hypot(f.x - was.x, f.y - was.y));
    assert.ok(Number.isFinite(f.x + f.y));
  }
  return { f, seen, biggest };
}
test('a steady rock and arms up goes from vine to vine without dropping', () => {
  const { seen, f } = ride((f, t) => ({ pace: 0.65, sway: Math.sin(t * 4), letGo: f.power > 0.5 && f.on > 1 }), 60);
  assert.equal(seen.bounce, 0); assert.ok(f.vine >= 15, `got to vine ${f.vine}`);
});
test('no swing at all: he bounces, and still gets along', () => {
  const { seen, f } = ride((f) => ({ letGo: f.on > 3 }), 60);
  assert.ok(seen.bounce > 5); assert.equal(f.vine, seen.grab);
});
test('a huge swing flies over a vine', () => {
  const { seen } = ride((f, t) => ({ pace: 1, sway: Math.sin(t * 3), letGo: f.power > SUPER }), 40);
  assert.ok(seen.kinds.every((k) => k === 'super') && seen.go > 4);
});
test('the wind helps anyone who is stuck', () => {
  const { seen } = ride((f) => ({ letGo: f.on > 16 }), 18);
  assert.deepEqual(seen.kinds, ['hop']);
});
test('letting go at any moment works within a second, and he never jumps about', () => {
  for (let at = 0; at < 4; at += 0.13) {
    let asked = null, went = null;
    const { biggest } = ride((f, t) => { if (t > at && asked === null) asked = t; if (f.mode === 'fly') went ??= t; return { pace: 0.7, letGo: asked === t }; }, 8);
    assert.ok(went - asked < 1.1, `waited ${went - asked}`); assert.ok(biggest < 0.5, `moved ${biggest} in a frame`);
  }
});
test('flights end where the next vine is', () => {
  for (const p of [ENOUGH, 0.6, SUPER, 1]) { const fl = flightFrom(3, vineEnd(3, 0.7), p); assert.ok(fl.b.x < vineX(fl.to) && fl.b.x > vineX(fl.to) - GAP / 2); }
});
