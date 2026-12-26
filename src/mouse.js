// The mouse, for the grown-up at the laptop.
//  - A click on any round button presses it straight away (no holding).
//  - Anywhere else, a held-down mouse button works like one more hand: it can
//    slice the watermelon, pop a bubble, or drag a letter to its place.
// Touch screens work the same way.

import { swingForce } from './swing.js';

const BODY = 13;         // about how many stage units one "body size" is, to judge how hard a drag is
const AWAKE_MS = 2000;   // the pointer hides after sitting still this long

export class Mouse {
  constructor(stage) {
    this.stage = stage;
    this.x = this.y = 0;
    this.down = false;      // held down right now
    this.clicked = false;   // pressed since the last frame
    this.over = false;      // on top of a button this frame
    this.movedAt = -Infinity;
    this.last = null;       // where the "hand" was last frame, while pressed

    const move = (e) => { this.x = e.clientX; this.y = e.clientY; this.movedAt = performance.now(); };
    addEventListener('pointermove', move);
    addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest?.('#start, #debug')) return;
      move(e);
      this.down = this.clicked = true;
    });
    const up = () => { this.down = false; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
  }

  get awake() { return this.down || performance.now() - this.movedAt < AWAKE_MS; }

  /** A button took this press, so it shouldn't also slice, pop or grab anything. */
  take() { this.down = this.clicked = false; this.segment = null; }

  /** Call at the start of each frame. A very quick click still counts for one frame. */
  beginFrame(dt) {
    this.over = false;
    if (!this.down && !this.clicked) { this.last = this.segment = null; return; }
    const b = { x: this.x, y: this.y }, a = this.last || b;
    const speed = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.001, dt) / this.stage.unit;
    // It counts as player 1's hand, but its own one, so it can hold a letter while they hold another.
    this.segment = { player: 0, side: 'mouse', a, b, speed, force: swingForce(speed / BODY) };
    this.last = b;
  }

  /** Call at the end of each frame. */
  endFrame() { this.clicked = false; }
}
