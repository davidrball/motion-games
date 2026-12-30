// The Jungle obstacle course: how the fox gets round it. (Reading the player's moves is
// in runmoves.js.) One lap goes
//
//   run along a forest path -> swing over a gorge, grabbing vines with one arm and then the other -> leap off a cliff into
//   the river -> swim -> an elephant squirts him back up to the top, and round again
//
// Places are given as `s` (how far along he is, counting up for ever), `x` (left or right
// of the middle) and `y` (up from the river). The course bends as it goes; `place` turns
// s and x into where that is in the world. Every lap is the same shape.
//
// Nothing here can be failed: bumping into things only slows him down for a moment, and
// every stretch carries him along by itself in the end. Pure logic with no browser APIs,
// so it can be tested in Node.

import { newSwinger, swingStep, meetAt, arc, arcAt, bananasFor, vineU, vineKind, TALL } from './vines.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- the shape of the course ------------------------------------------------------------
export const GROUND = 20;              // how high the path is above the big river
export const GORGE = 16;               // the little river under the vines
export const VINES = 9, VINE0 = 82;    // the first vine
export const LEAP = 74;                // where the path stops at the gorge
export const BANKED = VINE0 + vineU(VINES);   // where he lands after the last vine
export const FAR_BANK = BANKED - 3.5;  // where the ground starts again
export const EDGE = BANKED + 26;       // the cliff
export const TRUNK = EDGE + 88;        // the elephant
export const LAP = TRUNK + 15;         // the foot of the next cliff
export const LANE = 2.9;               // how far a full lean goes
const LAND = 9;                        // how far into the next lap the elephant squirts him

const STEP = 0.5, BEND = 0.3;
const bend = (s) => Math.sin((s / LAP) * Math.PI * 2) * BEND + Math.sin((s / LAP) * Math.PI * 6) * 0.1;
/** Which way the course is heading at `s`, in radians. */
export const headingAt = bend;
const TABLE = [{ x: 0, z: 0 }];
for (let s = 0; s < LAP; s += STEP) { const d = Math.min(STEP, LAP - s), a = bend(s + d / 2), p = TABLE.at(-1); TABLE.push({ x: p.x + Math.sin(a) * d, z: p.z - Math.cos(a) * d }); }
/** From the start of one lap to the start of the next. */
export const LAP_STEP = TABLE.at(-1);
/** Where `s` along and `x` to the right is, seen from above. */
export function place(s, x = 0) {
  const lap = Math.floor(s / LAP), l = s - lap * LAP, i = Math.min(TABLE.length - 2, Math.floor(l / STEP)), k = Math.min(1, (l - i * STEP) / Math.min(STEP, LAP - i * STEP)), a = TABLE[i], b = TABLE[i + 1], h = bend(l);
  return { x: lap * LAP_STEP.x + a.x + (b.x - a.x) * k + Math.cos(h) * x, z: lap * LAP_STEP.z + a.z + (b.z - a.z) * k + Math.sin(h) * x };
}
export const lapOf = (s) => Math.floor(s / LAP);
export const onLap = (s) => s - lapOf(s) * LAP;
/** How high the land or water is. */
export function groundAt(s) { const l = onLap(s); return l < LEAP || (l >= FAR_BANK && l < EDGE) ? GROUND : l < FAR_BANK ? GORGE : 0; }

