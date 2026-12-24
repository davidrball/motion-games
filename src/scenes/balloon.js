// Balloon Tennis: keep a slow, floaty balloon up in the air by bopping it with
// your hands (or your head!). Counts every bop and cheers every 10 in a row.
// If it touches the floor it just bounces and the streak starts again; there's
// no way to lose. A hard swat smacks it up into the ceiling; a gentle one floats it. With two players there are two balloons. Twice a round the
// raccoon grabs the string and dangles from it; a few bops shake her off.

import { distToSegment } from '../hands.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { say } from '../speech.js';
import { drawRaccoon } from '../cast.js';
import { swingLevel, FOLLOW_S } from '../swing.js';
import { Tumble, raccoonSays, GIGGLES } from '../pranks.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { registerStickers } from '../stickers.js';
import { rand, pick, label, tint, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('balloon', { emoji: '🎈', name: 'Balloon', stickers: [
  { id: 'balloon-play', emoji: '🎈', rounds: 1, hint: 'Play a round' },
  { id: 'balloon-10', emoji: '🪁', score: 10, hint: '10 bops in one round' },
  { id: 'balloon-streak10', emoji: '🌈', test: (s) => s.bestStreak >= 10, hint: '10 bops in a row' },
  { id: 'balloon-rounds', emoji: '☁️', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'balloon-total', emoji: '🎪', total: 150, hint: '150 bops in all' },
  { id: 'balloon-streak25', emoji: '🏆', test: (s) => s.bestStreak >= 25, gold: true, hint: '25 bops in a row' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const BALLOON_R = 8;        // stage units
const HAND_RADIUS = 4.5;
const GRAVITY = 16;         // stage units / s²: very floaty
const MAX_FALL = 22;        // stage units / s: balloons can't fall fast
const RIDES = [0.25, 0.6];  // when the raccoon grabs the string, as fractions of the round
const RIDE_BOPS = 3;        // bops to shake her off
const RIDE_SECONDS = 14;    // she lets go by herself after this
const DANGLE = 38;          // from the balloon down to her feet, in stage units
const COLORS = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#8ac926', '#ff9f1c', '#9b5de5'];
const CHEERS = ['Boing!', 'Bop!', 'Nice!', 'Up it goes!', 'Wheee!'];

export class BalloonGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('balloon.best') || 0);
    this.showSkeleton = false;
    this.startBtn = new HoldButton({ emoji: '🎈', text: 'Touch the balloon to start!', x: 0.5, y: 0.5, r: 11, color: '#ff5fa2', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.8;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.balloons = []; this.particles = []; this.popups = [];
    this.score = 0; this.streak = 0; this.bestStreak = 0;
    this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false;
    this.ride = null; this.rides = 0; this.tumble = null;
    this.startBtn.reset(); this.startBtn.y = 0.5; this.startBtn.text = 'Touch the balloon to start!';
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start();
    say('Keep the balloon up in the air!');
    const n = this.app.settings.players === 2 ? 2 : 1;
    for (let i = 0; i < n; i++) this.addBalloon(n === 1 ? 0.5 : 0.3 + i * 0.4);
  }

  addBalloon(xFrac) {
    const { w, h, unit } = this.stage;
    this.balloons.push({
      x: w * xFrac, y: -unit * BALLOON_R, vx: rand(-4, 4) * unit, vy: unit * 6,
      r: unit * BALLOON_R, color: COLORS[this.balloons.length % COLORS.length], tilt: 0, squash: 0, cool: 0, seed: rand(0, 10),
    });
  }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.app.prompt.set(this.state === 'play' && pose ? '' : coach(pose), now);

    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
    }

    this.updateRide(dt);

    // Things that can bop a balloon: hands (as swipes, so fast hands count) and heads.
    const segs = this.app.hands.segments();
    const heads = [];
    for (const p of this.app.poses) {
      const nose = p.points[LM.NOSE];
      if (nose.visibility < 0.5) continue;
      const ls = this.stage.toScreen(p.points[LM.LEFT_SHOULDER]), rs = this.stage.toScreen(p.points[LM.RIGHT_SHOULDER]);
      const c = this.stage.toScreen(nose);
      heads.push({ ...c, y: c.y - Math.hypot(ls.x - rs.x, ls.y - rs.y) * 0.15, r: Math.hypot(ls.x - rs.x, ls.y - rs.y) * 0.4 });
    }

    for (const b of this.balloons) {
      b.cool -= dt;
      // Floaty physics: weak gravity, lots of air drag, a gentle sideways drift.
      b.vy = Math.min(unit * MAX_FALL, b.vy + unit * GRAVITY * dt);
      b.vx += Math.sin(now / 1300 + b.seed) * unit * 3 * dt;
      b.vx *= Math.pow(0.55, dt); b.vy *= Math.pow(0.8, dt);
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.tilt += (b.vx / (unit * 60) - b.tilt) * Math.min(1, dt * 4);
      b.squash = Math.max(0, b.squash - dt * 4);
      // Walls and ceiling
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.7; }
      if (b.x > w - b.r) { b.x = w - b.r; b.vx = -Math.abs(b.vx) * 0.7; }
      if (b.y < b.r && b.vy < 0) { this.hitCeiling(b); }
      // With the raccoon hanging on, her feet touch down first and she kicks off again.
      if (this.ride?.b === b && b.y > h - unit * DANGLE && b.vy > 0) { b.vy = -unit * 30; sfx.boing(1); }
      // Floor: a soft bounce, and the streak starts again.
      if (b.y > h - b.r * 0.9 && b.vy > 0) {
        b.y = h - b.r * 0.9; b.vy = -unit * 28; b.vx *= 0.5; b.squash = 1;
        sfx.bonk();
        if (this.state === 'play') {
          if (this.streak >= 3) this.popup(pick(['Oops!', 'Bounce!', 'Uh oh!']), b.x, h * 0.7, '#fff', 6);
          this.streak = 0;
        }
      }
      this.followThrough(b, dt);
      if (b.cool > 0) continue;
      for (const s of segs) {
        if (distToSegment(b.x, b.y, s.a, s.b) < b.r + unit * HAND_RADIUS) { this.bop(b, s.b, s.b.x - s.a.x, s.b.y - s.a.y, s.speed, { hand: s }); break; }
      }
      if (b.cool > 0) continue;
      for (const hd of heads) {
        if (Math.hypot(hd.x - b.x, hd.y - b.y) < b.r + hd.r) { this.bop(b, hd, 0, -1, 0, { head: true }); break; }
      }
    }

    this.particles = updateParticles(this.particles, dt, h * 0.4);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  // ---- the raccoon on the string ----------------------------------------------
  updateRide(dt) {
    if (this.state === 'play' && !this.ride && this.rides < RIDES.length && 1 - this.timeLeft / ROUND_SECONDS > RIDES[this.rides]) {
      this.rides++;
      this.ride = { b: pick(this.balloons), t: 0, bops: 0 };
      sfx.jumpCue();
      say('Hey! The raccoon grabbed the balloon! Bop her off!');
    }
    if (this.ride) { this.ride.t += dt; if (this.ride.t > RIDE_SECONDS) this.shakeOff(); }
    if (this.tumble && !this.tumble.update(dt)) this.tumble = null;
  }

  shakeOff() {
    const { b } = this.ride, { w, unit } = this.stage;
    this.ride = null;
    this.tumble = new Tumble(this.stage, b.x, b.y + unit * 24, { dir: b.x > w / 2 ? -1 : 1, tall: 22 });
    raccoonSays(pick(GIGGLES));
    this.popup('Wheee!', b.x, Math.max(unit * 22, b.y - b.r * 2), '#ff9fc8', 8);
  }

  drawRide(ctx, now) {
    if (this.tumble) this.tumble.draw(ctx, now);
    if (!this.ride) return;
    const { b, t } = this.ride, { h, unit } = this.stage;
    // She leaps up from the floor, then swings under the balloon.
    const k = Math.min(1, t / 0.5), feet = b.y + unit * DANGLE;
    ctx.save();
    ctx.translate(b.x, b.y); ctx.rotate(b.tilt * 0.6 + Math.sin(now / 330) * 0.12 * k);
    drawRaccoon(ctx, 0, (feet + (h + unit * 25 - feet) * (1 - k)) - b.y, unit * 22, { pose: 'dangle', mood: b.squash > 0.1 ? 'laugh' : 'sly', now });
    ctx.restore();
  }

  /** A hand (or head) at `at`, moving by (dx, dy) this frame at `speed`, hits balloon `b`. */
  bop(b, at, dx, dy, speed, { head = false, hand = null } = {}) {
    const { unit } = this.stage;
    b.cool = 0.35;   // one bop per touch
    b.squash = 1;
    // Always pop it up. Push away sideways from where it was hit, plus some of
    // the hand's own sideways motion. How hard the swat was adds to both (launch).
    const len = Math.hypot(dx, dy) || 1;
    b.hit = { hand, t: 0, force: hand?.force || 0, side: dx / len, head, level: 0,
      vx: (b.x - at.x) / b.r * unit * 14 + (dx / len) * Math.min(speed, 80) * unit * 0.25 };
    this.launch(b);
    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(10, 25) * unit;
      this.particles.push({ x: b.x, y: b.y + b.r * 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.4, 0.9) * unit, color: pick(PARTY_COLORS), life: rand(0.3, 0.6) });
    }
    if (this.state !== 'play') { sfx.boing(0); return; }
    this.score++; this.streak++;
    if (this.ride?.b === b && ++this.ride.bops >= RIDE_BOPS) this.shakeOff();
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    sfx.boing(this.streak);
    this.app.photos.snap();
    if (head) this.popup('Head bop!', b.x, b.y - b.r * 1.6, '#ffd23f', 6);
    else if (this.streak % 10 === 0) {
      b.hit.quiet = true;   // the streak cheer is enough words
      this.popup(`${this.streak} in a row!`, this.stage.w / 2, this.stage.h * 0.3, '#ffd23f', 11);
      say(`${this.streak} in a row!`);
      sfx.cheer();
      confetti(this.particles, this.stage, 80);
    } else if (!b.hit.level && Math.random() < 0.25) this.popup(pick(CHEERS), b.x, b.y - b.r * 1.6, '#fff', 5);
  }

  /** Send the balloon off as hard as it was hit. */
  launch(b) {
    const { unit } = this.stage, h = b.hit;
    b.vy = -unit * (h.head ? 40 : 32 + h.force * 53);
    b.vx = h.vx + h.side * h.force * unit * 32;
    b.force = h.force;
    const level = swingLevel(h.force);
    if (level <= h.level) return;
    h.level = level;
    sfx.smash(level);
  }

  /** The hand usually meets the balloon before the swing is at full speed, so let a swing that's still growing hit harder. */
  followThrough(b, dt) {
    const h = b.hit, { unit } = this.stage;
    if (!h) return;
    h.t += dt;
    const force = h.hand ? this.app.hands.force(h.hand) : 0;
    if (force > h.force && b.vy < 0 && h.t < FOLLOW_S) { h.force = force; this.launch(b); }
    if (h.level === 2) {   // a sparkly tail while it's shooting up
      for (let i = 0; i < 3; i++) this.particles.push({ x: b.x + rand(-0.6, 0.6) * b.r, y: b.y + b.r, vx: rand(-6, 6) * unit, vy: rand(5, 20) * unit, r: rand(0.6, 1.5) * unit, color: pick(['#ffd23f', '#ff9f1c', '#fff']), life: rand(0.25, 0.5) });
    }
    if (h.t < (h.level === 2 ? 0.35 : FOLLOW_S)) return;
    if (h.level && !h.quiet && this.state === 'play') this.popup(h.level === 2 ? 'SUPER BOP!' : 'Strong!', b.x, Math.max(unit * 26, b.y + b.r * 2.2), h.level === 2 ? '#ff9f1c' : '#ffd23f', h.level === 2 ? 10 : 6);
    b.hit = null;
  }

  hitCeiling(b) {
    const { unit } = this.stage, fast = -b.vy / unit;
    b.y = b.r; b.vy = Math.abs(b.vy) * 0.4;
    if (fast < 40) return;
    b.squash = 1;
    sfx.bonk();
    for (let i = 0; i < 16; i++) this.particles.push({ x: b.x + rand(-1, 1) * b.r, y: unit, vx: rand(-45, 45) * unit, vy: rand(5, 30) * unit, r: rand(0.5, 1.2) * unit, color: pick(PARTY_COLORS), life: rand(0.4, 0.8) });
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.ride = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('balloon.best', String(this.best)); }
    this.app.stickers?.roundOver('balloon', { score: this.score, bestStreak: this.bestStreak });
    this.startBtn.reset(); this.startBtn.y = 0.68; this.startBtn.text = 'Touch the balloon to play again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'balloon').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size) { this.popups.push({ text, x, y, color, size, life: 1.1 }); }

  // -------------------------------------------------------------------------
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(60, 140, 220, 0.35)', 'rgba(120, 200, 120, 0.25)');
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });
    this.drawRide(ctx, now);
    if (this.state === 'play') for (const b of this.balloons) drawBalloon(ctx, b, unit, now);
    drawParticles(ctx, this.particles);
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: HAND_RADIUS });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'play') {
      drawEmoji(ctx, '🎈', scoreX(this.stage) + unit * 3.5, unit * SCORE_Y, unit * 3.5);
      label(ctx, this.stage, String(this.score), scoreX(this.stage) + unit * 8.5, unit * SCORE_Y, 8, '#fff', 'left');
      if (this.streak >= 2) label(ctx, this.stage, `${this.streak} in a row`, w - unit * 4, unit * 9, 5, '#ffd23f', 'right');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You bopped the balloon ${this.score} ${this.score === 1 ? 'time' : 'times'}!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}

