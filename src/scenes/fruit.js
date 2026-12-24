// Fruit Splat: a fruit-slicing game tuned for a 4-year-old.
//  - Big, slow fruit tossed up from the bottom of the screen.
//  - Touching a fruit with either hand slices it (no speed needed).
//  - Twice a round the raccoon floats by in a stolen watermelon. Tickle her with
//    a hand and it bursts into more fruit; if nobody does, she just drifts off.
//  - No bombs, no lives, no way to lose. One-minute rounds.
//  - Slice the big watermelon to start, and again to play another round.

import { distToSegment } from '../hands.js';
import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { drawRaccoon } from '../cast.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { INK } from '../theme.js';
import { coach } from '../coach.js';
import { drawSkeleton } from './bodycheck.js';
import { sprite, rand, pick, label, drawTimer, confetti, HoldButton, scoreX, SCORE_Y } from '../ui.js';
import { drawResults } from '../photo.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const FRUIT_RADIUS = 7.5;      // in stage units (1 unit = 1% of the short screen side)
const HAND_RADIUS = 4;
const GRAVITY = 0.6;           // fraction of screen height per second²: low = floaty

const HEISTS = [0.25, 0.6];   // when the raccoon comes by, as fractions of the round
const HEIST_SECONDS = 10;     // how long she takes to float across
const TICKLE_SECONDS = 0.45;  // how long a hand has to be on her