// ---- things in the way, and bananas --------------------------------------------------------
const pickFrom = (a, rnd) => a[Math.floor(rnd() * a.length)];
/** Everything on lap `n`: { obstacles, bananas }, each in order. */
export function layLap(n, rnd = Math.random) {
  const at = n * LAP, obstacles = [], bananas = [], hang = (s, x, y) => bananas.push({ s: at + s, x, y, got: [] });
  const put = (kind, s, more) => { const o = { kind, s: at + s, x: 0, ...more, met: [] }; obstacles.push(o); return o; };
  // The path: one of each to jump, duck and dodge, in any order, and bananas showing where to be.
  const kinds = ['log', 'branch', 'mushrooms'].sort(() => rnd() - 0.5);
  kinds.splice(1 + Math.floor(rnd() * 2), 0, pickFrom(['log', 'mushrooms'], rnd));
  // Laps are a bit closer together as they go on. The first leaves time to find out how it works.
  kinds.slice(n ? 0 : 1).forEach((kind, i, all) => {
    const s = n ? 22 + i * 14.5 : 29 + i * 19, lane = pickFrom([-1, 0, 1], rnd);
    if (kind === 'mushrooms') { put(kind, s, { free: lane }); for (let k = -1; k < 3; k++) hang(s - 1 + k * 1.9, lane * LANE, GROUND + 1.6); }
    else { put(kind, s); if (kind === 'log') for (const k of [-1, 0, 1]) hang(s + k * 1.7, 0, GROUND + 3.9 - Math.abs(k) * 0.7); }
    if (i < all.length - 1 && kind !== 'mushrooms') { const side = pickFrom([-1, 1], rnd); for (let k = 0; k < 3; k++) hang(s + 6 + k * 1.8, side * LANE, GROUND + 1.6); }
  });
  for (const p of bananasFor(VINES - 1)) hang(VINE0 + p.u, p.x, GORGE + p.y);
  for (let k = 1; k < 8; k++) { const p = fallAt({ ...dive({ s: EDGE }), t: k * 0.31 }); hang(p.s, Math.sin(k * 0.9 + n) * 1.5, p.y + 1.6); }
  // The river: crocodiles on two sides, or a big rubber ring to swim through.
  [30, 45, 60, 74].forEach((d, i) => {
    const lane = pickFrom([-1, 0, 1], rnd), s = EDGE + d;
    if (i % 2 === (n % 2)) put('ring', s, { x: lane * LANE }); else put('crocs', s, { free: lane });
    for (let k = 1; k < 4; k++) hang(s - 1 + k * 2.4, lane * LANE, 1.3);
  });
  return { obstacles, bananas };
}

// ---- the fox ----------------------------------------------------------------------------------
const RUN = 9.5, HOP = 8.8, HOP_G = 20;
const DRIFT = 4.2, SWIM = 7.5, FLOAT = -1.3;   // FLOAT: his feet, when he's swimming
const WAIT = 3;                                // how long he dithers at the cliff before somebody helps
const HOP_EARLY = 0.95;                        // jumping this long before a log still clears it

const dive = (f) => ({ kind: 'dive', T: 2.8, t: 0, y: GROUND, vx: 7.5, vy: 7.5, g: 11, from: f.s });
const fallAt = (fl) => ({ s: fl.from + fl.vx * fl.t, y: fl.y + fl.vy * fl.t - (fl.g * fl.t * fl.t) / 2 });

export function newFox() {
  return { s: 10, x: 0, y: GROUND, mode: 'run', speed: 0, hop: 0, vy: 0, duck: 0, slow: 0, wait: 0, t: 0, sinceJump: 9, swing: null, fl: null, dived: false };
}
const NO_ARMS = { left: false, right: false };
const go = (f, mode) => { f.mode = mode; f.t = 0; f.sinceJump = 9; };

/**
 * One step. What the player is doing: `lane` -1..1, `jump` (just now), `reach`
 * { left, right } for arms that have just gone up, `duck`, and `swim` 0..1. Returns a list of what just happened.
 */
