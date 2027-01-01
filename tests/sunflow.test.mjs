// Sun Salutation checks. Run: node tests/sunflow.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { SUN_A, POSES, CueCoach, features, joints, breathAt, stepSeconds, mixShape } from '../src/sunflow.js';
import { measure, PlayerLock } from '../src/lock.js';

const ASPECT = 16 / 9;
/** Made-up tracked points from a figure's shape, standing in a 16:9 picture. */
function person(shape, { flip = false, size = 0.55 } = {}) {
  const j = joints(shape), pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const put = (ids, [x, y]) => ids.forEach((i) => { pts[i] = { x: 0.5 + ((flip ? -1 : 1) * (x - 1) * size) / ASPECT, y: 0.9 - y * size, visibility: 1 }; });
  const nose = [j.head[0] + 0.06 * Math.sin((shape.head * Math.PI) / 180), j.head[1] - 0.06 * Math.cos((shape.head * Math.PI) / 180)];
  put([0], nose); put([11, 12], j.shoulder); put([13, 14], j.elbow); put([15, 16], j.hand); put([23, 24], j.hip); put([25, 26], j.knee); put([27, 28], j.ankle);
  return pts;
}

// Every pose on screen is recognised as itself, facing either way, and never as another.
for (const [id, pose] of Object.entries(POSES)) {
  for (const flip of [false, true]) {
    const f = features(person(pose.shape, { flip }), ASPECT);
    assert.deepEqual(Object.keys(POSES).filter((k) => POSES[k].match(f)), [id], `${id} ${JSON.stringify(f)}`);
    assert.ok(!pose.cues.some((c) => c.when(f)), `${id}: no cue for good form`);
    assert.ok(f.facing === (flip ? -1 : 1) || (id === 'fold' && f.facing === 0), `${id} facing`);
  }
}

// Limbs never stretch on the way from one pose to the next.
SUN_A.steps.forEach((s, i) => {
  const a = POSES[i ? SUN_A.steps[i - 1].pose : 'mountain'].shape, b = POSES[s.pose].shape;
  for (let k = 0; k <= 1; k += 0.1) {
    const j = joints(mixShape(a, b, k)), d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    assert.ok(Math.abs(d(j.hip, j.knee) - 0.245) < 1e-3 && Math.abs(d(j.shoulder, j.elbow) - 0.17) < 1e-3);
    for (const p of Object.values(j)) assert.ok(p[1] > -0.02, `${s.pose} goes through the floor`);
  }
});

// Breaths alternate all the way through a round.
let last = 'out';
for (const s of SUN_A.steps) {
  const n = 1 + 2 * (s.hold || 0);
  for (let i = 0; i < n; i++) { const b = breathAt(s, i * 4 + 1, 4).breath; assert.notEqual(b, last, s.pose); last = b; }
  assert.equal(stepSeconds(s, 4), n * 4);
}

// Real tracker output for pictures of people in downward dog and in low or raised-chest poses.
const real = JSON.parse(readFileSync(new URL('./yoga-poses.json', import.meta.url)));
const share = (set, ids) => set.filter((pts) => { const f = features(pts.map(([x, y, visibility]) => ({ x, y, visibility })), 1); return f && ids.some((k) => POSES[k].match(f)); }).length / set.length;
assert.ok(share(real.downdog, ['downdog']) >= 0.9, `downward dog ${share(real.downdog, ['downdog'])}`);
assert.ok(share(real.lowOrUpdog, ['low', 'updog']) >= 0.8, `low / upward dog ${share(real.lowOrUpdog, ['low', 'updog'])}`);
assert.equal(share(real.lowOrUpdog, ['downdog']), 0);
assert.equal(share(real.downdog, ['low', 'updog']), 0);

// Cues: one per pose, only after it's been seen for a bit, and not in the next round.
const flatDog = features(person({ ...POSES.downdog.shape, hip: [0.98, 0.32], torso: -25, foot: [0.55, 0.05] }), ASPECT);
const coach = new CueCoach();
const listen = (round, f, opts) => { coach.start('downdog', round); const out = []; for (let t = 0; t < 20; t += 0.05) { const c = coach.update(0.05, f, { half: 4, ...opts }); if (c) out.push([c.id, t]); } return out; };
assert.deepEqual(listen(0, null), []);
assert.deepEqual(listen(0, flatDog, { quiet: false }), []);
assert.deepEqual(listen(0, features(person(POSES.mountain.shape), ASPECT)), []);   // just standing there: no nagging
const heard = listen(0, flatDog);
assert.equal(heard.length, 1); assert.equal(heard[0][0], 'hips'); assert.ok(heard[0][1] > 2);
assert.equal(listen(1, flatDog).length, 0);
assert.equal(listen(2, flatDog).length, 1);

// Lock-on keeps hold of the player all the way to the floor and back.
const lock = new PlayerLock();
let t = 0, from = POSES.mountain.shape, kept = 0, frames = 0;
const raw = (pts) => pts.map((p) => ({ ...p, x: 1 - p.x }));
const det = (shape) => { const r = raw(person(shape)); return { raw: r, ...measure(r, ASPECT) }; };
lock.set(0, det(from), t, {});
for (const s of SUN_A.steps) {
  for (let k = 0; k <= 1; k += 0.04) { t += 33; frames++; kept += lock.select([det(mixShape(from, POSES[s.pose].shape, k))], 1, t).length; }
  from = POSES[s.pose].shape;
}
assert.equal(kept, frames, 'lock-on lost the player');
console.log('sunflow ok');
