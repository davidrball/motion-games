// The shape of the reef in Scuba, where everything lives, and how a diver moves.
// Pure numbers with no browser APIs, so it can be tested in Node.
//
// Units are roughly metres. x is east, y is up, z is south; a heading of 0 looks
// north (-z) and grows to the right.

import { forward, turnTo, headingTo } from './island.js';
export { forward, turnTo, headingTo };

export const SURFACE = 32;       // the top of the water
export const REEF_R = 118;       // the sea floor drops away into the blue past here
export const EDGE = 78;          // past this the current brings you round again
export const CLEAR = 2.3;        // divers glide at least this far over the sand

const bump = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

export const WRECK = { x: 34, z: -42, turn: 0.7 };
export const ROCKS = [{ x: -26, z: 24, r: 7, h: 13 }, { x: 58, z: 22, r: 8, h: 16 }, { x: -62, z: -14, r: 7, h: 12 }, { x: 4, z: -70, r: 8, h: 14 }];

/** Height of the sand. */
export function bedAt(x, z) {
  const out = Math.max(0, Math.hypot(x, z) - 92);
  return 4 + Math.sin(x * 0.06) * 1.3 + Math.cos(z * 0.07 + 1) * 1.3 + Math.sin((x + z) * 0.11) * 0.6 + bump(x, z, -48, -48, 20, 5) - out * out * 0.03;
}
/** The lowest a diver can be at a spot: over the sand, the rocks and the shipwreck. */
export function floorAt(x, z) {
  let y = bedAt(x, z);
  for (const r of ROCKS) { const d = Math.hypot(x - r.x, z - r.z); if (d < r.r * 1.5) y = Math.max(y, bedAt(r.x, r.z) + r.h * Math.cos((d / (r.r * 1.5)) * Math.PI / 2)); }
  const w = Math.hypot(x - WRECK.x, z - WRECK.z);
  if (w < 9) y = Math.max(y, bedAt(WRECK.x, WRECK.z) + 6.5 * Math.cos((w / 9) * Math.PI / 2));
  return y;
}

// Places worth swimming to. `y` is how far over the sand to aim for, `r` how close counts as there.
export const STOPS = [
  { kind: 'chest', x: 0, z: 8 }, { kind: 'chest', x: 42, z: -30 }, { kind: 'chest', x: -40, z: 38 }, { kind: 'chest', x: 52, z: 42 },
  { kind: 'chest', x: -68, z: -32 }, { kind: 'chest', x: -14, z: -62 }, { kind: 'chest', x: 8, z: 62 }, { kind: 'chest', x: 70, z: -8 },
  { kind: 'pug', x: -26, z: -16, y: 7, r: 9.5 }, { kind: 'octopus', x: 34, z: 14, y: 4.5, r: 7 }, { kind: 'whale', x: 12, z: -32, y: 11, r: 5.5 },
].map((s, i) => ({ id: i, y: 1.8, r: 4.4, ...s }));
export const JELLIES = [{ x: 18, z: 38 }, { x: -52, z: 8 }, { x: 60, z: -34 }, { x: -20, z: -42 }];
/** How far in front of its middle the whale's mouth is. */
export const WHALE_NOSE = 9;

/** The next place for diver `f`: near, more or less ahead, and turning treasure and creatures about. `open(stop)` says if it can be visited. */
export function nextStop(f, open) {
  let best = null, least = Infinity;
  for (const s of STOPS) {
    const d = Math.hypot(s.x - f.x, s.z - f.z);
    if (d < 14 || !open(s)) continue;
    const cost = d + Math.abs(turnTo(f.heading, headingTo(f, s))) * 14 + ((s.kind === 'chest') === (f.lastKind === 'chest') ? 30 : 0);
    if (cost < least) { least = cost; best = s; }
  }
  return best;
}

/** Spots for a trail of coins from `f` to (x, y, z), setting off the way he's facing. */
export function trailTo(f, to, gap = 5.5) {
  const d = Math.hypot(to.x - f.x, to.z - f.z), v = forward(f.heading), k = Math.min(d * 0.45, 16);
  const cx = f.x + v.x * k, cz = f.z + v.z * k, n = Math.max(1, Math.floor(d / gap)), out = [];
  for (let i = 1; i < n; i++) {
    const t = i / n, u = 1 - t, x = u * u * f.x + 2 * u * t * cx + t * t * to.x, z = u * u * f.z + 2 * u * t * cz + t * t * to.z;
    if (Math.hypot(x - f.x, z - f.z) < 6 || Math.hypot(x - to.x, z - to.z) < 5) continue;
    out.push({ x, z, y: Math.min(SURFACE - 3, Math.max(floorAt(x, z) + 3, f.y + (to.y - f.y) * t + Math.sin(t * Math.PI) * 2)) });
  }
  return out;
}