const FRUITS = [
  { e: '🍉', juice: '#ff3b5c' }, { e: '🍎', juice: '#ff4d4d' }, { e: '🍊', juice: '#ff9f1c' },
  { e: '🍌', juice: '#ffe14d' }, { e: '🍓', juice: '#ff2e63' }, { e: '🍇', juice: '#9b5de5' },
  { e: '🍍', juice: '#ffd23f' }, { e: '🍑', juice: '#ffa07a' }, { e: '🍋', juice: '#fff35c' },
  { e: '🥝', juice: '#8ac926' }, { e: '🍒', juice: '#d00000' }, { e: '🥥', juice: '#f1f1f1' },
];
const CHEERS = ['Yummy!', 'Wow!', 'Super!', 'Splat!', 'Amazing!', 'Juicy!', 'Awesome!', 'Yay!'];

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
    this.photo = null; this.photoSaved = false;
    this.thief = null; this.heists = 0; this.tickled = 0;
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
    this.app.photos.clear();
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
    this.updateThief(dt, now);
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
      if (f.safeUntil > now) continue;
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
    const x = rand(0.08, 0.92) * w;
    const apex = rand(0.15, 0.42) * h;
    const y = h + r;
    const g = GRAVITY * h;
    const vy = -Math.sqrt(2 * g * (y - apex));
    const flight = (2 * -vy) / g;
    const land = Math.min(0.95 * w, Math.max(0.05 * w, x + rand(-0.25, 0.25) * w));   // can stay near the edges
    const vx = (land - x) / flight;
    this.fruits.push({ ...pick(FRUITS), x, y, vx, vy, r, rot: rand(-0.5, 0.5), spin: rand(-1.5, 1.5) });
    sfx.launch();
  }

  // ---- the raccoon's watermelon heist ---------------------------------------
  updateThief(dt, now) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play' && !this.thief && this.heists < HEISTS.length && 1 - this.timeLeft / ROUND_SECONDS > HEISTS[this.heists]) {
      this.heists++;
      this.thief = { dir: Math.random() < 0.5 ? 1 : -1, t: 0, tickle: 0, state: 'float', x: -w, y: 0 };
      sfx.jumpCue();
      say('Hey! The raccoon took the watermelon! Tickle her!');
      this.popup('Tickle the raccoon!', w / 2, h * 0.26, '#ff9fc8', 8, 2.4);
    }
    const r = this.thief;
    if (!r) return;
    r.t += dt;
    if (r.state === 'float') {
      const k = r.t / HEIST_SECONDS, edge = unit * 20;
      const across = -edge + (w + edge * 2) * k;
      r.x = r.dir > 0 ? across : w - across;
      r.y = h * 0.5 + Math.sin(r.t * 1.7) * h * 0.05;
      r.touching = this.app.hands.segments().some((s) => distToSegment(r.x, r.y - unit * 6, s.a, s.b) < unit * 16);
      r.tickle = Math.max(0, r.tickle + (r.touching ? dt : -dt * 0.3));
      if (r.touching && now - (r.giggleAt || 0) > 180) { r.giggleAt = now; sfx.boing(Math.floor(r.tickle * 12)); }
      if (r.tickle > TICKLE_SECONDS) this.burstThief(r);
      else if (k >= 1) this.thief = null;
    } else {   // tumbling down after being tickled
      r.vy += GRAVITY * h * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.rot += r.dir * 2.2 * dt;
      if (r.y > h + unit * 40) this.thief = null;
    }
  }

  burstThief(r) {
    const { h, unit } = this.stage;
    Object.assign(r, { state: 'fall', vx: -r.dir * unit * 8, vy: -h * 0.42, rot: 0 });
    this.tickled++;
    this.app.photos.snap();
    sfx.slice(5); sfx.cheer();
    raccoonSays(pick(GIGGLES));
    this.popup('Hee hee!', r.x, r.y - unit * 24, '#ff9fc8', 9);
    this.splats.push({ x: r.x, y: r.y, r: unit * 14, color: '#ff3b5c', life: 1.6, seed: Math.random() * 10 });
    for (let i = 0; i < 40; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 65) * unit;
      this.particles.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - unit * 15, r: rand(0.6, 1.8) * unit, color: pick(['#ff3b5c', '#ff7a8f', '#2fa84f']), life: rand(0.5, 1.1) });
    }
    // The loot spills out: a shower of fruit to slice, tossed clear of the hand that did the tickling.
    for (let i = 0; i < 5; i++) {
      this.fruits.push({ ...pick(FRUITS), x: r.x + (i - 2) * unit * 7, y: r.y, vx: (i - 2) * unit * 15, vy: -h * rand(0.5, 0.68),
        r: unit * FRUIT_RADIUS * 0.85, rot: rand(-0.5, 0.5), spin: rand(-2, 2), safeUntil: performance.now() + 450 });
    }
  }

  drawThief(ctx, now) {
    const r = this.thief;
    if (!r) return;
    const { unit } = this.stage;
    const falling = r.state === 'fall';
    ctx.save(); ctx.translate(r.x, r.y);
    if (falling) {
      ctx.rotate(r.rot);
      drawRaccoon(ctx, 0, unit * 16, unit * 28, { pose: 'cheer', mood: 'laugh', splat: '#ff3b5c', now });
      ctx.restore();
      return;
    }
    ctx.rotate(Math.sin(r.t * 1.7 + 1) * 0.1 + (r.touching ? Math.sin(now / 35) * 0.06 : 0));
    drawRaccoon(ctx, 0, unit * 9, unit * 28, { pose: r.touching ? 'giggle' : 'wave', mood: r.touching ? 'laugh' : 'sly', legs: false, tail: false, now });
    // Half a watermelon for a boat.
    const R = unit * 14;
    ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = unit * 0.8;
    const rind = new Path2D(); rind.ellipse(0, 0, R, R * 0.85, 0, 0, Math.PI); rind.closePath();
    ctx.fillStyle = '#2fa84f'; ctx.fill(rind);
    ctx.save(); ctx.clip(rind);
    ctx.strokeStyle = '#1d7a38'; ctx.lineWidth = unit * 1.3;
    for (const x of [-0.6, -0.2, 0.2, 0.6]) { ctx.beginPath(); ctx.moveTo(x * R * 1.25, 0); ctx.quadraticCurveTo(x * R * 1.1, R * 0.5, x * R * 0.4, R); ctx.stroke(); }
    ctx.restore();
    ctx.stroke(rind);
    ctx.fillStyle = '#ff4a63'; ctx.beginPath(); ctx.roundRect(-R, -unit * 1.6, R * 2, unit * 3.2, unit * 1.6); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  slice(f, seg) {
    f.sliced = true;
    const { unit } = this.stage;
    const dx = seg.b.x - seg.a.x, dy = seg.b.y - seg.a.y;
    // Cut along the swipe; if the hand barely moved, pick a random diagonal cut.
    const angle = Math.hypot(dx, dy) > unit * 0.5 ? Math.atan2(dy, dx) : rand(-0.8, 0.8);
    const power = 1 + (seg.force || 0);   // a hard swipe makes a bigger splat
    const push = unit * 25 * power;
    for (const side of [-1, 1]) {
      this.halves.push({
        e: f.e, x: f.x, y: f.y, r: f.r, rot: f.rot, spin: f.spin + side * 2,
        cut: angle - f.rot, side,
        vx: (f.vx || 0) * 0.5 + side * -Math.sin(angle) * push,
        vy: Math.min(f.vy || 0, 0) * 0.3 + side * Math.cos(angle) * push - unit * 10,
      });
    }
    for (let i = 0; i < 18 * power; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(10, 45) * unit * power;
      this.particles.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - unit * 10,
        r: rand(0.6, 1.6) * unit, color: f.juice, life: rand(0.4, 0.9) });
    }
    this.splats.push({ x: f.x, y: f.y, r: f.r * 1.3 * (0.6 + 0.4 * power), color: f.juice, life: 1.6, seed: Math.random() * 10 });

    if (f.button) { this.startRound(); return; }
    if (this.state !== 'play') return;
    this.app.photos.snap();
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
    if (this.thief?.state === 'float') this.thief = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('fruit.best', String(this.best)); }
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('fruit', { score: this.score });
    this.app.photos.save(this.photo, 'fruit').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size, life = 1.1) { this.popups.push({ text, x, y, color, size, life }); }

  // -------------------------------------------------------------------------
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;

    // Soft colorful tint so the fruit pops against the camera image.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(60, 30, 140, 0.35)'); grad.addColorStop(1, 'rgba(20, 90, 140, 0.25)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });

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

    this.drawThief(ctx, now);

    // Whole fruit.
    for (const f of this.fruits) {
      const img = sprite(f.e, f.r);
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      if (f.button) { ctx.shadowColor = '#fff'; ctx.shadowBlur = unit * 4 * (1 + Math.sin(now / 250) * 0.5); }
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
      if (f.button) this.label(ctx, f.label, w / 2, f.y - f.r * 1.35, this.state === 'done' ? 4 : 6.5);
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
      this.label(ctx, `🍉 ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You sliced ${this.score} fruit!`, newBest: this.newBest && this.score > 0,
        sinceMs: performance.now() - this.doneAt, photo: this.photo, saved: this.photoSaved,
        raccoon: this.tickled ? { pose: 'cheer', mood: 'laugh', splat: '#ff3b5c' } : undefined });
    }
    if (this.state !== 'play' && this.best > 0)
      this.label(ctx, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  label(ctx, text, x, y, size, color, align) { label(ctx, this.stage, text, x, y, size, color, align); }
}
