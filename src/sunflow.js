// Sun Salutation: the flow itself, how each pose looks, how to tell from the
// camera whether the player is in it, and the gentle cues.
//
// Pure logic with no browser APIs, so it can be tested in Node.
//
// Everything is judged from the side: the player stands side-on to the TV. The
// flow never waits for the camera; a match only lights the screen up, and a
// cue is only given when the camera is sure of what it sees.

// ---------------------------------------------------------------- the flow
// breath: 'in' or 'out'. say: [first round, later rounds]. `hold` is how
// many whole breaths to stay for after the breath that moves you into the pose.
const S = (pose, breath, first, later, more = {}) => ({ pose, breath, say: [first, later], ...more });

export const SUN_A = {
  name: 'Sun Salutation A',
  intro: 'Stand side-on to the TV, at the front of your mat. Feet together, arms by your sides.',
  steps: [
    S('up', 'in', 'Breathe in. Reach both arms up high.', 'Breathe in, arms up.'),
    S('fold', 'out', 'Breathe out. Fold forward, knees soft.', 'Breathe out, fold.'),
    S('half', 'in', 'Breathe in. Lift halfway, long flat back.', 'Breathe in, lift halfway.'),
    S('plank', 'out', 'Breathe out. Hands down, step back to plank.', 'Breathe out, step back to plank.'),
    S('plank', 'in', 'Breathe in. Stay strong in plank.', 'Breathe in.'),
    S('low', 'out', 'Breathe out. Lower down slowly. Knees down is fine.', 'Breathe out, lower down.'),
    S('updog', 'in', 'Breathe in. Lift your chest. Upward dog.', 'Breathe in, upward dog.'),
    S('downdog', 'out', 'Breathe out. Hips up and back. Downward dog.', 'Breathe out, downward dog.', { hold: 5 }),
    S('half', 'in', 'Breathe in. Step to your hands, and lift halfway.', 'Breathe in, step forward, lift halfway.'),
    S('fold', 'out', 'Breathe out. Fold.', 'Breathe out, fold.'),
    S('up', 'in', 'Breathe in. Rise all the way up, arms high.', 'Breathe in, rise up.'),
    S('mountain', 'out', 'Breathe out. Arms down by your sides.', 'Breathe out, arms down.'),
  ],
};

// ------------------------------------------------------------ the poses
// `shape` is the figure on screen, facing right, in body heights with the floor
// at y = 0 and y going up: where the hips, hands and feet are, which way the
// back and head point (degrees, 0 = forward, 90 = up) and the toes from the ankle.
// `match` takes the numbers from features() below.
// `cues` are tried in order; the first one that applies is spoken. To coach more,
// add { id, when, say } here (and raise MAX_CUES to allow more than one per pose).
const standing = (f) => f.leg > 62;
const onFloor = (f) => f.leg < 50 && f.handsBelow > 0.15;
const TALL = { hip: [1.2, 0.54], foot: [1.2, 0.05], toe: [0.11, -0.03] };

