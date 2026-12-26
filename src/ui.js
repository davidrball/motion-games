// Drawing helpers and widgets shared by every game.

import { sfx } from './audio.js';
import { EMOJI_FONT, FONT, INK } from './theme.js';
import { ICONS } from './icons.js';

export const PARTY_COLORS = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#8ac926', '#ff9f1c', '#9b5de5'];
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Emoji are drawn once to an offscreen canvas and reused (much faster than fillText each frame).
// Ones we have our own drawing for (see icons.js) use that instead.
const spriteCache = new Map();
export function sprite(emoji, radius) {
  const size = Math.max(4, Math.ceil(radius * 2.4));
  const key = `${emoji}@${size}`;
  if (!spriteCache.has(key)) {
    if (spriteCache.size > 400) spriteCache.clear();
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    if (ICONS[emoji]) {
      g.lineJoin = g.lineCap = 'round';
      g.translate(size / 2, size / 2); g.scale(size / 2.4, size / 2.4);
      ICONS[emoji](g);
    } else {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${Math.round(size / 1.2)}px ${EMOJI_FONT}`;
      g.fillText(emoji, size / 2, size / 2 + size * 0.035);
    }
    spriteCache.set(key, c);
  }
  return spriteCache.get(key);
}

export function drawEmoji(ctx, emoji, x, y, radius, rot = 0) {
  // Round the size so growing sprites (like an incoming ball) reuse cached canvases.
  const img = sprite(emoji, Math.max(2, Math.round(radius / 2) * 2));
  const s = (radius * 2.4) / img.width;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
}

/** Big outlined cartoon text. `size` is in stage units. */
export function label(ctx, stage, text, x, y, size, color = '#fff', align = 'center') {
  const u = stage.unit;
  ctx.save();
  ctx.font = `bold ${Math.round(size * u)}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * u * 0.18; ctx.strokeStyle = 'rgba(30, 10, 70, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Soft colorful tint over the camera so game art pops. */
export function tint(ctx, stage, top = 'rgba(60, 30, 140, 0.35)', bottom = 'rgba(20, 90, 140, 0.25)') {
  const grad = ctx.createLinearGradient(0, 0, 0, stage.h);
  grad.addColorStop(0, top); grad.addColorStop(1, bottom);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, stage.w, stage.h);
}

/** Shrinking time bar across the top of the screen, plus a big 5-4-3-2-1. */
export function drawTimer(ctx, stage, timeLeft, total) {
  const { w, h, unit } = stage;
  const k = Math.max(0, timeLeft / total);
  const bw = w * 0.5, bx = (w - bw) / 2, by = unit * 3, bh = unit * 3;
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
  ctx.fillStyle = k < 0.15 ? '#ff5fa2' : '#ffd23f'; roundRect(ctx, bx, by, Math.max(bh, bw * k), bh, bh / 2); ctx.fill();
  // Last five seconds: a small number on the time bar, so it never hides the game.
  const secs = Math.ceil(timeLeft);
  if (secs <= 5 && secs > 0) {
    ctx.save(); ctx.globalAlpha = 0.9;
    label(ctx, stage, String(secs), w / 2, by + bh / 2 + unit * 0.5, 7 * (1 + (timeLeft % 1) * 0.25), '#ff5fa2');
    ctx.restore();
  }
}

export function confetti(particles, stage, n = 160) {
  const { w, h, unit } = stage;
  for (let i = 0; i < n; i++) {
    particles.push({ x: rand(0, w), y: rand(-h * 0.3, 0), vx: rand(-10, 10) * unit, vy: rand(0, 20) * unit,
      r: rand(0.8, 1.8) * unit, color: pick(PARTY_COLORS), life: rand(2, 4), confetti: true });
  }
}

/** Simple particle list: juice drops, sparkles and confetti. */
export function updateParticles(list, dt, gravity) {
  for (const p of list) { p.vy += gravity * (p.confetti ? 0.25 : 1.5) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  return list.filter((p) => p.life > 0);
}
export function drawParticles(ctx, list) {
  for (const p of list) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.fillStyle = p.color;
    if (p.confetti) ctx.fillRect(p.x, p.y, p.r * 1.6, p.r);
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

// The top-left button (Back on the menu, Quit in a game) is always in the same
// spot: in from the very corner, so a small child can reach it.
export const CORNER = { x: 0.08, y: 0.19, r: 7.5, corner: 'left', fresh: true, color: '#ff5fa2' };
/** Where scores start, just right of the corner button. */
export const scoreX = (stage) => stage.w * CORNER.x + stage.unit * (CORNER.r + 3.5);
export const SCORE_Y = 11;   // stage units: clear of the time bar

/**
 * A big round button you "press" by holding a hand over it, or by clicking it
 * with the mouse. A ring fills up while a hand is inside; when it's full the
 * button fires. Kids can't accidentally trigger it with a quick swipe.
 *   repeat: can be pressed again and again
 *   corner: 'left' or 'right' for a button near a top corner: a hand anywhere
 *           between it and the corner counts too, so reaching too far still works
 *   fresh:  a hand that was already there when the button appeared doesn't
 *           count until it has moved away once
 */
export class HoldButton {
  constructor({ emoji, text = '', x, y, r = 11, holdMs = 1100, color = '#ffd23f', onSelect, repeat = false, corner = null, fresh = false }) {
    Object.assign(this, { emoji, text, x, y, r, holdMs, color, onSelect, repeat, corner, fresh });
    this.progress = 0; this.hover = false; this.shownAt = 0;
    this.pointed = false;   // the mouse is on it
    this.reset();
  }

  /** x, y are fractions of the screen; r is in stage units. */
  center(stage) { return { x: this.x * stage.w, y: this.y * stage.h, r: this.r * stage.unit }; }

  update(dt, hands, stage) {
    const c = this.center(stage);
    const reach = stage.unit * 3;   // a little forgiveness around the edge
    if (this.click(hands.mouse, c)) return;
    this.hover = hands.handSegments().some((s) => {
      let dx = s.b.x - c.x, dy = s.b.y - c.y;
      if (this.corner) { dy = Math.max(0, dy); dx = this.corner === 'left' ? Math.max(0, dx) : Math.min(0, dx); }
      return Math.hypot(dx, dy) < c.r + reach;
    });
    if (!this.hover) this.armed = true;
    if (!this.armed) this.hover = false;
    if (this.fired) { if (this.repeat && !this.hover) { this.progress = 0; this.fired = false; } return; }
    const was = this.progress;
    this.progress = this.hover ? Math.min(1, this.progress + (dt * 1000) / this.holdMs) : Math.max(0, this.progress - dt * 2);
    if (this.hover && was === 0) sfx.tick();
    if (this.progress >= 1) this.fire();
  }

  fire() { this.fired = true; sfx.cheer(); this.onSelect?.(); }

  /** Press it with the mouse. Returns true if that just happened. */
  click(mouse, c) {
    this.pointed = !!mouse?.awake && Math.hypot(mouse.x - c.x, mouse.y - c.y) < c.r * 1.1;
    if (!this.pointed) return false;
    mouse.over = true;
    // The second half of a double-click shouldn't press whatever just appeared there.
    if (!mouse.clicked || (!this.repeat && (this.fired || performance.now() - this.resetAt < 350))) return false;
    mouse.take();
    this.fire();
    return true;
  }

  /** Ready to be pressed again; it pops in as if new. */
  reset() { this.progress = 0; this.fired = false; this.shownAt = 0; this.armed = !this.fresh; this.resetAt = performance.now(); }

  draw(ctx, stage, now) {
    const { x, y, r } = this.center(stage);
    const u = stage.unit;
    // Pop in, one after another from left to right.
    this.shownAt ||= now + this.x * 180;
    const k = Math.min(1, Math.max(0, (now - this.shownAt) / 280)), pop = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
    if (pop <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop); ctx.translate(-x, -y);
    const bob = this.hover || this.pointed ? 1.08 : 1 + Math.sin(now / 600 + this.x * 10) * 0.03;
    ctx.save();
    // A solid coloured disc with a white rim, a dark edge underneath and a soft shine.
    const disc = (cy, rr) => { ctx.beginPath(); ctx.arc(x, cy, rr, 0, Math.PI * 2); };
    ctx.fillStyle = INK; disc(y + r * 0.09, r * bob + u * 0.7); ctx.fill();
    ctx.fillStyle = '#fff'; disc(y, r * bob + u * 0.3); ctx.fill();
    ctx.fillStyle = this.color; disc(y, r * bob - u * 0.5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; disc(y - r * 0.08, r * bob * 0.8); ctx.fill();
    if (this.progress > 0) {
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = u * 2.4; ctx.lineCap = 'round';
      ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = u * 3;
      ctx.beginPath(); ctx.arc(x, y, r * bob + u * 1.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.progress); ctx.stroke();
    }
    ctx.restore();
    drawEmoji(ctx, this.emoji, x, y, r * 0.72 * bob);
    if (this.text) label(ctx, stage, this.text, x, y + r + u * 5, Math.max(4, this.r * 0.42));
    ctx.restore();
  }
}