const GLIDE = 2.6, SWIM = 7;   // drifting along, and what a full set of strokes adds
const TURN = 1.25, CLIMB = 5.5;
const HELP = 0.75;               // how firmly he heads for the next thing by himself

/**
 * Swim one step. `f` has { x, y, z, heading, bank, vy, speed }; `pace` is 0..1, `steer`
 * and `rise` are -1..1. `aim` is the next coin or creature: he drifts towards it by
 * himself, unless the player is steering somewhere else.
 */
export function diveStep(f, { pace, steer, rise }, dt, aim = null) {
  f.bank += (steer - f.bank) * Math.min(1, dt * 6);
  f.speed += (GLIDE + SWIM * pace - f.speed) * Math.min(1, dt * 2.5);
  let turn = f.bank * TURN;
  if (aim && Math.abs(steer) < 0.25) {
    const off = turnTo(f.heading, headingTo(f, aim));
    turn += Math.max(-HELP, Math.min(HELP, off * 1.4));
  }
  const out = Math.hypot(f.x, f.z) - EDGE;
  if (out > 0) {
    const home = turnTo(f.heading, headingTo(f, { x: 0, z: 0 })), pull = Math.min(1, out / 12);
    turn = turn * (1 - pull) + Math.max(-1, Math.min(1, home * 2)) * (0.4 + pull);
  }
  f.heading += turn * dt;

  let vy = rise * CLIMB;
  if (aim) {
    const d = Math.hypot(aim.x - f.x, aim.z - f.z), help = Math.max(-4, Math.min(4, ((aim.y - f.y) * f.speed) / Math.max(4, d)));
    if (Math.abs(rise) < 0.1) vy = help; else if (help * rise > 0) vy += help;
  }
  const v = forward(f.heading), floor = Math.max(floorAt(f.x, f.z), floorAt(f.x + v.x * 5, f.z + v.z * 5)) + CLEAR;
  if (f.y < floor + 1.5) vy = Math.max(vy, (floor - f.y) * 3);
  const top = SURFACE - 0.7;
  if (f.y > top - 3) vy = Math.min(vy, (top - f.y) * 1.8);
  f.vy += (vy - f.vy) * Math.min(1, dt * 3.5);
  // Shoves (a burp, a bounce) fade away by themselves.
  const fade = Math.exp(-dt * 1.3);
  f.px = (f.px || 0) * fade; f.py = (f.py || 0) * fade; f.pz = (f.pz || 0) * fade;
  f.x += (v.x * f.speed + f.px) * dt; f.z += (v.z * f.speed + f.pz) * dt;
  f.y = Math.max(floorAt(f.x, f.z) + 1.4, Math.min(top, f.y + (f.vy + f.py) * dt));
}

/** The raccoon's submarine: it weaves about just ahead of `f`, then gets too leaky to run away. */
export const LEAKY = 8;
export function subStep(r, f, dt) {
  r.t += dt;
  let want = Math.sin(r.t * 0.9 + r.phase) * 0.45;
  const v0 = forward(r.heading);
  if (Math.hypot(r.x + v0.x * 14, r.z + v0.z * 14) > EDGE - 8) want = Math.sign(turnTo(r.heading, headingTo(r, { x: 0, z: 0 })) || 1) * 0.95;
  r.bank += (want - r.bank) * Math.min(1, dt * 3);
  r.heading += r.bank * dt;
  const gap = Math.hypot(r.x - f.x, r.z - f.z), v = forward(r.heading);
  // Never far ahead, and once it's leaky slower than even a gentle paddle.
  const speed = r.t > LEAKY ? 1.6 : gap < 11 ? f.speed + 4 : gap > 20 ? 1.5 : f.speed;
  r.speed += (speed - r.speed) * Math.min(1, dt * 2.5);
  r.x += v.x * r.speed * dt; r.z += v.z * r.speed * dt;
  const y = Math.max(floorAt(r.x, r.z) + 4, floorAt(r.x + v.x * 8, r.z + v.z * 8) + 4, r.base + Math.sin(r.t * 0.8) * 1.5);
  r.y += Math.max(-4, Math.min(5, (y - r.y) * 2)) * dt;
}