export const POSES = {
  mountain: { name: 'Mountain', shape: { ...TALL, torso: 90, head: 90, hand: [1.21, 0.475] },
    match: (f) => standing(f) && f.torso > 65 && f.arm < -30, cues: [] },
  up: { name: 'Arms up', shape: { ...TALL, torso: 90, head: 92, hand: [1.23, 1.2] },
    match: (f) => standing(f) && f.torso > 60 && f.arm > 45,
    cues: [{ id: 'reach', when: (f) => standing(f) && f.torso > 60 && f.arm > 0 && f.arm < 62, say: 'Reach all the way up.' }] },
  fold: { name: 'Forward fold', shape: { ...TALL, hip: [1.13, 0.53], torso: -52, head: -78, hand: [1.42, 0.03] },
    match: (f) => f.leg > 55 && f.torso < -20 && f.handsToFeet < 0.9,
    cues: [{ id: 'heavy', when: (f) => f.leg > 55 && f.torso > -45 && f.torso < 0, say: 'Let your head hang heavy.' }] },
  half: { name: 'Halfway lift', shape: { ...TALL, hip: [1.13, 0.53], torso: 5, head: 0, hand: [1.33, 0.21] },
    match: (f) => f.leg > 55 && f.torso > -25 && f.torso < 40,
    cues: [{ id: 'long', when: (f) => f.leg > 55 && f.torso < -25 && f.torso > -60, say: 'Lift a little more. Long back.' }] },
  plank: { name: 'Plank', shape: { hip: [1.075, 0.265], foot: [0.626, 0.08], toe: [0.03, -0.07], torso: 23.5, head: 15, hand: [1.35, 0.02] },
    match: (f) => onFloor(f) && f.torso > 0 && f.torso < 45 && f.hip > 140 && f.handsBelow > 0.85,
    cues: [
      { id: 'sag', when: (f) => onFloor(f) && f.torso > 0 && f.torso < 50 && f.handsBelow > 0.6 && f.sag > 0.18, say: 'Lift your hips a little.' },
      { id: 'pike', when: (f) => onFloor(f) && f.torso > -15 && f.handsBelow > 0.6 && f.sag < -0.3, say: 'Lower your hips a little.' },
    ] },
  low: { name: 'Lower down', shape: { hip: [1.102, 0.133], foot: [0.616, 0.08], toe: [0.03, -0.07], torso: 7, head: 5, hand: [1.3, 0.02] },
    match: (f) => f.leg < 30 && f.torso > -20 && f.torso < 25 && f.hip > 140 && f.handsBelow < 0.95, cues: [] },
  updog: { name: 'Upward dog', shape: { hip: [1.189, 0.12], foot: [0.706, 0.04], toe: [-0.1, -0.02], torso: 62, head: 84, hand: [1.35, 0.02] },
    match: (f) => f.leg < 30 && f.torso > 22 && f.hip < 172,
    cues: [{ id: 'chest', when: (f) => f.leg < 30 && f.torso > 8 && f.torso < 32, say: 'Lift your chest.' }] },
  downdog: { name: 'Downward dog', shape: { hip: [0.89, 0.5], foot: [0.695, 0.05], toe: [0.1, -0.03], torso: -45, head: -52, hand: [1.36, 0.02] },
    match: (f) => f.torso < -12 && f.leg > 15 && f.hip < 135 && f.handsToFeet > 0.8,
    cues: [{ id: 'hips', when: (f) => f.torso < 5 && f.leg > 5 && f.leg < 75 && f.handsToFeet > 0.8 && f.handsBelow > 0.1 && f.hip > 108, say: 'Press your hips up and back.' }] },
};

// --------------------------------------------------- what the camera sees
const DEG = 180 / Math.PI;
const PAIRS = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] };
const SEEN = 0.15;   // below this a joint is a pure guess. Feet are often half hidden in a downward dog.
const SURE = 0.4;    // every joint has to be at least this clear before we give a cue

/** Angle at b, in degrees: 180 is a straight line. */
function bend(a, b, c) {
  const u = [a.x - b.x, a.y - b.y], v = [c.x - b.x, c.y - b.y];
  const k = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return Math.acos(Math.max(-1, Math.min(1, k))) * DEG;
}

/**
 * Turn tracked points (0..1, y down) into side-view numbers, or null if too much
 * of the body is hidden. `aspect` is the picture's width / height.
 *   torso, leg: how the back and legs slope. 90 upright, 0 flat, below 0 head down.
 *   arm: where the hands are from the shoulders. 90 straight up, -90 straight down.
 *   hip: how open the hips are; 180 is a straight body.
 *   sag: hips below (+) or above (-) the line from shoulders to ankles, in back lengths.
 *   handsBelow: how far the hands are under the shoulders, in back lengths.
 *   handsToFeet: along the floor, in back lengths.
 *   sure: everything was seen clearly enough to give advice about it.
 *   facing: 1 towards the right of the screen, -1 left, 0 not sure.
 */
export function features(points, aspect = 16 / 9) {
  const j = {};
  let clear = 1;
  for (const [name, [l, r]] of Object.entries(PAIRS)) {
    // Side-on, the far arm and leg are often hidden: lean on whichever is seen better.
    const a = points[l], b = points[r], va = a.visibility ?? 1, vb = b.visibility ?? 1;
    if (Math.max(va, vb) < SEEN) { j[name] = null; continue; }
    if (name !== 'elbow') clear = Math.min(clear, Math.max(va, vb));
    const wa = va * va, wb = vb * vb;
    j[name] = { x: (a.x * wa + b.x * wb) / (wa + wb) * aspect, y: (a.y * wa + b.y * wb) / (wa + wb) };
  }
  const { shoulder: s, wrist: w, hip: h, knee: k, ankle: a } = j;
  if (!s || !h || !a || !w) return null;
  const back = Math.hypot(s.x - h.x, s.y - h.y);
  if (back < 0.02) return null;
  const slope = (top, low) => Math.atan2(low.y - top.y, Math.abs(low.x - top.x)) * DEG;
  const along = (h.x - s.x) / ((a.x - s.x) || 1e-6);
  const lying = Math.abs(a.x - s.x) > back;
  const nose = points[0], dx = nose.x * aspect - s.x;
  const reach = w.x - a.x;
  return {
    sure: clear >= SURE,
    torso: slope(s, h), leg: slope(h, a), arm: -slope(s, w),
    hip: bend(s, h, k && Math.hypot(k.x - h.x, k.y - h.y) > back * 0.3 ? k : a),
    sag: lying ? (h.y - (s.y + (a.y - s.y) * along)) / back : 0,
    handsBelow: (w.y - s.y) / back,
    handsToFeet: Math.abs(reach) / back,
    facing: Math.abs(reach) > back * 0.8 && w.y > s.y ? Math.sign(reach) : Math.abs(dx) > back * 0.15 && (nose.visibility ?? 1) > SEEN ? Math.sign(dx) : 0,
  };
}

