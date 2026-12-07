// Fruit Splat: a fruit-slicing game tuned for a 4-year-old.
//  - Big, slow fruit tossed up from the bottom of the screen.
//  - Touching a fruit with either hand slices it (no speed needed).
//  - No bombs, no lives, no way to lose. One-minute rounds.
//  - Slice the big watermelon to start, and again to play another round.

import { distToSegment } from '../hands.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { drawSkeleton } from './bodycheck.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const FRUIT_RADIUS = 7.5;      // in stage units (1 unit = 1% of the short screen side)
const HAND_RADIUS = 4;
const GRAVITY = 0.6;           // fraction of screen height per second²: low = floaty
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

const FRUITS = [
  { e: '🍉', juice: '#ff3b5c' }, { e: '🍎', juice: '#ff4d4d' }, { e: '🍊', juice: '#ff9f1c' },
  { e: '🍌', juice: '#ffe14d' }, { e: '🍓', juice: '#ff2e63' }, { e: '🍇', juice: '#9b5de5' },
  { e: '🍍', juice: '#ffd23f' }, { e: '🍑', juice: '#ffa07a' }, { e: '🍋', juice: '#fff35c' },
  { e: '🥝', juice: '#8ac926' }, { e: '🍒', juice: '#d00000' }, { e: '🥥', juice: '#f1f1f1' },
];
const CHEERS = ['Yummy!', 'Wow!', 'Super!', 'Splat!', 'Amazing!', 'Juicy!', 'Awesome!', 'Yay!'];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Emoji are drawn once to an offscreen canvas and reused (much faster than fillText each frame).
const spriteCache = new Map();
function sprite(emoji, radius) {
  const size = Math.ceil(radius * 2.4);
  const key = `${emoji}@${size}`;
  if (!spriteCache.has(key)) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${Math.round(radius * 2)}px ${EMOJI_FONT}`;
    g.fillText(emoji, size / 2, size / 2 + radius * 0.08);
    spriteCache.set(key, c);
  }
  return spriteCache.get(key);
}

export class FruitGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('fruit.best') || 0);
    this.showSkeleton = false;
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.75;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;           // 'ready' | 'play' | 'done'
    this.stateT = 0;
    this.fruits = []; this.halves = []; this.particles = []; this.splats = []; this.popups = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.spawnT = 0.8; this.lastTick = null;
    if (state === 'ready') this.spawnButton('Slice the watermelon to start!');
  }

  /** A big floating watermelon used as a "button". */
  spawnButton(label, yFrac = 0.45) {
    const { w, h, unit } = this.stage;
    this.fruits.push({
      ...FRUITS[0], button: true, label,
      x: w / 2, y: h * yFrac, baseY: h * yFrac, vx: 0, vy: 0, r: unit * FRUIT_RADIUS * 1.7,
      rot: 0, spin: 0,
    });
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    const { halves, particles, splats } = this;   // keep the start-watermelon splat flying
    this.reset('play');
    Object.assign(this, { halves: halves || [], particles: particles || [], splats: splats || [] });
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start();
    this.popup('Go!', this.stage.w / 2, this.stage.h * 0.4, '#fff', 14);
  }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.stateT += dt;

    // Prompts: always while waiting; during play only if the player is lost.
    const tip = coach(pose);
    this.app.prompt.set(this.state === 'play' && pose ? '' : tip, now);

    if (this.state === 'play') {
      this.timeLeft = (this.roundEnd - now) / 1000;   // wall-clock, so slow frames don't stretch the round
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();

      // Spawning gets a little quicker through the round, and sometimes tosses two.
      const progress = 1 - this.timeLeft / ROUND_SECONDS;
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        const count = progress > 0.4 && Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < count; i++) this.toss();
        this.spawnT = 1.5 - progress * 0.6;
      }
    }
    if (this.state === 'done' && now - this.doneAt > 2500 && !this.fruits.some((f) => f.button)) {
      this.spawnButton('Slice to play again!', 0.68);
    }

    // Move fruit.
    const g = GRAVITY * h;
    for (const f of this.fruits) {
      if (f.button) { f.y = f.baseY + Math.sin(now / 500) * unit * 2; f.rot = Math.sin(now / 900) * 0.15; continue; }
      f.vy += g * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt;
    }
    this.fruits = this.fruits.filter((f) => f.button || f.y < h + f.r * 2);

    // Slice!
    const segs = this.app.hands.segments();
    for (const f of this.fruits) {
      for (const s of segs) {
        if (distToSegment(f.x, f.y, s.a, s.b) < f.r + unit * HAND_RADIUS) { this.slice(f, s); break; }
      }
    }
    this.fruits = this.fruits.filter((f) => !f.sliced);

    // Effects.
    for (const p of this.halves) { p.vy += g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt; }
    this.halves = this.halves.filter((p) => p.y < h + p.r * 2);
    for (const p of this.particles) { p.vy += g * 1.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.splats) s.life -= dt;
    this.splats = this.splats.filter((s) => s.life > 0);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  toss() {
    const { w, h, unit } = this.stage;
    const r = unit * FRUIT_RADIUS * rand(0.9, 1.15);
    const x = rand(0.15, 0.85) * w;
    const apex = rand(0.15, 0.42) * h;
    const y = h + r;
    const g = GRAVITY * h;
    const vy = -Math.sqrt(2 * g * (y - apex));
    const flight = (2 * -vy) / g;
    const vx = (rand(0.3, 0.7) * w - x) / flight;
    this.fruits.push({ ...pick(FRUITS), x, y, vx, vy, r, rot: rand(-0.5, 0.5), spin: rand(-1.5, 1.5) });
    sfx.launch();
  }

  slice(f, seg) {
    f.sliced = true;
    const { unit } = this.stage;
    const dx = seg.b.x - seg.a.x, dy = seg.b.y - seg.a.y;
    // Cut along the swipe; if the hand barely moved, pick a random diagonal cut.
    const angle = Math.hypot(dx, dy) > unit * 0.5 ? Math.atan2(dy, dx) : rand(-0.8, 0.8);
    const push = unit * 25;
    for (const side of [-1, 1]) {
      this.halves.push({
        e: f.e, x: f.x, y: f.y, r: f.r, rot: f.rot, spin: f.spin + side * 2,
        cut: angle - f.rot, side,
        vx: (f.vx || 0) * 0.5 + side * -Math.sin(angle) * push,
        vy: Math.min(f.vy || 0, 0) * 0.3 + side * Math.cos(angle) * push - unit * 10,
      });
    }
    for (let i = 0; i < 18; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(10, 45) * unit;
      this.particles.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - unit * 10,
        r: rand(0.6, 1.6) * unit, color: f.juice, life: rand(0.4, 0.9) });
    }
    this.splats.push({ x: f.x, y: f.y, r: f.r * 1.3, color: f.juice, life: 1.6, seed: Math.random() * 10 });

    if (f.button) { this.startRound(); return; }
    if (this.state !== 'play') return;
    this.score++;
    sfx.slice(this.score);
    this.popup('+1', f.x, f.y - f.r, '#fff', 6);
    if (this.score % 5 === 0) {
      sfx.cheer();
      this.popup(pick(CHEERS), this.stage.w / 2, this.stage.h * 0.3, f.juice, 12);
    }
  }

  finish() {
    this.state = 'done'; this.stateT = 0; this.doneAt = performance.now();
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('fruit.best', String(this.best)); }
    sfx.fanfare();
    // Confetti!
    const { w, h, unit } = this.stage;
    const colors = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#8ac926', '#ff9f1c', '#9b5de5'];
    for (let i = 0; i < 160; i++) {
      this.particles.push({ x: rand(0, w), y: rand(-h * 0.3, 0), vx: rand(-10, 10) * unit, vy: rand(0, 20) * unit,
        r: rand(0.8, 1.8) * unit, color: pick(colors), life: rand(2, 4), confetti: true });
    }
  }

  popup(text, x, y, color, size) { this.popups.push({ text, x, y, color, size, life: 1.1 }); }

  // -------------------------------------------------------------------------
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;

    // Soft colorful tint so the fruit pops against the camera image.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(60, 30, 140, 0.35)'); grad.addColorStop(1, 'rgba(20, 90, 140, 0.25)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

    if (pose && this.showSkeleton) drawSkeleton(ctx, this.stage, pose, { color: 'rgba(255,255,255,0.35)', width: 1 });

    // Splats (juice blobs that fade away).
    for (const s of this.splats) {
      ctx.globalAlpha = Math.min(1, s.life) * 0.55;
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.7, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 7; i++) {
        const a = s.seed + i * 2.4, d = s.r * (0.6 + 0.35 * Math.sin(s.seed * 7 + i * 3.1));
        ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, s.r * (0.12 + 0.12 * Math.abs(Math.cos(i + s.seed))), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Whole fruit.
    for (const f of this.fruits) {
      const img = sprite(f.e, f.r);
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      if (f.button) { ctx.shadowColor = '#fff'; ctx.shadowBlur = unit * 4 * (1 + Math.sin(now / 250) * 0.5); }
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
      if (f.button) this.label(ctx, f.label, w / 2, f.y - f.r * 1.35, 6.5);
    }

    // Fruit halves: the same sprite, clipped to one side of the cut line.
    for (const p of this.halves) {
      const img = sprite(p.e, p.r);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.rotate(p.cut);
      ctx.beginPath(); ctx.rect(-img.width, p.side < 0 ? -img.height : 0, img.width * 2, img.height); ctx.clip();
      ctx.rotate(-p.cut);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    }

    // Juice drops and confetti.
    for (const p of this.particles) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.fillStyle = p.color;
      if (p.confetti) ctx.fillRect(p.x, p.y, p.r * 1.6, p.r);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;

    this.app.hands.draw(ctx, now, { radius: HAND_RADIUS });

    for (const p of this.popups) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      this.label(ctx, p.text, p.x, p.y, p.size, p.color);
    }
    ctx.globalAlpha = 1;

    this.drawHud(ctx, now);
  }

  drawHud(ctx, now) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play') {
      // Score: a fruit icon and a big number.
      this.label(ctx, `🍉 ${this.score}`, unit * 14, unit * 9, 8, '#fff', 'left');
      // Time bar across the top.
      const k = Math.max(0, this.timeLeft / ROUND_SECONDS);
      const bw = w * 0.5, bx = (w - bw) / 2, by = unit * 3, bh = unit * 3;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
      ctx.fillStyle = k < 0.15 ? '#ff5fa2' : '#ffd23f'; roundRect(ctx, bx, by, Math.max(bh, bw * k), bh, bh / 2); ctx.fill();
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5) {
        ctx.globalAlpha = 0.85;
        this.label(ctx, String(secs), w / 2, h * 0.5, 30 * (1 + (this.timeLeft % 1) * 0.3), '#fff');
        ctx.globalAlpha = 1;
      }
    }
    if (this.state === 'done') {
      const pop = Math.min(1, this.stateT * 3);
      this.label(ctx, 'Great job!', w / 2, h * 0.2, 13 * pop, '#ffd23f');
      this.label(ctx, `You sliced ${this.score} fruit!`, w / 2, h * 0.2 + unit * 13, 8 * pop, '#fff');
      if (this.newBest && this.score > 0) this.label(ctx, '⭐ New best! ⭐', w / 2, h * 0.2 + unit * 23, 6, '#ffd23f');
    }
    if (this.state !== 'play' && this.best > 0)
      this.label(ctx, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  label(ctx, text, x, y, size, color = '#fff', align = 'center') {
    const u = this.stage.unit;
    ctx.save();
    ctx.font = `bold ${Math.round(size * u)}px "Comic Sans MS", "Chalkboard SE", system-ui, ${EMOJI_FONT}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * u * 0.18; ctx.strokeStyle = 'rgba(30, 10, 70, 0.9)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
