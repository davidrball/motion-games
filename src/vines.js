// The rules of the Jungle game: reading the player's body, and how the fox swings,
// flies and bounces from vine to vine. No drawing in here.
//
//   - rocking (or stepping) from side to side builds the swing up
//   - throwing BOTH arms up over the head lets go. One arm, or arms waving lower down,
//     never does, so nobody lets go by accident
//   - hands thumping at the chest is a gorilla
//
// Letting go at a bad moment is fine: he holds on until the swing next goes forward.
// Letting go without much of a swing is fine too: he drops on to something bouncy,
// which throws him up to the next vine. Nobody ever falls back or loses.
//
// The world is measured in units (the fox is 3.2 tall); x goes right, y goes up from
// the river. Body measurements are in body sizes, so big and small players, near and
// far, are the same. Pure logic with no browser APIs, so it can be tested in Node.

import { readBody, Skater } from './skating.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LS = 11, RS = 12, LE = 13, RE = 14, LW = 15, RW = 16;   // BlazePose landmark numbers

// ---- the player ---------------------------------------------------------------------
const UP = 0.8, UP_OTHER = 0.5;   // one hand above the forehead, and the other at least up by the chin
const DOWN = 0.45;                // both hands back below this before it can happen again
const UP_MS = 60, DOWN_MS = 100;

/** Both arms thrown up over the head. Works when the hands go out of the top of the picture too. */
export class ArmsUp {
  constructor() { this.reset(); }
  /** `armed` false means the arms have to come down first. */
  reset(armed = false) { this.armed = armed; this.up = false; this.since = null; this.downSince = null; this.height = 0; }

  /** Returns true once each time the arms go up. */
  feed(pose, size, t) {
    const p = pose.raw || pose.points, sy = (p[LS].y + p[RS].y) / 2;
    const high = (wrist, elbow) => {
      const w = p[wrist], e = p[elbow];
      if (w.visibility >= 0.4) return (sy - w.y) / size;
      // Hand not seen: an elbow above the shoulder means it's up there, out of the picture.
      return e.visibility >= 0.3 && (sy - e.y) / size > 0.3 ? 1 : null;
    };
    const l = high(LW, LE), r = high(RW, RE);
    if (l === null || r === null) { this.since = null; return false; }
    const hi = Math.max(l, r), lo = Math.min(l, r);
    this.height = lo;
    this.up = hi > UP && lo > UP_OTHER;
    if (hi < DOWN) { this.downSince ??= t; if (t - this.downSince >= DOWN_MS) this.armed = true; } else this.downSince = null;
    if (!this.up) { this.since = null; return false; }
    this.since ??= t;
    if (!this.armed || t - this.since < UP_MS) return false;
    this.armed = false;
    return true;
  }
}

/** Thumping the chest like a gorilla: hands in front of the chest, and moving. */
export class ChestBeat {
  constructor() { this.reset(); }
  reset() { this.pace = 0; this.last = null; this.at = {}; }

  feed(body, size, t) {
    const dt = this.last === null ? 0 : (t - this.last) / 1000; this.last = t;
    let moved = 0;
    for (const side of ['left', 'right']) {
      const h = body[side], p = h && { x: h.x / size, y: h.y / size };
      if (!p || Math.abs(p.x) > 0.8 || p.y < -0.25 || p.y > 0.95) { this.at[side] = null; continue; }
      const was = this.at[side] || (this.at[side] = p), d = Math.hypot(p.x - was.x, p.y - was.y);
      if (d > 0.09) { moved += d; this.at[side] = p; }   // smaller than that is only the camera guessing
    }
    if (!dt || dt > 0.5) return;
    this.pace += (Math.min(1, moved / dt / 2.2) - this.pace) * (1 - Math.exp(-dt / 0.35));
  }
  get beating() { return this.pace > 0.3; }
}

/** Everything the game needs to know about one player. */
export class Climber {
  constructor() { this.rock = new Skater(); this.arms = new ArmsUp(); this.chest = new ChestBeat(); this.reset(); }
  reset() { this.rock.reset(); this.arms.reset(); this.chest.reset(); this.threw = false; this.still = 0; this.seen = 0; }

  /** Feed every screen frame; does nothing until there's a new camera frame. */
  feed(pose, t, aspect = 16 / 9, learning = false) {
    if (t === this.seen) return;
    const dt = this.seen ? Math.min(0.5, (t - this.seen) / 1000) : 0;
    this.seen = t;
    const body = readBody(pose, aspect);
    this.rock.feed(body, t, learning);
    this.chest.feed(body, this.rock.size, t);
    if (this.arms.feed(pose, this.rock.size, t)) this.threw = true;
    this.still = this.rock.pace > 0.15 ? 0 : this.still + dt;
  }
  idle(dt) { this.rock.idle(dt); this.threw = false; }
  /** Did the arms go up since the last time this was asked? */
  takeThrow() { const t = this.threw; this.threw = false; return t; }
}

