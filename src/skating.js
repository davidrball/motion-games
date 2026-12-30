// Turns a body into an ice skater, for Hockey.
//
// Skating: rocking or stepping from side to side moves you forward; more and
// quicker side-to-side goes faster. It's read from the shoulders and hips, not
// the feet, which are often out of the picture. Leaning counts (the shoulders
// move), and so does bobbing up and down on bent knees. Where the player is on
// average steers.
//
// Shooting: one big, quick arm movement in any direction. Arms swing while
// skating too, so a shot has to be longer and quicker than that, and clearly
// bigger than what this player's arms have been doing for the last few seconds.
//
// Everything is measured in body sizes, so it's the same for small and big
// players, near or far. Pure logic with no browser APIs, so it can be tested in Node.

import { FULL as SWING_FULL } from './swing.js';

const LS = 11, RS = 12, LW = 15, RW = 16, LH = 23, RH = 24;   // BlazePose landmark numbers
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, k) => a + (b - a) * k;

/** Shoulders, hips and hands from a pose. `aspect` is the camera picture's width / height. */
export function readBody(pose, aspect = 16 / 9) {
  const p = pose.raw || pose.points;
  const sx = ((p[LS].x + p[RS].x) / 2) * aspect, sy = (p[LS].y + p[RS].y) / 2;
  let size = Math.hypot((p[LS].x - p[RS].x) * aspect, p[LS].y - p[RS].y), hx = sx;
  if (Math.min(p[LH].visibility, p[RH].visibility) > 0.4) {
    hx = ((p[LH].x + p[RH].x) / 2) * aspect;
    size = Math.max(size, Math.hypot(hx - sx, (p[LH].y + p[RH].y) / 2 - sy) * 0.8);
  }
  const hand = (i) => (p[i].visibility >= 0.4 ? { x: p[i].x * aspect - sx, y: p[i].y - sy } : null);
  return { x: sx * 0.6 + hx * 0.4, y: sy, size: Math.max(0.02, size), left: hand(LW), right: hand(RW) };
}

// ---- skating ----------------------------------------------------------------------
const SLACK = 0.05;        // wobbles smaller than this are only the camera guessing
const FULL_PACE = 1.3;     // body sizes per second of side-to-side for top speed: a good wide rock every second or so
const BOB = 0.6;           // up and down counts for a bit less than side to side
const PACE_S = 0.45;       // how quickly the pace follows the body
const STRIDE = 0.16;       // this far one way before turning back makes a stride
const STEER = 1.7;         // standing this many body sizes to one side steers all the way over
const STEER_S = 0.8;       // the average that steers: slow enough that rocking doesn't swerve

/** Follows a value but ignores small wobbles. Returns how far it moved. */
class Slack {
  constructor() { this.at = null; }
  add(v) {
    this.at ??= v;
    const d = v - this.at;
    if (Math.abs(d) <= SLACK) return 0;
    const moved = d - Math.sign(d) * SLACK;
    this.at += moved;
    return moved;
  }
}

export class Skater {
  constructor() { this.home = null; this.size = null; this.reset(); }

  /** Start again from standing still (but remember where the middle is). */
  reset() {
    this.flow = 0;
    this.sway = 0;       // which way the body is leaning right now, about -1..1
    this.steer = 0;      // -1 all the way left .. 1 all the way right
    this.stride = 0;     // set to -1 or 1 on the update that finishes a stride that way
    this.strides = 0; this.crouch = 0;
    this.side = new Slack(); this.bob = new Slack();
    this.mid = null; this.last = null; this.lowest = null; this.run = 0;
  }

  /** 0 standing still .. 1 skating flat out. */
  get pace() { return Math.min(1, this.flow); }

  /** `t` in ms. `learning` (while waiting to start) finds the middle of the room quickly. */
  feed(body, t, learning = false) {
    this.stride = 0;
    const dt = this.last === null ? 0 : (t - this.last) / 1000;
    if (this.last !== null && dt <= 0) return;
    this.last = t;
    if (dt > 0.5) { this.side = new Slack(); this.bob = new Slack(); this.mid = null; this.run = 0; }   // lost for a while: don't count the jump
    this.size = this.size ? mix(this.size, body.size, 0.05) : body.size;
    const x = body.x / this.size, y = body.y / this.size;
    this.home ??= x; this.mid ??= x;
    if (!dt || dt > 0.5) { this.side.add(x); this.bob.add(y); return; }
    const across = this.side.add(x), updown = this.bob.add(y);
    const speed = (Math.abs(across) + Math.abs(updown) * BOB) / dt;
    // The cap stops one jumpy frame counting as a burst of skating.
    this.flow += (Math.min(1.8, speed / FULL_PACE) - this.flow) * (1 - Math.exp(-dt / PACE_S));
    // A stride is a good push one way; it counts when the body starts back the other way.
    if (across) {
      if (Math.sign(across) !== Math.sign(this.run)) {
        if (Math.abs(this.run) > STRIDE) { this.stride = Math.sign(this.run); this.strides++; }
        this.run = 0;
      }
      this.run += across;
    }
    this.mid += (x - this.mid) * (1 - Math.exp(-dt / STEER_S));
    this.home += (x - this.home) * (1 - Math.exp(-dt * (learning ? 1.5 : 0.03)));
    this.sway += (clamp((x - this.mid) / 0.45, -1, 1) - this.sway) * (1 - Math.exp(-dt * 14));
    this.steer = clamp((this.mid - this.home) / STEER, -1, 1);
    // Knee bend: how far below the usual height the shoulders are.
    this.stand ??= y; this.stand += (y - this.stand) * (1 - Math.exp(-dt * (y < this.stand ? 3 : 0.15)));
    this.crouch = clamp((y - this.stand) / 0.5, 0, 1);
  }