// ------------------------------------------------------------- the cues
export const MAX_CUES = 1;          // spoken per pose
const CUE_AFTER = 0.8;              // seconds the same thing has to be seen for
const CUE_SETTLE = 0.45;            // wait this much of a breath before looking: people are still moving

/** Decides when to give a cue. Call start() at each step and update() each frame. */
export class CueCoach {
  constructor() { this.saidIn = new Map(); }

  start(pose, round) { this.pose = pose; this.round = round; this.t = 0; this.given = 0; this.held = new Map(); }

  /**
   * `f` from features() (or null), `half` the length of a half breath in seconds,
   * `quiet` true while the voice is free. Returns a cue to say, or null.
   */
  update(dt, f, { half = 5, quiet = true } = {}) {
    this.t += dt;
    if (!f?.sure || this.given >= MAX_CUES || this.t < half * CUE_SETTLE) { this.held?.clear(); return null; }
    for (const cue of POSES[this.pose].cues) {
      // The same cue isn't repeated in the very next round: give it time to sink in.
      if (this.round - (this.saidIn.get(cue.id) ?? -9) < 2) continue;
      if (!cue.when(f)) { this.held.delete(cue.id); continue; }
      const t = (this.held.get(cue.id) || 0) + dt;
      this.held.set(cue.id, t);
      if (t >= CUE_AFTER && quiet) { this.given++; this.saidIn.set(cue.id, this.round); return cue; }
    }
    return null;
  }
}

// ------------------------------------------------------- the clock
const halves = (step) => 1 + 2 * (step.hold || 0);
/** Seconds in step `step` when a half breath lasts `half`. */
export const stepSeconds = (step, half) => half * halves(step);

/** Where the breath is: { breath: 'in' | 'out', n: which held breath (0 while moving into the pose), k: 0..1 through this half }. */
export function breathAt(step, t, half) {
  const i = Math.max(0, Math.min(halves(step) - 1, Math.floor(t / half)));
  const other = step.breath === 'in' ? 'out' : 'in';
  return { breath: i % 2 ? other : step.breath, n: Math.ceil(i / 2), half: i, k: Math.min(1, t / half - i) };
}

// ------------------------------------------------------- the figure
const LEN = { torso: 0.3, head: 0.13, arm: [0.17, 0.2], leg: [0.245, 0.245] };
const lerp = (a, b, k) => a + (b - a) * k;
const lerp2 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

export function mixShape(a, b, k) {
  return { hip: lerp2(a.hip, b.hip, k), foot: lerp2(a.foot, b.foot, k), toe: lerp2(a.toe, b.toe, k), hand: lerp2(a.hand, b.hand, k),
    torso: lerp(a.torso, b.torso, k), head: lerp(a.head, b.head, k) };
}

/** Where a two-part limb bends, going from `from` to `to`. Returns [joint, end]; `side` picks which way it bends. */
function limb(from, to, [l1, l2], side) {
  const dx = to[0] - from[0], dy = to[1] - from[1], far = Math.hypot(dx, dy) || 1e-6;
  const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(l1 + l2 - 1e-4, far)), ux = dx / far, uy = dy / far;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * side;
  return [[from[0] + ux * a - uy * h, from[1] + uy * a + ux * h], [from[0] + ux * d, from[1] + uy * d]];
}

/** All the joints of the figure for a shape, same units. */
export function joints(s) {
  const dir = (deg, len) => [Math.cos(deg / DEG) * len, Math.sin(deg / DEG) * len];
  const plus = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const shoulder = plus(s.hip, dir(s.torso, LEN.torso));
  const [knee, ankle] = limb(s.hip, s.foot, LEN.leg, 1);       // knees point forward
  const [elbow, hand] = limb(shoulder, s.hand, LEN.arm, -1);   // elbows point back
  return { hip: s.hip, shoulder, head: plus(shoulder, dir(s.head, LEN.head)), knee, ankle, toe: plus(ankle, s.toe), elbow, hand };
}