// ---- the jungle ----------------------------------------------------------------------
export const GAP = 12;               // from one vine to the next
export const TOP = 10.9, LONG = 5.6; // where vines are tied, and how far down he holds on
export const TALL = 3.25;            // from his paws, holding on, down to his feet
export const BOUNCY = { x: 6.3, y: 2.1 };   // the bouncy animal after each vine, and how high its top is
const SMALL = 0.22, BIG = 1.06;      // the gentlest and the widest swing, in radians
const MEET = 0.55;                   // how far the next vine leans over to meet him
const RATE = 2.4;                    // how quickly he swings
const G = 17;
/** This much swing (0..1) reaches the next vine, and this much flies right over it to the one after. */
export const ENOUGH = 0.42, SUPER = 0.86;

export const vineX = (i) => i * GAP;
export const vineEnd = (i, th, long = LONG) => ({ x: vineX(i) + Math.sin(th) * long, y: TOP - Math.cos(th) * long });
/** Some vines aren't vines. */
export const vineKind = (i) => (i > 0 && i % 6 === 3 ? 'snake' : i > 0 && i % 6 === 0 ? 'tail' : 'vine');
export const bouncyKind = (i) => ['hippo', 'elephant', 'toad'][((i % 3) + 3) % 3];

export function newSwinger() {
  return grab({ power: 0 }, 0, 0.3);
}

/** Take hold of vine `i`, at the back of its swing. */
function grab(f, i, wide = MEET) {
  Object.assign(f, { mode: 'vine', vine: i, wide, phase: -Math.PI / 2, wants: false, on: 0, flight: null });
  return place(f);
}
function place(f) {
  f.th = f.wide * Math.sin(f.phase);
  f.power = clamp((f.wide - SMALL) / (BIG - SMALL), 0, 1);
  return Object.assign(f, vineEnd(f.vine, f.th));
}

/** Is this a good moment to let go: going forward, or only just past the top of the swing? */
const forwardNow = (f) => (Math.cos(f.phase) > 0 ? f.th > -0.05 : f.th > f.wide * 0.6);

/** A throw from `a` to `b` taking `T` seconds. */
const arc = (kind, a, b, T, to) => ({ kind, to, T, t: 0, x: a.x, y: a.y, vx: (b.x - a.x) / T, vy: (b.y - a.y) / T + (G * T) / 2, b });
export const flightAt = (fl, t) => ({ x: fl.x + fl.vx * t, y: fl.y + fl.vy * t - (G * t * t) / 2 });

/** The flight he'd make letting go here with this much swing. */
export function flightFrom(vine, a, power) {
  if (power < ENOUGH) return arc('short', a, { x: vineX(vine) + BOUNCY.x, y: BOUNCY.y + TALL }, 0.95, vine);
  const far = power >= SUPER, to = vine + (far ? 2 : 1), b = vineEnd(to, -MEET);
  return arc(far ? 'super' : 'hop', a, b, far ? 1.75 : clamp((b.x - a.x) / 6.5, 0.85, 1.15), to);
}
/** The same from the top of a good swing, for showing the way and laying out bananas. */
export const nicePath = (vine, power) => flightFrom(vine, vineEnd(vine, SMALL + (BIG - SMALL) * Math.max(power, 0.5)), power);

/**
 * One step. `pace` 0..1 is how much the player is rocking and `sway` -1..1 which way
 * they lean right now; `letGo` is true when they've thrown their arms up. Returns what
 * just happened: 'go', 'bounce', 'grab' or null.
 */
export function swingStep(f, { pace = 0, sway = 0, letGo = false } = {}, dt) {
  if (f.mode === 'vine') {
    f.on += dt;
    // Been here a long time? The wind lends a hand, so nobody gets stuck.
    const help = clamp((f.on - 8) * 0.08, 0, 0.6), want = SMALL + (BIG - SMALL) * clamp(Math.max(pace, help), 0, 1);
    f.wide += (want - f.wide) * (1 - Math.exp(-dt / (want > f.wide ? 1.3 : 3)));
    if (letGo) f.wants = true;
    // He swings the way the player leans, as near as a vine can manage.
    f.phase += (RATE * (f.wants ? 1.8 : 1) + 1.5 * clamp(sway, -1, 1) * Math.min(1, pace * 2) * Math.cos(f.phase)) * dt;
    place(f);
    if (!f.wants || !forwardNow(f)) return null;
    f.flight = flightFrom(f.vine, f, f.power); f.mode = 'fly';
    return 'go';
  }
  const fl = f.flight;
  fl.t += dt;
  const end = fl.t >= fl.T;
  Object.assign(f, end ? fl.b : flightAt(fl, fl.t));
  if (!end) return null;
  if (fl.kind !== 'short') { grab(f, fl.to); return 'grab'; }
  f.flight = arc('bounce', f, vineEnd(f.vine + 1, -MEET), 1.35, f.vine + 1);
  return 'bounce';
}

/** Where the bananas go around vine `i`: along the way to the next one, and out where only a good swing reaches. */
export function bananasFor(i) {
  const fl = nicePath(i, 0.6), out = [0.2, 0.4, 0.6, 0.8].map((k) => { const p = flightAt(fl, fl.T * k); return { x: p.x, y: p.y - TALL * 0.45 }; });
  if (i > 0) { const p = vineEnd(i, 0.95, LONG + TALL * 0.55); out.push(p); }
  return out;
}
