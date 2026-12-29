// Run with: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Swimmer } from '../src/swimming.js';

// A pretend player. `at(t)` gives sway and lean and each hand from the shoulders, all in body sizes.
const FPS = 30, ASPECT = 16 / 9;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const DOWN = { left: [-0.5, 1.25], right: [0.5, 1.25] };
function poseAt({ x = 0, lean = 0, left = DOWN.left, right = DOWN.right, hide = [] }, size, noise = 0.03) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), j = () => (rnd() - 0.5) * 2 * noise;
  const set = (i, X, Y) => { p[i] = { x: 0.5 + ((X + j()) * size) / ASPECT, y: 0.35 + (Y + j()) * size, visibility: hide.includes(i) ? 0.1 : 0.95 }; };
  const s = x + lean;
  set(11, s - 0.45, 0); set(12, s + 0.45, 0); set(23, x - 0.3, 1.25); set(24, x + 0.3, 1.25);
  set(15, s + left[0], left[1]); set(16, s + right[0], right[1]);
  return { raw: p, points: p };
}
function play(at, seconds, { size = 0.16 } = {}) {
  const sw = new Swimmer(), out = [];
  for (let i = 0; i < 30; i++) sw.feed(poseAt({}, size), i * 33 + 1, ASPECT, true);
  sw.reset();
  for (let i = 0; i < seconds * FPS; i++) {
    const t = i / FPS; sw.feed(poseAt(at(t), size), 2000 + t * 1000, ASPECT);
    if (t > 1.5) out.push([sw.pace, sw.steer, sw.rise]);
  }
  const mean = (k) => out.reduce((a, o) => a + o[k], 0) / out.length, most = (k) => Math.max(...out.map((o) => Math.abs(o[k])));
  return { sw, pace: mean(0), steer: mean(1), rise: mean(2), maxSteer: most(1), maxRise: most(2) };
}
const both = (x, y) => ({ left: [-x, y], right: [x, y] });
const breast = (hz, big = 1) => (t) => { const a = t * hz * 2 * Math.PI, o = 0.5 - Math.cos(a) / 2; return both(0.2 + o * 0.95 * big, 0.25 - Math.sin(a) * 0.35 * big); };
const crawl = (hz) => (t) => { const a = t * hz * 2 * Math.PI; return { left: [-0.45, 0.1 - Math.cos(a)], right: [0.45, 0.1 + Math.cos(a)] }; };
const paddle = (hz) => (t) => { const a = t * hz * 2 * Math.PI; return { left: [-0.35, 0.55 - Math.sin(a) * 0.3], right: [0.35, 0.55 + Math.sin(a) * 0.3] }; };

for (const size of [0.08, 0.16, 0.28]) {
  test(`standing still doesn't swim (size ${size})`, () => {
    const r = play(() => ({}), 6, { size });
    assert.ok(r.pace < 0.08, `pace ${r.pace}`); assert.ok(r.maxSteer < 0.05); assert.equal(r.sw.strokes, 0); assert.ok(r.sw.still > 4);
  });
  test(`every kind of stroke swims, level and straight (size ${size})`, () => {
    for (const [name, s] of Object.entries({ breast: breast(0.7), small: breast(0.8, 0.5), crawl: crawl(0.6), paddle: paddle(1) })) {
      const r = play(s, 8, { size });
      assert.ok(r.pace > 0.25, `${name} pace ${r.pace}`); assert.ok(r.maxRise < 0.25, `${name} rise ${r.maxRise}`); assert.ok(r.maxSteer < 0.15, `${name} steer ${r.maxSteer}`); assert.ok(r.sw.strokes >= 4, `${name} ${r.sw.strokes}`);
    }
  });
}
test('bigger and quicker strokes go faster', () => {
  assert.ok(play(breast(0.5, 0.6), 6).pace + 0.2 < play(breast(1), 6).pace);
});
test('arms held up swim up, arms down low sink, arms out are level', () => {
  assert.ok(play(() => both(0.5, -1.1), 5).rise > 0.8); assert.ok(play(() => both(0.6, 1.25), 5).rise < -0.7);
  assert.ok(play(() => both(1.2, 0), 5).maxRise < 0.05);
});
test('leaning steers, and so does stepping to the side', () => {
  assert.ok(play((t) => ({ ...breast(0.7)(t), lean: 0.4 }), 5).steer > 0.6); assert.ok(play((t) => ({ ...breast(0.7)(t), lean: -0.4 }), 5).steer < -0.6);
  assert.ok(play(() => ({ x: 1.4 }), 5).steer > 0.5);
});
test('one hand out of the picture still swims', () => {
  const r = play((t) => ({ ...breast(0.7)(t), hide: [15] }), 6); assert.ok(r.pace > 0.25); assert.ok(r.maxRise < 0.3);
});
test('losing the player for a while is not a stroke', () => {
  const sw = new Swimmer(); sw.feed(poseAt(both(0.5, 1), 0.16, 0), 1); sw.feed(poseAt(both(0.5, 1), 0.16, 0), 34); sw.feed(poseAt(both(0.5, -1), 0.16, 0), 2000); sw.feed(poseAt(both(0.5, -1), 0.16, 0), 2033);
  assert.equal(sw.pace, 0);
});
