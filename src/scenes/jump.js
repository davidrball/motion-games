// Jump & Duck: logs roll in along the ground (jump over them!) and birds fly
// in at head height (duck under them!). The game learns how tall you are
// while you stand normally, then watches your hips (jump) and shoulders (duck).
// Misses just go "bonk": there's no way to lose.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { rand, pick, label, tint, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS } from '../ui.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const JUMP_THRESHOLD = 0.15;   // hips this far above normal (as a fraction of torso length) = jumping
const DUCK_THRESHOLD = 0.3;    // shoulders this far below normal = ducking
const OBSTACLE_RADIUS = 7;

const KINDS = {
  log: { emoji: '🪵', need: 'jump', word: 'JUMP!', arrow: '⬆️', cheers: ['Great jump!', 'Boing!', 'Up and over!', 'Wow!'] },
  bird: { emoji: '🐦', need: 'duck', word: 'DUCK!', arrow: '⬇️', cheers: ['Nice duck!', 'Whoosh!', 'Ducked it!', 'Super!'] },
};

export class JumpGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('jump.best') || 0);
    this.showSkeleton = false;
    this.players = new Map();   // pose id -> { baseHip, baseSh, state, ... }
    this.startBtn = new HoldButton({ emoji: '🐸', text: 'Touch the frog to start!', x: 0.5, y: 0.42, r: 10, color: '#8ac926', onSelect: () => this.startRound() });
    this.home = new HoldButton({ emoji: '🏠', text: 'Home', x: 0.12, y: 0.8, r: 6.5, onSelect: () => app.setScene('menu') });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.8;
    this.home.reset();
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.obstacles = []; this.particles = []; this.popups = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.nextAt = 0; this.lastTick = null; this.cue = null;
    this.photo = null; this.saved = false; this.lastKinds = [];
    this.startBtn.reset(); this.startBtn.y = 0.42; this.startBtn.text = 'Touch the frog to start!';
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    this.nextAt = performance.now() + 2000;
    sfx.start();
    this.popups.push({ text: 'Stand tall!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 10, life: 1.5, color: '#fff' });
  }

  // ---- body tracking ------------------------------------------------------
  /** Learn each player's normal standing height, and work out if they're jumping or ducking. */
  trackPlayers(dt) {
    const seen = new Set();
    for (const pose of this.app.poses) {
      const p = pose.points;
      const hip = (p[LM.LEFT_HIP].y + p[LM.RIGHT_HIP].y) / 2;
      const sh = (p[LM.LEFT_SHOULDER].y + p[LM.RIGHT_SHOULDER].y) / 2;
      let pl = this.players.get(pose.id);
      if (!pl) { pl = { baseHip: hip, baseSh: sh, state: 'stand', stateFor: 0 }; this.players.set(pose.id, pl); }
      seen.add(pose.id);
      const torso = Math.max(0.05, pl.baseHip - pl.baseSh);
      const prev = pl.state;
      if (hip < pl.baseHip - JUMP_THRESHOLD * torso) pl.state = 'jump';
      else if (sh > pl.baseSh + DUCK_THRESHOLD * torso) pl.state = 'duck';
      else pl.state = 'stand';
      pl.stateFor = prev === pl.state ? pl.stateFor + dt : 0;
      // Follow slow changes (stepping closer/further) while standing; if someone stays
      // "jumping" or "ducking" for ages we've probably got the baseline wrong, so drift too.
      const rate = pl.state === 'stand' ? 1.5 : pl.stateFor > 2.5 ? 0.5 : 0;
      const k = Math.min(1, dt * rate);
      pl.baseHip += (hip - pl.baseHip) * k; pl.baseSh += (sh - pl.baseSh) * k;

      // Screen positions where obstacles should pass (based on normal standing height).
      const t = pl.baseHip - pl.baseSh;
      const ankles = [p[LM.LEFT_ANKLE], p[LM.RIGHT_ANKLE]].filter((a) => a.visibility > 0.5);
      const feet = ankles.length ? Math.max(...ankles.map((a) => a.y)) : pl.baseHip + t * 1.1;
      const toY = (y) => this.stage.toScreen({ x: 0, y }).y;
      pl.cx = this.stage.toScreen({ x: (p[LM.LEFT_SHOULDER].x + p[LM.RIGHT_SHOULDER].x) / 2, y: 0 }).x;
      pl.halfWidth = Math.abs(this.stage.toScreen(p[LM.LEFT_SHOULDER]).x - this.stage.toScreen(p[LM.RIGHT_SHOULDER]).x) * 0.7;
      pl.feetY = Math.min(this.stage.h * 0.95, toY(feet));
      pl.headY = toY(pl.baseSh - t * 0.45);
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);
  }

  nearestPlayer(x) {
    let best = null;
    for (const [id, pl] of this.players) if (!best || Math.abs(pl.cx - x) < Math.abs(best.pl.cx - x)) best = { id, pl };
    return best;
  }

  spawn(now) {
    // Mix it up, but never three of the same in a row.
    let kind = Math.random() < 0.5 ? 'log' : 'bird';
    if (this.lastKinds.length >= 2 && this.lastKinds.every((k) => k === kind)) kind = kind === 'log' ? 'bird' : 'log';
    this.lastKinds = [...this.lastKinds, kind].slice(-2);
    const progress = 1 - this.timeLeft / ROUND_SECONDS;
    const { w, unit } = this.stage;
    this.obstacles.push({
      kind, x: w + unit * OBSTACLE_RADIUS * 2, y: null, r: unit * OBSTACLE_RADIUS,
      speed: w * (0.24 + progress * 0.1), judged: new Map(), cued: false, seed: rand(0, 10),
    });
  }

  // ---- update -------------------------------------------------------------
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.trackPlayers(dt);
    this.app.prompt.set(coach(pose, { needFullBody: true }), now);

    if (this.state !== 'play') {
      this.home.update(dt, this.app.hands, this.stage);
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      if (now >= this.nextAt && this.timeLeft > 3) {
        this.spawn(now);
        const progress = 1 - this.timeLeft / ROUND_SECONDS;
        this.nextAt = now + (2800 - progress * 900) * rand(0.9, 1.2);
      }
    }

    for (const o of this.obstacles) {
      o.x -= o.speed * dt;
      const near = this.nearestPlayer(o.x);
      const targetY = near ? (o.kind === 'log' ? near.pl.feetY - o.r * 0.7 : near.pl.headY) : (o.kind === 'log' ? h * 0.85 : h * 0.3);
      o.y = o.y === null ? targetY : o.y + (targetY - o.y) * Math.min(1, dt * 4);

      // Heads-up about one second before it arrives.
      if (!o.cued && near && o.x - near.pl.cx < o.speed * 1.0 && this.state === 'play') {
        o.cued = true;
        this.cue = { kind: o.kind, until: now + 1300 };
        (o.kind === 'log' ? sfx.jumpCue : sfx.duckCue)();
      }

      // Judge each player as the obstacle passes them.
      for (const [id, pl] of this.players) {
        let j = o.judged.get(id);
        if (!j) { j = { ok: false, done: false }; o.judged.set(id, j); }
        if (j.done) continue;
        const inside = Math.abs(o.x - pl.cx) < pl.halfWidth + o.r;
        if (inside && pl.state === KINDS[o.kind].need) { j.ok = j.done = true; this.success(o, pl, now); }
        else if (o.x < pl.cx - pl.halfWidth - o.r) { j.done = true; this.miss(o, pl); }
      }
    }
    this.obstacles = this.obstacles.filter((o) => o.x > -o.r * 2);

    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  success(o, pl, now) {
    if (this.state !== 'play') return;
    const { unit } = this.stage;
    this.app.photos.snap(now);
    this.score++;
    sfx.save();
    const y = o.kind === 'log' ? pl.feetY : pl.headY;
    for (let i = 0; i < 20; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 45) * unit;
      this.particles.push({ x: pl.cx, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(PARTY_COLORS), life: rand(0.4, 0.9) });
    }
    this.popups.push({ text: pick(KINDS[o.kind].cheers), x: pl.cx, y: pl.headY - unit * 12, size: 8, life: 1.1, color: '#ffd23f' });
  }

  miss(o, pl) {
    if (this.state !== 'play') return;
    sfx.bonk();
    this.popups.push({ text: pick(['Oops!', 'Bonk!', 'Next time!']), x: pl.cx, y: pl.headY - this.stage.unit * 10, size: 5, life: 1, color: '#fff' });
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.obstacles = []; this.cue = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('jump.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the frog to play again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'jump').then((f) => { this.saved = !!f; });
  }

  // ---- draw ---------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(60, 140, 220, 0.25)', 'rgba(40, 140, 40, 0.35)');
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });

    // Ground line at the main player's feet.
    const main = this.app.pose && this.players.get(this.app.pose.id);
    if (main) {
      ctx.save();
      ctx.strokeStyle = 'rgba(140, 220, 100, 0.55)'; ctx.lineWidth = unit * 1.2; ctx.setLineDash([unit * 3, unit * 2]);
      ctx.beginPath(); ctx.moveTo(0, main.feetY); ctx.lineTo(w, main.feetY); ctx.stroke();
      ctx.restore();
    }

    for (const o of this.obstacles) {
      if (o.kind === 'log') drawEmoji(ctx, '🪵', o.x, o.y, o.r, -o.x / o.r);   // rolls as it moves
      else {
        const flap = Math.sin(now / 90 + o.seed);
        drawEmoji(ctx, '🐦', o.x, o.y + flap * unit, o.r, flap * 0.15);
      }
    }

    // Status under each player: a little arrow when we see a jump or a duck.
    for (const pl of this.players.values()) {
      if (pl.state === 'jump') drawEmoji(ctx, '✨', pl.cx, pl.feetY + unit * 2, unit * 4);
    }

    drawParticles(ctx, this.particles);
    if (this.state !== 'play') {
      this.home.draw(ctx, this.stage, now);
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.draw(ctx, this.stage, now);
    }
    this.app.hands.draw(ctx, now, { radius: 3 });

    if (this.cue && now < this.cue.until) {
      const k = KINDS[this.cue.kind];
      const pulse = 1 + Math.sin(now / 80) * 0.06;
      label(ctx, this.stage, `${k.arrow} ${k.word} ${k.arrow}`, w / 2, h * 0.17, 12 * pulse, this.cue.kind === 'log' ? '#8ac926' : '#4cc9f0');
    }
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }

    if (this.state === 'play') {
      label(ctx, this.stage, `⭐ ${this.score}`, unit * 14, unit * 9, 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `${this.score} jumps and ducks!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.saved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}
