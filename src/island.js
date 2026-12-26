// The shape of the Fox Flight island and the air above it. Pure numbers with no
// browser APIs, so it can be tested in Node.

export const LAND_R = 135;       // the island's radius
export const CLOUD_Y = 46;       // where thermals end and the cloud-top stars are
export const CEILING = 52;       // the highest a plane can go
export const EDGE = 118;         // past this the wind turns you back

// Warm air rising: fly in and it carries you up.
export const THERMALS = [
  { x: 0, z: -48 }, { x: -62, z: -20 }, { x: 66, z: 4 }, { x: -44, z: 58 }, { x: -70, z: -78 }, { x: 22, z: 30 },
].map((t) => ({ ...t, r: 10 }));
// Rain pouring down: it pushes you towards the ground.
export const STORMS = [{ x: -28, z: 14 }, { x: 34, z: -30 }, { x: -96, z: 24 }, { x: 84, z: 46 }].map((s) => ({ ...s, r: 11 }));

const bump = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

/** Height of the land (below 0 is under water). */
export function groundAt(x, z) {
  const r = Math.hypot(x, z) + Math.sin(Math.atan2(z, x) * 5) * 7;
  const shore = Math.max(0, Math.min(1, (LAND_R - 8 - r) / 26));
  const rolling = 4 + Math.sin(x * 0.045) * 1.8 + Math.cos(z * 0.052 + 1) * 1.8 + Math.sin((x + z) * 0.09) * 0.8;
  const peaks = bump(x, z, 74, -72, 20, 30) + bump(x, z, 48, -92, 15, 20) + bump(x, z, 98, -48, 15, 17) + bump(x, z, 34, 52, 14, 5);
  const lake = bump(x, z, -46, 24, 18, 9);
  return shore * shore * (3 - 2 * shore) * (rolling + peaks - lake + 3) - 3;
}

/** Unit vector for a heading: 0 is north (-z), growing to the right. */
export const forward = (h) => ({ x: Math.sin(h), z: -Math.cos(h) });
/** Smallest turn from heading a to heading b, -PI..PI. */
export function turnTo(a, b) { const d = (b - a) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; }
export const headingTo = (from, to) => Math.atan2(to.x - from.x, -(to.z - from.z));

/** How strongly a column of air (thermal or storm) acts at a spot, 0..1: full in the middle, fading at the rim. */
export const within = (col, x, z) => Math.max(0, Math.min(1, (col.r - Math.hypot(x - col.x, z - col.z)) / (col.r * 0.35)));

const SPEED = 11, SLOW = 6;      // slower in a thermal, so there's time to ride it
const TURN = 1.15;               // radians a second with arms fully tilted
const CLIMB = 6;                 // from raising both arms
const LIFT = 9, RAIN = 11;        // up in a thermal, down in a storm
const SINK = 0.5;                // a plane with level arms comes down very slowly
const CLEAR = 3.4;               // never lower than this over the ground

/**
 * Fly one step. `f` has { x, y, z, heading, bank, vy }; `tilt` and `lift` are -1..1
 * from the arms. `aim` is the next ring or star when it's near: the plane drifts towards
 * it a little by itself, unless the arms say otherwise.
 * Sets f.thermal and f.storm to how strongly each is acting (0..1).
 */
export function flyStep(f, tilt, lift, dt, aim = null) {
  f.bank += (tilt - f.bank) * Math.min(1, dt * 6);
  f.thermalAt = THERMALS.find((t) => within(t, f.x, f.z) > 0) || null;
  f.thermal = f.thermalAt && f.y < CLOUD_Y ? within(f.thermalAt, f.x, f.z) : 0;
  const storm = STORMS.find((s) => within(s, f.x, f.z) > 0);
  f.storm = storm ? within(storm, f.x, f.z) : 0;

  let turn = f.bank * TURN;
  if (aim) {
    const off = turnTo(f.heading, headingTo(f, aim));
    if (Math.abs(off) < 0.4 && Math.hypot(aim.x - f.x, aim.z - f.z) < 16 && off * tilt > -0.1) turn += Math.max(-0.3, Math.min(0.3, off * 1.5));
  }
  // Out over the sea the wind brings you gently round again.
  const out = Math.hypot(f.x, f.z) - EDGE;
  if (out > 0) {
    const home = turnTo(f.heading, headingTo(f, { x: 0, z: 0 })), wind = Math.min(1, out / 14);
    turn = turn * (1 - wind) + Math.max(-1, Math.min(1, home * 2)) * (0.4 + wind);
  }
  f.heading += turn * dt;

  const push = Math.abs(lift) < 0.15 ? 0 : lift;
  let vy = push * CLIMB - SINK;
  if (aim) {
    const help = Math.max(-3.5, Math.min(3.5, (aim.y - f.y) * 0.8));
    if (!push) vy = help; else if (help * push > 0) vy += help;
  }
  vy += f.thermal * LIFT - f.storm * RAIN;
  const floor = Math.max(0, groundAt(f.x, f.z), groundAt(f.x + Math.sin(f.heading) * 8, f.z - Math.cos(f.heading) * 8)) + CLEAR;
  if (f.y < floor + 2) vy = Math.max(vy, (floor - f.y) * 3);   // pull up smoothly over hills
  if (f.y > CEILING - 4) vy = Math.min(vy, (CEILING - f.y) * 1.5);
  f.vy += (vy - f.vy) * Math.min(1, dt * 3.5);

  const speed = SPEED + (SLOW - SPEED) * f.thermal, v = forward(f.heading);
  f.x += v.x * speed * dt; f.z += v.z * speed * dt;
  f.y = Math.max(Math.max(0, groundAt(f.x, f.z)) + 1.6, Math.min(CEILING, f.y + f.vy * dt));
}
