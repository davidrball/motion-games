// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, newBall, hit, step, toCup, surfaceAt, groundAt, treesOf, offPath, isPutt, carry, cupOf, scoreName, starsFor } from '../src/golfcourse.js';
import { CLUBS } from '../src/clubs.js';

const holes = COURSES.flatMap((c) => c.holes);
/** Play until the ball stops. Returns the names of everything that happened. */
function settle(hole, b, each = () => {}) {
  const seen = [];
  for (let i = 0; i < 60 * 40 && b.state !== 'rest' && b.state !== 'holed'; i++) { step(hole, b, 1 / 60, (e, t) => seen.push(t?.kind && e !== 'land' ? `${e}:${t.kind}` : e)); each(b); }
  return seen;
}
function play(hole, force, off = () => 0, club = {}) {
  const b = newBall(); let strokes = 0; const seen = [];
  while (b.state !== 'holed' && strokes < 15) {
    const before = toCup(hole, b);
    hit(hole, b, force(strokes), off(strokes), club); strokes++;
    seen.push(...settle(hole, b, () => assert.ok([b.x, b.y, b.z].every(Number.isFinite))));
    assert.ok(b.state === 'rest' || b.state === 'holed', `${hole.name}: still moving (${b.state})`);
    if (b.state === 'rest') {
      assert.notEqual(surfaceAt(hole, b.x, b.z), 'water');
      assert.ok(toCup(hole, b) < before, `${hole.name}: shot ${strokes} went from ${before} to ${toCup(hole, b)}`);
    }
  }
  return { strokes, seen, b };
}

test('every hole can be finished with any swings, any aim and any club', () => {
  let seed = 3; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const hole of holes) for (const club of CLUBS) {
    for (const f of [0, 0.3, 0.6, 1]) { const { strokes } = play(hole, () => f, () => 0, club); assert.ok(strokes <= 8, `${hole.name}, ${club.id}, force ${f}: ${strokes} strokes`); }
    for (let i = 0; i < 25; i++) { const { strokes } = play(hole, random, () => random() * 0.7 - 0.35, club); assert.ok(strokes <= 10, `${hole.name}: ${strokes} strokes`); }
  }
});

test('steady swings make about par', () => {
  for (const hole of holes) { let sum = 0; for (let i = 0; i < 40; i++) sum += play(hole, () => 0.35 + (i % 7) * 0.08).strokes; assert.ok(sum / 40 <= hole.par + 0.6, `${hole.name}: ${sum / 40} for par ${hole.par}`); }
});

test('a harder drive goes further, and further still on the moon', () => {
  const far = (hole, f) => { const b = newBall(); hit(hole, b, f); while (b.state === 'fly' && !(b.vy < 0 && b.y < 1)) step(hole, b, 1 / 60); return -b.z; };
  assert.ok(far(holes[0], 1) > far(holes[0], 0) * 1.8);
  assert.ok(carry(holes[5], newBall(), 1) > carry(holes[0], newBall(), 1) * 1.4);
});

test('the silly things can all be met from the tee with a straight shot', () => {
  for (const [i, kind] of [[0, 'bump:cow'], [1, 'caught:duck'], [2, 'caught:volcano'], [3, 'ring:ring'], [4, 'caught:dino'], [5, 'caught:ufo'], [6, 'caught:pug'], [7, 'caught:pug'], [8, 'caught:pug']]) {
    const lucky = Array.from({ length: 21 }, (_, k) => k / 20).filter((f) => { const b = newBall(); hit(holes[i], b, f); return settle(holes[i], b).includes(kind); });
    console.log(`# ${holes[i].name}: ${kind} on ${lucky.length} of 21 straight drives`);
    assert.ok(lucky.length >= 2, `${holes[i].name}: ${kind} only ${lucky.length} of 21`);
    assert.ok(kind === 'caught:pug' || lucky.length <= 19, `${holes[i].name}: ${kind} happens every time`);
  }
});

test('water gives the ball back nearer the hole', () => {
  const { seen } = play(holes[1], () => 0, () => 0.22);
  assert.ok(seen.includes('splash:water') || seen.includes('caught:duck'));
});

test('the third putt always drops, however gentle', () => {
  for (const hole of holes) { const c = cupOf(hole), b = Object.assign(newBall(), { x: c.x + 11, z: c.z + 4 }); assert.ok(isPutt(hole, b)); let n = 0; while (b.state !== 'holed') { hit(hole, b, 0); settle(hole, b); n++; assert.ok(n <= 3); } }
});

test('trees keep off the fairway, and the tee and green are flat', () => {
  for (const hole of holes) {
    assert.ok(treesOf(hole).length > 60);
    for (const [x, z] of treesOf(hole)) assert.ok(offPath(hole, x, z) >= hole.w + 6);
    const c = cupOf(hole);
    for (let a = 0; a < 6; a++) { assert.ok(Math.abs(groundAt(hole, c.x + Math.cos(a) * 10, c.z + Math.sin(a) * 10) - groundAt(hole, c.x, c.z)) < 0.3, hole.name); assert.equal(surfaceAt(hole, c.x + Math.cos(a) * 10, c.z + Math.sin(a) * 10), 'green'); }
    assert.ok(Math.abs(groundAt(hole, 3, 0) - groundAt(hole, 0, 0)) < 0.1);
  }
});

test('scores have their proper names, and nobody gets no stars', () => {
  assert.equal(scoreName(1, 3), 'HOLE IN ONE!'); assert.equal(scoreName(3, 4), 'BIRDIE!'); assert.equal(scoreName(4, 4), 'PAR!'); assert.equal(scoreName(9, 4), 'IN THE HOLE!');
  assert.equal(starsFor(4, 4), 3); assert.equal(starsFor(12, 4), 1);
});
