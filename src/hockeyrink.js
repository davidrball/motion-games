// The rules of the ice for Hockey: how the fox skates, how the puck flies, how
// each goalie plays, and what's lying about on the rink. No drawing in here.
// Forward is -z: the fox starts at z = 0 and the goal line is at GOAL_Z.
// Pure logic with no browser APIs, so it can be tested in Node.

export const GOAL_Z = -112;
export const HALF_W = 15;         // half the width of the rink
export const NET = { half: 4.6, tall: 5.2, deep: 3.4 };
export const STOP_Z = GOAL_Z + 17;   // the fox waits here, in front of the goal
const LANES = 8.5;                // how far steering takes the fox to each side

const SLOW = 4.5, FAST = 24;      // speeds with no skating at all, and flat out. Never stops: nobody gets stuck.
export const PUCK_SPEED = [36, 88];   // gentle shot, super shot
const BLAST = 0.7;                 // the same as a "super" swing in swing.js

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The goalies, in the order they turn up. reach: how much of the net they cover
 * to each side. quick: how fast they slide across. react: seconds before they
 * notice a shot. roam: how far they wander to each side while waiting.
 */
export const GOALIES = [
  { id: 'penguin', name: 'Penguin Pete', emoji: '🐧', reach: 1.5, quick: 3, react: 0.5, roam: 1.6, pace: 0.7, say: 'Penguin Pete is in goal! He is a bit sleepy.' },
  { id: 'raccoon', name: 'The Raccoon', emoji: '🦝', reach: 1.9, quick: 16, react: 0.15, roam: 2.2, pace: 1.1, say: 'Uh oh! The raccoon is in goal!' },
  { id: 'octopus', name: 'Octo-Goalie', emoji: '🐙', reach: 2.7, quick: 14, react: 0.15, roam: 2.4, pace: 0.8, say: 'An octopus! Look at all those arms!' },
  { id: 'pug', name: 'Pugzilla', emoji: '🐶', reach: 9, quick: 0, react: 0, roam: 0, pace: 0.5, fills: true, say: 'Pugzilla fills the whole goal! Knock him over!' },
  { id: 'runaway', name: 'The Runaway Goal', emoji: '🥅', reach: 1.7, quick: 14, react: 0.15, roam: 1.2, pace: 1.3, drives: 6, say: 'Hey! The raccoon is driving the goal away!' },
];
/** With two players everyone gets the same number of turns. */
export const lineup = (players) => (players === 2 ? ['penguin', 'penguin', 'raccoon', 'octopus', 'pug', 'runaway'] : ['penguin', 'raccoon', 'octopus', 'pug', 'runaway']).map((id) => GOALIES.find((g) => g.id === id));

// ---- skating ----------------------------------------------------------------------
export const newSkater = () => ({ x: 0, z: 0, speed: 0, boost: 0 });

/** Move the fox. pace 0..1 and steer -1..1 come from skating.js. */
export function skate(f, pace, steer, dt, going = true) {
  const room = Math.max(0, f.z - STOP_Z);
  let want = going ? SLOW + (FAST - SLOW) * clamp(pace, 0, 1) : 0;
  if (f.boost > 0) want = Math.max(want, FAST * 1.15);
  want = Math.min(want, room * 2.2);   // glide to a stop in front of the goal
  // Quick to get going, slow to lose speed: it's ice.
  f.speed += (want - f.speed) * (1 - Math.exp(-dt * (want > f.speed ? 2.6 : room < 14 ? 6 : 0.9)));
  f.boost = Math.max(0, f.boost - dt);
  f.z = Math.max(STOP_Z, f.z - f.speed * dt);
  f.x += (clamp(steer, -1, 1) * LANES - f.x) * (1 - Math.exp(-dt * 3));
  return f;
}
/** 0 crawling .. 1 flat out. */
export const speedOf = (f) => clamp((f.speed - SLOW) / (FAST - SLOW), 0, 1);
export const atGoal = (f) => f.z < STOP_Z + 5;

