// Bubble Pop: a calm game. Bubbles float up from the bottom; pop them with any
// part of your body: hands, head, elbows, knees or feet. Some bubbles have a
// little creature inside that floats away when it's set free. Twice a round the
// raccoon floats up in a giant one: three touches pop it into lots of little bubbles.

import { distToSegment } from '../hands.js';
import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { drawRaccoon } from '../cast.js';
import { Tumble, raccoonSays, GIGGLES } from '../pranks.js';
import { coach } from '../coach.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { rand, pick, label, tint, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, scoreX, SCORE_Y } from '../ui.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const MAX_BUBBLES = 11;
const HAND_RADIUS = 4;
const BODY_RADIUS = 3;
// Head, elbows, wrists/hands, knees, ankles/feet.
const BODY_PARTS = [0, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 25, 26, 27, 28, 29, 30, 31, 32];
const RIDES = [0.25, 0.6];   // when the raccoon's giant bubble comes, as fractions of the round
const RIDE_TOUCHES = 3;
const CRITTERS = ['🐠', '🐥', '🦋', '🐞', '🐢', '🐙', '🦆', '🐝', '🐸', '⭐'];

export class BubbleGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('bubbles.best') || 0);
    this.showSkeleton = false;
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.8;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.bubbles = []; this.freed = []; this.particles = []; this.popups = []; this.rings = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.spawnT = 0; this.lastTick = null;
    this.photo = null; this.photoSaved = false;
    this.ride = null; this.rides = 0; this.tumble = null;
    if (state === 'ready') this.spawnStart(0.45, 'Pop the bubble to start!');
  }

  spawnStart(yFrac, text) {
    const { w, h, unit } = this.stage;
    this.bubbles.push({ start: true, text, x: w / 2, y: h * yFrac, baseY: h * yFrac, r: unit * (yFrac > 0.5 ? 10 : 13), hue: 200, seed: 0, vy: 0 });
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    const { particles, rings } = this;
    this.reset('play');
    Object.assign(this, { particles, rings });
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start();
    // Start with a few bubbles already on screen.
    for (let i = 0; i < 5; i++) this.spawn(rand(0.35, 0.95));
  }

  spawn(yFrac = null) {
    const { w, h, unit } = this.stage;
    const r = unit * rand(5, 9.5);
    this.bubbles.push({
      x: rand(0.08, 0.92) * w, y: yFrac === null ? h + r : h * yFrac, r,
      vy: -unit * rand(6, 11), seed: rand(0, 100), hue: rand(0, 360),
      critter: Math.random() < 0.35 ? pick(CRITTERS) : null,
    });
  }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.app.prompt.set(this.state === 'play' && pose ? '' : coach(pose), now);

    if (this.state === 'play') {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      this.spawnT -= dt;
      if (this.spawnT <= 0 && this.bubbles.length < MAX_BUBBLES) { this.spawn(); this.spawnT = rand(0.35, 0.8); }
    }
    if (this.state === 'done' && now - this.doneAt > 2500 && !this.bubbles.some((b) => b.start)) {
      this.spawnStart(0.68, 'Pop to play again!');
    }

    for (const b of this.bubbles) {
      if (b.start) { b.y = b.baseY + Math.sin(now / 600) * unit * 2; continue; }
      b.y += b.vy * dt;
      b.x += Math.sin(now / 900 + b.seed) * unit * 4 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => b.start || b.y > -b.r * 2);

    this.updateRide(dt, now);

    // Pop with hands (as swipes, so fast hands still count) or any body part.
    const segs = this.app.hands.segments();
    const parts = [];
    for (const p of this.app.poses) {
      for (const i of BODY_PARTS) if (p.points[i].visibility > 0.5) parts.push(this.stage.toScreen(p.points[i]));
    }
    const r = this.ride;
    if (r && now > r.safeUntil && (segs.some((s) => distToSegment(r.x, r.y, s.a, s.b) < r.r + unit * HAND_RADIUS)
      || parts.some((p) => Math.hypot(p.x - r.x, p.y - r.y) < r.r))) this.touchRide(now);
    for (const b of this.bubbles) {
      if (b.safeUntil > now) continue;
      const hitHand = segs.some((s) => distToSegment(b.x, b.y, s.a, s.b) < b.r + unit * HAND_RADIUS);
      const hitBody = !hitHand && !b.start && parts.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < b.r + unit * BODY_RADIUS);
      if (hitHand || hitBody) this.pop(b, now);
    }
    this.bubbles = this.bubbles.filter((b) => !b.popped);

    for (const f of this.freed) { f.y -= unit * 14 * dt; f.x += Math.sin(now / 300 + f.seed) * unit * 8 * dt; f.life -= dt; }
    this.freed = this.freed.filter((f) => f.life > 0);
    for (const r of this.rings) r.life -= dt * 3;
    this.rings = this.rings.filter((r) => r.life > 0);
    this.particles = updateParticles(this.particles, dt, h * 0.3);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  // ---- the raccoon's giant bubble --------------------------------------------
  updateRide(dt, now) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play' && !this.ride && this.rides < RIDES.length && 1 - this.timeLeft / ROUND_SECONDS > RIDES[this.rides]) {
      this.rides++;
      const r = unit * 17;
      this.ride = { x: w * pick([0.25, 0.75]), y: h + r, r, touches: 0, safeUntil: 0, wob: 0, hue: 320, seed: rand(0, 10) };
      sfx.jumpCue();
      say('Look! The raccoon is in a giant bubble! Pop it!');
    }
    const r = this.ride;
    if (r) {
      r.y -= unit * 11 * dt; r.x += Math.sin(now / 1100 + r.seed) * unit * 5 * dt;
      r.wob = Math.max(0, r.wob - dt * 2);
      if (r.y < -r.r * 1.5) this.ride = null;
    }
    if (this.tumble && !this.tumble.update(dt)) this.tumble = null;
  }

  touchRide(now) {
    const r = this.ride, { w, unit } = this.stage;
    r.touches++; r.wob = 1; r.safeUntil = now + 450;
    sfx.boing(r.touches * 2);
    if (r.touches < RIDE_TOUCHES) return;
    this.ride = null;
    this.tumble = new Tumble(this.stage, r.x, r.y, { dir: r.x > w / 2 ? -1 : 1, tall: 24 });
    raccoonSays(pick(GIGGLES));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.bubbles.push({ x: r.x + Math.cos(a) * r.r, y: r.y + Math.sin(a) * r.r, r: unit * rand(4.5, 6.5), vy: -unit * rand(3, 9),
        seed: rand(0, 100), hue: rand(0, 360), critter: Math.random() < 0.5 ? pick(CRITTERS) : null, safeUntil: now + 500 });
    }
    this.pop(r, now);
    this.popups.push({ text: 'Hee hee!', x: r.x, y: r.y - unit * 12, size: 8, life: 1.2 });
  }

  drawRide(ctx, now) {
    if (this.tumble) this.tumble.draw(ctx, now);
    const r = this.ride;
    if (!r) return;
    const { unit } = this.stage;
    const squash = 1 + Math.sin(now / 40) * 0.08 * r.wob;
    drawRaccoon(ctx, r.x, r.y + unit * 12, unit * 25, { pose: r.touches ? 'giggle' : 'wave', mood: r.wob > 0.2 ? 'laugh' : 'sly', now, lean: Math.sin(now / 600) * 0.12 });
    ctx.save(); ctx.translate(r.x, r.y); ctx.scale(squash, 2 - squash);
    drawBubble(ctx, { ...r, x: 0, y: 0 }, now);
    ctx.restore();
  }

  pop(b, now) {
    b.popped = true;
    const { unit } = this.stage;
    this.rings.push({ x: b.x, y: b.y, r: b.r, hue: b.hue, life: 1 });
    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(10, 30) * unit;
      this.particles.push({ x: b.x + Math.cos(a) * b.r, y: b.y + Math.sin(a) * b.r, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        r: rand(0.4, 0.9) * unit, color: `hsl(${b.hue}, 90%, 80%)`, life: rand(0.3, 0.6) });
    }
    if (b.critter) this.freed.push({ e: b.critter, x: b.x, y: b.y, r: b.r * 0.6, life: 2, seed: rand(0, 10) });
    if (b.start) { sfx.pop(0); this.startRound(); return; }
    if (this.state !== 'play') return;
    this.app.photos.snap(now);
    this.score++;
    sfx.pop(this.score);
    if (this.score % 10 === 0) { sfx.cheer(); this.popups.push({ text: pick(['Pop pop pop!', 'Wow!', 'Bubbly!', 'Super!']), x: this.stage.w / 2, y: this.stage.h * 0.3, size: 11, life: 1.2 }); }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.bubbles = this.bubbles.filter((b) => b.start);
    this.ride = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('bubbles.best', String(this.best)); }
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('bubbles', { score: this.score });
    this.app.photos.save(this.photo, 'bubbles').then((f) => { this.photoSaved = !!f; });
  }

  // -------------------------------------------------------------------------
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(40, 80, 170, 0.35)', 'rgba(40, 160, 200, 0.3)');
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });

    for (const b of this.bubbles) {
      drawBubble(ctx, b, now);
      if (b.critter) drawEmoji(ctx, b.critter, b.x, b.y, b.r * 0.5, Math.sin(now / 400 + b.seed) * 0.2);
      if (b.start) label(ctx, this.stage, b.text, w / 2, this.state === 'done' ? b.y + b.r + unit * 5 : b.y - b.r - unit * 6, this.state === 'done' ? 5 : 6.5);
    }
    this.drawRide(ctx, now);
    for (const r of this.rings) {
      ctx.save(); ctx.globalAlpha = r.life;
      ctx.strokeStyle = `hsl(${r.hue}, 90%, 85%)`; ctx.lineWidth = unit * 0.8 * r.life;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (1.4 - 0.4 * r.life), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    for (const f of this.freed) {
      ctx.save(); ctx.globalAlpha = Math.min(1, f.life);
      drawEmoji(ctx, f.e, f.x, f.y, f.r, Math.sin(now / 200 + f.seed) * 0.3);
      ctx.restore();
    }
    drawParticles(ctx, this.particles);
    this.app.hands.draw(ctx, now, { radius: HAND_RADIUS });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, '#ffd23f');
      ctx.restore();
    }

    if (this.state === 'play') {
      drawBubble(ctx, { x: scoreX(this.stage) + unit * 4, y: unit * SCORE_Y, r: unit * 4, hue: (now / 20) % 360, seed: 0 }, now);
      label(ctx, this.stage, String(this.score), scoreX(this.stage) + unit * 10, unit * SCORE_Y, 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You popped ${this.score} bubbles!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}

function drawBubble(ctx, b, now) {
  const wob = 1 + Math.sin(now / 250 + b.seed) * 0.03;
  const rx = b.r * wob, ry = b.r / wob;
  ctx.save();
  ctx.translate(b.x, b.y);
  const g = ctx.createRadialGradient(-rx * 0.3, -ry * 0.3, rx * 0.1, 0, 0, rx);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.75, `hsla(${b.hue}, 90%, 75%, 0.15)`);
  g.addColorStop(1, `hsla(${(b.hue + 60) % 360}, 90%, 80%, 0.55)`);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `hsla(${(b.hue + now / 10) % 360}, 90%, 85%, 0.8)`; ctx.lineWidth = Math.max(1.5, b.r * 0.05);
  ctx.stroke();
  // Shine
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(2, b.r * 0.08); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, b.r * 0.7, Math.PI * 1.1, Math.PI * 1.4); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(b.r * 0.35, -b.r * 0.45, b.r * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
