// Turns a body into a swimmer, for Scuba.
//
//   - moving the arms swims: any stroke counts (breaststroke, front crawl, doggy
//     paddle), and more and bigger strokes go faster
//   - leaning, or standing to one side, steers
//   - both arms held up high swims up; both arms down low sinks
//
// Strokes go up and down too, so height is read from where the hands are on average
// over about half a second: a stroke cancels itself out, arms held up don't.
//
// Everything is measured in body sizes, so it's the same for small and big players,
// near or far. Pure logic with no browser APIs, so it can be tested in Node.

import { readBody } from './skating.js';

const LS = 11, RS = 12, LH = 23, RH = 24;   // BlazePose landmark numbers
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** 0 inside the dead zone, growing to -1 or 1 at `full`. */
const past = (v, dead, full) => Math.sign(v) * clamp((Math.abs(v) - dead) / (full - dead), 0, 1);

const SLACK = 0.1;                       // hand wobbles smaller than this are only the camera guessing
const FULL_PACE = 4.2;                   // body sizes per second, both hands together, for top speed
const PACE_UP = 0.35, PACE_DOWN = 0.9;   // seconds to speed up and to coast down between strokes
const STROKE = 2.4;                      // this much arm movement is one stroke
const LEAN = [0.07, 0.36];               // radians: straight enough, and leaning all the way
const STEP = [0.35, 1.6];                // body sizes to one side: the same
const UP = [0.3, 0.85], DOWN = [0.85, 1.15];   // average hand height from the shoulders, up and down
const HEIGHT_S = 0.5;

/** How far the shoulders lean over the hips, in radians; + is the player's right. 0 if the hips can't be seen. */
export function readLean(pose, aspect = 16 / 9) {
  const p = pose.points;
  if (Math.min(p[LH].visibility, p[RH].visibility) < 0.4) return 0;
  const dx = ((p[LS].x + p[RS].x - p[LH].x - p[RH].x) / 2) * aspect, dy = (p[LH].y + p[RH].y - p[LS].y - p[RS].y) / 2;
  return dy > 0.02 ? Math.atan2(dx, dy) : 0;
}

/** Follows a hand but ignores small wobbles. Returns how far it moved. */
class HandPath {
  constructor() { this.at = null; }
  add(p) {
    if (!p) { this.at = null; return null; }
    if (!this.at) { this.at = { ...p }; return 0; }
    const dx = p.x - this.at.x, dy = p.y - this.at.y, d = Math.hypot(dx, dy);
    if (d <= SLACK) return 0;
    const k = (d - SLACK) / d;
    this.at.x += dx * k; this.at.y += dy * k;
    return d - SLACK;
  }
}

export class Swimmer {
  constructor() { this.home = null; this.size = null; this.reset(); }

  /** Start again from floating still (but remember where the middle is). */
  reset() {
    this.flow = 0; this.steer = 0; this.rise = 0;
    this.strokes = 0; this.path = 0; this.height = null; this.lean = 0;
    this.still = 0;          // seconds since the arms last did any swimming
    this.hands = null;       // [left, right] from the shoulders, in body sizes, for drawing the fox's arms
    this.left = new HandPath(); this.right = new HandPath(); this.last = null;
  }

  /** 0 floating .. 1 swimming flat out. */
  get pace() { return Math.min(1, this.flow); }

  /** Feed every camera frame. `t` in ms. `learning` (while waiting to start) finds the middle of the room quickly. */
  feed(pose, t, aspect = 16 / 9, learning = false) {
    const dt = this.last === null ? 0 : (t - this.last) / 1000;
    if (this.last !== null && dt <= 0) return;
    this.last = t;
    const body = readBody(pose, aspect);
    if (dt > 0.5) { this.left = new HandPath(); this.right = new HandPath(); this.height = null; }   // lost for a while: don't count the jump
    this.size = this.size ? this.size + (body.size - this.size) * 0.06 : body.size;
    const of = (h) => (h ? { x: h.x / this.size, y: h.y / this.size } : null);
    let l = of(body.left), r = of(body.right);
    const a = this.left.add(l), b = this.right.add(r);
    const x = body.x / this.size; this.home ??= x;
    if (l || r) {   // one hand hidden: assume it mirrors the other
      l ||= { x: -r.x, y: r.y }; r ||= { x: -l.x, y: l.y };
      this.hands = [l, r];
      const y = -(l.y + r.y) / 2;
      this.height = this.height === null ? y : this.height + (y - this.height) * (1 - Math.exp(-dt / HEIGHT_S));
    }
    if (!dt || dt > 0.5) return;
    // One frame can't be worth more than a very quick arm: the rest is a tracking glitch.
    const cap = 9 * dt, moved = Math.min(cap, a ?? b ?? 0) + Math.min(cap, b ?? a ?? 0);
    const want = Math.min(1.4, moved / dt / FULL_PACE);
    this.flow += (want - this.flow) * (1 - Math.exp(-dt / (want > this.flow ? PACE_UP : PACE_DOWN)));
    this.still = this.flow > 0.12 ? 0 : this.still + dt;
    this.path += moved;
    if (this.path > STROKE) { this.path = 0; this.strokes++; }

    this.lean += (readLean(pose, aspect) - this.lean) * (1 - Math.exp(-dt / 0.15));
    this.home += (x - this.home) * (1 - Math.exp(-dt * (learning ? 1.5 : 0.03)));
    this.steer = clamp(past(this.lean, ...LEAN) + past(x - this.home, ...STEP), -1, 1);
    const h = this.height ?? -0.5;
    this.rise = h > 0 ? past(h, ...UP) : past(h, ...DOWN);
  }

  /** Nobody there: drift. */
  idle(dt) { this.flow *= Math.exp(-dt / PACE_DOWN); this.steer *= Math.exp(-dt * 4); this.rise *= Math.exp(-dt * 4); }
}
