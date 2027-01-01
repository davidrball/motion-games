import test from 'node:test';
import assert from 'node:assert/strict';
import { SEGS, LAP, LAP_Z, STARS, BAR, pathAt, placeAt, segOf, segAt, newRunner, step, newSled, sledStep, NO_MOVES } from '../src/playcourse.js';
import { Player } from '../src/playmoves.js';

const DT = 1 / 60;
/** Play until `done(f, t)`. `play(f, t)` gives the moves. */
function run(play, done, limit = 400, f = newRunner()) {
  const log = [];
  for (let t = 0; t < limit; t += DT) { log.push(...step(f, { ...NO_MOVES, ...play(f, t) }, DT)); if (done(f, t)) return { f, t, log }; }
  assert.fail(`stuck in ${f.seg.kind} at ${f.s.toFixed(1)}`);
}
const count = (log, type) => log.filter((e) => e.type === type).length;
let hand = 0;
/** A good player: does the right thing everywhere. */
const good = (f, t) => {
  const g = segAt(f.s), d = f.s - g.s0, beat = Math.floor(t * 1.6) !== Math.floor((t - DT) * 1.6);
  const next = STARS.find((o) => !f.got.has(o.id) && o.s > f.s && o.s < f.s + 9);
  return { pace: 0.6, lean: next?.lane ?? 0, duck: g.kind === 'tunnel', wide: g.kind === 'beam', up: g.kind === 'slide',
    grabs: beat ? [hand++ % 2 ? 'left' : 'right'] : [],
    jump: g.hurdles.some((h) => h - d < 1.6 && h - d > 1.4) || (g.kind === 'deck' && f.waited > 0.5) || (g.kind === 'tramps' && !!f.pad && !f.pad.air && f.pad.t > 0.3) };
};

test('the path joins up, and the end meets the beginning', () => {
  let was = pathAt(0);
  for (let s = 0.05; s < LAP * 2; s += 0.05) { const p = pathAt(s), d = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z); assert.ok(d < 0.25, `jumps ${d.toFixed(2)} at ${s.toFixed(1)} in ${segAt(s).kind}`); was = p; }
  assert.ok(Math.abs(pathAt(LAP).z + LAP_Z) < 1e-6);
  assert.equal(SEGS.filter((g) => g.kind === 'ladder').length, 1);
});

test('doing nothing at all still gets all the way round', () => {
  const { t, log } = run(() => ({}), (f) => f.lap === 1);
  assert.ok(t < 150, `${t.toFixed(0)} s`);
  assert.ok(count(log, 'help') >= 2);
});

test('playing well is much quicker, and picks up nearly every star', () => {
  const { t, log } = run(good, (f) => f.lap === 1);
  assert.ok(t > 35 && t < 70, `${t.toFixed(0)} s`);
  assert.ok(count(log, 'star') > STARS.length * 0.85, `${count(log, 'star')} of ${STARS.length}`);
  assert.equal(count(log, 'bonk'), 0); assert.equal(count(log, 'help'), 0);
  assert.equal(log.filter((e) => e.type === 'boing' && e.big).length, 4);
});

test('taking turns climbs faster than one arm over and over, and both work', () => {
  const g = segOf('ladder'), climb = (hands) => { let i = 0; return run((f, t) => ({ grabs: Math.floor(t * 2) !== Math.floor((t - DT) * 2) ? [hands[i++ % 2]] : [] }), (f) => segAt(f.s) !== g, 60, newRunner(g.s0 + 0.01)).t; };
  const turns = climb(['left', 'right']), same = climb(['left', 'left']);
  assert.ok(turns < 8, `${turns}`); assert.ok(same > turns * 1.4 && same < 20, `${same}`);
});

test('the raccoon can be caught on the slide, or gets away', () => {
  const g = segOf('slide'), ride = (lean) => { const f = newRunner(g.s0 + 0.1); f.speed = 12; const r = newSled(f); for (let i = 0; i < 1000; i++) { step(f, { ...NO_MOVES, lean: lean(r) }, DT); const e = sledStep(r, f, DT); if (e) return e; } };
  assert.equal(ride((r) => Math.sign(r.lane)), 'caught');
  assert.ok(ride(() => 0));
});

