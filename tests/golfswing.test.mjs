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

// ---- swings that stay on one side of the body (from the first try with a real child) ----
const smoothstep = (k) => (1 - Math.cos(Math.min(1, Math.max(0, k)) * Math.PI)) / 2;
/** Hands easing through `points` of [ms, x, y]. `far` is what the camera makes of the other hand. */
function through(points, { fps = 30, far = (p) => p, until = points.at(-1)[0] + 400 } = {}) {
  const g = new GolfSwing(), hits = [];
  for (let ms = 0; ms < until; ms += 1000 / fps) {
    let i = points.findIndex(([t]) => t > ms); if (i < 0) i = points.length;
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i)], k = b === a ? 0 : smoothstep((ms - a[0]) / (b[0] - a[0]));
    const p = { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, visibility: 0.9 };
    const hit = g.feed({ left: p, right: far(p) }, ms);
    if (hit) hits.push(ms);
  }
  return hits;
}
const ONE_SIDE = {
  'level sweep at waist height': [[500, 0.5, 0.9], [1000, 1.4, 0.7], [1250, 0.4, 0.95], [1600, 0.3, 1]],
  'hands never lower than the chest': [[500, 0.7, 0.55], [1000, 1.1, -0.2], [1220, 0.6, 0.6], [1600, 0.6, 0.6]],
  'short chop beside the hip': [[500, 0.8, 1.1], [900, 1.1, 0.6], [1080, 0.7, 1.15], [1500, 0.7, 1.15]],
  'no pause before swinging': [[0, 0.8, 0.2], [250, 0.8, 1.1], [600, 1.1, 0], [820, 0.6, 1.15], [1200, 0.6, 1.1]],
};
for (const [name, path] of Object.entries(ONE_SIDE)) test(`one side: ${name}`, () => {
  for (const flip of [1, -1]) for (const fps of [20, 30, 60]) assert.equal(through(path.map(([t, x, y]) => [t, x * flip, y]), { fps }).length, 1, `${fps} fps, side ${flip}`);
});
test('one side: the far arm is only guessed to be hanging down', () => {
  assert.equal(through([[500, 0.6, 1.3], [1100, 1, 0], [1500, 0.5, 1.3], [1900, 0.5, 1.3]], { far: () => ({ x: 0, y: 1.4, visibility: 0.45 }) }).length, 1);
});
test('fidgeting, a slow practice and raising the hands do not count', () => {
  assert.equal(through([[500, 0.5, 1], [800, 0.8, 0.9], [1000, 0.5, 1], [1250, 0.8, 0.9], [1500, 0.5, 1]]).length, 0);
  assert.equal(through([[500, 0.5, 1], [1300, 1.3, 0.6], [2300, 0.5, 1]]).length, 0);
  assert.equal(through([[300, 0.6, 0.2], [700, 0.6, 1.2], [950, 0.8, 0]], { until: 1000 }).length, 0);
});

// Standing like a real golfer, hitting into the TV: the camera looks along the shot, so the hands
// stay in front of the chest and mostly go up, down and up, and the far arm is hidden or guessed.
const SIDE_ON = {
  'full swing': [[600, 0.55, 1.15], [1200, 0.25, -0.2], [1450, 0.6, 1.15], [1700, 0.35, 0], [2100, 0.3, -0.1]],
  'half swing': [[600, 0.6, 1], [1100, 0.6, 0.35], [1300, 0.65, 1.05], [1550, 0.6, 0.4], [1900, 0.6, 0.4]],
  'straight arms, held out in front': [[600, 0.9, 0.8], [1100, 0.8, -0.1], [1320, 0.9, 0.85], [1600, 0.8, 0], [2000, 0.8, 0]],
  'flat swing round the body': [[600, 0.8, 0.8], [1100, 0.05, 0.6], [1320, 0.8, 0.85], [1600, 0.2, 0.6], [2000, 0.2, 0.6]],
};
const FAR_ARM = { together: (p) => p, hidden: () => null, 'guessed at the hip': () => ({ x: 0.05, y: 1.3, visibility: 0.45 }) };
for (const [name, path] of Object.entries(SIDE_ON)) test(`side-on to the TV: ${name}`, () => {
  for (const [arm, far] of Object.entries(FAR_ARM)) for (const flip of [1, -1]) for (const fps of [15, 20, 30, 60]) {
    const hits = through(path.map(([t, x, y]) => [t, x * flip, y]), { fps, far });
    assert.ok(hits.length >= 1, `missed: ${fps} fps, side ${flip}, far arm ${arm}`);
    const top = path.at(-4)[0];
    assert.ok(hits[0] > top, `on the way back at ${hits[0]}: ${fps} fps, side ${flip}, far arm ${arm}`);
  }
});
test('side-on: waiting to swing, with a jittery camera and a far arm that jumps about, is not a swing', () => {
  let seed = 11; const rnd = (n) => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * n; };
  const g = new GolfSwing();
  for (let ms = 0, far = { x: 0, y: 1.3 }; ms < 60000; ms += 33) {
    if (rnd(1) > 0.8) far = { x: rnd(0.5), y: 0.9 + rnd(0.5) };
    const near = { x: 0.6 + Math.sin(ms / 400) * 0.12 + rnd(0.06), y: 1 + Math.sin(ms / 310) * 0.12 + rnd(0.06), visibility: 0.9 };
    assert.equal(g.feed({ left: near, right: { ...far, visibility: 0.4 } }, ms), null, `at ${ms}`);
  }
});
test('side-on: a swing still counts through a jittery camera', () => {
  let seed = 3; const n = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.12; };
  for (const [name, path] of Object.entries(SIDE_ON)) for (let i = 0; i < 40; i++) {
    const hits = through(path.map(([t, x, y]) => [t + i * 2, x + n(), y + n()]), { fps: 20 + (i % 3) * 5, far: () => ({ x: n() * 5, y: 1.2 + n() * 4, visibility: 0.4 }) });
    assert.ok(hits.length >= 1, `${name} ${i}`);
  }
});
