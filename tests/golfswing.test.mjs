// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfSwing, PuttSwing, golfForce, GOLF_GENTLE, GOLF_FULL } from '../src/golfswing.js';

const DEG = Math.PI / 180;
/**
 * Where the hands are during a swing, as a pendulum around the shoulders.
 * Angle 0 is straight down, -120 the top of the backswing, +110 the finish.
 * `turn` is how much of the sideways movement the camera sees: 1 facing it, 0.1 side-on, negative for left-handers.
 */
function hands(ms, { down = 250, turn = 0.1, top = -120, arm = 1.4 } = {}) {
  let a;
  const ease = (k) => (1 - Math.cos(Math.min(1, Math.max(0, k)) * Math.PI)) / 2;
  if (ms < 500) a = 0;
  else if (ms < 1300) a = top * ease((ms - 500) / 800);
  else if (ms < 1500) a = top;
  else a = top + (110 - top) * ease((ms - 1500) / (down * 2));   // `down` ms from the top to the ball
  return { x: Math.sin(a * DEG) * arm * turn, y: Math.cos(a * DEG) * arm };
}

/** Play a swing to the detector; `see(ms, p)` decides what the camera makes of each hand. */
function play(opts = {}, { fps = 30, until = 3000, phase = 0, see = (ms, p) => ({ left: p, right: p }) } = {}) {
  const g = new GolfSwing(), hits = [];
  for (let ms = phase; ms < until; ms += 1000 / fps) {
    const hit = g.feed(see(ms, hands(ms, opts)), ms);
    if (hit) hits.push({ ms, ...hit });
  }
  return hits;
}

test('one swing is one hit, near the bottom, whichever way the player stands', () => {
  for (const turn of [0.1, 0.5, 1, -1, -0.5, -0.1]) for (const fps of [15, 20, 30, 60]) for (const down of [130, 200, 300, 450]) for (const phase of [0, 7, 19]) {
    const hits = play({ turn, down }, { fps, phase });
    assert.equal(hits.length, 1, `turn ${turn}, ${fps} fps, ${down} ms`);
    assert.ok(Math.abs(hits[0].ms - (1500 + down)) < 170, `hit at ${hits[0].ms}, ball at ${1500 + down}`);
  }
});

test('a faster swing hits harder', () => {
  const force = (down) => play({ down })[0].force;
  assert.ok(force(700) < 0.2); assert.ok(force(250) > 0.9);
  assert.ok(force(700) < force(500) && force(500) < force(350));
  assert.equal(golfForce(GOLF_GENTLE), 0); assert.equal(golfForce(GOLF_FULL), 1);
});

test('a short, low swing from a small child still counts', () => assert.equal(play({ top: -65, down: 250 }).length, 1));

test('either hand can go missing', () => {
  assert.equal(play({}, { see: (ms, p) => ({ left: null, right: p }) }).length, 1);
  assert.equal(play({}, { see: (ms, p) => ({ left: p, right: ms % 200 < 90 ? null : p }) }).length, 1);
});

test('both hands lost in the blur of the downswing still make a hit', () => {
  const blur = (ms, p) => { const q = ms > 1540 && ms < 1720 ? null : p; return { left: q, right: q }; };
  assert.equal(play({ turn: 0.1, down: 220 }, { see: blur }).length, 1);
  assert.equal(play({ turn: 1, down: 130 }, { see: blur }).length, 1);
});

test('lowering your arms slowly is not a swing', () => assert.equal(play({ down: 2500 }, { until: 6000 }).length, 0));

test('standing and waggling is not a swing', () => {
  const see = (ms) => { const p = { x: Math.sin(ms / 90) * 0.3, y: 1.2 + Math.sin(ms / 110) * 0.2 }; return { left: p, right: p }; };
  assert.equal(play({}, { see }).length, 0);
});

test('one jumpy frame at the top is not a swing', () => {
  const see = (ms, p) => { const q = ms >= 1400 && ms < 1433 ? { x: 0, y: 1.4 } : p; return { left: q, right: q }; };
  assert.equal(play({}, { until: 1550, see }).length, 0);
});

test('reaching out with one hand and letting it drop is not a swing', () => {
  const other = { x: 0.4, y: 1.4 };
  assert.equal(play({ top: -90, turn: 1, down: 650 }, { see: (ms, p) => ({ left: p, right: other }) }).length, 0);
});

test('coming down from the finish does not hit the next ball', () => {
  const g = new GolfSwing(); g.reset();
  let hits = 0;
  for (let ms = 0; ms < 1500; ms += 33) { const p = { x: 0, y: ms < 300 ? -0.4 : Math.min(1.4, -0.4 + (ms - 300) / 100) }; if (g.feed({ left: p, right: p }, ms)) hits++; }
  assert.equal(hits, 0);
});

/** Hands resting, back by `size` at `ms` 1000, then through in `down` ms and on past the ball. */
function putt({ size = 0.45, down = 300, dir = [0.3, -1], gap = 0.1, noise = 0, until = 2600 } = {}) {
  const p = new PuttSwing(), hits = [], n = Math.hypot(...dir);
  let seed = 5; const jitter = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * noise; };
  for (let ms = 0; ms < until; ms += 33) {
    let k = 0;
    if (ms > 1000 && ms < 1500) k = Math.sin(((ms - 1000) / 500) * Math.PI / 2);
    else if (ms >= 1500) k = Math.cos(Math.min(Math.PI, ((ms - 1500) / (down * 2)) * Math.PI));
    const x = (dir[0] / n) * size * k + jitter(), y = 1.3 + (dir[1] / n) * size * k + jitter();
    const hit = p.feed({ left: { x: x - gap / 2, y }, right: { x: x + gap / 2, y } }, ms);
    if (hit) hits.push({ ms, ...hit });
  }
  return hits;
}

test('a small putt counts in any direction, and once', () => {
  for (const dir of [[1, 0], [-1, 0], [0.3, -1], [0, -1]]) assert.equal(putt({ dir }).length, 1, `towards ${dir}`);
  assert.equal(putt({ noise: 0.04 }).length, 1);
});
test('a quicker putt is harder', () => assert.ok(putt({ down: 150 })[0].force > putt({ down: 450 })[0].force));
test('standing still, or with hands apart, is not a putt', () => {
  assert.equal(putt({ size: 0.05, noise: 0.05, until: 20000 }).length, 0);
  assert.equal(putt({ gap: 1.2 }).length, 0);
});