// ---- the player ---------------------------------------------------------------------------
const ASPECT = 16 / 9; let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function poseAt({ x = 0, y = 0, left = [-0.5, 1.2], right = [0.5, 1.2] }, size, noise) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), j = () => (rnd() - 0.5) * 2 * noise;
  const set = (i, X, Y) => { const py = 0.35 + (Y + y + j()) * size; p[i] = { x: 0.5 + ((X + x + j()) * size) / ASPECT, y: py, visibility: py < -0.02 ? 0.1 : 0.95 }; };
  set(11, -0.45, 0); set(12, 0.45, 0); set(23, -0.3, 1.25); set(24, 0.3, 1.25);
  for (const [w, e, s, h] of [[15, 13, -0.45, left], [16, 14, 0.45, right]]) { set(w, ...h); set(e, (s + h[0]) / 2, h[1] / 2); }
  return { raw: p, points: p };
}
function watch(at, seconds = 10, { size = 0.15, fps = 30, noise = 0.03 } = {}) {
  const c = new Player(), n = { jump: 0, duck: 0, wide: 0, up: 0, grabs: [], pace: 0, frames: 0 };
  for (let i = 0; i < seconds * fps; i++) {
    const t = i / fps; c.feed(poseAt(t < 1.5 ? {} : at(t), size, noise), t * 1000 + 1, ASPECT, t < 1); const m = c.take();
    if (t < 2) continue;
    n.frames++; for (const k of ['jump', 'duck', 'wide', 'up']) n[k] += m[k]; n.pace += m.pace; n.grabs.push(...m.grabs);
  }
  for (const k of ['duck', 'wide', 'up', 'pace']) n[k] /= n.frames;
  return n;
}
const LOW = 1.0, TOP = -1.2;
/** Hand height going up and down once every `s` seconds, starting `off` seconds in. */
const pump = (t, s, off = 0, lo = LOW, hi = TOP) => lo + (hi - lo) * (0.5 - Math.cos(((t + off) / s) * Math.PI * 2) / 2);

test('climbing is read as one arm then the other, near or far, quick or slow', () => {
  for (const size of [0.08, 0.15, 0.24]) for (const s of [0.8, 1.6]) {
    const { grabs, wide } = watch((t) => ({ left: [-0.4, pump(t, s)], right: [0.4, pump(t, s, s / 2)] }), 12, { size });
    assert.ok(Math.abs(grabs.length - 20 / s) <= 2, `${grabs.length} reaches at size ${size}, ${s} s`);
    assert.ok(grabs.every((h, i) => !i || h !== grabs[i - 1]), grabs.join(' '));
    assert.equal(wide, 0);
  }
});
test('monkey bars: small reaches with both arms up count too', () => {
  const { grabs } = watch((t) => ({ left: [-0.4, pump(t, 1.4, 0, -0.5, -1.25)], right: [0.4, pump(t, 1.4, 0.7, -0.5, -1.25)] }), 12);
  assert.ok(grabs.length >= 12, `${grabs.length}`);
});
test('both arms together count as one reach at a time', () => {
  const { grabs } = watch((t) => ({ left: [-0.4, pump(t, 1.5)], right: [0.4, pump(t, 1.5)] }), 12);
  assert.ok(grabs.length <= 8, `${grabs.length}`);
});
test('arms out wide, arms up and arms down are told apart', () => {
  const wide = watch(() => ({ left: [-1.5, 0.05], right: [1.5, -0.1] })), up = watch(() => ({ left: [-0.5, -1.2], right: [0.5, -1.2] })), down = watch(() => ({}));
  assert.ok(wide.wide > 0.95 && wide.up === 0); assert.ok(up.up > 0.95 && up.wide === 0); assert.ok(!down.wide && !down.up && !down.grabs.length);
  assert.ok(watch(() => ({ left: [-1.2, 0.45], right: [1.2, 0.45] })).wide > 0.8, 'droopy wings are fine');
});
test('jumping and running on the spot; standing still is neither', () => {
  const hop = (t) => ({ y: -Math.max(0, Math.sin((t % 2) / 0.45 * Math.PI)) * 0.45 * (t % 2 < 0.45) });
  const j = watch(hop, 12); assert.ok(Math.abs(j.jump - 5) <= 1, `${j.jump}`);
  const jog = watch((t) => ({ x: Math.sin(t * 9) * 0.12, y: Math.abs(Math.sin(t * 9)) * 0.14 }), 10), still = watch(() => ({}));
  assert.ok(jog.pace > 0.35, `${jog.pace}`); assert.ok(still.pace < 0.15 && still.jump === 0 && still.duck === 0);
  assert.ok(watch((t) => (t > 3 ? { y: 0.7 } : {}), 5).duck > 0.4);
});
