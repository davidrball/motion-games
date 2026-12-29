// The golf holes and how a ball behaves on them. Pure numbers with no browser
// APIs, so it can be tested in Node. The drawing is in golfworld.js and the
// rules of the game in scenes/golf.js.
//
// Units are about two yards (YARDS). Every hole starts at (0, 0) and heads
// north (-z); y is up. Headings work as in island.js: 0 is north, growing right.
//
// Made for a small child: the shot is always aimed for you, any swing moves the
// ball a good way towards the flag, water gives the ball back on the far side,
// and nothing on the course ever sends it backwards.

export const YARDS = 2;
export const GREEN_R = 12;
export const CUP_R = 1.1;          // the hole catches a ball this close: much bigger than a real one
export const G = 20;
const WATER_Y = -0.7;
const PUTT_FROM = 17;              // this near the hole you putt, even from just off the green
const PUTT_SLOW = 4.5;             // how quickly a putt slows down
const STEP_MAX = 0.4;              // longest distance a ball moves between checks

// Bounce (how much up-speed is kept), carry-on (how much forward speed is kept), and how quickly it slows down.
const GROUND = {
  tee: { up: 0.4, on: 0.45, slow: 9 }, fairway: { up: 0.4, on: 0.45, slow: 9 }, rough: { up: 0.3, on: 0.35, slow: 16 },
  green: { up: 0.25, on: 0.3, slow: 5 }, sand: { up: 0.05, on: 0.1, slow: 40 },
};

/**
 * path: the middle of the fairway, tee first and hole last. w: half its width.
 * water: ovals. sand: circles. things: what's silly about it. Kinds of thing:
 *   cow, cupcake     bounce the ball on and are worth a star
 *   ring            fly through it for two stars
 *   pug              as big as a tower block: zaps the ball further on, once each per hole
 *   duck, volcano, dino, ufo   swallow the ball and send it up to the green
 */
const HOLES = [
  { name: 'Moo Meadow', theme: 'woods', par: 4, w: 17, path: [[0, 0], [0, -75], [12, -165]],
    sand: [[-13, -92, 6], [27, -150, 6]], water: [],
    things: [{ kind: 'cow', x: -6, z: -52 }, { kind: 'cow', x: 7, z: -78 }, { kind: 'cow', x: 1, z: -108 }, { kind: 'cow', x: 13, z: -128 }],
    say: 'Moo Meadow! Watch out for the cows!' },
  { name: 'Duck Pond', theme: 'woods', par: 3, w: 16, path: [[0, 0], [-4, -112]],
    sand: [[12, -104, 5]], water: [[-2, -62, 25, 19]],
    things: [{ kind: 'duck', x: -2, z: -64, r: 8, h: 11 }],
    say: 'Duck Pond! That is one big duck!' },
  { name: 'Mount Kaboom', theme: 'woods', par: 4, w: 19, path: [[0, 0], [0, -80], [-14, -172]],
    sand: [[-30, -160, 6]], water: [],
    things: [{ kind: 'volcano', x: 9, z: -96, r: 13, h: 15 }],
    say: 'Mount Kaboom! What happens if the ball goes in the volcano?' },
  { name: 'Donut Canyon', theme: 'candy', par: 4, w: 17, path: [[0, 0], [2, -75], [-10, -150]],
    sand: [[8, -142, 5]], water: [[2, -92, 40, 8]],
    things: [{ kind: 'ring', x: 0, y: 16, z: -36, r: 7.2 }, { kind: 'cupcake', x: 9, z: -66 }, { kind: 'cupcake', x: -8, z: -112 }],
    say: 'Donut Canyon! Hit the ball through the donut!' },
  { name: 'Dino Dunes', theme: 'desert', par: 4, w: 18, path: [[0, 0], [8, -80], [-4, -168]],
    sand: [[-9, -62, 6], [22, -118, 7], [-18, -158, 5]], water: [],
    things: [{ kind: 'dino', x: 7, z: -98, r: 8, h: 14 }],
    say: 'Dino Dunes! The dinosaur looks hungry!' },
  { name: 'Moon Shot', theme: 'moon', par: 4, w: 22, path: [[0, 0], [0, -125], [12, -255]], g: 7, big: 1.6,
    sand: [[-14, -100, 7], [16, -150, 8], [28, -240, 6]], water: [],
    things: [{ kind: 'ufo', x: 4, z: -165, y: 24, r: 13, h: 24 }],
    say: 'Moon Shot! Everything flies further on the moon!' },
  { name: 'Pugzilla City', theme: 'city', par: 4, w: 18, path: [[0, 0], [-4, -80], [8, -170]],
    sand: [[-22, -150, 6]], water: [],
    things: [{ kind: 'pug', x: -34, z: -74, mode: 'laser' }, { kind: 'pug', x: 38, z: -118, mode: 'fire' }],
    say: 'Pugzilla City! Giant pugs are stomping about!' },
  { name: 'Barky Bay', theme: 'city', par: 3, w: 17, path: [[0, 0], [4, -116]],
    sand: [[-10, -108, 5]], water: [[8, -66, 38, 20]],
    things: [{ kind: 'pug', x: 27, z: -68, mode: 'fire' }],
    say: 'Barky Bay! Something big is in the water!' },
  { name: 'Pug Fight', theme: 'dusk', par: 4, w: 20, path: [[0, 0], [0, -85], [-10, -178]],
    sand: [[15, -165, 6]], water: [],
    things: [{ kind: 'pug', x: -36, z: -92, mode: 'laser', foe: 1 }, { kind: 'pug', x: 36, z: -92, mode: 'fire', foe: 0 }],
    say: 'Pug Fight! Lasers against fire! Hit the ball between them!' },
];
/** Three courses of three holes. */
export const COURSES = [
  { id: 'sunny', name: 'Sunny Woods', emoji: '🌳', color: '#8ac926', holes: HOLES.slice(0, 3) },
  { id: 'far', name: 'Far Out', emoji: '🚀', color: '#9b5de5', holes: HOLES.slice(3, 6) },
  { id: 'pugs', name: 'Pugzilla!', emoji: '🐶', color: '#ff5d2e', holes: HOLES.slice(6) },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };
