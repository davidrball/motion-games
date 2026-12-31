// Three ways to spot a punch thrown at the TV, side by side, so the Boxing test
// can compare them:
//
//   depth  MediaPipe's own guess at how far each wrist is in front of its shoulder.
//          A punch is that distance growing quickly.
//   speed  What the other games do: the hand moving quickly across the picture.
//          It can't tell a punch from a wave.
//   shape  No depth guess, but a trick of the eye: an arm pointing at the camera
//          looks short. A punch is the upper arm suddenly shrinking in the picture
//          while the hand stays close to the shoulder.
//
// Lengths in the picture are in body sizes, so distance from the TV doesn't matter.
// Depths are MediaPipe's "world" metres, which are for an adult-sized body whoever
// is playing. Pure logic with no browser APIs, so it can be tested in Node.

export const METHODS = ['depth', 'speed', 'shape'];
export const TUNING = {
  depthRise: 0.08,      // metres the wrist must come forward...
  depthMin: 0.3,        // ...ending at least this far in front of the shoulder
  speed: 5,             // body sizes per second
  shapeShrink: 0.62,    // upper arm this much shorter than it just was
  shapeNear: 0.75,      // hand this close to the shoulder in the picture
  windowMs: 350,        // how quickly it all has to happen
  restMs: 450,          // one punch per hand in this long
};
const SURE = 0.5;       // below this visibility the camera is guessing
const KEEP_MS = 1000;

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/**
 * What one frame says about each arm: { left, right }, each { depth, upper, reach, x, y, seen }.
 * `points` are picture coordinates (0..1), `world` MediaPipe's world landmarks, `aspect` width / height.
 */
export function armShapes(points, world, aspect = 16 / 9) {
  const P = points, dist = (a, b) => Math.hypot((P[a].x - P[b].x) * aspect, P[a].y - P[b].y);
  let size = dist(11, 12);
  if (Math.min(P[23].visibility ?? 1, P[24].visibility ?? 1) > 0.3) size = Math.max(size, ((P[23].y + P[24].y) - (P[11].y + P[12].y)) / 2 * 0.8);
  if (!(size > 0.01)) return null;
  const sx = (P[11].x + P[12].x) / 2, sy = (P[11].y + P[12].y) / 2;
  const arm = (sh, el, wr) => ({
    depth: world ? world[sh].z - world[wr].z : null,
    upper: dist(sh, el) / size,
    reach: dist(sh, wr) / size,
    x: (P[wr].x - sx) * aspect / size, y: (P[wr].y - sy) / size,
    seen: Math.min(P[sh].visibility ?? 1, P[wr].visibility ?? 1) >= SURE,
  });
  return { left: arm(11, 13, 15), right: arm(12, 14, 16) };
}

class Arm {
  constructor(tuning) { this.k = tuning; this.path = []; this.last = {}; }

  /** Returns the methods that see a punch begin on this frame. */
  feed(a, t) {
    const { k, path } = this, out = [];
    while (path.length && t - path[0].t > KEEP_MS) path.shift();
    if (!a?.seen) return out;
    path.push({ ...a, t });
    if (path.length < 4) return out;
    const recent = path.filter((p) => t - p.t <= k.windowMs), prev = path[path.length - 2];
    const fire = (m, yes) => { if (yes && t - (this.last[m] ?? -Infinity) > k.restMs) { this.last[m] = t; out.push(m); } };

    // Two frames in a row, so one jumpy frame can't do it.
    const low = Math.min(...recent.map((p) => p.depth ?? 0));
    const forward = (p) => p.depth !== null && p.depth >= k.depthMin && p.depth - low >= k.depthRise;
    fire('depth', forward(a) && forward(prev));

    const back = path[path.length - 3];
    fire('speed', t - back.t < 200 && Math.hypot(a.x - back.x, a.y - back.y) / (t - back.t) * 1000 >= k.speed);

    const usual = median(path.map((p) => p.upper));
    fire('shape', a.upper <= usual * k.shapeShrink && a.reach <= k.shapeNear);
    return out;
  }
}

/** Follows one player's two arms. */
export class PunchWatch {
  constructor(tuning = {}) { this.k = { ...TUNING, ...tuning }; this.reset(); }

  reset() { this.arms = { left: new Arm(this.k), right: new Arm(this.k) }; this.now = null; }

  /** Feed each new camera frame once. Returns [{ side, method }] for punches starting now. */
  feed(points, world, aspect, t) {
    this.now = armShapes(points, world, aspect);
    if (!this.now) return [];
    return ['left', 'right'].flatMap((side) => this.arms[side].feed(this.now[side], t).map((method) => ({ side, method })));
  }
}