  /** Nobody there: coast. */
  idle(dt) { this.stride = 0; this.flow *= Math.exp(-dt / PACE_S); this.sway *= Math.exp(-dt * 6); }
}

// ---- shooting ---------------------------------------------------------------------
const WINDOW_MS = 420;       // a shot happens within this long
const FAR = { length: 1.55, speed: 6 };       // out on the ice: a big, quick swing (body sizes, and body sizes per second)
const NEAR = { length: 1.3, speed: 4.5 };     // stopped in front of the goal it can be a bit smaller, but not just a fidget
const HABIT = 1.35;          // ...and this much quicker than the arms have been going while skating
const HABIT_MAX = 9.5;       // but never ask for more than this
const HABIT_MS = 3500;
const FOLLOW_MS = 110;       // let the swing reach full speed before measuring it
const BACKSWING_MS = 230;    // an arm going up may only be winding up: wait a bit longer for the real swing
const FULL_SPEED = Math.max(8, 13 * SWING_FULL / 16);   // ?swing=12 makes full power easier here too
const GENTLE_SPEED = 5;

export const shotForce = (speed) => clamp((speed - GENTLE_SPEED) / (FULL_SPEED - GENTLE_SPEED), 0, 1);

class Arm {
  constructor() { this.path = []; this.strokes = []; this.lastPeak = null; }

  /** Returns { length, speed } of the biggest stroke that ends here, or null. */
  feed(p, size, t) {
    if (!p) return null;
    const s = { x: p.x / size, y: p.y / size, t }, last = this.path.at(-1);
    if (last && t - last.t > 250) this.path = [];
    this.path.push(s);
    while (t - this.path[0].t > WINDOW_MS) this.path.shift();
    const n = this.path.length;
    if (n < 4) return null;
    // Walk back from here for as long as the hand was still coming this way.
    let best = 0, from = n - 1;
    for (let i = n - 2; i >= 0; i--) {
      const d = Math.hypot(s.x - this.path[i].x, s.y - this.path[i].y);
      if (d > best) { best = d; from = i; } else if (d < best - 0.15) break;
    }
    const part = this.path.slice(from);
    if (part.length < 3) return null;
    // One frame doing nearly all the moving is a tracking glitch, unless frames were dropped.
    let speed = 0;
    for (let i = 1; i < part.length; i++) {
      const step = Math.hypot(part[i].x - part[i - 1].x, part[i].y - part[i - 1].y);
      if (step > best * 0.75 && part[i].t - part[i - 1].t < 60) return null;
      for (let j = 0; j < i; j++) {
        const ms = part[i].t - part[j].t;
        if (ms >= 55) speed = Math.max(speed, Math.hypot(part[i].x - part[j].x, part[i].y - part[j].y) / ms * 1000);
      }
    }
    return { length: best, speed, up: s.y - part[0].y < -0.6 * best };
  }

  /** Remember how fast this arm usually goes: the top of each separate stroke. */
  learn(stroke, t) {
    const p = this.lastPeak;
    if (stroke && stroke.length > 0.35) {
      if (p && t - p.t < 220) { if (stroke.speed > p.speed) { p.speed = stroke.speed; } p.t = t; }
      else this.strokes.push(this.lastPeak = { speed: stroke.speed, t });
    }
    this.strokes = this.strokes.filter((o) => t - o.t < HABIT_MS);
  }

  /** The usual speed of the arm's swings, not counting the one going on now. 0 if it's hardly been moving. */
  usual(t) {
    const old = this.strokes.filter((o) => o !== this.lastPeak || t - o.t > 220).map((o) => o.speed).sort((a, b) => a - b);
    return old.length < 3 ? 0 : old[Math.floor(old.length / 2)];
  }
}

export class ShotSpotter {
  constructor() { this.reset(); }

  /** Forget the arms (after a shot, so its follow-through isn't another one). */
  reset() { this.arms = { left: new Arm(), right: new Arm() }; this.shot = null; }

  /**
   * Feed it readBody() for every camera frame. `near` is true when waiting in
   * front of the goal. Returns { speed, force } when a shot is taken, else null.
   */
  feed(body, size, t, near = false) {
    const rule = near ? NEAR : FAR;
    for (const side of ['left', 'right']) {
      const arm = this.arms[side], stroke = arm.feed(body[side], size, t);
      if (this.shot) { if (stroke && this.shot.side === side) this.shot.speed = Math.max(this.shot.speed, stroke.speed); continue; }
      const need = near ? rule.speed : Math.max(rule.speed, Math.min(HABIT_MAX, arm.usual(t) * HABIT));
      if (stroke && stroke.length >= rule.length && stroke.speed >= need) this.shot = { side, speed: stroke.speed, t, wait: stroke.up ? BACKSWING_MS : FOLLOW_MS };
      else arm.learn(stroke, t);
    }
    if (!this.shot || t - this.shot.t < this.shot.wait) return null;
    const { speed } = this.shot;
    this.reset();
    return { speed, force: shotForce(speed) };
  }
}