export const cupOf = (hole) => ({ x: hole.path.at(-1)[0], z: hole.path.at(-1)[1] });
export const toCup = (hole, b) => { const c = cupOf(hole); return Math.hypot(c.x - b.x, c.z - b.z); };

/** Distance from the middle of the fairway. */
export function offPath(hole, x, z) {
  let best = Infinity;
  for (let i = 1; i < hole.path.length; i++) {
    const [ax, az] = hole.path[i - 1], [bx, bz] = hole.path[i], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
/** 0 in the middle of a pond, 1 at its edge. */
const pond = ([x0, z0, rx, rz], x, z) => Math.hypot((x - x0) / rx, (z - z0) / rz);

/** What's underfoot at a spot. */
export function surfaceAt(hole, x, z) {
  if (hole.water.some((p) => pond(p, x, z) < 0.98)) return 'water';
  const c = cupOf(hole);
  if (Math.hypot(x - c.x, z - c.z) < GREEN_R) return 'green';
  if (hole.sand.some(([sx, sz, r]) => Math.hypot(x - sx, (z - sz) * 1.15) < r * (1 + 0.12 * Math.sin(Math.atan2(z - sz, x - sx) * 3)))) return 'sand';
  if (Math.abs(x) < 4 && Math.abs(z) < 4) return 'tee';
  // The edge of the fairway wanders a little, and it starts a little way from the tee.
  return offPath(hole, x, z) < hole.w + Math.sin(z * 0.08) * 2.5 && z < -14 ? 'fairway' : 'rough';
}

export function groundAt(hole, x, z) {
  const off = offPath(hole, x, z), c = cupOf(hole);
  const hills = smooth((off - hole.w - 4) / 32) * (6 + Math.sin(x * 0.06 + z * 0.031) * 4 + Math.cos(z * 0.055 + 1) * 3);
  const nearGreen = smooth((Math.hypot(x - c.x, z - c.z) - GREEN_R) / 10), nearTee = smooth((Math.hypot(x, z) - 5) / 12);
  let y = hills + 0.45 * Math.sin(z * 0.07) * nearGreen * nearTee + (1 - nearGreen) * 0.3;
  for (const p of hole.water) { const k = smooth((1.25 - pond(p, x, z)) / 0.35); y = y * (1 - smooth((1.6 - pond(p, x, z)) / 0.4)) - 2.6 * k; }
  for (const [sx, sz, r] of hole.sand) y -= 0.9 * smooth((r * 0.95 - Math.hypot(x - sx, z - sz)) / 3);
  for (const t of hole.things) if (t.kind === 'volcano') {
    const d = Math.hypot(x - t.x, z - t.z), k = clamp(1 - d / t.r, 0, 1);
    y += t.h * Math.pow(k, 1.15) - (d < 2.6 ? 4 * smooth((2.6 - d) / 1.2) : 0);
  }
  return y;
}
/** The top of the land or water. */
export const floorAt = (hole, x, z) => (surfaceAt(hole, x, z) === 'water' ? WATER_Y : groundAt(hole, x, z));
export { WATER_Y };

/** Trees, the same every time: [x, z, size, kind 0..1], thick beside the fairway and never on it. */
export function treesOf(hole) {
  if (hole.trees) return hole.trees;
  let seed = 11 + hole.name.length * 977;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [], far = cupOf(hole).z;
  for (let tries = 0; list.length < 230 && tries < 5000; tries++) {
    const x = (random() - 0.5) * 170, z = 25 - random() * (75 - far), off = offPath(hole, x, z);
    if (off < hole.w + 6 || (z > 2 && Math.abs(x) < 16) || random() < (off - hole.w) / 130) continue;
    if (hole.water.some((p) => pond(p, x, z) < 1.2) || Math.hypot(x - cupOf(hole).x, z - far) < GREEN_R + 6) continue;
    if (hole.things.some((t) => t.kind === 'pug' && Math.hypot(t.x - x, t.z - z) < 11)) continue;
    if (list.some((t) => Math.hypot(t[0] - x, t[1] - z) < 3.2)) continue;
    list.push([x, z, 1.1 + random() * 1.1, random()]);
  }
  return (hole.trees = list);
}

// ---- making a shot --------------------------------------------------------------

export const newBall = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, state: 'rest', t: 0, putts: 0, zapped: new Set() });

