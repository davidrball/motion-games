import test from 'node:test';
import assert from 'node:assert/strict';
import { readBody, Skater, ShotSpotter } from '../src/skating.js';
import { newSkater, skate, STOP_Z, GOALIES, lineup, newKeeper, keep, shoot, flyPuck, layRink, touches, HALF_W } from '../src/hockeyrink.js';

// A pretend player. `at(t)` gives body sway (body sizes), bob, and each hand from the shoulders (body sizes).
const FPS = 30, ASPECT = 16 / 9;
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function poseAt({ x = 0, lean = 0, bob = 0, left = [-0.5, 1.2], right = [0.5, 1.2] }, size, noise = 0.03) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })), j = () => (rnd() - 0.5) * 2 * noise;
  const set = (i, X, Y) => { p[i] = { x: 0.5 + ((X + j()) * size) / ASPECT, y: 0.35 + (Y + j()) * size, visibility: 0.95 }; };
  const s = x + lean;
  set(11, s - 0.45, bob); set(12, s + 0.45, bob); set(23, x - 0.3, 1.25 + bob); set(24, x + 0.3, 1.25 + bob);
  set(15, s + left[0], left[1] + bob); set(16, s + right[0], right[1] + bob);
  return { raw: p, points: p };
}
function play(at, seconds, { size = 0.16, near = false, noise } = {}) {
  const sk = new Skater(), shots = new ShotSpotter(), out = { shots: [], paces: [], steers: [] };
  for (let i = 0; i < seconds * FPS; i++) {
    const t = i / FPS, ms = t * 1000 + 1, body = readBody(poseAt(at(t), size, noise), ASPECT);
    sk.feed(body, ms);
    const s = shots.feed(body, sk.size, ms, near);
    if (s) out.shots.push({ ...s, t });
    if (t > 1.5) { out.paces.push(sk.pace); out.steers.push(sk.steer); }
  }
  out.pace = out.paces.reduce((a, b) => a + b, 0) / out.paces.length; out.sk = sk;
  return out;
}
const rock = (amp, hz) => (t) => ({ x: Math.sin(t * hz * 2 * Math.PI) * amp });
/** Arms pumping from side to side like a skater. */
const skateArms = (amp, hz, swing) => (t) => { const s = Math.sin(t * hz * 2 * Math.PI); return { x: s * amp, lean: s * 0.12, left: [-0.4 - s * swing / 2, 0.9 + Math.abs(s) * 0.2], right: [0.4 - s * swing / 2, 0.9 + Math.abs(s) * 0.2] }; };
/** Add one big arm swing at `when`, taking `secs`, to whatever else is going on. */
const withSwing = (base, when, secs, from, to) => (t) => {
  const b = base(t), k = Math.max(0, Math.min(1, (t - when) / secs)), e = k * k * (3 - 2 * k), back = Math.max(0, Math.min(1, (when - t) / 0.35));
  if (t < when - 0.35 || t > when + secs + 0.6) return b;
  const rest = b.right || [0.5, 1.2];
  return { ...b, right: back > 0 ? [from[0] + (rest[0] - from[0]) * back, from[1] + (rest[1] - from[1]) * back] : [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e] };
};

