// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TennisSwing } from '../src/tennisswing.js';

const ease = (k) => (1 - Math.cos(Math.min(1, Math.max(0, k)) * Math.PI)) / 2;
const REST = { x: 0.5, y: 1.3 };
/** Feed `hand(ms)` (and a still other hand) at `fps`; returns every frame where a swing was seen. */
function play(hand, { side = 'right', fps = 30, until = 2500, phase = 0, other = { ...REST, x: -0.5 } } = {}) {
  const s = new TennisSwing(), hits = [];
  for (let ms = phase; ms < until; ms += 1000 / fps) {
    const o = side === 'right' ? 'left' : 'right';
    const hit = s.feed({ [side]: hand(ms), [o]: typeof other === 'function' ? other(ms) : other }, ms);
    if (hit) hits.push({ ms, ...hit });
  }
  return hits;
}
/** A swing from `a` to `b` starting at one second. */
const swing = (a, b, dur) => (ms) => { const k = ease((ms - 1000) / dur); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };

const SWINGS = {
  forehand: [{ x: 1.4, y: 0.4 }, { x: -0.5, y: 0.1 }],
  backhand: [{ x: -0.8, y: 0.5 }, { x: 1.2, y: 0.2 }],
  'low to high': [{ x: 0.6, y: 1.3 }, { x: 0.5, y: -0.2 }],
  overhead: [{ x: 0.5, y: -1 }, { x: 0.4, y: 0.7 }],
  'towards the TV, so it looks small': [{ x: 1.0, y: 0.6 }, { x: 0.45, y: 0.35 }],
  'side-on, staying on one side': [{ x: 0.3, y: 0.9 }, { x: 0.9, y: 0.5 }],
};

test('every kind of swing counts, with either hand, at any frame rate', () => {
  for (const [name, [a, b]] of Object.entries(SWINGS)) for (const side of ['left', 'right']) for (const fps of [15, 20, 30, 60]) for (const phase of [0, 7, 19]) for (const dur of [130, 200]) {
    const m = (p) => (side === 'left' ? { x: -p.x, y: p.y } : p);
    const hits = play(swing(m(a), m(b), dur), { side, fps, phase, other: { x: side === 'left' ? 0.5 : -0.5, y: 1.3 } });
    assert.ok(hits.length, `${name}, ${side}, ${fps} fps, ${dur} ms`);
    assert.equal(hits[0].side, side);
    assert.ok(hits[0].ms - 1000 < dur + 140, `${name} seen after ${hits[0].ms - 1000} ms`);
  }
});

test('a big swing can be slow and still count', () => assert.ok(play(swing(...SWINGS.forehand, 600)).length));

test('harder swings are faster', () => {
  const top = (dur) => Math.max(...play(swing(...SWINGS.forehand, dur)).map((h) => h.speed));
  assert.ok(top(150) > top(300) && top(300) > top(500));
});

test('a hand lost in the blur still counts', () => {
  const f = swing(...SWINGS.forehand, 180);
  assert.ok(play((ms) => (ms > 1030 && ms < 1160 ? null : f(ms))).length);
  assert.ok(play((ms) => ({ ...f(ms), visibility: ms > 1030 && ms < 1160 ? 0.2 : 0.9 })).length);
});

test('standing, fidgeting and slowly moving an arm are not swings', () => {
  assert.equal(play(() => REST).length, 0);
  assert.equal(play((ms) => ({ x: 0.5 + Math.sin(ms / 90) * 0.1, y: 1.3 + Math.sin(ms / 70) * 0.1 })).length, 0);
  assert.equal(play(swing(REST, { x: 1.4, y: 0 }, 1500)).length, 0);
});

test('a hidden arm the camera is guessing at is ignored', () => {
  const wild = (ms) => ({ x: Math.sin(ms / 60) * 1.5, y: Math.cos(ms / 45), visibility: 0.3 });
  assert.equal(play(() => REST, { other: wild }).length, 0);
  assert.ok(play(swing(...SWINGS.forehand, 200), { other: wild }).length);
});

test('one jumpy frame is not a swing', () => {
  for (const at of [1000, 1033, 1100]) assert.equal(play((ms) => (ms >= at && ms < at + 33 ? { x: -1, y: -0.5 } : REST)).length, 0);
});
