// Spots a golf swing: hands low, up (the backswing), then quickly down again.
// And on the green, a putt: hands together and still, back a little, and through.
//
// It works from how far a hand is below the shoulders, in body sizes, so it
// doesn't matter whether the player stands side-on or facing the TV, or swings
// right- or left-handed. Each hand is followed on its own and either can make
// the shot, because side-on the far arm keeps disappearing behind the body.
//
// A fast downswing is only a few blurry camera frames, so power comes from the
// whole way down, not one moment, and a hand that vanishes on the way down and
// turns up again at the bottom still counts.
//
// Feed it unsmoothed points (pose.raw): smoothing rounds off a quick swing.
// Pure logic with no browser APIs, so it can be tested in Node.

import { FULL as SWING_FULL } from './swing.js';

const LOW_Y = 0.65;        // hands at least this far below the shoulders are "down" (hips are at about 1.25)
const LOW_MS = 150;        // ...for this long, before a backswing can start
const RISE = 0.55;         // how far up the hands must go to count as a backswing
const GAP_MS = 600;        // a hand can be out of sight this long mid-swing
const FRAME_MS = 60;       // a longer step than this means frames were lost
const MIN_SPEED = 2.6;     // slower than this is just lowering your arms
const ONE_HAND_SPEED = 6.5;  // one arm on its own could be pointing or waving, so it has to be quicker
const SURE = 0.65;         // below this visibility the camera is only guessing where a hand is
const STROKE = 0.42;       // for swings on one side of the body: how far back, and how far through
const SWEEP_SPEED = 3.6;   // ...and how quick, as these can be small
/** Downswing speeds in body sizes per second. ?swing=12 makes full power easier here too. */
export const GOLF_GENTLE = 4.5;
export const GOLF_FULL = Math.max(GOLF_GENTLE + 1, 13 * SWING_FULL / 16);

export const golfForce = (speed) => Math.max(0, Math.min(1, (speed - GOLF_GENTLE) / (GOLF_FULL - GOLF_GENTLE)));

/** Fastest stretch of the way down, over at least a couple of frames so one jumpy point can't fake it. */
function pathSpeed(path) {
  let best = 0;
  for (let i = 0; i < path.length; i++) {
    for (let j = i + 1; j < path.length; j++) {
      const ms = path[j].t - path[i].t;
      if (ms >= 55) best = Math.max(best, Math.hypot(path[j].x - path[i].x, path[j].y - path[i].y) / ms * 1000);
    }
  }
  return best;
}

class HandSwing {
  constructor() { this.reset(); }

  reset() { this.state = 'idle'; this.lowSince = null; this.last = null; }

  /** `p` is { x, y } from the shoulders in body sizes (y grows downwards), or null if unseen. Returns the speed of a finished swing. */
  feed(p, t) {
    if (!p) return 0;
    const gap = this.last ? t - this.last.t : 0;
    if (gap > GAP_MS) this.reset();
    const s = this.last = { x: p.x, y: p.y, t };
    if (this.state === 'idle') {
      if (s.y < LOW_Y) this.lowSince = null;
      else if (t - (this.lowSince ??= t) >= LOW_MS) { this.state = 'ready'; this.rest = s.y; }
    } else if (this.state === 'ready') {
      if (s.y < this.rest - RISE) { this.state = 'up'; this.topY = s.y; this.path = [s]; this.low = false; }
      else this.rest += (s.y - this.rest) * (s.y > this.rest ? 0.2 : 0.02);   // hands creeping up are a slow backswing, not a new resting place
    } else return this.downswing(s, gap);
    return 0;
  }

  downswing(s, gap) {
    this.topY = Math.min(this.topY, s.y);
    const rise = this.rest - this.topY, start = this.path[0];
    if (s.y < this.topY + rise * 0.3) {
      // Still at the top, unless it was lost on one side of the body and came back on the other.
      if (gap > FRAME_MS && Math.abs(s.x - start.x) > 1.2) return this.finish(Math.max(MIN_SPEED, 2 * rise / gap * 1000));
      this.path = [s]; this.low = false;
      return 0;
    }
    this.path.push(s);
    if (s.y >= this.topY + rise * 0.65) this.low = true;
    // From top to bottom in one frame may be a tracking glitch: wait for one more look.
    if (!this.low || (this.path.length < 3 && gap <= FRAME_MS) || s.t - this.path[0].t < 55) return 0;
    const speed = pathSpeed(this.path);
    if (speed >= MIN_SPEED) return this.finish(speed);
    this.state = 'ready';
    return 0;
  }

  finish(speed) { this.reset(); return speed; }
}

/**
 * Swings that stay on one side of the body, or never come right up or right
 * down: a stroke one way, then a quick one back. It has no idea of "low", so it
 * doesn't matter where the hands are. The way back must be down or level, so
 * lifting the hands for a backswing doesn't count.
 */
class Sweep {
  constructor() { this.reset(); }

  reset() { this.from = this.last = null; this.back = 0; this.path = []; }