for (const size of [0.08, 0.16, 0.28]) {
  test(`standing still goes nowhere (size ${size})`, () => {
    const r = play(() => ({}), 6, { size });
    assert.ok(r.pace < 0.12, `pace ${r.pace}`); assert.equal(r.sk.strides, 0); assert.equal(r.shots.length, 0);
  });
  test(`rocking side to side skates, and more is faster (size ${size})`, () => {
    const small = play(rock(0.15, 0.8), 6, { size }), good = play(rock(0.3, 0.9), 6, { size }), big = play(rock(0.45, 1.2), 6, { size });
    assert.ok(small.pace > 0.15, `small ${small.pace}`); assert.ok(good.pace > small.pace + 0.15, `good ${good.pace}`);
    assert.ok(good.pace > 0.45); assert.ok(big.pace > 0.8, `big ${big.pace}`);
    assert.ok(good.sk.strides >= 8 && good.sk.strides <= 12, `strides ${good.sk.strides}`);
  });
}
test('leaning with the feet still, and bobbing on bent knees, both count', () => {
  assert.ok(play((t) => ({ lean: Math.sin(t * 5.5) * 0.4 }), 6).pace > 0.25);
  assert.ok(play((t) => ({ bob: 0.25 + Math.sin(t * 7) * 0.25 }), 6).pace > 0.3);
});
test('rocking on the spot hardly steers; standing to the side does', () => {
  assert.ok(Math.max(...play(rock(0.35, 1), 8).steers.map(Math.abs)) < 0.2);
  const right = play((t) => ({ x: t < 1 ? 0 : 1.2 + Math.sin(t * 6) * 0.3 }), 5);
  assert.ok(right.sk.steer > 0.45, `steer ${right.sk.steer}`);
});
test('skating arms never shoot', () => {
  for (const [amp, hz, swing] of [[0.3, 0.8, 0.6], [0.35, 1, 1], [0.4, 1.2, 1.2], [0.45, 1.4, 1.3], [0.4, 1.6, 1.2]]) {
    const r = play(skateArms(amp, hz, swing), 12);
    assert.equal(r.shots.length, 0, `amp ${amp} hz ${hz} swing ${swing}: ${r.shots.length} shots`);
  }
});
const SWINGS = {
  'slap shot across': [[0.9, -0.6], [-0.9, 0.9]], 'golf-style up': [[0.8, 1.2], [-0.8, -0.8]], 'overhead throw': [[0.4, -1.4], [0.4, 0.9]],
  'big sideways sweep': [[1.5, 0.2], [-0.7, 0.3]], 'straight up': [[0.5, 1.3], [0.6, -1.3]],
};
for (const [name, [from, to]] of Object.entries(SWINGS)) {
  test(`${name} shoots once, standing or skating`, () => {
    for (const base of [() => ({}), skateArms(0.3, 0.9, 0.7)]) {
      for (const secs of [0.18, 0.25, 0.32]) {
        const r = play(withSwing(base, 5, secs, from, to), 7);
        // The puck is away for a second after a shot, so anything just after it does nothing.
        const hits = r.shots.filter((s, i) => s.t > 4.6 && s.t < 6.2 && !(i && s.t - r.shots[i - 1].t < 1));
        assert.ok(hits.length >= 1, `missed at ${secs}s`); assert.ok(hits.length <= 1, `${hits.length} shots at ${secs}s`);
      }
    }
  });
}
test('a harder swing is a harder shot', () => {
  const [from, to] = SWINGS['slap shot across'], f = (s) => { const r = play(withSwing(() => ({}), 3, s, from, to), 5).shots; return Math.max(...r.map((x) => x.force)); };
  assert.ok(f(0.2) > f(0.42) + 0.2);
});
test('in front of the goal a medium, slower swing is enough', () => {
  const r = play(withSwing(() => ({}), 3, 0.35, [0.9, 0.4], [-0.3, 0.9]), 5, { near: true });
  assert.ok(r.shots.length >= 1);
});
test('small arm movements never shoot, even in front of the goal', () => {
  for (const base of [() => ({}), skateArms(0.3, 0.9, 0.7)]) for (const near of [false, true]) for (const secs of [0.15, 0.25, 0.4]) for (const len of [0.6, 0.8, 1]) {
    const r = play(withSwing(base, 3, secs, [0.7, 0.2 - len * 0.2], [0.7 - len * 0.8, 0.2 + len * 0.4]), 5, { near });
    assert.equal(r.shots.length, 0, `near ${near} length ${len} in ${secs}s`);
  }
});
test('a hand that jumps across in one frame is not a shot', () => {
  const r = play((t) => ({ right: t > 3 && t < 3.6 ? [-1.4, 0] : [0.5, 1.2] }), 6);
  assert.equal(r.shots.length, 0);
});

// ---- the rink ----
test('everyone gets to the goal, skating or not', () => {
  for (const [pace, max] of [[0, 32], [0.5, 12], [1, 8]]) {
    const f = newSkater(); let t = 0;
    while (f.z > STOP_Z + 1 && t < 60) { skate(f, pace, 0, 1 / 60); t += 1 / 60; }
    assert.ok(t < max, `pace ${pace} took ${t}`);
  }
});
test('the third shot always goes in, and close shots go in often but not always', () => {
  for (const kind of GOALIES) {
    let first = 0; const n = 300;
    for (let i = 0; i < n; i++) for (const tries of [0, 2]) {
      const k = newKeeper(kind, i * 0.37), p = shoot({ x: 0, z: STOP_Z }, k, (i % 10) / 10, tries); let r = null;
      while (!r) { keep(k, p, 1 / 60); r = flyPuck(p, k, 1 / 60); }
      if (tries) assert.equal(r, 'goal'); else first += r === 'goal';
    }
    console.log(`  ${kind.id}: ${Math.round(first / n * 100)}% first time`);
    assert.ok(first / n > 0.25, `${kind.id} ${first / n}`);
  }
});
test('two players get equal turns', () => assert.equal(lineup(2).length % 2, 0));
test('everything on the ice can be reached', () => {
  for (let i = 0; i < 50; i++) for (const o of layRink()) { assert.ok(Math.abs(o.x) < HALF_W - 6); assert.ok(o.z > STOP_Z); assert.ok(touches({ x: o.x, z: o.z }, o)); }
});
