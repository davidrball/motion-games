// The rules of the Playground obstacle course: where everything on it is, and how
// the fox gets round. No drawing in here; that's playworld.js, the player's moves
// are read in playmoves.js, and the game itself is scenes/playground.js.
//
// The course is one long path, walked by distance `s`. It heads into the screen
// (towards -z), goes straight up the ladder, and wiggles from side to side on the
// slide. At the end it joins on to its own beginning, so laps go on for ever.
//
// Doing a move well is faster and gets more stars, but he always gets there in the
// end by himself, so nobody can lose or get stuck.
// Pure logic with no browser APIs, so it can be tested in Node.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const ease = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export const RUNG = 1.4, BAR = 2.6;      // from one rung, or one monkey bar, to the next
export const TOWER = 14;                 // how high the ladder goes
export const HANG = 2.2;                 // his feet are this far off the ground on the monkey bars
export const BEAM = 2.6;                 // how high the balance beam is
export const PAD = 0.9, PAD_GAP = 8;     // trampolines: how high, and how far apart
export const PIPE = 2.9;                 // how round the slide is
export const LANE = 2.6;                 // how far leaning takes him to each side
const PIT_IN = 2.6;                      // the slide ends this far above the ball pit

// len is distance along the path; dz is how far that goes into the screen.
export const SEGS = [
  { kind: 'run', len: 38, hurdles: [27] },
  { kind: 'tunnel', len: 22 },
  { kind: 'run', len: 10 },
  { kind: 'ladder', len: TOWER, dz: 0 },
  { kind: 'deck', len: 6 },
  { kind: 'slide', len: 88, dz: 76 },
  { kind: 'pit', len: 16 },
  { kind: 'run', len: 24, hurdles: [15] },
  { kind: 'bars', len: BAR * 11 },
  { kind: 'run', len: 9 },
  { kind: 'tramps', len: PAD_GAP * 4 },
  { kind: 'run', len: 11 },
  { kind: 'beam', len: 32 },
  { kind: 'run', len: 24 },
];
{ let s = 0, z = 0; SEGS.forEach((g, i) => { g.i = i; g.dz ??= g.len; g.s0 = s; g.z0 = z; s += g.len; z -= g.dz; g.hurdles ||= []; }); }
export const LAP = SEGS.reduce((n, g) => n + g.len, 0);
export const LAP_Z = SEGS.reduce((n, g) => n + g.dz, 0);
export const segOf = (kind) => SEGS.find((g) => g.kind === kind);

/** Distance round the lap, 0..LAP. */
export const wrap = (s) => ((s % LAP) + LAP) % LAP;
export function segAt(s) { const w = wrap(s); return SEGS.find((g) => w < g.s0 + g.len) || SEGS.at(-1); }

/** The middle of the path at distance `s`, on the ground. Just past the end carries on into the next lap. */
export function pathAt(s) {
  const laps = Math.floor(s / LAP), g = segAt(s), d = wrap(s) - g.s0, u = d / g.len;
  let x = 0, y = 0;
  const left = g.len - d;
  if (g.kind === 'ladder') y = d;
  if (g.kind === 'deck') y = TOWER;
  if (g.kind === 'slide') {
    x = Math.sin(u * Math.PI * 4) * 9 * Math.sin(u * Math.PI);        // two big wiggles, starting and ending in the middle
    y = PIT_IN + (TOWER - PIT_IN) * (1 - u) + Math.sin(u * Math.PI * 6) * 0.9 * Math.sin(u * Math.PI);
  }
  if (g.kind === 'pit') y = d < 5 ? PIT_IN * (1 - (d / 5) ** 2) : left < 5 ? Math.sin((1 - left / 5) * Math.PI) * 2.3 : 0;   // drops in, wades, and hops out over the side
  if (g.kind === 'bars') y = HANG * Math.min(ease(d / BAR), ease(left / BAR));
  if (g.kind === 'beam') y = BEAM * Math.min(ease(d / 5), ease(left / 5));
  return { x, y, z: g.z0 - u * g.dz - laps * LAP_Z };
}