  feed(p, t) {
    if (!p || (p.visibility ?? 1) < 0.5) return 0;   // a hidden hand jumps about as the camera guesses
    if (this.last && t - this.last.t > GAP_MS) this.reset();
    const ease = this.last ? 1 - Math.exp(-(t - this.last.t) / 1500) : 0;
    const s = this.last = { x: p.x, y: p.y, t };
    if (!this.from) { this.from = this.far = s; this.path = [s]; return 0; }
    const away = (q) => Math.hypot(q.x - this.from.x, q.y - this.from.y), d = away(s);
    this.path.push(s);
    while (this.path.length > 2 && t - this.path[0].t > 450) this.path.shift();
    if (d >= away(this.far)) this.far = s;
    const reach = away(this.far), turned = Math.hypot(s.x - this.far.x, s.y - this.far.y);
    if (this.back && d >= Math.max(STROKE, this.back * 0.7) && s.y - this.from.y > -0.3 * d && this.path.length > 3) {
      const speed = pathSpeed(this.path);
      if (speed >= SWEEP_SPEED) { this.reset(); return speed; }
    }
    if (turned > 0.16 && reach >= STROKE) {   // changed direction: that was one stroke, and this is the next
      this.back = reach; this.path = this.path.filter((q) => q.t >= this.far.t);
      this.from = this.far; this.far = s;
    } else if (reach < STROKE && !this.back) {   // only fidgeting: the resting place follows the hands
      this.from = { ...this.from, x: this.from.x + (s.x - this.from.x) * ease, y: this.from.y + (s.y - this.from.y) * ease };
      if (turned > 0.16) this.far = s;
    }
    return 0;
  }
}

export class GolfSwing {
  constructor() { this.hands = { left: new HandSwing(), right: new HandSwing() }; this.sweeps = { left: new Sweep(), right: new Sweep() }; }

  /** Start over: the hands have to come down and rest before the next swing. */
  reset() { for (const o of [this.hands, this.sweeps]) { o.left.reset(); o.right.reset(); } this.other = {}; this.high = {}; }

  /** Is a backswing under way? */
  get up() { return this.hands.left.state === 'up' || this.hands.right.state === 'up'; }

  /** `hands` is { left, right }, each { x, y, visibility } or null. Returns { speed, force } when the ball is hit, else null. */
  feed(hands, t) {
    let best = 0;
    for (const [side, o] of [['left', 'right'], ['right', 'left']]) {
      const h = this.hands[side];
      // Side-on, the far arm is a guess that jumps about: go by the near one, unless neither is clear.
      const seen = (h) => h && (h.visibility ?? 1) >= 0.5;
      const p = seen(hands[o]) && !seen(hands[side]) ? null : hands[side];
      const speed = Math.max(h.feed(p, t), this.sweeps[side].feed(p, t));
      // Around the top, was the other hand plainly left hanging? A hidden one doesn't count: the camera makes up where it is.
      if (hands[side]) {
        const alone = !!hands[o] && (hands[o].visibility ?? 1) >= SURE && hands[o].y > Math.max(LOW_Y, hands[side].y + 0.5);
        const top = (this.high ||= {})[side];
        if (!top || hands[side].y <= top.y || t - top.t > 700) { this.high[side] = { y: hands[side].y, t }; (this.other ||= {})[side] = alone; }
      }
      if (speed >= (this.other?.[side] ? ONE_HAND_SPEED : MIN_SPEED)) best = Math.max(best, speed);
    }
    if (!best) return null;
    this.reset();
    return { speed: best, force: golfForce(best) };
  }
}

// ---- putting ------------------------------------------------------------------
const STILL = 0.14;        // hands moving less than this are at rest
const STILL_MS = 350;
const TOGETHER = 0.85;     // the hands hold a club: they're no further apart than this
const BACK = 0.3;          // how far back counts as the start of a putt
const PUTT_MIN = 0.9;      // body sizes per second coming through: slower is only a wobble
const PUTT_FULL = 4;

const middle = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a || b);

/**
 * A putt is a small movement, and side-on the camera sees even less of it, so
 * this only asks for hands together and still, then away in any direction and
 * back. A big swing works too.
 */
export class PuttSwing {
  constructor() { this.reset(); }

  reset() { this.state = 'idle'; this.since = null; this.rest = null; this.last = null; }

  get up() { return this.state === 'back'; }
  /** Holding still with hands together, ready to putt. */
  get ready() { return this.state === 'ready'; }

  feed({ left, right }, t) {
    const p = middle(left, right);
    if (!p) return null;
    if (this.last && t - this.last.t > GAP_MS) this.reset();
    // An arm that drops in and out of sight moves the middle: that isn't a putt.
    const both = !!(left && right);
    if (this.last && this.last.both !== both && this.state !== 'back') this.since = null;
    const s = this.last = { x: p.x, y: p.y, t, both };
    const apart = both && Math.hypot(left.x - right.x, left.y - right.y) > TOGETHER;
    if (this.state === 'back') {
      const d = Math.hypot(s.x - this.rest.x, s.y - this.rest.y);
      if (d >= this.far) { this.far = d; this.path = [s]; return null; }
      this.path.push(s);
      if (d > this.far * 0.45 || this.path.length < 3 || t - this.path[0].t < 55) return null;
      const speed = pathSpeed(this.path);
      this.reset();
      return speed < PUTT_MIN ? null : { speed, force: Math.max(0, Math.min(1, (speed - PUTT_MIN) / (PUTT_FULL - PUTT_MIN))) };
    }
    if (apart || s.y < LOW_Y) { this.state = 'idle'; this.since = null; return null; }
    if (this.since === null) { this.since = t; this.rest = s; }
    const d = Math.hypot(s.x - this.rest.x, s.y - this.rest.y);
    if (this.state === 'ready' && d > BACK) { this.state = 'back'; this.far = d; this.path = [s]; }
    else if (d < STILL) {
      this.rest = { x: this.rest.x + (s.x - this.rest.x) * 0.05, y: this.rest.y + (s.y - this.rest.y) * 0.05 };
      if (t - this.since > STILL_MS) this.state = 'ready';
    } else if (this.state !== 'ready') { this.since = t; this.rest = s; }
    return null;
  }
}