const longest = (hole) => 120 * (hole.big || 1);
/** Is this a putt? */
export const isPutt = (hole, b) => toCup(hole, b) < PUTT_FROM && surfaceAt(hole, b.x, b.z) !== 'sand';

/** Where to aim: the hole if it's in reach, or else the next bend in the fairway. */
export function aimSpot(hole, b) {
  const rem = toCup(hole, b), cup = cupOf(hole);
  if (rem < longest(hole)) return cup;
  const p = hole.path.slice(1, -1).find(([x, z]) => Math.hypot(x - b.x, z - b.z) > 35 && Math.hypot(cup.x - x, cup.z - z) < rem - 20);
  return p ? { x: p[0], z: p[1] } : cup;
}
export const headingTo = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));

/** How far a swing of `force` (0..1) sends the ball. Near the hole it's scaled so that a middling swing gets there. */
export function carry(hole, b, force, club = {}) {
  const rem = toCup(hole, b), scale = hole.big || 1;
  if (rem >= longest(hole) * 0.92) return (45 + 75 * force) * scale * (club.far || 1);
  return Math.max(6, rem * (0.74 + 0.36 * force));
}

/** Hit it: `off` turns the shot away from the automatic aim. */
export function hit(hole, b, force, off = 0, club = {}) {
  b.t = 0; b.from = { x: b.x, z: b.z }; b.lob = false; b.hits = new Set(); b.club = club;
  if (isPutt(hole, b)) {
    const rem = toCup(hole, b);
    b.putts++;
    // A gentle one stops short; anything firmer drops. The third always goes in, and so do little ones.
    const roll = b.putts > 2 || rem < 3 ? rem + 1 : rem * (0.72 + 0.75 * force);
    const v = Math.sqrt(2 * PUTT_SLOW * roll), a = headingTo(b, cupOf(hole));
    Object.assign(b, { state: 'roll', putt: true, vx: Math.sin(a) * v, vy: 0, vz: -Math.cos(a) * v });
    return;
  }
  const r = carry(hole, b, force, club), g = hole.g || G;
  // Not so far off to the side that it ends up in the woods.
  const side = Math.asin(clamp((hole.w + 4) / r, 0, 1));
  const a = headingTo(b, aimSpot(hole, b)) + clamp(off, -side, side);
  const up = (club.up || 42) * Math.PI / 180, v = Math.sqrt((r * g) / Math.sin(2 * up));
  Object.assign(b, { state: 'fly', putt: false, vx: Math.sin(a) * Math.cos(up) * v, vz: -Math.cos(a) * Math.cos(up) * v, vy: Math.sin(up) * v });
}