/** Which way the path is heading, in radians: 0 is into the screen, positive is to the right. */
export function headingAt(s) {
  const a = pathAt(s - 0.7), b = pathAt(s + 0.7), dz = a.z - b.z;
  return dz < 0.05 ? 0 : Math.atan2(b.x - a.x, dz);
}

/** A spot on the course: `lane` is -1..1 across it, `up` is how far off the ground. */
export function placeAt(s, lane = 0, up = 0) {
  const p = pathAt(s), h = headingAt(s);
  let side = lane * LANE;
  if (segAt(s).kind === 'slide') { const a = lane * 0.72; side = Math.sin(a) * PIPE; up += (1 - Math.cos(a)) * PIPE; }
  return { x: p.x + Math.cos(h) * side, y: p.y + up, z: p.z + Math.sin(h) * side, heading: h };
}

// ---- stars ------------------------------------------------------------------------------
/** need: 'jump' only counts in the air, 'wide' only with arms out. Everything else is just being there. */
export const STARS = [];
{
  const add = (g, d, lane = 0, up = 1.7, need = null) => STARS.push({ id: STARS.length, s: g.s0 + d, lane, up, need });
  for (const g of SEGS) {
    if (g.kind === 'run') {
      const side = g.i % 4 ? 1 : -1;
      if (g.len > 20) { for (let k = 0; k < 3; k++) add(g, 8 + k * 2.4, side * 0.85); if (g.i) for (let k = 0; k < 2; k++) add(g, 19.5 + k * 2.2, -side * 0.85); }
      for (const h of g.hurdles) add(g, h, 0, 3.6, 'jump');
    }
    if (g.kind === 'tunnel') for (let k = 0; k < 4; k++) add(g, 4 + k * 4.6, 0, 1.1);
    if (g.kind === 'ladder') for (let k = 1; k <= 3; k++) add(g, k * 4, 0, 2.4);
    if (g.kind === 'slide') for (let k = 0; k < 5; k++) for (let j = 0; j < 2; j++) add(g, 13 + k * 14 + j * 3, [-0.85, 0.85, 0, -0.85, 0.85][k], 1.3);
    if (g.kind === 'bars') for (let k = 0; k < 3; k++) add(g, BAR * (2.5 + k * 3), 0, 2);
    if (g.kind === 'beam') for (let k = 0; k < 4; k++) for (const side of [-1, 1]) add(g, 7 + k * 6, side * 0.72, 1.7, 'wide');
  }
}

// ---- the fox -------------------------------------------------------------------------------
const G = 30, JUMP_V = 12;
const HELP_S = 4;              // stuck for this long on something? he starts managing by himself
const DECK_STOP = 4.4;         // where he waits at the top of the slide
const DECK_WAIT = 7;
const PAD_WAIT = 1.5;          // how long he'll stand on a trampoline waiting for a jump
const JUMP_EARLY = 0.45;       // a jump this long before it's needed still counts

export const newRunner = (s = 0) => ({ s, lap: 0, speed: 0, lane: 0, hop: 0, vy: 0, jumpAgo: 9, idle: 0, goal: null, seg: null, last: null,
  wobble: 0, steady: 0, sway: 0, pad: null, waited: 0, got: new Set(), judged: new Set(), crawl: 0, duckFor: 0 });

/** The moves playmoves.js reads. Handy for tests and for when nobody is there. */
export const NO_MOVES = { lean: 0, pace: 0, jump: false, duck: false, wide: false, up: false, grabs: [] };

/**
 * Move the fox along. Returns what happened, as a list of { type, ... }:
 *   enter (seg)  a new part of the course begins      star (star)   picked one up
 *   jump         feet off the ground                  over / bonk   a hurdle, or the tunnel roof
 *   grab (hand)  a rung or a bar                      help          he's managing by himself
 *   whee         off down the slide                   splash        into the ball pit
 *   boing (big)  off a trampoline                     lap           all the way round
 */
