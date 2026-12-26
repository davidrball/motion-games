// Arms as wings: turns a pose into steering for Fox Flight.
// Pure logic with no browser APIs, so it can be tested in Node.

const LS = 11, RS = 12, LH = 23, RH = 24;   // BlazePose shoulders and hips
const DEAD = 0.07;          // radians of tilt that still count as level (about 4 degrees)
const FULL = 0.55;          // tilt for a full turn (about 32 degrees)
const LIFT_RANGE = 1.1;     // hands this many body sizes above or below normal = all the way up or down

/**
 * What the arms are doing. `aspect` is the camera picture's width / height.
 *   out:  arms are held out (or up) like wings
 *   tilt: -1..1, how far they lean; + is the player's right (the right of the screen)
 *   lift: how high the hands are compared with the shoulders, in body sizes; + is up
 */
export function readWings(pose, aspect = 16 / 9) {
  const p = pose.points, { left, right } = pose.hands;
  const cx = ((p[LS].x + p[RS].x) / 2) * aspect, cy = (p[LS].y + p[RS].y) / 2;
  let size = Math.hypot((p[LS].x - p[RS].x) * aspect, p[LS].y - p[RS].y);
  if (Math.min(p[LH].visibility, p[RH].visibility) > 0.5) size = Math.max(size, ((p[LH].y + p[RH].y) / 2 - cy) * 0.8);
  size = Math.max(0.02, size);
  const at = (h) => (h.visibility > 0.4 ? { x: h.x * aspect - cx, y: h.y - cy } : null);
  let l = at(left), r = at(right);
  if (!l && !r) return { out: false, tilt: 0, lift: 0 };
  // One hand hidden or out of the picture: assume it mirrors the other.
  l ||= { x: -r.x, y: -r.y }; r ||= { x: -l.x, y: -l.y };
  const oneHanded = !(at(left) && at(right));
  const lift = oneHanded ? 0 : -(l.y + r.y) / 2 / size;
  const span = Math.hypot(r.x - l.x, r.y - l.y) / size;
  // The minimum width keeps the angle steady when both hands are up high and close together.
  const angle = Math.atan2(r.y - l.y, Math.max(size, r.x - l.x));
  const past = Math.max(0, Math.abs(angle) - DEAD) / (FULL - DEAD);
  return { out: span > 2.2 || lift > 0.6, tilt: Math.sign(angle) * Math.min(1, past), lift };
}

/** One player's wings over time: smoothed, and used to how high they normally hold their arms. */
export class Wings {
  constructor() { this.tilt = 0; this.lift = 0; this.rest = -0.2; this.out = false; this.downFor = 0; }

  /** `learning` (while waiting to start) finds their normal arm height quickly. */
  update(pose, dt, aspect, learning = false) {
    const w = readWings(pose, aspect);
    this.out = w.out;
    this.downFor = w.out ? 0 : this.downFor + dt;
    let tilt = 0, lift = 0;   // arms down: fly straight and level
    if (w.out) {
      tilt = w.tilt;
      // Arms get tired and sink, so "normal" follows them slowly.
      const rest = Math.max(-0.9, Math.min(0.3, w.lift));
      this.rest += (rest - this.rest) * Math.min(1, dt * (learning ? 1 : 0.08));
      lift = Math.max(-1, Math.min(1, (w.lift - this.rest) / LIFT_RANGE));
    }
    const k = Math.min(1, dt * 9);
    this.tilt += (tilt - this.tilt) * k; this.lift += (lift - this.lift) * k;
  }
}

/** Counts wing-wiggling: every real change of direction or height adds up, jitter doesn't. */
export class Wiggle {
  constructor() { this.total = 0; this.tilt = null; this.lift = null; }
  add(tilt, lift) {
    for (const [k, v] of [['tilt', tilt], ['lift', lift]]) {
      this[k] ??= v;
      const d = Math.abs(v - this[k]);
      if (d > 0.18) { this.total += d; this[k] = v; }
    }
    return this.total;
  }
}
