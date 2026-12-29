// Spots a tennis swing: either hand moving quickly in any direction.
//
// It asks for very little, on purpose. The game only listens while the ball is
// close enough to hit, so a movement that wasn't really a swing does no harm,
// but a real swing that gets missed spoils the fun. Swings towards the TV look
// small to the camera, and some stay on one side of the body, so there's no
// "right" path and only a short distance to cover.
//
// Hands are measured from the shoulders in body sizes, so stepping about isn't a
// swing, and hands the camera is only guessing at are left out. A hand that blurs
// out of sight mid-swing and turns up somewhere else still counts.
//
// Feed it unsmoothed points (pose.raw): smoothing rounds off a quick swing.
// Pure logic with no browser APIs, so it can be tested in Node.

const TRAVEL = 0.45;      // body sizes the hand must cover...
const WITHIN_MS = 400;    // ...in this long
const MIN_SPEED = 2;      // body sizes per second: slower is just moving your arm
const SURE = 0.5;         // below this visibility the camera is guessing
const KEEP_MS = 600;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class Hand {
  constructor() { this.path = []; }

  /** Returns the speed of a swing that's happening right now, or 0. */
  feed(p, t) {
    const path = this.path;
    while (path.length && t - path[0].t > KEEP_MS) path.shift();
    if (!p || (p.visibility ?? 1) < SURE) return 0;
    const s = { x: p.x, y: p.y, t };
    // One frame somewhere else and straight back again is the tracking slipping, not a hand.
    if (path.length > 1) {
      const [a, b] = path.slice(-2), out = Math.min(dist(a, b), dist(b, s));
      if (out > 0.4 && dist(a, s) < out * 0.4) path.pop();
    }
    path.push(s);
    const prev = path[path.length - 2];
    let far = false;
    for (const from of path) {
      const ms = t - from.t;
      // The frame before must be well on its way too, so one jumpy frame can't do it.
      if (ms <= WITHIN_MS && from !== prev && from !== s && dist(from, s) >= TRAVEL && dist(from, prev) >= TRAVEL * 0.5 && dist(from, s) / ms * 1000 >= MIN_SPEED) { far = true; break; }
    }
    return far ? this.speed(t) : 0;
  }

  /** The fastest stretch lately, over at least a couple of frames. */
  speed(t, within = WITHIN_MS) {
    let best = 0;
    const p = this.path.filter((q) => t - q.t <= within);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const ms = p[j].t - p[i].t;
      if (ms >= 55) best = Math.max(best, dist(p[i], p[j]) / ms * 1000);
    }
    return best;
  }
}

export class TennisSwing {
  constructor() { this.reset(); }

  reset() { this.hands = { left: new Hand(), right: new Hand() }; }

  /**
   * `hands` is { left, right }, each { x, y, visibility } from the shoulders in body sizes, or null.
   * Returns { side, speed, dx } while a swing is under way (dx < 0 is towards the left), else null.
   */
  feed(hands, t) {
    let best = null;
    for (const side of ['left', 'right']) {
      const h = this.hands[side], speed = h.feed(hands[side], t);
      if (speed && speed > (best?.speed || 0)) best = { side, speed, dx: h.path[h.path.length - 1].x - h.path[0].x };
    }
    return best;
  }
}

/** Follows one player's body size, and gives their hands in the form feed() wants. `toScreen` turns a camera point into pixels. */
export class BodyFrame {
  constructor() { this.size = 0; }

  hands(pose, toScreen) {
    const P = pose.raw || pose.points, at = (i) => toScreen(P[i]);
    const ls = at(11), rs = at(12), sx = (ls.x + rs.x) / 2, sy = (ls.y + rs.y) / 2;
    // Side-on the shoulders overlap, so go by the length of the body when that's bigger.
    let size = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (P[23].visibility > 0.3 || P[24].visibility > 0.3) {
      const lh = at(23), rh = at(24);
      size = Math.max(size, Math.hypot((lh.x + rh.x) / 2 - sx, (lh.y + rh.y) / 2 - sy) * 0.8);
    } else if (this.size) size = this.size;
    this.size = this.size ? this.size + (size - this.size) * 0.06 : size;
    const hand = (i) => { if (this.size < 5) return null; const p = at(i); return { x: (p.x - sx) / this.size, y: (p.y - sy) / this.size, visibility: P[i].visibility }; };
    return { left: hand(15), right: hand(16) };
  }
}
