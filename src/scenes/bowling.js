// Bowling: stand where you want to aim, then swing an arm up fast to roll the
// ball. Kid bowling rules: bumpers on (no gutter balls), big ball, big pins,
// five frames of two rolls. The harder the swing, the faster the ball and the
// further the pins fly; a super swing sets the ball on fire. Any swing rolls it. No way to lose; every pin counts. In some frames the
// raccoon dances in front of the pins: hit her and she tumbles into all of them.
//
// The lane is drawn in simple perspective. Ball and pins live in "lane space":
// x runs across the lane (-1 left edge .. 1 right edge) and z runs down it
// (0 at the foul line .. 1 at the back). Z_SCALE stretches z so distances in
// both directions are comparable for the collisions.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { say } from '../speech.js';
import { drawRaccoon } from '../cast.js';
import { swingLevel, FOLLOW_S } from '../swing.js';
import { Tumble, raccoonSays } from '../pranks.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { PLAYER_COLORS } from '../hands.js';
import { registerStickers } from '../stickers.js';
import { rand, pick, label, tint, drawEmoji, confetti, updateParticles, drawParticles, HoldButton, roundRect, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('bowling', { emoji: '🎳', name: 'Bowling', stickers: [
  { id: 'bowling-play', emoji: '🎳', rounds: 1, hint: 'Play a round' },
  { id: 'bowling-strike', emoji: '💥', test: (s) => s.strikes >= 1, hint: 'Get a strike' },
  { id: 'bowling-30', emoji: '🎯', score: 30, hint: '30 pins in one round' },
  { id: 'bowling-rounds', emoji: '👟', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'bowling-total', emoji: '🏅', total: 200, hint: '200 pins in all' },
  { id: 'bowling-3strikes', emoji: '🏆', test: (s) => s.strikes >= 3, gold: true, hint: '3 strikes in one round' },
] });

const FRAMES = 5;
const Z_SCALE = 8;           // one unit of z is this many units of x
const BALL_R = 0.24;         // generous, so most rolls hit something
const PIN_R = 0.09;
const BUMPER_X = 1.05;       // the ball bounces off the bumpers here
const SWING_SPEED = 85;      // hand speed (stage units per second) that counts as a throw
const EASY_FORCE = 0.1;      // ...or this much force, so a small player far away doesn't have to swing harder
const CHAIN_CHANCE = 0.7;    // chance a flying pin knocks over a pin it touches (more after a hard roll)
const PERSPECTIVE = 2.6;     // how much the far end shrinks
const RACCOON_FRAMES = new Set([2, 4]);   // first roll of these frames
const RACCOON_Z = 0.7, RACCOON_R = 0.2;    // where she dances, and how wide she is
const FLAMES = ['#ffd23f', '#ff9f1c', '#ff5d2e', '#ff3b3b'];
const CHEERS = ['Nice roll!', 'Crash!', 'Boom!', 'Wow!', 'Super!'];

// Standard 10-pin triangle, headpin nearest the bowler.
const PIN_SPOTS = [];
for (let row = 0; row < 4; row++) {
  for (let i = 0; i <= row; i++) PIN_SPOTS.push({ x: (i - row / 2) * 0.3, z: 0.8 + row * 0.035 });
}

export class BowlingGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('bowling.best') || 0);
    this.showSkeleton = false;
    this.startBtn = new HoldButton({ emoji: '🎳', text: 'Touch the pins to start!', x: 0.5, y: 0.5, r: 11, color: '#4cc9f0', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.45;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.phase = 'aim';   // during play: 'aim' | 'rolling' | 'settle'
    this.phaseT = 0;
    this.frame = 1; this.roll = 1; this.score = 0; this.frameScores = []; this.strikes = 0;
    this.ball = { x: 0, z: 0.03, vx: 0, vz: 0, spin: 0, force: 0 };
    this.particles = []; this.popups = [];
    this.photo = null; this.photoSaved = false;
    this.aimX = 0; this.testThrow = 0;
    this.raccoon = null; this.tumble = null;
    this.setPins();
    this.startBtn.reset(); this.startBtn.y = 0.5; this.startBtn.text = 'Touch the pins to start!';
  }

  setPins() { this.pins = PIN_SPOTS.map((p) => ({ x: p.x, z: p.z, vx: 0, vz: 0, down: false, fall: 0, dir: 1, gone: false })); }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
    if (k === 't' && this.state === 'play' && this.phase === 'aim') this.throwBall(rand(-0.1, 0.1), [0, 0.5, 1][this.testThrow++ % 3]);   // grown-up test throws: gentle, strong, super
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    sfx.start();
    say('Swing your arm to roll the ball!');
    this.popup('Swing your arm!', this.stage.w / 2, this.stage.h * 0.45, '#fff', 9);
  }

  /** Whose turn it is: with two players they take turns, one frame each. */
  get turnPlayer() { return this.app.settings.players === 2 ? (this.frame - 1) % 2 : null; }

  turnPose() {
    const t = this.turnPlayer;
    if (t === null) return this.app.pose;
    return this.app.poses.find((p) => p.id === t) || null;
  }

  // ------------------------------------------------------------------ lane math
  /** Lane space -> screen. Returns { x, y, s } where s is the perspective scale. */
  project(x, z) {
    const { w, h } = this.stage;
    const s = 1 / (1 + z * PERSPECTIVE);
    const nearY = h * 0.97, farY = h * 0.22;
    const horizon = (farY * (1 + PERSPECTIVE) - nearY) / PERSPECTIVE;   // y where s would reach 0
    return { x: w / 2 + x * w * 0.25 * s, y: horizon + (nearY - horizon) * s, s };
  }

  // ------------------------------------------------------------------ update
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.phaseT += dt;
    const turn = this.turnPose();
    this.app.prompt.set(this.state === 'play' && turn ? '' : coach(this.state === 'play' ? turn : pose), now);

    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      if (this.phase === 'aim') this.updateAim(dt, turn);
      else if (this.phase === 'rolling') this.updateRoll(dt);
      else if (this.phase === 'settle' && this.phaseT > 1.4) this.nextRoll();
    }
    this.updatePins(dt);
    if (this.raccoon) { this.raccoon.t += dt; this.raccoon.x = Math.sin(this.raccoon.t * 0.8) * 0.55; }
    if (this.tumble && !this.tumble.update(dt)) this.tumble = null;

    this.particles = updateParticles(this.particles, dt, h * 0.6);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  updateAim(dt, pose) {
    const b = this.ball;
    // Aim by standing: the ball follows the player left and right along the foul line.
    if (pose) {
      const P = pose.points;
      const cx = (P[LM.LEFT_SHOULDER].x + P[LM.RIGHT_SHOULDER].x) / 2;
      this.aimX = Math.max(-0.8, Math.min(0.8, (cx - 0.5) * 2.4));
    }
    b.x += (this.aimX - b.x) * Math.min(1, dt * 6);
    b.z = 0.03; b.spin += dt * 0.5;
    if (this.phaseT < 0.8 || !pose) return;   // a moment to get ready first
    // A quick upward swing of either hand rolls the ball.
    const sh = this.stage.toScreen(pose.points[LM.LEFT_SHOULDER]).y;
    for (const s of this.app.hands.segments()) {
      if (s.player !== pose.id || (s.speed < SWING_SPEED && s.force < EASY_FORCE)) continue;
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
      if (dy < 0 && -dy > Math.abs(dx) * 0.7 && s.a.y > sh - this.stage.unit * 4) {
        this.throwBall(Math.max(-1, Math.min(1, dx / Math.max(1, -dy))) * 0.25, s.force, s);
        return;
      }
    }
  }

  /** `hand` is the segment that threw it; the swing can still build up for a moment after the ball leaves. */
  throwBall(drift, force, hand = null) {
    const b = this.ball;
    b.hand = hand; b.released = false;
    this.setForce(force);
    b.vx = drift;
    this.phase = 'rolling'; this.phaseT = 0;
    this.hitThisRoll = 0;
  }

  setForce(force) {
    this.ball.force = force;
    this.ball.vz = 0.55 + force * 0.95;
  }

  /** The swing is over: now we know how hard it was. */
  release() {
    const b = this.ball, { w, h } = this.stage;
    b.released = true;
    sfx.roll((1.08 - b.z) / b.vz + 0.2);
    const level = swingLevel(b.force);
    if (!level) return;
    sfx.smash(level);
    this.popup(level === 2 ? '🔥 SUPER ROLL! 🔥' : 'Strong!', w / 2, h * 0.5, level === 2 ? '#ff9f1c' : '#ffd23f', level === 2 ? 12 : 8);
  }

  /** Sparks behind a strong ball, flames behind a super one. */
  trail(dt) {
    const b = this.ball, { w, unit } = this.stage, level = swingLevel(b.force);
    if (!b.released || !level) return;
    b.sparks = (b.sparks || 0) + dt * (level === 2 ? 140 : 40);
    const s = this.project(b.x, b.z), r = BALL_R * w * 0.25 * s.s;
    for (; b.sparks >= 1; b.sparks--) {
      this.particles.push({ x: s.x + rand(-0.8, 0.8) * r, y: s.y - rand(0, 1.4) * r, vx: rand(-6, 6) * unit, vy: rand(-22, -4) * unit * (0.4 + s.s),
        r: r * (level === 2 ? rand(0.12, 0.35) : rand(0.06, 0.14)), color: pick(level === 2 ? FLAMES : ['#ffd23f', '#fff']), life: rand(0.2, 0.5) });
    }
  }

  updateRoll(dt) {
    const b = this.ball;
    if (!b.released) {
      if (b.hand) this.setForce(Math.max(b.force, this.app.hands.force(b.hand)));
      if (!b.hand || this.phaseT > FOLLOW_S) this.release();
    }
    this.trail(dt);
    // Small steps, so a fast ball can't skip past a pin.
    const steps = Math.ceil(b.vz * dt / 0.02);
    for (let i = 0; i < steps && this.phase === 'rolling'; i++) this.stepBall(dt / steps);
  }

  stepBall(dt) {
    const b = this.ball;
    b.z += b.vz * dt;
    b.x += b.vx * dt;
    b.spin += b.vz * dt * 12;
    // Bumpers: bounce back in, kid-bowling style.
    if (Math.abs(b.x) > BUMPER_X - BALL_R) { b.x = Math.sign(b.x) * (BUMPER_X - BALL_R); b.vx = -b.vx * 0.6; sfx.bonk(); }
    const c = this.raccoon;
    if (c && Math.hypot(c.x - b.x, (RACCOON_Z - b.z) * Z_SCALE) < BALL_R + RACCOON_R) this.bowlOver(c);
    for (const p of this.pins) {
      if (!p.down && this.phaseT > p.toppleAt) this.knock(p, rand(-1, 1), 0.5, 2);
      if (p.down) continue;
      const dx = p.x - b.x, dz = (p.z - b.z) * Z_SCALE;
      const d = Math.hypot(dx, dz);
      if (d < BALL_R + PIN_R) this.knock(p, dx / (d || 1), dz / (d || 1), 2.2 + b.force * 1.8);
    }
    if (b.z > 1.08) {
      this.phase = 'settle'; this.phaseT = 0;
      this.afterRoll();
    }
  }

  /** Direct hit: she tumbles away laughing and takes every pin with her. */
  bowlOver(c) {
    const s = this.project(c.x, RACCOON_Z);
    this.raccoon = null;
    this.tumble = new Tumble(this.stage, s.x, s.y - this.stage.unit * 9, { dir: c.x > 0 ? 1 : -1, tall: 20 });
    for (const p of this.pins) p.toppleAt = this.phaseT + rand(0, 0.25);
    sfx.boing(6); raccoonSays('Wheee!');
    this.popup('Wheee!', s.x, s.y + this.stage.unit * 12, '#ff9fc8', 7);
  }

  knock(p, nx, nz, speed) {
    p.down = true;
    p.vx = nx * speed * rand(0.7, 1.1) + rand(-0.3, 0.3);
    p.vz = (Math.abs(nz) * speed * 0.6 + 0.4) / Z_SCALE;
    p.dir = p.vx >= 0 ? 1 : -1;
    this.hitThisRoll = (this.hitThisRoll || 0) + 1;
    const s = this.project(p.x, p.z);
    for (let i = 0; i < 6; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(10, 30) * this.stage.unit * s.s * 3;
      this.particles.push({ x: s.x, y: s.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - sp, r: rand(0.4, 0.9) * this.stage.unit, color: pick(PARTY_COLORS), life: rand(0.3, 0.7) });
    }
    if (this.hitThisRoll === 1) { sfx.pins(3); this.app.photos.snap(); }
  }

  updatePins(dt) {
    for (const p of this.pins) {
      if (!p.down || p.gone) continue;
      p.fall = Math.min(1, p.fall + dt * 3);
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.vx *= Math.pow(0.15, dt); p.vz *= Math.pow(0.15, dt);
      // A flying pin knocks over the pins it runs into.
      const moving = Math.hypot(p.vx, p.vz * Z_SCALE);
      if (moving < 0.25) continue;
      for (const q of this.pins) {
        if (q.down) continue;
        const dx = q.x - p.x, dz = (q.z - p.z) * Z_SCALE, d = Math.hypot(dx, dz);
        if (d < PIN_R * 2.6 && !q.missed?.has(p)) {
          // Not every bump topples a pin, so a good roll is often a strike but not always.
          if (Math.random() < CHAIN_CHANCE + (this.ball.force || 0) * 0.2) { this.knock(q, dx / (d || 1), dz / (d || 1), moving * 0.8); sfx.pins(1); }
          else (q.missed ||= new Set()).add(p);
        }
      }
    }
  }

  afterRoll() {
    for (const p of this.pins) if (p.toppleAt && !p.down) this.knock(p, rand(-1, 1), 0.5, 2);
    this.raccoon = null;   // missed her: she slips away
    const down = this.pins.filter((p) => p.down && !p.counted);
    down.forEach((p) => { p.counted = true; });
    const n = down.length;
    this.score += n;
    this.frameScores[this.frame - 1] = (this.frameScores[this.frame - 1] || 0) + n;
    const allDown = this.pins.every((p) => p.down);
    const { w, h } = this.stage;
    if (allDown && this.roll === 1) {
      this.popup('STRIKE!', w / 2, h * 0.3, '#ffd23f', 16); sfx.fanfare(); say('Strike!');
      confetti(this.particles, this.stage, 120);
      this.strikes++;
    } else if (allDown) {
      this.popup('SPARE!', w / 2, h * 0.3, '#ffd23f', 14); sfx.cheer(); say('Spare!');
      confetti(this.particles, this.stage, 60);
    } else if (n > 0) {
      this.popup(`${n} ${n === 1 ? 'pin' : 'pins'}! ${pick(CHEERS)}`, w / 2, h * 0.3, '#fff', 9); sfx.cheer(); say(`${n} ${n === 1 ? 'pin' : 'pins'}!`);
    } else {
      this.popup('So close!', w / 2, h * 0.3, '#fff', 8); say('So close! Try again!');
    }
  }

  nextRoll() {
    const allDown = this.pins.every((p) => p.down);
    if (this.roll === 1 && !allDown) {
      this.roll = 2;
      this.pins.forEach((p) => { if (p.down) p.gone = true; });   // sweep away the fallen pins
    } else {
      if (this.frame >= FRAMES) return this.finish();
      this.frame++; this.roll = 1;
      this.setPins();
      if (this.turnPlayer !== null) this.popup(`Player ${this.turnPlayer + 1}'s turn!`, this.stage.w / 2, this.stage.h * 0.45, PLAYER_COLORS[this.turnPlayer].right, 9);
      else this.popup(`Frame ${this.frame}`, this.stage.w / 2, this.stage.h * 0.45, '#fff', 8);
      if (RACCOON_FRAMES.has(this.frame)) {
        this.raccoon = { x: 0, t: rand(0, 6) };
        sfx.jumpCue(); say('The raccoon is in the way! Can you bowl her over?');
      }
    }
    this.ball = { x: this.aimX, z: 0.03, vx: 0, vz: 0, spin: 0, force: 0 };
    this.phase = 'aim'; this.phaseT = 0;
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('bowling.best', String(this.best)); }
    this.app.stickers?.roundOver('bowling', { score: this.score, strikes: this.strikes });
    this.startBtn.reset(); this.startBtn.y = 0.68; this.startBtn.text = 'Touch the pins to play again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'bowling').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size) { this.popups.push({ text, x, y, color, size, life: 1.4 }); }

  // ------------------------------------------------------------------ draw
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(40, 20, 90, 0.45)', 'rgba(80, 30, 110, 0.35)');
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });
    this.drawLane(ctx);

    // Far things first so near things cover them.
    const things = this.pins.filter((p) => !p.gone).map((p) => ({ z: p.z, draw: () => this.drawPin(ctx, p) }));
    if (this.raccoon) things.push({ z: RACCOON_Z, draw: () => this.drawDancer(ctx, now) });
    if (this.state === 'play') things.push({ z: this.ball.z, draw: () => this.drawBall(ctx, now) });
    things.sort((a, b) => b.z - a.z).forEach((t) => t.draw());

    if (this.tumble) this.tumble.draw(ctx, now);
    if (this.state === 'play' && this.phase === 'aim') this.drawAim(ctx, now);
    drawParticles(ctx, this.particles);
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3.5 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    this.drawHud(ctx, now);
  }

  drawLane(ctx) {
    const { unit } = this.stage;
    const nl = this.project(-1, 0), nr = this.project(1, 0), fl = this.project(-1, 1.12), fr = this.project(1, 1.12);
    ctx.save();
    // Wooden lane
    const g = ctx.createLinearGradient(0, fl.y, 0, nl.y);
    g.addColorStop(0, 'rgba(214, 160, 90, 0.75)'); g.addColorStop(1, 'rgba(240, 196, 120, 0.85)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(nl.x, nl.y); ctx.lineTo(fl.x, fl.y); ctx.lineTo(fr.x, fr.y); ctx.lineTo(nr.x, nr.y); ctx.closePath(); ctx.fill();
    // Boards
    ctx.strokeStyle = 'rgba(150, 95, 40, 0.35)'; ctx.lineWidth = 1;
    for (let i = -0.8; i <= 0.81; i += 0.2) {
      const a = this.project(i, 0), b = this.project(i, 1.12);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // Aiming arrows
    ctx.fillStyle = 'rgba(120, 50, 20, 0.6)';
    for (let i = -2; i <= 2; i++) {
      const p = this.project(i * 0.3, 0.3 + Math.abs(i) * 0.02), s = p.s * unit * 2.2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x - s * 0.6, p.y + s * 0.6); ctx.lineTo(p.x + s * 0.6, p.y + s * 0.6); ctx.closePath(); ctx.fill();
    }
    // Bumpers (soft padded rails, kid-bowling style)
    for (const side of [-1, 1]) {
      const a = this.project(side * 1.08, 0), b = this.project(side * 1.08, 1.12);
      ctx.strokeStyle = side < 0 ? '#ff5fa2' : '#4cc9f0';
      ctx.lineCap = 'round';
      ctx.lineWidth = unit * 2.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // Foul line
    const f1 = this.project(-1, 0.06), f2 = this.project(1, 0.06);
    ctx.strokeStyle = 'rgba(200, 30, 60, 0.8)'; ctx.lineWidth = unit * 0.6;
    ctx.beginPath(); ctx.moveTo(f1.x, f1.y); ctx.lineTo(f2.x, f2.y); ctx.stroke();
    ctx.restore();
  }

  drawDancer(ctx, now) {
    const { unit } = this.stage;
    const s = this.project(this.raccoon.x, RACCOON_Z);
    const rolling = this.phase === 'rolling';
    drawRaccoon(ctx, s.x, s.y - Math.abs(Math.sin(now / 200)) * unit * 2, unit * 20, { pose: rolling ? 'giggle' : 'cheer', mood: rolling ? 'wow' : 'sly', now, lean: Math.sin(now / 200) * 0.12 });
  }

  drawPin(ctx, p) {
    const s = this.project(p.x, p.z);
    const u = this.stage.unit * s.s * 8;   // pin "size" on screen
    ctx.save();
    ctx.translate(s.x, s.y);
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 0, u * 1.2, u * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(p.dir * p.fall * Math.PI * 0.45);
    // Body: a classic pin outline (wide belly, thin neck, round head)
    ctx.fillStyle = '#fffaf2'; ctx.strokeStyle = 'rgba(60, 40, 90, 0.8)'; ctx.lineWidth = Math.max(1, u * 0.12);
    ctx.beginPath();
    ctx.moveTo(-u * 0.55, 0);
    ctx.bezierCurveTo(-u * 1.25, -u * 1.6, -u * 0.95, -u * 2.6, -u * 0.38, -u * 3.2);
    ctx.bezierCurveTo(-u * 0.25, -u * 3.6, -u * 0.6, -u * 4.4, 0, -u * 4.55);
    ctx.bezierCurveTo(u * 0.6, -u * 4.4, u * 0.25, -u * 3.6, u * 0.38, -u * 3.2);
    ctx.bezierCurveTo(u * 0.95, -u * 2.6, u * 1.25, -u * 1.6, u * 0.55, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Red neck stripes
    ctx.strokeStyle = '#e63946'; ctx.lineWidth = Math.max(1, u * 0.22);
    ctx.beginPath(); ctx.moveTo(-u * 0.42, -u * 3.05); ctx.lineTo(u * 0.42, -u * 3.05); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-u * 0.5, -u * 2.75); ctx.lineTo(u * 0.5, -u * 2.75); ctx.stroke();
    ctx.restore();
  }

  drawBall(ctx, now) {
    const b = this.ball;
    const s = this.project(b.x, b.z);
    const r = BALL_R * this.stage.w * 0.25 * s.s;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(s.x, s.y, r, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 1.35, r * 0.1, s.x, s.y - r, r);
    g.addColorStop(0, '#b9a2ff'); g.addColorStop(0.5, '#7b4dff'); g.addColorStop(1, '#3a1a8c');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(s.x, s.y - r, r, 0, Math.PI * 2); ctx.fill();
    // Finger holes, rolling with the ball
    ctx.fillStyle = 'rgba(20, 5, 50, 0.85)';
    const hy = Math.cos(b.spin) * r * 0.4;
    if (Math.sin(b.spin) > -0.2) {
      for (const [ox, oy] of [[-0.22, -0.2], [0.22, -0.2], [0, 0.25]]) {
        ctx.beginPath(); ctx.ellipse(s.x + ox * r, s.y - r + oy * r * 0.6 - hy * 0.5, r * 0.11, r * 0.11 * Math.max(0.2, Math.sin(b.spin) + 0.2), 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  drawAim(ctx, now) {
    const { unit } = this.stage;
    const b = this.ball;
    // Dotted guide line straight down the lane from the ball.
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 210, 63, 0.7)'; ctx.lineWidth = unit * 0.7; ctx.setLineDash([unit * 1.5, unit * 1.5]);
    ctx.lineDashOffset = -now / 30;
    const a = this.project(b.x, 0.08), c = this.project(b.x, 0.78);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    ctx.restore();
    if (this.phaseT > 0.8) {
      const s = this.project(b.x, 0);
      const bob = Math.sin(now / 180) * unit * 1.5;
      drawEmoji(ctx, '💪', s.x + unit * 14, s.y - unit * 12 + bob, unit * 4.5, -0.3);
      label(ctx, this.stage, 'Swing!', s.x + unit * 14, s.y - unit * 20 + bob, 5, '#ffd23f');
    }
  }

  drawHud(ctx, now) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play') {
      label(ctx, this.stage, `🎳 ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
      // Frame boxes across the top
      const bw = unit * 9, gap = unit * 1.5, total = FRAMES * bw + (FRAMES - 1) * gap;
      for (let i = 0; i < FRAMES; i++) {
        const x = w / 2 - total / 2 + i * (bw + gap), y = unit * 3;
        const cur = i === this.frame - 1;
        ctx.fillStyle = cur ? 'rgba(255, 210, 63, 0.9)' : 'rgba(0,0,0,0.35)';
        roundRect(ctx, x, y, bw, unit * 7, unit * 1.5); ctx.fill();
        const txt = this.frameScores[i] === undefined ? (cur ? '•' : '') : String(this.frameScores[i]);
        label(ctx, this.stage, txt, x + bw / 2, y + unit * 3.7, 4.5, cur ? '#2b1d6b' : '#fff');
      }
      const t = this.turnPlayer;
      if (t !== null) label(ctx, this.stage, `Player ${t + 1}`, w - unit * 4, unit * 9, 5, PLAYER_COLORS[t].right, 'right');
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You knocked down ${this.score} ${this.score === 1 ? 'pin' : 'pins'}!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}
