// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PunchWatch, armShapes } from '../src/punch.js';

const ease = (k) => (1 - Math.cos(Math.min(1, Math.max(0, k)) * Math.PI)) / 2;
const ASPECT = 16 / 9;
// Arms from the shoulder in body sizes (elbow, wrist, then the wrist's depth in metres); `out` is away from the body.
const GUARD = { el: [0.1, 0.62], wr: [-0.05, 0.02], z: 0.28 };
const PUNCH = { el: [0.05, 0.12], wr: [-0.15, 0.1], z: 0.42 };
const WAVE = { el: [0.62, 0.1], wr: [1.2, -0.1], z: 0.12 };
const UP = { el: [0.1, -0.62], wr: [0.15, -1.2], z: 0.15 };

/** A whole body `size` of the picture high in body sizes, with each arm somewhere between guard and `to`. */
function frame(k, to, side, size = 0.12) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const [s, sh, el, wr, hip, sg] of [['left', 11, 13, 15, 23, -1], ['right', 12, 14, 16, 24, 1]]) {
    const m = s === side ? k : 0, mix = (a, b) => a + (b - a) * m, sx = 0.5 + sg * size * 0.45 / ASPECT, sy = 0.4;
    p[sh] = { x: sx, y: sy, visibility: 0.9 }; p[hip] = { x: sx, y: sy + size * 1.25, visibility: 0.9 };
    // Arms swing round the shoulder, so go by angle and length rather than straight across.
    const put = (i, a, b) => {
      const r = mix(Math.hypot(...a), Math.hypot(...b)), turn = mix(Math.atan2(a[1], a[0]), Math.atan2(b[1], b[0]));
      p[i] = { x: sx + sg * Math.cos(turn) * r * size / ASPECT, y: sy + Math.sin(turn) * r * size, visibility: 0.9 };
    };
    put(el, GUARD.el, to.el); put(wr, GUARD.wr, to.wr);
    w[wr].z = -mix(GUARD.z, to.z);
  }
  return [p, w];
}
function play(to, { side = 'right', size, dur = 140, fps = 30, world = true } = {}) {
  const watch = new PunchWatch(), hits = [];
  for (let ms = 0; ms < 2500; ms += 1000 / fps) {
    const k = ms < 1300 ? ease((ms - 1000) / dur) : 1 - ease((ms - 1300) / 250);
    const [p, w] = frame(k, to, side, size);
    hits.push(...watch.feed(p, world ? w : null, ASPECT, ms));
  }
  return hits;
}
const by = (hits, m) => hits.filter((h) => h.method === m).map((h) => h.side);

test('a straight punch from a guard is caught once by shape and depth, but not by speed', () => {
  for (const side of ['left', 'right']) for (const size of [0.06, 0.12, 0.25]) for (const fps of [15, 30]) {
    const hits = play(PUNCH, { side, size, fps });
    assert.deepEqual(by(hits, 'shape'), [side]);
    assert.deepEqual(by(hits, 'depth'), [side]);
    assert.deepEqual(by(hits, 'speed'), []);
  }
});

test('a wave or a hand up fools speed only', () => {
  for (const move of [WAVE, UP]) {
    const hits = play(move);
    assert.deepEqual(by(hits, 'shape'), []);
    assert.deepEqual(by(hits, 'depth'), []);
    assert.ok(by(hits, 'speed').length);
  }
});

test('standing in a guard sets nothing off', () => assert.deepEqual(play(GUARD), []));

test('works without the depth guess', () => assert.deepEqual(by(play(PUNCH, { world: false }), 'shape'), ['right']));

test('a hand the camera is guessing at is ignored', () => {
  const [p, w] = frame(0, GUARD, 'right');
  p[16].visibility = 0.2;
  assert.equal(armShapes(p, w, ASPECT).right.seen, false);
  assert.equal(armShapes(p, w, ASPECT).left.seen, true);
});