export function courseStep(f, { lane = 0, jump = false, reach = NO_ARMS, duck = false, swim = 0 } = {}, dt) {
  const out = [], lap = lapOf(f.s) * LAP, l = f.s - lap;
  f.t += dt; f.sinceJump = jump || reach.left || reach.right ? 0 : f.sinceJump + dt; f.slow = Math.max(0, f.slow - dt);
  const side = (reach, quick) => { f.x += (lane * reach - f.x) * (1 - Math.exp(-dt * quick)); };
  f.duck += ((duck && f.mode === 'run' && !f.hop ? 1 : 0) - f.duck) * Math.min(1, dt * 14);

  if (f.mode === 'run') {
    f.speed += (RUN * (f.slow ? 0.4 : 1) - f.speed) * Math.min(1, dt * 5);
    side(LANE, 8);
    if (jump && !f.hop) { f.vy = HOP; f.hop = 0.001; out.push('hop'); }
    if (f.hop) { f.vy -= HOP_G * (f.float ? 0.62 : 1) * dt; f.hop = Math.max(0, f.hop + f.vy * dt); if (!f.hop) { f.vy = 0; f.float = false; } }
    f.y = GROUND + f.hop;
    f.s += f.speed * dt;
    if (l < LEAP && f.s - lap >= LEAP) {   // off the end, towards the first vine
      const a = { u: LEAP - VINE0, x: f.x, y: f.y - GORGE + TALL }; f.fl = arc('leap', a, meetAt(0, VINES - 1), 0.7, 0);
      f.s = lap + LEAP; f.hop = 0; go(f, 'leap'); out.push('leap');
    } else if (l > LEAP && f.s - lap >= EDGE) { const eager = f.sinceJump < 0.8; f.s = lap + EDGE; f.hop = 0; f.y = GROUND; go(f, 'edge'); f.wait = 0; if (eager) f.sinceJump = 0; else out.push('edge'); }
  }
  if (f.mode === 'edge') {
    f.wait += dt; f.speed = 0; side(LANE * 0.5, 5);
    const pushed = f.wait > WAIT;
    if (f.sinceJump < 0.1 || pushed) { f.fl = dive(f); f.dived = false; go(f, 'dive'); out.push(pushed ? 'kick' : 'jump'); }
  } else if (f.mode === 'leap') {
    f.fl.t += dt; const end = f.fl.t >= f.fl.T;
    if (end) { f.swing = newSwinger(VINES - 1); f.mode = 'vine'; f.t = 0; out.push('grab'); }
    sit(f, lap, end ? f.swing : arcAt(f.fl));
  } else if (f.mode === 'vine') {
    const what = swingStep(f.swing, reach, dt);
    sit(f, lap, f.swing);
    if (what) out.push(what);
    if (what === 'land') { f.y = GROUND; f.speed = 6; f.swing = null; go(f, 'run'); }
  } else if (f.mode === 'dive') {
    f.fl.t += dt; side(LANE, 4);
    if ((reach.left || reach.right) && !f.dived) { f.dived = true; out.push('pose'); }
    Object.assign(f, fallAt(f.fl)); f.vy = f.fl.vy - f.fl.g * f.fl.t;
    if (f.y <= 0) { f.y = 0; f.speed = 5; go(f, 'swim'); out.push('splash'); }
  } else if (f.mode === 'swim') {
    side(LANE, 4);
    f.speed += ((DRIFT + SWIM * clamp(swim, 0, 1)) * (f.slow ? 0.35 : 1) - f.speed) * Math.min(1, dt * 2.6);
    f.s += f.speed * dt;
    f.y = FLOAT * Math.min(1, f.t * 5) - Math.sin(Math.min(1, f.t / 1.1) * Math.PI) * 2.6;   // right under, then up again
    if (l >= TRUNK - 1) {
      const T = 2.7, g = 14, span = LAP + LAND - l;
      f.fl = { T, t: 0, from: f.s, y: f.y, vx: span / T, vy: (GROUND - f.y) / T + (g * T) / 2, g }; go(f, 'blast'); out.push('blast');
    }
  } else if (f.mode === 'blast') {
    f.fl.t += dt; side(LANE * 0.5, 3); Object.assign(f, fallAt(f.fl));
    if (f.fl.t >= f.fl.T) { f.y = GROUND; f.vy = 0; f.speed = 6; go(f, 'run'); out.push('home'); }
  }
  return out;
}
/** Put him where the swinging says: that's in its own measurements, and by his paws. */
function sit(f, lap, at) { f.s = lap + VINE0 + at.u; f.x = at.x * 0.5; f.y = GORGE + at.y - TALL; }

/** Is there a log coming that he has jumped for a bit early? Then he hangs in the air until he's over it. */
export function helpHop(f, obstacles) {
  if (f.mode === 'run' && f.hop) f.float = obstacles.some((o) => o.kind === 'log' && o.s > f.s - 0.8 && o.s - f.s < RUN * HOP_EARLY);
}

/** Which obstacles fox `i` has just reached: a list of { o, ok }. */
export function meet(f, i, obstacles, state = {}) {
  const out = [];
  for (const o of obstacles) {
    if (o.met[i] || f.s < o.s - (o.kind === 'branch' ? 0.6 : 0.2)) continue;
    o.met[i] = true;
    if (f.s > o.s + 6) continue;
    const ok = o.kind === 'log' ? f.hop > 0.35 : o.kind === 'branch' ? f.duck > 0.35 || !!state.duck
      : o.kind === 'ring' ? Math.abs(f.x - o.x) < 1.7 : Math.abs(f.x - o.free * LANE) < LANE * 0.62;
    if (!ok && o.kind !== 'ring') f.slow = o.kind === 'crocs' ? 1.1 : 0.7;
    out.push({ o, ok });
  }
  return out;
}
/** The next thing in the way, if it's near enough to be told about. */
export const nextUp = (f, i, obstacles, seconds = 1.5) => obstacles.find((o) => !o.met[i] && o.s > f.s && o.s - f.s < Math.max(5, f.speed) * seconds);

/** What vine `i` of lap `n` really is. */
export const vineIs = (n, i) => vineKind(n * VINES + i);
