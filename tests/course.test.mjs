import test from 'node:test';
import assert from 'node:assert/strict';
import { newFox, courseStep, layLap, meet, helpHop, nextUp, place, lapOf, onLap, LAP, LAP_STEP, LANE, EDGE, LEAP, VINE0, TRUNK, GROUND } from '../src/course.js';
import { nextArm } from '../src/vines.js';

const DT = 1 / 60;
/** Play for `seconds` with `player(f, next, t)`. */
function play(player, seconds, dt = DT) {
  const f = newFox(), laps = [layLap(0), layLap(1), layLap(2), layLap(3), layLap(4), layLap(5)], obstacles = laps.flatMap((l) => l.obstacles), seen = {}, met = { ok: 0, bad: 0, kinds: {} };
  let was = null, biggest = 0;
  for (let t = 0; t < seconds; t += dt) {
    const move = player(f, nextUp(f, 0, obstacles), t);
    for (const e of courseStep(f, move, dt)) seen[e] = (seen[e] || 0) + 1;
    helpHop(f, obstacles);
    for (const { o, ok } of meet(f, 0, obstacles, move)) { met[ok ? 'ok' : 'bad']++; (met.kinds[o.kind] ||= []).push(ok); }
    if (was) biggest = Math.max(biggest, Math.hypot(f.s - was.s, f.y - was.y));
    was = { s: f.s, y: f.y };
    assert.ok(Number.isFinite(f.s + f.x + f.y));
  }
  return { f, seen, met, biggest };
}
const good = (f, o) => ({ lane: o ? (o.free ?? o.x / LANE) : 0, jump: (o?.kind === 'log' && o.s - f.s < 5) || (f.mode === 'edge' && f.wait > 0.5), duck: o?.kind === 'branch', reach: f.mode === 'vine' && f.swing.mode === 'vine' && f.swing.on > 0.4 && !f.swing.wants ? { left: nextArm(f.swing) !== 'right', right: nextArm(f.swing) === 'right' } : undefined, swim: 0.7 });

test('someone doing every move gets through everything', () => {
  const { seen, met, f, biggest } = play(good, 120);
  assert.equal(met.bad, 0, JSON.stringify(met.kinds)); assert.ok(met.ok > 15); assert.ok(lapOf(f.s) >= 2, `lap ${f.s / LAP}`);
  assert.ok(!seen.kick && !seen.bounce); assert.ok(seen.splash >= 2 && seen.blast >= 2); assert.ok(biggest < 1.2, `moved ${biggest} in a frame`);
});
test('someone doing nothing at all still gets round', () => {
  const { seen, f } = play(() => ({}), 200);
  assert.ok(seen.home >= 1, JSON.stringify(seen)); assert.ok(seen.kick >= 1); assert.ok(f.s > LAP);
});
test('jumping early or late for a log still clears it', () => {
  for (const early of [8.5, 6, 4, 2.5]) { let up = null; const { met } = play((f, o) => { const j = o?.kind === 'log' && o !== up && o.s - f.s < early; if (j) up = o; return { ...good(f, o), jump: j }; }, 8.5); assert.ok((met.kinds.log || []).every(Boolean), `${early} before`); }
});
test('standing in the way gets a bump, and only slows him down', () => {
  const { met, f } = play((f, o) => ({ ...good(f, null), lane: o?.free === 0 ? 1 : o?.free !== undefined ? -o.free : 0 }), 60);
  assert.ok(met.bad > 1); assert.ok(f.s > LAP);
});
test('it runs the same on a slow computer', () => assert.equal(play(good, 100, 1 / 20).met.bad, 0));
test('laps join up, and it bends without jumping', () => {
  const a = place(LAP - 0.001), b = place(LAP + 0.001); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01);
  for (let s = 0; s < LAP * 2; s += 0.5) { const p = place(s), q = place(s + 0.5); assert.ok(Math.abs(Math.hypot(p.x - q.x, p.z - q.z) - 0.5) < 0.02, `at ${s}`); }
  assert.ok(LAP_STEP.z < -LAP * 0.8);
});
test('there is always a way through, and nothing sits on top of anything else', () => {
  for (let n = 0; n < 40; n++) {
    const { obstacles, bananas } = layLap(n % 5), at = (n % 5) * LAP;
    obstacles.reduce((a, b) => { assert.ok(b.s - a.s > 12); return b; });
    for (const o of obstacles) { const l = o.s - at; assert.ok((l > 20 && l < LEAP - 4) || (l > EDGE + 24 && l < TRUNK - 8), `${o.kind} at ${l}`); }
    for (const b of bananas) assert.ok(b.s >= at && b.s < at + LAP);
  }
});