// ---- things on the ice ---------------------------------------------------------------
/** Stars to collect, snowmen to burst through, penguins to send sliding and arrows that speed you up. */
export function layRink(rnd = Math.random) {
  const out = [], pickOf = (a) => a[Math.floor(rnd() * a.length)];
  let side = rnd() < 0.5 ? -1 : 1;
  const kinds = ['snowman', 'boost', 'penguin'];
  for (let i = 0; i < 4; i++) {
    const z = -20 - i * 19;
    // A line of stars weaving from side to side, never further out than is easy to reach.
    for (let k = 0; k < 3; k++) out.push({ kind: 'star', x: side * (1.2 + k * 1.3), z: z - k * 3.2 });
    // And something silly on the other side, or in the middle.
    const kind = i < 3 ? kinds.splice(Math.floor(rnd() * kinds.length), 1)[0] : pickOf(['snowman', 'penguin']);
    out.push({ kind, x: -side * (1 + rnd() * 3), z: z - 10 });
    side = -side;
  }
  return out;
}
const REACH = { star: 2.6, snowman: 2.3, penguin: 2.3, boost: 2.8 };
export const touches = (f, o) => !o.hit && Math.abs(o.z - f.z) < 1.8 && Math.abs(o.x - f.x) < REACH[o.kind];

// ---- the goalie and the puck ------------------------------------------------------------
export const newKeeper = (kind, phase = 0) => ({ kind, x: 0, net: 0, t: phase, down: 0, lean: 0 });

/** The goalie wanders about, then goes for the puck once he has noticed it. x is measured from the middle of the net. */
export function keep(k, puck, dt) {
  k.t += dt;
  const { kind } = k;
  if (kind.drives) k.net = Math.sin(k.t * 0.55) * kind.drives;
  if (k.down > 0) return;
  const seen = puck?.state === 'shot' && puck.t > kind.react && !puck.sure;
  const want = seen ? puck.aim : Math.sin(k.t * kind.pace) * kind.roam;
  const most = (seen ? kind.quick : 3) * dt;
  k.x += clamp(want - k.x, -most, most);
}

/**
 * Take a shot. It goes for the side of the net with more room. `tries` is how
 * many shots this turn has had before: the third always goes in.
 */
export function shoot(from, k, force, tries) {
  const { kind } = k, sure = tries >= 2;
  const aim = kind.fills ? 0 : (k.x > 0 ? -1 : 1) * (NET.half - 1);
  const speed = PUCK_SPEED[0] + (PUCK_SPEED[1] - PUCK_SPEED[0]) * force;
  return { state: 'shot', x: from.x, y: 0.2, z: from.z - 2, x0: from.x, z0: from.z - 2, aim, speed, force, sure, t: 0, lift: 0.4 + force * 2.2 };
}

/** Move the puck. Returns 'goal' or 'save' when it gets there, else null. */
export function flyPuck(p, k, dt) {
  p.t += dt;
  if (p.state !== 'shot') return null;
  p.z -= p.speed * dt;
  const done = clamp((p.z0 - p.z) / (p.z0 - GOAL_Z), 0, 1);
  p.x = p.x0 + (k.net + p.aim - p.x0) * done;   // follows the net, even one that's driving off
  p.y = 0.2 + p.lift * Math.sin(done * Math.PI * 0.75);
  if (p.z > GOAL_Z + 0.8) return null;
  const covered = k.kind.fills || Math.abs(k.x - p.aim) < k.kind.reach;
  p.blast = covered && (p.sure || p.force >= BLAST);   // too hard to hold: it knocks the goalie into the net with it
  if (k.kind.fills) return p.blast ? 'goal' : 'save';
  return covered && !p.blast ? 'save' : 'goal';
}

/** The puck coming back to the fox after a save. Returns true once he has it. */
export function bouncePuck(p, f, dt) {
  p.back = (p.back || 0) + dt;
  const k = Math.min(1, p.back / 1), e = k * k * (3 - 2 * k);
  p.x = p.fx + (f.x + 1.6 - p.fx) * e; p.z = p.fz + (f.z - 2 - p.fz) * e; p.y = 0.2 + Math.sin(k * Math.PI) * 6;
  return k >= 1;
}

/** Stars for a goal: more for fewer shots, and an extra one for a long shot. */
export const starsFor = (tries, from) => Math.max(1, 4 - tries) + (from - GOAL_Z > 45 ? 1 : 0);
