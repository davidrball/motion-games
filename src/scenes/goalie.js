// Goalie: friendly animals kick soccer balls at you; block them with your hands.
//  - The ball starts small "far away" and grows as it comes toward the player.
//  - A glowing ring shows where it's going, picked to make the player reach
//    left, right, up or down around their own body.
//  - Every third kick the raccoon barges in with a trick shot: it swerves, loops
//    or zigzags on the way, but always ends up at the ring.
//  - Saves score points; misses just shake the net (no way to lose).

import { distToSegment } from '../hands.js';
import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { drawFox, drawRaccoon } from '../cast.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { rand, pick, label, tint, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const BALL_RADIUS = 9;        // stage units when it arrives
const HAND_RADIUS = 5;        // generous "glove" size
const KICKERS = ['🐶', '🐱', '🐸', '🐵', '🐰', '🐼', '🦁'];
const TRICK_EVERY = 3;        // every third kick is the raccoon's
// Trick shots move the ball off its straight path, by (dx, dy) in ball-paths of
// roughly a goal's width. k is how far along it is (0..1); all fade out before
// the end so the ring never lies.
const TRICKS = [
  { name: 'Banana kick!', path: (k) => ({ dx: Math.sin(Math.PI * k) * 0.24, dy: 0 }) },
  { name: 'Zigzag kick!', path: (k) => ({ dx: Math.sin(Math.PI * 4 * k) * 0.13 * (1 - k), dy: 0 }) },
  { name: 'Loop the loop!', path: (k) => {
    const a = Math.min(1, Math.max(0, (k - 0.08) / 0.5)) * Math.PI * 2;
    return { dx: Math.sin(a) * 0.1, dy: (Math.cos(a) - 1) * 0.08 };
  } },
];
const CHEERS = ['Great save!', 'Wow!', 'Super save!', 'Blocked!', 'Amazing!', 'Nice one!'];

