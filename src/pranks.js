// Bits shared by the raccoon's pranks. Every prank follows the same rules: it's
// announced, touching her (or carrying on playing) foils it, it goes away by
// itself after a few seconds, and it never costs points.

import { sfx } from './audio.js';
import { say } from './speech.js';
import { drawRaccoon, drawPaw } from './cast.js';
import { pick, label } from './ui.js';

/** The raccoon's own voice: higher and quicker than the narrator's. */
export const raccoonSays = (text) => say(text, { pitch: 1.5, rate: 1 });
export const GIGGLES = ['Hee hee! You got me!', 'Ha ha! That tickles!', 'Whee! Good one!'];

/** The raccoon laughing as she tumbles off the bottom of the screen. */
export class Tumble {
  constructor(stage, x, y, { dir = 1, tall = 26, splat = null } = {}) {
    Object.assign(this, { stage, x, y, dir, tall, splat, vx: dir * stage.unit * 12, vy: -stage.h * 0.4, rot: 0 });
  }
  /** Returns false once she's out of sight. */
  update(dt) {
    this.vy += this.stage.h * 0.75 * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.dir * 2.4 * dt;
    return this.y < this.stage.h + this.stage.unit * 40;
  }
  draw(ctx, now) {
    const { unit } = this.stage;
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rot);
    drawRaccoon(ctx, 0, unit * this.tall * 0.5, unit * this.tall, { pose: 'cheer', mood: 'laugh', splat: this.splat, now });
    ctx.restore();
  }
}

const HUG_AFTER_MS = 3500;    // let the question be heard first
const HUG_MS = 9000;          // she gives up after this
const TICKLE_S = 0.35;

/**
 * For the learning games: the raccoon pops up behind one of the tiles and hugs
 * it, so it can't be picked up until a hand tickles her. She picks a tile at
 * random, so it says nothing about the right answer.
 */
export class TileThief {
  constructor(app, noun) { this.app = app; this.noun = noun; this.clear(); }

  /** Forget everything (a new screen). */
  clear() {
    if (this.tile) this.tile.stolen = false;
    this.tile = null; this.state = 'idle'; this.rise = 0; this.dueAt = Infinity; this.words = '';
  }

  /** Call for each new question; `on` is whether she turns up in this one. */
  plan(on) { this.clear(); this.dueAt = on ? performance.now() + HUG_AFTER_MS : Infinity; }

  /** Call when the question is solved: she lets go and leaves. */
  leave() { this.dueAt = Infinity; if (this.state === 'hug') this.letGo('Hee hee!'); }

  /** Is there space above tile `t` for her head, clear of other tiles and the Quit button? */
  hasRoom(t, tiles) {
    const { w, h, unit } = this.app.stage;
    if (t.home.y < h * 0.4 && t.home.x < w * 0.2) return false;
    return !tiles.some((o) => o !== t && !o.done && !o.placed && Math.abs(o.home.x - t.home.x) < unit * 18 && o.home.y < t.home.y && t.home.y - o.home.y < unit * 33);
  }

  letGo(words) {
    this.tile.stolen = false; this.tile.hoverMs = 0;
    this.words = words; this.state = 'leave'; this.at = performance.now();
  }

  update(dt, now, tiles) {
    const { unit } = this.app.stage;
    if (this.state === 'idle' && now > this.dueAt && !tiles.some((t) => t.heldBy || t.hoverMs > 0)) {
      const free = tiles.filter((t) => !t.done && !t.placed);
      if (!free.length) return;
      const roomy = free.filter((t) => this.hasRoom(t, tiles));
      this.dueAt = Infinity;
      this.tile = pick(roomy.length ? roomy : free); this.tile.stolen = true;
      this.state = 'hug'; this.at = now; this.tickle = 0; this.words = 'Mine!';
      sfx.jumpCue();
      say(`Uh oh! The raccoon took a ${this.noun}! Tickle her!`);
    } else if (this.state === 'hug') {
      const t = this.tile;
      this.touching = this.app.hands.segments().some((s) => Math.hypot(s.b.x - t.x, s.b.y - (t.y - unit * 5)) < unit * 14);
      if (now - this.at > 500) this.tickle = Math.max(0, this.tickle + (this.touching ? dt : -dt * 0.3));
      if (this.tickle > TICKLE_S) { this.letGo('Hee hee!'); sfx.boing(5); raccoonSays(pick(GIGGLES)); }
      else if (now - this.at > HUG_MS) this.letGo('OK, you have it!');
    } else if (this.state === 'leave' && now - this.at > 1100) {
      this.state = 'idle'; this.tile = null; this.rise = 0;
    }
    const up = this.state === 'hug' || (this.state === 'leave' && now - this.at < 800);
    this.rise += ((up ? 1 : 0) - this.rise) * Math.min(1, dt * 9);
  }

  /** Behind the tiles. */
  draw(ctx, now) {
    if (!this.tile || this.rise < 0.05) return;
    const { stage } = this.app, { unit } = stage;
    const t = this.tile, laugh = this.state === 'leave' || this.touching;
    drawRaccoon(ctx, t.x, t.y + unit * 6, unit * 32 * this.rise, { pose: 'stand', mood: laugh ? 'laugh' : 'sly', tail: true, now, lean: Math.sin(now / (laugh ? 60 : 260)) * 0.06 });
  }

  /** In front of the tiles: her paws around the tile, and what she says. */
  drawFront(ctx, now) {
    if (!this.tile || this.rise < 0.05) return;
    const { stage } = this.app, { unit } = stage;
    const t = this.tile;
    if (this.state === 'hug') for (const k of [-1, 1]) drawPaw(ctx, t.x + k * unit * 6, t.y + unit * 1.5, unit * 1.9 * this.rise);
    const up = t.y > stage.h * 0.45;   // keep the words on the screen for tiles near the top
    label(ctx, stage, this.words, Math.min(stage.w - unit * 16, Math.max(unit * 16, t.x)), t.y + unit * (up ? -29 : 14), 4.6 * this.rise, '#ff9fc8');
  }
}