export function step(f, moves, dt) {
  const out = [], say = (type, more) => out.push({ type, ...more }), m = moves;
  let g = segAt(f.s);
  if (f.seg !== g) {
    f.seg = g; f.idle = 0; f.goal = null; f.waited = 0; f.pad = null; f.steady = 0; f.duckFor = 0;
    say('enter', { seg: g });
    if (g.kind === 'pit') { say('splash'); f.hop = 0; f.vy = 0; }
    if (g.kind === 'bars' || g.kind === 'ladder') { f.goal = f.s + (g.kind === 'bars' ? BAR : 0.3); f.last = null; f.hop = 0; f.vy = 0; }
  }
  const d = f.s - g.s0;
  f.jumpAgo = m.jump ? 0 : f.jumpAgo + dt;
  const was = f.s;
  let want = null, quick = 3;

  if (g.kind === 'run' || g.kind === 'deck') {
    want = 8 + 4 * m.pace;
    if (g.kind === 'deck') {
      want = Math.min(8, Math.max(0, DECK_STOP - d) * 5);
      if (d > DECK_STOP - 0.6 && !f.off) {
        f.waited += dt;
        if (f.jumpAgo < JUMP_EARLY || f.waited > DECK_WAIT) { f.off = true; f.vy = JUMP_V * 0.9; f.hop = 0.01; f.speed = 9; say('whee', { jumped: f.waited <= DECK_WAIT }); }
      }
      if (f.off) { want = 11; }
    } else if (m.jump && f.hop <= 0) { f.vy = JUMP_V; f.hop = 0.01; say('jump'); }
  } else if (g.kind === 'tunnel') {
    want = m.duck ? 10 : 4.2; quick = 5;
    f.duckFor += m.duck ? dt : 0;
    if (!m.duck && !f.duckFor && d > 1.2 && !f.judged.has(`t${f.lap}`)) { f.judged.add(`t${f.lap}`); say('bonk', { where: 'tunnel' }); f.wobble = 1; }
  } else if (g.kind === 'ladder' || g.kind === 'bars') {
    const size = g.kind === 'ladder' ? RUNG : BAR;
    for (const hand of m.grabs) {
      if (f.goal - f.s > size * 1.3) break;            // far enough ahead already: let him catch up
      f.goal += hand === f.last ? size * 0.5 : size;   // the same hand again still helps, but taking turns is quicker
      f.last = hand; f.idle = 0; say('grab', { hand });
    }
    f.idle += dt;
    if (f.idle > HELP_S) {
      if (!f.helped) { f.helped = true; say('help'); }
      if (f.goal - f.s < 0.1) { f.goal += size * 0.5; f.last = f.last === 'left' ? 'right' : 'left'; }
    } else f.helped = false;
    f.speed = Math.min(f.idle > HELP_S ? 1.3 : 9, (f.goal - f.s) * 7);
    // Off the end: let go and carry on.
    if (g.s0 + g.len - f.s < size * 0.6) f.speed = Math.max(f.speed, 5);
  } else if (g.kind === 'slide') {
    want = 17 + (m.up ? 5 : 0); quick = 1.4; f.off = false;
  } else if (g.kind === 'pit') {
    want = 7; quick = 2.2;
  } else if (g.kind === 'beam') {
    want = m.wide ? 9 : 3.8; quick = 4;
    f.wobble = m.wide ? f.wobble : Math.max(f.wobble, 0.5);
    f.steady += m.wide ? dt : 0;
  } else if (g.kind === 'tramps') bounce(f, g, d, dt, say);

  if (g.kind !== 'tramps') {
    if (want !== null) f.speed += (want - f.speed) * (1 - Math.exp(-dt * quick));
    f.s += f.speed * dt;
    if (f.hop > 0 || f.vy > 0) { f.vy -= G * dt; f.hop = Math.max(0, f.hop + f.vy * dt); if (!f.hop) f.vy = 0; }
  }

  // Sideways: only where there's room for it.
  const free = g.kind === 'run' || g.kind === 'slide';
  f.lane += ((free ? clamp(m.lean, -1, 1) : 0) - f.lane) * (1 - Math.exp(-dt * (free ? 6 : 5)));
  f.wobble = Math.max(0, f.wobble - dt * 1.4);
  f.crawl += ((g.kind === 'tunnel' ? 1 : 0) - f.crawl) * (1 - Math.exp(-dt * 8));

  // Hurdles.
  for (const h of g.hurdles) {
    const key = `${f.lap}:${g.i}:${h}`;
    if (f.judged.has(key) || f.s < g.s0 + h) continue;
    f.judged.add(key);
    if (f.hop > 0.3 || f.jumpAgo < 0.3) say('over'); else { say('bonk', { where: 'hurdle' }); f.wobble = 1; f.speed *= 0.4; }
  }
  // Stars.
  for (const o of STARS) {
    if (f.got.has(o.id) || Math.abs(o.s - f.s) > 1.4 && !(was < o.s && f.s >= o.s)) continue;
    if (o.need === 'wide' ? !m.wide : Math.abs(o.lane - f.lane) > 0.6) continue;
    if (o.need === 'jump' && f.hop < 0.5) continue;
    f.got.add(o.id); say('star', { star: o });
  }
  if (f.s >= LAP) { f.s -= LAP; f.lap++; f.got.clear(); say('lap'); }
  return out;
}

