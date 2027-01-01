// Player lock-on: keep tracking the kid who is playing and ignore anyone who
// walks through behind (or in front of) them.
//
// MediaPipe is asked to look for one more person than there are players. Each
// frame, every detected person is matched against a remembered "anchor" for
// each player: where their shoulders were and how big their body looked. The
// player keeps the detection that best continues their own movement, so a
// grown-up crossing the room is simply left out. The setup box ("step into
// the box") sets the anchors on purpose; without it, the first people seen
// become the players.
//
// Pure logic with no browser APIs, so it can be tested in Node.

// BlazePose landmark numbers (the same as LM in pose.js, which can't be
// imported here without pulling in MediaPipe).
const LM = { LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12, LEFT_HIP: 23, RIGHT_HIP: 24 };

// How long a player can be missing before their spot can go to someone else.
export const LOST_MS = 2500;
// A player can't jump further than this between frames (fraction of the
// picture, or body sizes, whichever is bigger).
const MAX_STEP = 0.18, MAX_STEP_BODIES = 2.0;
// Nobody's apparent size changes by more than this between frames.
const MAX_SIZE_RATIO = 1.6;
// A player from the setup box who is missing is only replaced by someone of a
// similar size for this long (a grown-up is much bigger than a small kid).
const CALIB_MEMORY_MS = 10000;

/**
 * Centre and apparent size of one raw MediaPipe detection (unmirrored 0..1
 * coordinates, as MediaPipe gives them). Size is the bigger of shoulder width
 * and 0.8x torso length, which stays steady when someone turns sideways.
 * `floorAspect` (the picture's width / height) is for games played on the floor:
 * the torso is then measured whichever way it points, so someone in a plank or
 * a downward dog doesn't seem to shrink and get dropped.
 */
export function measure(raw, floorAspect = 0) {
  const ls = raw[LM.LEFT_SHOULDER], rs = raw[LM.RIGHT_SHOULDER];
  const lh = raw[LM.LEFT_HIP], rh = raw[LM.RIGHT_HIP];
  const cx = 1 - (ls.x + rs.x) / 2, cy = (ls.y + rs.y) / 2;
  let size = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (Math.min(lh.visibility ?? 1, rh.visibility ?? 1) > 0.5) size = Math.max(size, ((lh.y + rh.y) / 2 - cy) * 0.8);
  if (floorAspect) size = Math.max(size, 0.8 * Math.hypot((lh.x + rh.x - ls.x - rs.x) / 2 * floorAspect, (lh.y + rh.y) / 2 - cy));
  return { cx, cy, size: Math.max(0.01, size) };
}

export class PlayerLock {
  constructor() {
    this.enabled = true;
    this.anchors = [];   // one per player: { cx, cy, size, seenAt, calib }
  }

  /** Forget everyone (e.g. switching between 1 and 2 players). */
  clear() { this.anchors = []; }

  /** Lock player `i` onto a detection (from the setup box). `calib` is kept with it. */
  set(i, det, now, calib = null) {
    const m = det.cx === undefined ? { ...det, ...measure(det.raw) } : det;
    this.anchors[i] = { cx: m.cx, cy: m.cy, size: m.size, seenAt: now, calib };
  }

  /** Has player `i` been seen recently? */
  holding(i, now) { const a = this.anchors[i]; return !!a && now - a.seenAt < LOST_MS; }

  /** Calibration for whoever is nearest this (mirrored, smoothed) pose, if any. */
  calibFor(pose) {
    if (!pose) return null;
    const p = pose.points;
    const cx = (p[LM.LEFT_SHOULDER].x + p[LM.RIGHT_SHOULDER].x) / 2, cy = (p[LM.LEFT_SHOULDER].y + p[LM.RIGHT_SHOULDER].y) / 2;
    let best = null, bestD = 0.25;
    for (const a of this.anchors) {
      if (!a?.calib) continue;
      const d = Math.hypot(a.cx - cx, a.cy - cy);
      if (d < bestD) { bestD = d; best = a.calib; }
    }
    return best;
  }

  /**
   * Pick which detections are the players. `dets` each have { raw, cx, cy, size }.
   * Returns at most `players` of them, in player order.
   */
  select(dets, players, now) {
    if (!this.enabled) {
      // Old behaviour: the biggest (closest) people.
      return [...dets].sort((a, b) => b.size - a.size).slice(0, players);
    }
    const out = [];
    const used = new Set();
    // Pass 1: players seen recently keep the detection that continues their movement.
    for (let i = 0; i < players; i++) {
      const a = this.anchors[i];
      if (!a || now - a.seenAt >= LOST_MS) continue;
      let best = -1, bestScore = Infinity;
      dets.forEach((d, j) => {
        if (used.has(j)) return;
        const dist = Math.hypot(d.cx - a.cx, d.cy - a.cy);
        const ratio = Math.max(d.size / a.size, a.size / d.size);
        if (dist > Math.max(MAX_STEP, MAX_STEP_BODIES * a.size) || ratio > MAX_SIZE_RATIO) return;
        const score = dist / a.size + Math.log(ratio) * 3;
        if (score < bestScore) { bestScore = score; best = j; }
      });
      if (best >= 0) { used.add(best); out[i] = dets[best]; }
    }
    // Pass 2: a player who is missing (or new) takes someone who isn't already
    // a player. If we remember them, prefer someone their size near where they
    // were; otherwise the biggest (closest) person.
    for (let i = 0; i < players; i++) {
      if (out[i]) continue;
      const a = this.anchors[i];
      if (a && now - a.seenAt < LOST_MS) continue;   // only just lost: wait for them
      let best = -1, bestScore = Infinity;
      const picky = a?.calib && now - a.seenAt < CALIB_MEMORY_MS;
      dets.forEach((d, j) => {
        if (used.has(j)) return;
        if (picky && Math.max(d.size / a.size, a.size / d.size) > MAX_SIZE_RATIO) return;
        const score = a
          ? Math.abs(Math.log(d.size / a.size)) * 3 + Math.hypot(d.cx - a.cx, d.cy - a.cy)
          : -d.size;
        if (score < bestScore) { bestScore = score; best = j; }
      });
      if (best >= 0) { used.add(best); out[i] = dets[best]; }
    }
    // Remember where everyone is now.
    out.forEach((d, i) => {
      if (!d) return;
      const a = this.anchors[i];
      if (!a) { this.anchors[i] = { cx: d.cx, cy: d.cy, size: d.size, seenAt: now, calib: null }; return; }
      a.cx = d.cx; a.cy = d.cy; a.size += (d.size - a.size) * 0.2; a.seenAt = now;
    });
    return out.filter(Boolean);
  }
}
