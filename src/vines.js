// Swinging on vines, for the Jungle obstacle course (the rest of it is in course.js).
//
// The vines hang in a row with one on his right, the next on his left, and so on. The
// player reaches up with one arm at a time, right, left, right, and each reach grabs the
// next vine. Reaching a bit early is remembered, and he always waits for the vine to
// swing forward, so it's the alternating that matters and not split-second timing.
//
// Nothing can go wrong for long: the wrong arm only gets a hint (and is let through the
// second time), and somebody who doesn't reach at all slips off, on to an animal who
// bounces him along to a later vine.
//
// Here `u` is how far along the row he is, `x` how far to the right of the middle, and y
// goes up from the river below. Pure logic with no browser APIs, so it can be tested in Node.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- the row of vines ------------------------------------------------------------------
export const GAP = 7;                // from one vine to the next
export const TOP = 10.9, LONG = 5.6; // where they're tied, and how far down he holds on
export const TALL = 3.25;            // from his paws, holding on, down to his feet
export const BANK = 4;               // how high the ground is at either end
export const ASIDE = 2.3;            // how far to the side they hang
export const BOUNCY = 2.1;           // how high the tops of the bouncy animals are
const WIDE = 0.62;                   // how far they swing, in radians
const RATE = 3.1, QUICK = 1.9;       // how quickly, and how much quicker when he's in the rhythm
const SLIP = 5.5;                    // seconds on one vine before he slips off
const G = 17;

/** 1 for a vine on his right, -1 for one on his left. */
export const sideOf = (i) => (i % 2 ? -1 : 1);
export const vineU = (i) => i * GAP;
/** Where he holds vine `i` when it hangs at angle `th`. */
export const gripAt = (i, th) => ({ u: vineU(i) + Math.sin(th) * LONG, y: TOP - Math.cos(th) * LONG, x: sideOf(i) * ASIDE });
/** Where he catches vine `i`, or lands if that's past the end of the row. */
export const meetAt = (i, last) => (i > last ? { u: vineU(last + 1), y: BANK + TALL, x: 0 } : gripAt(i, -WIDE));

/** Flying from `a` to `b` in `T` seconds. */
export const arc = (kind, a, b, T, to) => ({ kind, to, T, t: 0, a, b, v: (b.y - a.y) / T + (G * T) / 2 });
export function arcAt(fl, t = fl.t) { const k = t / fl.T; return { u: fl.a.u + (fl.b.u - fl.a.u) * k, x: fl.a.x + (fl.b.x - fl.a.x) * k, y: fl.a.y + fl.v * t - (G * t * t) / 2 }; }

/** Catching the first of a row; `last` is the number of the last one, with solid ground after it. */
export function newSwinger(last) { return grab({ last, tempo: 0, early: null, streak: 0 }, 0); }
function grab(f, i) {
  Object.assign(f, { mode: 'vine', vine: i, phase: -Math.PI / 2, th: -WIDE, on: 0, wants: f.early === want(f, i), early: null, wrong: 0, fl: null });
  return Object.assign(f, gripAt(i, f.th));
}
/** The arm that gets him off vine `i`: 'left' or 'right', or 'any' for jumping off the last one. */
const want = (f, i) => (i >= f.last ? 'any' : sideOf(i + 1) > 0 ? 'right' : 'left');
/** The arm to reach up with next. */
export const nextArm = (f) => want(f, f.mode === 'vine' ? f.vine : Math.min(f.last, f.fl.to));

/**
 * One step. `reach` is { left, right }: which arms have just gone up. Returns what just
 * happened: 'reach' (off to the next vine), 'grab', 'wrong', 'slip', 'bounce', 'land', or null.
 */
export function swingStep(f, reach, dt) {
  const arm = nextArm(f), right = arm === 'any' ? reach.left || reach.right : reach[arm], other = arm !== 'any' && !right && (reach.left || reach.right);
  if (f.mode === 'vine') {
    let said = null;
    f.on += dt;
    if (right && !f.wants) { f.wants = true; f.tempo = f.on < 1.3 ? Math.min(1, f.tempo + 0.2) : f.tempo * 0.5; f.streak = f.on < 1.6 ? f.streak + 1 : 1; }
    // Just after a grab the arm that did it may still be going up: that's not a mistake.
    if (other && !f.wants && f.on > 0.35) { if (++f.wrong > 1) f.wants = true; else said = 'wrong'; }
    const back = Math.cos(f.phase) < 0;
    f.phase += (RATE + QUICK * f.tempo) * (f.wants && back ? 1.8 : 1) * dt;
    f.th = WIDE * Math.sin(f.phase); Object.assign(f, gripAt(f.vine, f.th));
    if (f.wants && (Math.cos(f.phase) > 0 ? f.th > 0.12 : f.th > WIDE * 0.55)) {
      const b = meetAt(f.vine + 1, f.last), land = f.vine >= f.last;
      f.fl = arc(land ? 'land' : 'swap', { u: f.u, x: f.x, y: f.y }, b, land ? 0.8 : clamp((b.u - f.u) / 9, 0.26, 0.42), f.vine + 1); f.mode = 'fly';
      return 'reach';
    }
    if (f.on > SLIP && Math.abs(f.th) < 0.15 && !back) {
      f.fl = arc('slip', { u: f.u, x: f.x, y: f.y }, { u: vineU(f.vine) + GAP * 0.9, x: 0, y: BOUNCY + TALL }, 0.7, f.vine); f.mode = 'fly'; f.tempo = f.streak = 0;
      return 'slip';
    }
    return said;
  }
  const { fl } = f;
  if (right) f.early = arm; else if (other) f.early = null;
  fl.t += dt;
  if (fl.t < fl.T) { Object.assign(f, arcAt(fl)); return null; }
  Object.assign(f, fl.b);
  if (fl.kind === 'slip') { const to = Math.min(f.last + 1, f.vine + 3); f.fl = arc('bounce', { ...fl.b }, meetAt(to, f.last), 1.4, to); return 'bounce'; }
  if (fl.to > f.last) return 'land';
  grab(f, fl.to);
  return 'grab';
}

/** Bananas along the way: one at the bottom of each swing, and one in between. */
export function bananasFor(last) {
  const out = [];
  for (let i = 0; i <= last; i++) { out.push({ u: vineU(i), x: sideOf(i) * ASIDE * 0.7, y: TOP - LONG - 1.6 }); if (i < last) out.push({ u: vineU(i + 0.5), x: 0, y: 5 }); }
  return out;
}
/** Some vines aren't vines. */
export const vineKind = (i) => (i % 7 === 4 ? 'snake' : i % 11 === 8 ? 'tail' : 'vine');
export const bouncyKind = (i) => ['hippo', 'elephant', 'toad'][i % 3];