/** Throw the ball so it lands at (x, z). */
export function lob(hole, b, x, z) {
  const g = hole.g || G, d = Math.hypot(x - b.x, z - b.z), T = (1.3 + d / 70) * Math.sqrt(G / g) ** 0.6;
  Object.assign(b, { state: 'fly', lob: true, putt: false, t: 0, vx: (x - b.x) / T, vz: (z - b.z) / T, vy: (floorAt(hole, x, z) - b.y) / T + (g * T) / 2 });
}
/** A spot on the green a short putt from the hole, on the side the ball is coming from. */
function nearCup(hole, b) {
  const c = cupOf(hole), a = Math.atan2(b.z - c.z, b.x - c.x) + (Math.random() - 0.5) * 1.6, d = 4 + Math.random() * 3;
  return { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d };
}
/** The first dry spot on the way to the hole. */
export function dryLand(hole, b) {
  const c = cupOf(hole), d = toCup(hole, b);
  for (let s = 0; s < d; s += 1) {
    const at = (k) => ({ x: b.x + ((c.x - b.x) * k) / d, z: b.z + ((c.z - b.z) * k) / d });
    const p = at(s), q = at(Math.min(d, s + 5));
    if (surfaceAt(hole, p.x, p.z) !== 'water' && surfaceAt(hole, q.x, q.z) !== 'water') return q;
  }
  return c;
}

/** Where a pug's zap sends the ball: a good way further down the fairway. */
function blastTo(hole, b) {
  const c = cupOf(hole), d = toCup(hole, b), k = 55 / d;
  return d < 65 ? nearCup(hole, b) : dryLand(hole, { x: b.x + (c.x - b.x) * k, z: b.z + (c.z - b.z) * k });
}
const PUG_REACH = 46;

const CATCHERS = new Set(['duck', 'volcano', 'dino', 'ufo']);
const HOLD_S = { duck: 1.3, volcano: 1.9, dino: 1.8, ufo: 1.8, pug: 1.7, water: 1.1 };

/** Move the ball on by `dt` seconds. `emit(name, thing)` is told what happens on the way. */
export function step(hole, b, dt, emit = () => {}) {
  b.t += dt;
  if (b.state === 'caught') {
    if (b.t > HOLD_S[b.by.kind]) {
      const by = b.by, to = by.kind === 'water' ? dryLand(hole, b) : by.kind === 'pug' ? blastTo(hole, b) : nearCup(hole, b);
      b.by = null;
      emit('out', by);
      lob(hole, b, to.x, to.z);
    }
    return;
  }
  if (b.state !== 'fly' && b.state !== 'roll') return;
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * dt) / STEP_MAX));
  for (let i = 0; i < n && (b.state === 'fly' || b.state === 'roll'); i++) move(hole, b, dt / n, emit);
}

