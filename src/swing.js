// How hard a swing is, from 0 (gentle) to 1 (as hard as you can).
//
// Speed is measured in "body sizes per second" on the real hand in the camera
// picture, so a small player far from the TV can swing just as hard as a
// grown-up standing close. Games use it to make hard swings do more; a gentle
// swing (0) should always still work.

const search = globalThis.location?.search || '';

/** Below this it's just a gentle movement. */
export const GENTLE = 6;
/** A full-power swing. Add ?swing=12 to the address to make full power easier, ?swing=20 for harder. */
export const FULL = Math.max(GENTLE + 1, Number(new URLSearchParams(search).get('swing')) || 16);
/** A swing is as hard as its fastest moment in the last little while. */
const WINDOW_MS = 150;
/** The hit often lands before the swing reaches full speed, so games let it build up this much longer (seconds). */
export const FOLLOW_S = 0.18;

export const swingForce = (speed) => Math.max(0, Math.min(1, (speed - GENTLE) / (FULL - GENTLE)));

/** 0 gentle, 1 strong, 2 super: for words, sounds and sparks. */
export const swingLevel = (force) => (force >= 0.7 ? 2 : force >= 0.3 ? 1 : 0);

/** Follows one hand and remembers its fastest recent moment. */
export class SwingMeter {
  constructor() { this.last = null; this.recent = []; }

  /**
   * A new sighting of the hand: camera-picture position and body size in the
   * same units, time in ms. `guessed` marks a hand worked out from the elbow;
   * switching between seen and guessed makes it jump, which isn't a swing.
   */
  add(x, y, size, t, guessed = false) {
    const p = this.last;
    this.last = { x, y, t, guessed };
    if (!p || t <= p.t || t - p.t > 250 || p.guessed !== guessed || !(size > 0)) return;
    this.recent.push({ v: Math.hypot(x - p.x, y - p.y) / size / ((t - p.t) / 1000), t });
    while (this.recent.length && t - this.recent[0].t > 2000) this.recent.shift();
  }

  /** Fastest speed within the last `ms`. */
  peak(now, ms = WINDOW_MS) { return this.recent.reduce((m, s) => (now - s.t <= ms ? Math.max(m, s.v) : m), 0); }
}
