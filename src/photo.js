// Action photos: games call snap() when something exciting happens (a slice,
// a save, a pop). At the end of a round we pick one, show it as a polaroid,
// and save it to the photos/ folder next to the game (via serve.py).

import { rand, label } from './ui.js';
import { FONT } from './theme.js';
import { drawFox, drawRaccoon, drawGrass } from './cast.js';

const MAX_SHOTS = 8;
const MIN_GAP_MS = 1200;
const PHOTO_WIDTH = 960;

export class PhotoBooth {
  constructor(stage) {
    this.stage = stage;
    this.shots = [];
    this.lastSnap = 0;
  }

  clear() { this.shots.forEach((b) => b.close?.()); this.shots = []; this.lastSnap = 0; }

  /**
   * Copy what's on screen right now (call from update(), so it's the frame of the action).
   * createImageBitmap copies on the GPU in the background, so the game doesn't
   * stutter at the exciting moment the way a synchronous canvas copy can.
   */
  snap(now = performance.now()) {
    if (now - this.lastSnap < MIN_GAP_MS) return;
    this.lastSnap = now;
    const src = this.stage.canvas;
    if (!src.width) return;
    const resizeHeight = Math.round((PHOTO_WIDTH * src.height) / src.width);
    createImageBitmap(src, { resizeWidth: PHOTO_WIDTH, resizeHeight, resizeQuality: 'medium' })
      .then((bmp) => {
        if (this.shots.length >= MAX_SHOTS) this.shots.splice(Math.floor(rand(0, MAX_SHOTS)), 1)[0].close?.();
        this.shots.push(bmp);
      })
      .catch((err) => console.warn('Could not take photo', err));
  }

  /** Pick a photo for the end of the round (null if nothing happened). Returns a canvas. */
  pick() {
    if (!this.shots.length) return null;
    // Later shots tend to be livelier, so lean towards them.
    const i = Math.min(this.shots.length - 1, Math.floor(Math.sqrt(Math.random()) * this.shots.length));
    const bmp = this.shots[i];
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return c;
  }

  /** Save to photos/ on this computer. Resolves to the saved file name, or null. */
  async save(canvas, game) {
    if (!canvas) return null;
    try {
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
      const r = await fetch(`/photos?game=${encodeURIComponent(game)}`, { method: 'POST', body: blob });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()).file;
    } catch (err) {
      console.warn('Could not save photo', err);
      return null;
    }
  }

  /** Draw a tilted polaroid of `canvas` centred at (x, y), `width` px wide. */
  drawPolaroid(ctx, canvas, x, y, width, { tilt = 0.06, caption = '', appear = 1 } = {}) {
    if (!canvas) return;
    const u = this.stage.unit;
    const pw = width, ph = (width * canvas.height) / canvas.width;
    const pad = pw * 0.05, bottom = pw * 0.16;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(tilt * appear); ctx.scale(appear, appear);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = u * 3; ctx.shadowOffsetY = u;
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(-pw / 2 - pad, -ph / 2 - pad, pw + pad * 2, ph + pad + bottom);
    ctx.shadowColor = 'transparent';
    ctx.drawImage(canvas, -pw / 2, -ph / 2, pw, ph);
    if (caption) {
      ctx.fillStyle = '#2b1d6b';
      ctx.font = `bold ${Math.round(bottom * 0.45)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(caption, 0, ph / 2 + bottom / 2);
    }
    ctx.restore();
  }
}

/**
 * Shared end-of-round screen: big title, a line of text, "New best", and the
 * action photo on the right. The fox celebrates and the raccoon giggles along
 * the bottom; `raccoon` changes how (e.g. { pose: 'cheer', splat: '#ff3b5c' }).
 */
export function drawResults(ctx, app, { line, newBest, sinceMs, photo, saved, raccoon }) {
  const { stage } = app;
  const { w, h, unit } = stage;
  const pop = Math.min(1, sinceMs / 330);
  const cx = photo ? w * 0.36 : w / 2;
  const now = performance.now();
  // They run in from the two sides: the fox jumping for joy, the raccoon already planning her next prank.
  const run = 1 - (1 - Math.min(1, sinceMs / 700)) ** 3;
  const jump = run === 1 && !app.stickers.reveal ? Math.abs(Math.sin(now / 260)) * unit * 3 : 0;
  drawGrass(ctx, stage, 6 * run);
  drawFox(ctx, w * (-0.12 + 0.35 * run), h * 0.975 - jump, unit * 34, { pose: 'cheer', mood: 'joy', now });
  drawRaccoon(ctx, w * (1.12 - 0.29 * run), h * 0.975, unit * 29, { pose: 'giggle', mood: 'sly', now, flip: true, ...raccoon });
  if (app.settings.players === 2) line = line.replace(/^You /, 'Together you ');
  label(ctx, stage, 'Great job!', cx, h * 0.2, 13 * pop, '#ffd23f');
  label(ctx, stage, line, cx, h * 0.2 + unit * 13, (photo ? 6 : 7) * pop, '#fff');
  if (newBest) label(ctx, stage, '⭐ New best! ⭐', cx, h * 0.2 + unit * 22, 6, '#ffd23f');
  if (photo) {
    const appear = Math.min(1, Math.max(0, (sinceMs - 600) / 400));
    app.photos.drawPolaroid(ctx, photo, w * 0.77, h * 0.42, w * 0.3, { caption: saved ? '📸 Saved!' : '📸', appear });
  }
}