function move(hole, b, dt, emit) {
  const wasZ = b.z, wasX = b.x;
  if (b.state === 'fly') b.vy -= (hole.g || G) * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (!b.lob && !b.putt && touch(hole, b, wasX, wasZ, dt, emit)) return;

  const kind = surfaceAt(hole, b.x, b.z), y = kind === 'water' ? WATER_Y : groundAt(hole, b.x, b.z);
  if (b.state === 'fly' && b.y > y) return;
  if (kind === 'water') {
    b.y = WATER_Y; b.state = 'caught'; b.by = { kind: 'water', x: b.x, z: b.z }; b.t = 0; b.vx = b.vy = b.vz = 0;
    emit('splash', b.by);
    return;
  }
  b.y = y;
  if (toCup(hole, b) < CUP_R && !(b.lob && b.vy < -12)) {
    b.state = 'holed'; b.vx = b.vy = b.vz = 0; const c = cupOf(hole); b.x = c.x; b.z = c.z;
    emit('holed');
    return;
  }
  const g = GROUND[kind];
  if (b.state === 'fly') {
    const bounce = -b.vy * Math.min(0.75, g.up * (b.club?.bouncy || 1)) * (b.lob ? 0.6 : 1), on = b.lob ? 0.15 : g.on;
    b.vx *= on; b.vz *= on;
    emit('land', { kind, hard: -b.vy });
    if (bounce > 2) b.vy = bounce;
    else { b.vy = 0; b.state = 'roll'; }
    return;
  }
  const v = Math.hypot(b.vx, b.vz), slow = (b.putt ? PUTT_SLOW : g.slow / (b.club?.slippy || 1)) * dt;
  if (v <= slow || v < 0.15) { b.vx = b.vz = 0; b.state = 'rest'; emit('rest'); return; }
  b.vx *= 1 - slow / v; b.vz *= 1 - slow / v;
}

/** The silly things, and the trees. Returns true if the ball was swallowed. */
function touch(hole, b, wasX, wasZ, dt, emit) {
  for (const t of hole.things) {
    const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz);
    if (t.kind === 'ring') {
      if (!b.hits.has(t) && (wasZ - t.z) * (b.z - t.z) <= 0 && Math.hypot(dx, t.y - b.y) < t.r) { b.hits.add(t); emit('ring', t); }
    } else if (t.kind === 'pug') {
      if (!b.zapped.has(t) && d < PUG_REACH && b.t > 0.8 && Math.abs(dz) < 14 && b.y > 1.5) {
        b.zapped.add(t); b.state = 'caught'; b.by = t; b.t = 0; b.vx = b.vy = b.vz = 0;
        emit('caught', t);
        return true;
      }
    } else if (CATCHERS.has(t.kind)) {
      if (d < t.r * 0.72 && b.y < groundAt(hole, t.x, t.z) + t.h) {
        b.state = 'caught'; b.by = t; b.t = 0; b.vx = b.vy = b.vz = 0; b.caughtAt = { x: b.x, y: b.y, z: b.z };
        emit('caught', t);
        return true;
      }
      // A nudge towards it when it's a near thing, because that's the fun part.
      if (d < t.r * 1.6 && b.y < t.h * 1.6 && dx * b.vx + dz * b.vz > 0) { const pull = 12 * dt / Math.max(1, d); b.vx += dx * pull; b.vz += dz * pull; }
      else if (b.club?.magic && d < 45 && b.vy < 0 && dz * b.vz > 0) { const pull = 10 * dt / d; b.vx += dx * pull; }
    } else if (!b.hits.has(t) && d < 2.8 && b.y < groundAt(hole, t.x, t.z) + 4) {
      b.hits.add(t); b.state = 'fly'; b.vy = 11;
      const c = cupOf(hole), a = headingTo(b, c); b.vx = Math.sin(a) * 12; b.vz = -Math.cos(a) * 12;
      emit('bump', t);
    }
  }
  if (b.t > 0.6) for (const t of treesOf(hole)) {
    if (Math.abs(t[0] - b.x) > 2 || b.hits.has(t) || Math.hypot(t[0] - b.x, t[1] - b.z) > 0.9 * t[2] || b.y > groundAt(hole, t[0], t[1]) + 5 * t[2]) continue;
    b.hits.add(t); b.vx *= 0.15; b.vz *= 0.15; b.vy = Math.min(b.vy, 2);   // it drops down through the leaves
    emit('tree', { x: b.x, y: b.y, z: b.z });
  }
  return false;
}

/** What golfers call a score. Anything over par is simply well done. */
export function scoreName(strokes, par) {
  if (strokes === 1) return 'HOLE IN ONE!';
  return { [-3]: 'ALBATROSS!', [-2]: 'EAGLE!', [-1]: 'BIRDIE!', 0: 'PAR!' }[strokes - par] || (strokes < par ? 'AMAZING!' : 'IN THE HOLE!');
}
export const starsFor = (strokes, par) => (strokes <= par ? 3 : strokes <= par + 2 ? 2 : 1);