/** From trampoline to trampoline. A jump makes a huge one, with a somersault. */
function bounce(f, g, d, dt, say) {
  f.pad ??= { k: -1, from: d, t: 0, long: 0.55, high: 1.6, air: true };
  const p = f.pad;
  p.t += dt;
  if (p.air) {
    const k = Math.min(1, p.t / p.long), to = p.k + 1 >= 4 ? g.len + 0.01 : PAD_GAP * (p.k + 1.5);
    f.s = g.s0 + p.from + (to - p.from) * k;
    f.hop = 4 * p.high * k * (1 - k) + (p.k < 0 ? k : p.k >= 3 ? 1 - k : 1) * PAD;
    f.speed = 9;
    if (k < 1) return;
    if (p.k >= 3) { f.hop = 0; f.vy = 0; f.pad = null; return; }
    Object.assign(p, { k: p.k + 1, t: 0, air: false, big: false });
    f.hop = PAD;
    return;
  }
  f.speed = 0;
  // Squash down a moment, then up; it waits a bit for the player to jump.
  const jumped = f.jumpAgo < JUMP_EARLY && p.t > 0.12;
  if (!jumped && p.t < PAD_WAIT) return;
  f.jumpAgo = 9;
  Object.assign(p, { from: d, t: 0, air: true, big: jumped, long: jumped ? 1.35 : 0.8, high: jumped ? 7 : 2 });
  say('boing', { big: jumped, k: p.k });
}

/** Where the fox is in the world. */
export const foxAt = (f) => placeAt(f.s, f.lane, f.hop);

// ---- the raccoon on the slide ------------------------------------------------------------------
/** She whizzes down in front on a tea tray, changing sides. Line up behind her as she slows down to catch her. */
export const newSled = (f) => ({ s: f.s + 13, lane: 0, to: 0.8, next: 1.2, t: 0 });
/** Returns 'caught' or 'away' once it's over. */
export function sledStep(r, f, dt) {
  const g = segOf('slide'), end = g.s0 + g.len, u = (f.s - g.s0) / g.len;
  r.t += dt; r.next -= dt;
  if (r.next < 0) { r.next = 1.5; r.to = r.to > 0 ? -0.8 : 0.8; }
  r.lane += (r.to - r.lane) * (1 - Math.exp(-dt * 3.5));
  const gap = u < 0.4 ? 13 : 13 - ((u - 0.4) / 0.5) * 13;
  r.s = Math.min(end - 0.1, Math.max(r.s, f.s + Math.max(0, gap)));
  if (u > 0.55 && r.s - f.s < 3 && Math.abs(r.lane - f.lane) < 0.75) return 'caught';
  return f.s > end - 2.5 || segAt(f.s) !== g ? 'away' : null;
}