function drawBalloon(ctx, b, unit, now) {
  const sq = b.squash * 0.15;
  const rx = b.r * (1 + sq), ry = b.r * 1.15 * (1 - sq);
  ctx.save();
  ctx.translate(b.x, b.y); ctx.rotate(b.tilt);
  // String, wiggling below
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1.5, unit * 0.3);
  ctx.beginPath(); ctx.moveTo(0, ry);
  for (let i = 1; i <= 6; i++) ctx.lineTo(Math.sin(now / 200 + i + b.seed) * unit * 1.2, ry + i * unit * 2.2);
  ctx.stroke();
  // Knot
  ctx.fillStyle = b.color;
  ctx.beginPath(); ctx.moveTo(-unit * 1, ry + unit * 1.3); ctx.lineTo(unit * 1, ry + unit * 1.3); ctx.lineTo(0, ry - unit * 0.3); ctx.closePath(); ctx.fill();
  // Body with a soft highlight
  const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, rx * 0.05, 0, 0, rx * 1.2);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.25, b.color); g.addColorStop(1, shade(b.color));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A darker version of a #rrggbb color for the balloon's shaded side. */
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const d = (v) => Math.round(v * 0.6);
  return `rgb(${d(n >> 16)}, ${d((n >> 8) & 255)}, ${d(n & 255)})`;
}
