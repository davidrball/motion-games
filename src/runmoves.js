// The moves for the games where you run into the screen: jumping, ducking, leaning to a
// side, and reaching up with one arm and then the other.
//
//   Strider   .lane -1..1, .duck, .up, .size, takeJump()
//   Reacher   take() -> { left, right }: arms that have just gone up
//
// Feed both of them every frame's pose. Pure logic with no browser APIs, so it can be
// tested in Node.

import { readBody } from './skating.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LS = 11, RS = 12, ARMS = { left: [15, 13], right: [16, 14] };   // BlazePose landmark numbers

// ---- the whole body -------------------------------------------------------------------
const JUMP = 0.17, JUMP_NO_HIPS = 0.3, DUCK = 0.38, SIDE = 0.7;   // body sizes

/** Jumping, ducking, and leaning or stepping to the side. */
export class Strider {
  constructor() { this.home = null; this.reset(); }
  reset() { this.stand = null; this.hipStand = null; this.size = null; this.last = null; this.up = false; this.duck = false; this.downFor = 0; this.lane = 0; this.jumped = false; }

  /** `learning` (while waiting to start) finds the middle of the room and the player's height quickly. */
  feed(pose, t, aspect = 16 / 9, learning = false) {
    if (t === this.last) return;
    const dt = this.last === null ? 0 : Math.min(0.5, (t - this.last) / 1000); this.last = t;
    const b = readBody(pose, aspect), p = pose.raw || pose.points, seen = Math.min(p[23].visibility, p[24].visibility) > 0.4;
    this.size = this.size ? this.size + (b.size - this.size) * 0.05 : b.size;
    const { x, y } = b, hip = seen ? (p[23].y + p[24].y) / 2 : null, z = this.size;   // kept as they are, and only the differences measured in body sizes
    this.home ??= x; this.stand ??= y; if (hip !== null) this.hipStand ??= hip;
    // Going up has to be the whole body: arms thrown up lift the shoulders, but not the hips.
    const up = hip !== null ? Math.min(this.hipStand - hip, this.stand - y + 0.05 * z) > JUMP * z : this.stand - y > JUMP_NO_HIPS * z;
    this.upFor = up ? (this.upFor || 0) + 1 : 0;   // more than one jumpy frame
    if (this.upFor === 2) this.jumped = true;
    this.up = up; this.duck = y - this.stand > DUCK * z; this.downFor = this.duck ? this.downFor + dt : 0;
    // Learn how tall they stand, but not from a jump or a duck (unless it goes on and on: then they've moved).
    const rate = up || this.duck ? (this.downFor > 3 ? 0.5 : 0) : learning ? 3 : 0.8, k = 1 - Math.exp(-dt * rate);
    this.stand += (y - this.stand) * k; if (hip !== null) this.hipStand += (hip - this.hipStand) * k;
    this.home += (x - this.home) * (1 - Math.exp(-dt * (learning ? 1.5 : 0.04)));
    this.lane = clamp((x - this.home) / z / SIDE, -1, 1);
  }
  /** Did they jump since the last time this was asked? */
  takeJump() { const j = this.jumped; this.jumped = false; return j; }
}

// ---- one arm at a time ----------------------------------------------------------------
const HIGH = 0.45;      // a hand this far above the shoulders (in body sizes) is reaching up: about chin height
const TRAVEL = 0.4;     // and it has to have come up at least this far, so a hand held high isn't reaching again
const HOLD_MS = 45;     // for longer than one jumpy frame

/** Each arm reaching up, told apart. Works when a hand goes out of the top of the picture too. */
export class Reacher {
  constructor() { this.reset(); }
  reset() { this.arms = { left: { low: null, top: 0, up: false, since: null }, right: { low: null, top: 0, up: false, since: null } }; this.fresh = { left: false, right: false }; this.last = null; }

  feed(pose, size, t) {
    if (t === this.last) return;
    this.last = t;
    const p = pose.raw || pose.points, sy = (p[LS].y + p[RS].y) / 2;
    for (const side of ['left', 'right']) {
      const a = this.arms[side], [wi, ei] = ARMS[side], w = p[wi], e = p[ei];
      // Hand not seen: an elbow above the shoulder means it's up there, out of the picture.
      const h = w.visibility >= 0.4 ? (sy - w.y) / size : e.visibility >= 0.3 && (sy - e.y) / size > 0.25 ? 1 : null;
      if (h === null) { a.since = null; continue; }
      a.low ??= h; a.height = h;
      if (a.up) {
        a.top = Math.max(a.top, h);
        if (h < a.top - TRAVEL) { a.up = false; a.low = h; a.since = null; }
      } else {
        a.low = Math.min(a.low, h);
        if (h > HIGH && h - a.low > TRAVEL) { a.since ??= t; if (t - a.since >= HOLD_MS) { a.up = true; a.top = h; this.fresh[side] = true; } } else a.since = null;
      }
    }
  }
  /** Which arms have reached up since the last time this was asked: { left, right }. */
  take() { const f = this.fresh; this.fresh = { left: false, right: false }; return f; }
}