export class GoalieGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('goalie.best') || 0);
    this.showSkeleton = false;
    this.startBtn = new HoldButton({ emoji: '⚽', text: 'Touch the ball to start!', x: 0.5, y: 0.5, r: 11, color: '#8ac926', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.8;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.stateT = 0;
    this.ball = null; this.particles = []; this.popups = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.nextKickAt = 0; this.lastTick = null;
    this.photo = null; this.photoSaved = false;
    this.kicks = 0; this.trick = null; this.raccoonMood = 'sly'; this.foiled = 0; this.foxMood = 'smile'; this.foxUntil = 0;
    this.netShake = 0; this.kicker = pick(KICKERS); this.kickAnim = 0;
    this.startBtn.reset(); this.startBtn.y = 0.5; this.startBtn.text = 'Touch the ball to start!';
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    this.reset('play');
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    this.nextKickAt = performance.now() + 1500;
    this.app.photos.clear();
    sfx.start();
    this.popup('Ready?', this.stage.w / 2, this.stage.h * 0.45, '#fff', 12);
  }

  // Where the kicker stands: far away, in the middle of the goal.
  get kickPoint() { return { x: this.stage.w * 0.5, y: this.stage.h * 0.3 }; }

  /** Pick a target around the player's body so they have to reach for it. */
  pickTarget(pose) {
    const { w, h } = this.stage;
    if (!pose) return { x: rand(0.3, 0.7) * w, y: rand(0.3, 0.6) * h };
    // Choose a spot around the body in camera space (to the side, up high, down
    // low), then map it through the hand reach zone, so the ring lands exactly
    // where the player's hand cursor goes when they reach for that spot.
    const P = pose.points;
    const cx = (P[LM.LEFT_SHOULDER].x + P[LM.RIGHT_SHOULDER].x) / 2, sy = (P[LM.LEFT_SHOULDER].y + P[LM.RIGHT_SHOULDER].y) / 2;
    const hy = (P[LM.LEFT_HIP].y + P[LM.RIGHT_HIP].y) / 2;
    const sw = Math.max(0.04, Math.abs(P[LM.LEFT_SHOULDER].x - P[LM.RIGHT_SHOULDER].x));
    const aspect = this.app.tracker.video.videoWidth / this.app.tracker.video.videoHeight || 16 / 9;
    const swy = sw * aspect;   // the same body size measured vertically
    const side = Math.random() < 0.5 ? -1 : 1;
    const spots = [
      { x: cx + side * sw * rand(1.2, 1.7), y: sy + rand(-0.3, 0.4) * swy },   // reach to the side
      { x: cx + side * sw * rand(1.2, 1.7), y: sy + rand(-0.3, 0.4) * swy },   // (sides are most common)
      { x: cx + side * sw * rand(0.3, 0.8), y: P[LM.NOSE].y - swy * rand(0.7, 1.1) },   // up high
      { x: cx + side * sw * rand(1.0, 1.4), y: hy + swy * rand(0.0, 0.3) },    // down low
    ];
    const clampToGoal = (t) => ({ x: Math.min(w * 0.86, Math.max(w * 0.14, t.x)), y: Math.min(h * 0.84, Math.max(h * 0.18, t.y)) });
    // Mix shots near the body with shots anywhere in the goal, including the corners
    // and edges (you step for those). Later in the round, more go wide.
    const progress = 1 - this.timeLeft / ROUND_SECONDS;
    if (Math.random() < 0.35 - progress * 0.15) return clampToGoal(this.app.hands.mapPoint(pose, pick(spots)));
    const wide = [
      { x: rand(0.14, 0.24), y: rand(0.18, 0.3) }, { x: rand(0.76, 0.86), y: rand(0.18, 0.3) },   // top corners
      { x: rand(0.14, 0.24), y: rand(0.7, 0.84) }, { x: rand(0.76, 0.86), y: rand(0.7, 0.84) },   // bottom corners
      { x: rand(0.14, 0.2), y: rand(0.35, 0.65) }, { x: rand(0.8, 0.86), y: rand(0.35, 0.65) },   // left and right edges
      { x: rand(0.35, 0.65), y: rand(0.18, 0.26) },                                              // high in the middle
      { x: rand(0.14, 0.86), y: rand(0.18, 0.84) },                                              // anywhere
    ];
    const t = pick(wide);
    return clampToGoal({ x: t.x * w, y: t.y * h });
  }

  /** Get the next kick ready. The raccoon announces hers, so there's a longer wait. */
  nextKick(now) {
    this.ball = null;
    this.kicks++;
    this.trick = this.kicks % TRICK_EVERY === 0 ? pick(TRICKS) : null;
    if (!this.trick) { this.kicker = pick(KICKERS); this.nextKickAt = now + 900; return; }
    this.raccoonMood = 'sly';
    this.nextKickAt = now + 2000;
    if (this.state === 'play' && this.timeLeft > 3) {
      sfx.jumpCue();
      this.popup(this.trick.name, this.stage.w / 2, this.stage.h * 0.5, '#ff9fc8', 9, 1.8);
      say(this.trick.name);
    }
  }

  fox(mood, now, ms = 1200) { this.foxMood = mood; this.foxUntil = now + ms; }

  kick(pose, now) {
    const progress = 1 - this.timeLeft / ROUND_SECONDS;
    const from = this.kickPoint;
    this.ball = {
      from, to: this.pickTarget(pose), t0: now, dur: (2600 - progress * 900) * (this.trick ? 1.25 : 1), trick: this.trick,   // gets a little quicker
      arc: this.stage.h * rand(0.05, 0.15), spin: rand(-6, 6), state: 'flying',
    };
    this.kickAnim = 1;
    this.fox('wow', now, this.ball.dur);
    sfx.kick();
  }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.stateT += dt;
    this.app.prompt.set(this.state === 'play' && pose ? '' : coach(pose), now);
    this.netShake = Math.max(0, this.netShake - dt * 2);
    this.kickAnim = Math.max(0, this.kickAnim - dt * 3);

    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    }

    if (this.state === 'play') {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0 && (!this.ball || this.ball.state !== 'flying')) return this.finish();
      if (!this.ball && now >= this.nextKickAt && this.timeLeft > 1) this.kick(this.app.poses.length ? pick(this.app.poses) : pose, now);
    }

    const b = this.ball;
    if (b?.state === 'flying') {
      const e = Math.min(1, (now - b.t0) / b.dur);
      const k = Math.pow(e, 1.5);                       // speeds up as it gets closer
      b.x = b.from.x + (b.to.x - b.from.x) * k;
      b.y = b.from.y + (b.to.y - b.from.y) * k - b.arc * Math.sin(Math.PI * k);
      if (b.trick) {
        const { dx, dy } = b.trick.path(k), side = b.to.x > w / 2 ? -1 : 1;   // swerve through the middle, not off the screen
        b.x += dx * side * w; b.y += dy * h;
      }
      b.r = unit * (1.5 + (BALL_RADIUS - 1.5) * Math.pow(k, 1.2));
      b.rot = b.spin * e;
      b.k = k;
      // It can be blocked once it's most of the way here.
      if (k > 0.55) {
        for (const s of this.app.hands.segments()) {
          // Counts if the glowing hand touches it, or if the real hand in the camera picture does.
          const reach = b.r + unit * HAND_RADIUS;
          if (distToSegment(b.x, b.y, s.a, s.b) < reach || (s.raw && Math.hypot(s.raw.x - b.x, s.raw.y - b.y) < reach)) { this.saved(b, s); break; }
        }
      }
      if (b.state === 'flying' && e >= 1) this.missed(b, now);
    } else if (b) {
      b.vy += h * 1.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.spin * dt;
      b.r *= b.state === 'saved' ? Math.pow(0.35, dt) : Math.pow(1.6, dt);
      b.alpha -= dt * (b.state === 'saved' ? 0.8 : 2.5);
      if (b.alpha <= 0 || b.y > h * 1.5) this.nextKick(now);
    }

    this.particles = updateParticles(this.particles, dt, h * 0.6);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  saved(b, seg) {
    const { unit } = this.stage;
    b.state = 'saved'; b.alpha = 1;
    const dx = b.x - seg.b.x;
    const power = 1 + (seg.force || 0);   // a hard punch sends it flying
    b.vx = (dx >= 0 ? 1 : -1) * unit * rand(30, 60) * power; b.vy = -unit * rand(60, 90) * (0.5 + 0.5 * power); b.spin = rand(-12, 12);
    for (let i = 0; i < 24; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit;
      this.particles.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(PARTY_COLORS), life: rand(0.4, 0.9) });
    }
    if (this.state === 'play') {
      this.app.photos.snap();
      this.score++;
      sfx.save();
      this.fox('joy', performance.now());
      if (b.trick) { this.foiled++; this.raccoonMood = 'wow'; say(pick(['You foiled the raccoon!', 'Raccoon trick, stopped!'])); }
      this.popup(pick(CHEERS), b.x, b.y - b.r * 1.5, '#ffd23f', 8);
    }
  }

  missed(b) {
    if (b.trick) { this.raccoonMood = 'laugh'; this.popup('Hee hee!', this.kickPoint.x, this.stage.h * 0.12, '#ff9fc8', 5); }
    this.fox('smile', performance.now());
    b.state = 'goal'; b.alpha = 1;
    b.vx = (b.x - this.stage.w / 2) * 0.6; b.vy = 0;
    this.netShake = 1;
    sfx.goal();
    if (this.state === 'play') this.popup(pick(['Oops!', 'So close!', 'Try again!']), b.x, b.y - b.r * 1.5, '#fff', 5);
  }

  finish() {
    this.state = 'done'; this.stateT = 0; this.doneAt = performance.now();
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('goalie.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.68; this.startBtn.text = 'Touch the ball to play again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('goalie', { score: this.score });
    this.app.photos.save(this.photo, 'goalie').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size, life = 1.1) { this.popups.push({ text, x, y, color, size, life }); }

  // -------------------------------------------------------------------------
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(20, 90, 60, 0.3)', 'rgba(20, 120, 60, 0.35)');
    this.drawGoal(ctx, now);
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });

    // The kicker, far away in the middle.
    const kp = this.kickPoint;
    const hop = Math.sin(this.kickAnim * Math.PI) * unit * 3;
    if (this.state === 'play') {
      if (this.trick) {
        const mood = this.raccoonMood;
        drawRaccoon(ctx, kp.x, kp.y + unit * 2 - hop, unit * 20, { mood, pose: mood === 'laugh' ? 'giggle' : mood === 'wow' ? 'cheer' : 'sneak', now, lean: this.kickAnim * -0.3 });
      } else drawEmoji(ctx, this.kicker, kp.x, kp.y - unit * 5 - hop, unit * 5, this.kickAnim * -0.4);
      // The fox cheers from beside the goal.
      const mood = now < this.foxUntil ? this.foxMood : 'smile';
      drawFox(ctx, w * 0.052, h * 0.98 - (mood === 'joy' ? Math.abs(Math.sin(now / 110)) * unit * 3 : 0), unit * 21, { mood, pose: mood === 'joy' ? 'cheer' : 'stand', now });
    }

    const b = this.ball;
    if (b?.state === 'flying') {
      // Target ring: where to put your hands.
      const pulse = 1 + Math.sin(now / 120) * 0.08;
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.5 * b.k;
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = unit * 1.2; ctx.setLineDash([unit * 2.5, unit * 2]);
      ctx.beginPath(); ctx.arc(b.to.x, b.to.y, unit * BALL_RADIUS * 1.15 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (b) {
      ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, b.alpha ?? 1));
      // Shadow on the "ground" helps sell the depth.
      if (b.state === 'flying') {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(b.from.x + (b.to.x - b.from.x) * b.k, b.from.y + (b.to.y - b.from.y) * b.k + b.r * 1.2, b.r * 0.9, b.r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
      }
      drawEmoji(ctx, '⚽', b.x, b.y, b.r, b.rot);
      ctx.restore();
    }

    drawParticles(ctx, this.particles);
    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.draw(ctx, this.stage, now);
    }
    this.app.hands.draw(ctx, now, { radius: HAND_RADIUS });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    this.drawHud(ctx);
  }

  drawGoal(ctx, now) {
    const { w, h, unit } = this.stage;
    const shake = this.netShake * Math.sin(now / 30) * unit * 0.8;
    const l = w * 0.1, r = w * 0.9, top = h * 0.12 + shake;
    ctx.save();
    // Net
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = 1;
    const step = unit * 5;
    ctx.beginPath();
    for (let x = l; x <= r; x += step) { ctx.moveTo(x + shake, top); ctx.lineTo(x + shake * 2, h); }
    for (let y = top; y <= h; y += step) { ctx.moveTo(l, y + shake); ctx.lineTo(r, y + shake); }
    ctx.stroke();
    // Posts and crossbar
    ctx.strokeStyle = '#fff'; ctx.lineWidth = unit * 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = unit;
    ctx.beginPath(); ctx.moveTo(l, h); ctx.lineTo(l, top); ctx.lineTo(r, top); ctx.lineTo(r, h); ctx.stroke();
    ctx.restore();
  }

  drawHud(ctx) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play') {
      label(ctx, this.stage, `🧤 ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You saved ${this.score} ${this.score === 1 ? 'ball' : 'balls'}!`, newBest: this.newBest && this.score > 0,
        sinceMs: performance.now() - this.doneAt, photo: this.photo, saved: this.photoSaved,
        raccoon: this.foiled ? { pose: 'cheer', mood: 'laugh' } : undefined });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}
