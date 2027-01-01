// The player's moves for the Playground, all in one place: leaning, jumping, ducking and
// reaching come from runmoves.js (shared with Jungle), and this adds the rest:
//   - running on the spot (any bobbing and bouncing about) goes faster
//   - arms straight out to the sides, for balancing
//   - both arms up in the air, for going "wheee" down the slide
// Pure logic with no browser APIs, so it can be tested in Node.

import { readBody, Skater } from './skating.js';
import { Strider, Reacher } from './runmoves.js';

const TOGETHER_MS = 220;         // both arms up at once is one reach, not two
const OUT = 0.85, OUT_KEEP = 0.7;     // hands this far to each side of the middle (body sizes)...
const LEVEL = 0.6, LEVEL_KEEP = 0.75; // ...and no further than this above or below the shoulders
const HIGH = 0.5;
const SLOW_MS = 150;             // a pose has to last this long to start or stop counting

/** True once `now` has been true for a moment, and false once it's been false for a moment. */
class Steady {
  constructor() { this.on = false; this.since = null; }
  set(now, t) {
    if (now === this.on) { this.since = null; return this.on; }
    this.since ??= t;
    if (t - this.since >= SLOW_MS) { this.on = now; this.since = null; }
    return this.on;
  }
}

export class Player {
  constructor() { this.body = new Strider(); this.reach = new Reacher(); this.jog = new Skater(); this.reset(); }
  reset() { this.body.reset(); this.reach.reset(); this.jog.reset(); this.wideFor = new Steady(); this.upFor = new Steady(); this.grabs = []; this.grabAt = -1e9; this.lastHand = null; this.t = null; }

  /** Feed every screen frame; does nothing until there's a new camera frame. */
  feed(pose, t, aspect = 16 / 9, learning = false) {
    if (t === this.t) return;
    this.t = t;
    this.body.feed(pose, t, aspect, learning);
    const { size } = this.body, b = readBody(pose, aspect);
    this.reach.feed(pose, size, t);
    this.jog.feed(b, t, learning);
    const l = b.left, r = b.right, keep = this.wideFor.on;
    // One hand each side, whichever way round the camera has them.
    const level = (h) => h && Math.abs(h.y) / size < (keep ? LEVEL_KEEP : LEVEL) && Math.abs(h.x) / size > (keep ? OUT_KEEP : OUT);
    this.wideFor.set(!!(level(l) && level(r) && l.x * r.x < 0), t);
    const { left, right } = this.reach.arms;
    this.upFor.set(!!(left.up && right.up && left.height > HIGH && right.height > HIGH), t);
    const fresh = this.reach.take();
    if ((fresh.left || fresh.right) && t - this.grabAt > TOGETHER_MS) {
      const hand = fresh.left && fresh.right ? (this.lastHand === 'left' ? 'right' : 'left') : fresh.left ? 'left' : 'right';
      this.grabs.push(hand); this.lastHand = hand; this.grabAt = t;
    }
  }

  /** Nobody there. */
  idle(dt) { this.jog.idle(dt); this.body.takeJump(); this.grabs = []; }

  /** Everything step() in playcourse.js wants to know. Jumps and reaches are only handed over once. */
  take() {
    const { body } = this, grabs = this.grabs; this.grabs = [];
    return { lean: body.lane, pace: this.jog.pace, jump: body.takeJump(), duck: body.duck, wide: this.wideFor.on, up: this.upFor.on, grabs };
  }
}
