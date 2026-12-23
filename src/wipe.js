// The change from one screen to the next: a circle closes to a dark screen with
// the fox's (or raccoon's) face on it, the screen is swapped, and it opens again.

import { INK } from './theme.js';
import { drawFoxHead, drawRaccoonHead } from './cast.js';

const CLOSE_MS = 260, HOLD_MS = 240, OPEN_MS = 380;
const ease = (k) => k * k * (3 - 2 * k);

export class Wipe {
  constructor() { this.at = null; this.swap = null; }

  /** True until the old screen is covered: it should stop reacting to the player. */
  get closing() { return !!this.swap; }
  get busy() { return this.at !== null; }

  /** Cover the screen, call `swap` while nothing can be seen, then uncover. `covered` starts already dark. */
  start(swap, now, { covered = false } = {}) {
    if (this.swap) { this.swap = swap; return; }   // changed our mind while closing
    // Asked again while opening: carry on from how far open it is.
    const open = this.busy ? Math.max(0, now - this.at - CLOSE_MS - HOLD_MS) / OPEN_MS : 1;
    this.at = covered ? now - CLOSE_MS : now - CLOSE_MS * (1 - Math.min(1, open));
    this.swap = swap;
    this.head = Math.random() < 0.7 ? drawFoxHead : drawRaccoonHead;
  }

  update(now) {
    if (!this.busy) return;
    const t = now - this.at;
    if (this.swap && t >= CLOSE_MS) { const f = this.swap; this.swap = null; f(); }
    if (t >= CLOSE_MS + HOLD_MS + OPEN_MS) this.at = null;
  }

  draw(ctx, stage, now) {
    if (!this.busy) return;
    const { w, h, unit } = stage;
    const t = now - this.at;
    const open = t < CLOSE_MS ? 1 - t / CLOSE_MS : Math.max(0, (t - CLOSE_MS - HOLD_MS) / OPEN_MS);
    const r = ease(Math.min(1, open)) * Math.hypot(w, h) * 0.52;
    ctx.save();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2, true); ctx.fill();
    ctx.restore();
    // The face pops in as the circle shuts and is gone as it opens.
    const face = Math.max(0, 1 - r / (unit * 24));
    if (face > 0.02) this.head(ctx, w / 2, h / 2, unit * 15 * face);
  }
}
