import test from 'node:test';
import assert from 'node:assert/strict';
import { newSwinger, swingStep, nextArm, vineU, sideOf } from '../src/vines.js';

const DT = 1 / 60, NONE = { left: false, right: false };
function ride(player, last = 8, limit = 90) {
  const f = newSwinger(last), seen = {}; let what, t = 0, biggest = 0;
  for (; what !== 'land' && t < limit; t += DT) {
    const was = { u: f.u, x: f.x, y: f.y };
    what = swingStep(f, player(f, t) || NONE, DT);
    if (what) seen[what] = (seen[what] || 0) + 1;
    biggest = Math.max(biggest, Math.hypot(f.u - was.u, f.y - was.y, f.x - was.x));
  }
  assert.equal(what, 'land'); assert.ok(Math.abs(f.u - vineU(last + 1)) < 0.01); assert.ok(biggest < 0.6, `moved ${biggest} in a frame`);
  return { seen, t };
}
const arm = (f) => { const a = nextArm(f); return { left: a !== 'right', right: a === 'right' }; };
test('alternating arms goes from vine to vine, and faster in a rhythm', () => {
  let was = -1; const quick = ride((f) => f.mode === 'vine' && f.on > 0.3 && f.vine !== was && ((was = f.vine), arm(f)));
  assert.equal(quick.seen.grab, 8); assert.ok(!quick.seen.slip && !quick.seen.wrong); assert.ok(quick.t < 11, `${quick.t} s`);
  was = -1; const slow = ride((f) => f.mode === 'vine' && f.on > 2 && f.vine !== was && ((was = f.vine), arm(f))); assert.ok(!slow.seen.slip && slow.t > quick.t * 1.8);
});
test('a kid climbing away without watching the vines gets across', () => {
  for (const every of [0.5, 0.8, 1.1, 1.5]) { let next = 0, right = false; const { seen, t } = ride((f, now) => { if (now < next) return null; next += every; right = !right; return { left: !right, right }; }); assert.ok(!seen.slip, `every ${every}`); assert.ok(t < 32, `every ${every}: ${t} s`); }
});
test('only ever using one arm still gets there', () => { let next = 0; const { t } = ride((f, now) => (now > next ? ((next = now + 0.9), { left: false, right: true }) : null)); assert.ok(t < 45, `${t} s`); });
test('doing nothing slips, bounces, and gets to the end', () => { const { seen } = ride(() => null); assert.ok(seen.slip >= 2 && seen.slip === seen.bounce); });
test('vines take turns, right side first', () => assert.deepEqual([0, 1, 2, 3].map(sideOf), [1, -1, 1, -1]));
