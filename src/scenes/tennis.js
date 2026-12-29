// Tennis: rally with the fox. He hits the ball over the net, it bounces, and a
// swing of either arm sends it back. Every hit in a row makes it a little faster.
//
// Made for a small child: once the ball has bounced on their side, ANY swing
// hits it, with either hand, wherever the hand is. Just putting the racket in
// the way works too. The first ball, and one after a couple of misses, hangs in
// the air and waits. A miss only starts the count again; the fox never misses.
// Every five in a row wins a sillier racket. Twice a round the raccoon throws
// something squishy instead; hit it back at her.
//
// Swings are spotted in tennisswing.js. The court is flat drawing with a bit of
// perspective: X is sideways from the middle, H is height off the ground (both in
// pixels, at the player's end), and d is how far away, 0 (player) to 1 (fox).

import { distToSegment, PLAYER_COLORS } from '../hands.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { say } from '../speech.js';
import { INK } from '../theme.js';
import { drawFox, drawRaccoon } from '../cast.js';
import { raccoonSays } from '../pranks.js';
import { swingLevel } from '../swing.js';
import { CLUBS, drawClub } from '../clubs.js';
import { golfForce } from '../golfswing.js';
import { TennisSwing, BodyFrame } from '../tennisswing.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { registerStickers } from '../stickers.js';
import { rand, pick, label, tint, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('tennis', { emoji: '🎾', name: 'Tennis', stickers: [
  { id: 'tennis-play', emoji: '🎾', rounds: 1, hint: 'Play a round' },
  { id: 'tennis-rally5', emoji: 'club:chicken', test: (s) => s.bestRally >= 5, hint: '5 hits in a row' },
  { id: 'tennis-splat', emoji: '🍅', test: (s) => s.splats >= 2, hint: 'Splat the raccoon twice in one round' },
  { id: 'tennis-rounds', emoji: '🥇', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'tennis-total', emoji: '🏟️', total: 100, hint: '100 hits in all' },
  { id: 'tennis-rally15', emoji: '🏆', test: (s) => s.bestRally >= 15, gold: true, hint: '15 hits in a row' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 75;
const SLOWEST = 2.5, FASTEST = 1.3;   // seconds for the ball to come over the net
const QUICKER = 0.96;                 // each hit in a row takes this much of the time
const BOUNCE = 0.6;                   // how far along the ball bounces; from here on it can be hit
const LATE_S = 0.65;                  // still hittable this long after it arrives
const WAIT_S = 5;                     // how long a waiting ball waits
const FOLLOW_S = 0.3;                 // a swing that's still speeding up makes the hit harder
const BALL_R = 6.5;                   // stage units, at the player's end
const FAR = 2;                        // how deep the court looks
const NET = 0.5, NET_H = 19;          // where the net is, and how tall (stage units)
const FOX_TALL = 64;                  // stage units, if he stood at the player's end
const PRANKS = [0.28, 0.64];          // when the raccoon turns up, as fractions of the round
const SQUISHY = [{ emoji: '🍅', color: '#ff4a3d', name: 'tomato' }, { emoji: '🎂', color: '#ff9fc8', name: 'cake' }, { emoji: '🍉', color: '#ff3b5c', name: 'watermelon' }];
// The rackets, from sensible to silly.
const RACKETS = [{ id: 'racket' }, ...['chicken', 'fish', 'noodle', 'wand'].map((id) => CLUBS.find((c) => c.id === id))];
const CHEERS = ['Nice hit!', 'Pow!', 'Great!', 'Wow!', 'Got it!'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, k) => a + (b - a) * k;

export class TennisGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('tennis.best') || 0);
    this.showSkeleton = false;
    this.startBtn = new HoldButton({ emoji: '🎾', text: 'Touch the ball to start!', x: 0.5, y: 0.5, r: 11, color: '#8ac926', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.85;
    this.reset('ready');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.particles = []; this.popups = [];
    this.score = 0; this.rally = 0; this.bestRally = 0; this.misses = 0; this.splats = 0; this.pranks = 0;
    this.racket = 0; this.balls = 0;
    this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false;
    this.ball = null; this.serveIn = 1.6; this.turn = 0;
    this.fox = { X: 0, to: 0, swing: 9, mood: 'happy', moodT: 0, dizzy: 0 };
    this.raccoon = null;
    this.swings = [new TennisSwing(), new TennisSwing()]; this.frames = [new BodyFrame(), new BodyFrame()]; this.seenAt = [0, 0];
    this.swish = [0, 0];
    this.testing = null;
    this.startBtn.reset(); this.startBtn.y = 0.5; this.startBtn.text = 'Touch the ball to start!';
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
    if (k === 't') { this.tests = (this.tests ?? -1) + 1; this.testing = [0.4, 1, 0][this.tests % 3]; }   // grown-up test swings: hits the next ball
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    sfx.start();
    say('Here comes the ball! Swing!');
  }

  // ---- the court ----------------------------------------------------------------------
  project(X, H, d) {
    const { w, h } = this.stage, s = 1 / (1 + Math.max(-0.4, d) * FAR), horizon = h * 0.14, ground = h * 1.02;
    return { x: w / 2 + X * s, y: horizon + (ground - horizon) * s - H * s, s };
  }

  /** Whose turn it is to hit. With two players they take turns, if both are in view. */
  hitter() {
    const { poses } = this.app;
    return poses.find((p) => p.id === this.turn) || this.app.pose || poses[0] || null;
  }

  /** Somewhere easy to reach beside the player, on either side, as { X, H }. */
  contactSpot(pose) {
    const { w, h } = this.stage;
    const side = Math.random() < 0.5 ? -1 : 1;
    let x = w * (0.5 + side * 0.2), y = h * 0.5;
    if (pose) {
      // Go by body size, not shoulder width, which vanishes when they stand side-on.
      const P = pose.points, size = this.app.hands.bodySize(pose);
      const o = this.stage.toScreen({ x: 0, y: 0 }), one = this.stage.toScreen({ x: 1, y: 1 });
      const spot = this.app.hands.mapPoint(pose, {
        x: (P[LM.LEFT_SHOULDER].x + P[LM.RIGHT_SHOULDER].x) / 2 + side * size * rand(1.1, 1.4) / (one.x - o.x),
        y: (P[LM.LEFT_SHOULDER].y + P[LM.RIGHT_SHOULDER].y) / 2 + size * rand(-0.2, 0.6) / (one.y - o.y),
      });
      ({ x, y } = spot);
    }
    x = clamp(x, w * 0.14, w * 0.86); y = clamp(y, h * 0.3, h * 0.78);
    const floor = this.project(0, 0, 0).y;
    return { X: x - w / 2, H: floor - y };
  }

  // ---- hitting back and forth ------------------------------------------------------------
  /** The ball sets off towards the player. `from` is an X at the far end. */
  send(from, { junk = null } = {}) {
    const { unit } = this.stage, pose = this.hitter();
    this.balls++;
    const wait = this.balls === 1 || this.misses >= 2;
    const dur = junk ? SLOWEST : Math.max(FASTEST, SLOWEST * QUICKER ** this.rally);
    const to = this.contactSpot(pose);
    this.ball = { dir: 'in', e: 0, dur, wait: wait ? WAIT_S : 0, wasWait: wait, junk, player: pose?.id ?? 0,
      from: { X: from, H: unit * FOX_TALL * 0.4 }, to, bounceX: mix(from, to.X, BOUNCE), bounced: false, spin: rand(-7, 7), trail: [] };
  }

  /** Where the incoming ball is: over the net, one bounce, and up to the player. */
  inPath(b) {
    const { unit } = this.stage, e = b.e, X = mix(b.from.X, b.to.X, e);
    if (e < BOUNCE) { const p = e / BOUNCE; return { X, H: b.from.H * (1 - p) + unit * 60 * p * (1 - p), d: 1 - e }; }
    const p = (e - BOUNCE) / (1 - BOUNCE);
    return { X, H: b.to.H * p + unit * 26 * p * (1 - p), d: e < 1 ? 1 - e : (1 - e) * b.dur * 0.25 };   // once it's here it drifts past slowly
  }

  /** And on its way back to the far end. */
  outPath(b) {
    const { unit } = this.stage, e = b.e;
    return { X: mix(b.from.X, b.to.X, e), H: mix(b.from.H, b.to.H, e) + unit * (90 - 45 * b.force) * e * (1 - e), d: mix(b.from.d, 1, e) };
  }

  hittable(b) { return b?.dir === 'in' && b.e >= BOUNCE; }

  hit(force, dx, at) {
    const { w, unit } = this.stage, b = this.ball;
    const p = this.inPath(b);
    // It goes roughly the way the arm went, always somewhere the fox can get to.
    const X = b.junk ? this.raccoon.X : clamp((Math.sign(dx) || pick([-1, 1])) * rand(0.05, 0.36) * w, -0.36 * w, 0.36 * w);
    this.ball = { dir: 'out', e: 0, force, t: 0, level: 0, junk: b.junk, player: b.player, spin: rand(-9, 9), trail: [],
      from: { X: p.X, H: p.H, d: p.d }, to: { X, H: unit * FOX_TALL * (b.junk ? 0.6 : 0.4) }, dur: b.dur * 0.75 };
    this.misses = 0; this.score++; this.rally++;
    this.bestRally = Math.max(this.bestRally, this.rally);
    if (!b.junk) this.fox.to = X;
    this.swish[b.player] = 1;
    const racket = RACKETS[this.racket];
    if (racket.sound) sfx[racket.sound](3); else sfx.pock();
    this.smack(at, 0);
    this.power(force);
    this.app.photos.snap();
    this.cheer(at);
    if (this.app.settings.players === 2) this.turn = 1 - this.turn;
  }

  smack(at, level) {
    const { unit } = this.stage;
    for (let i = 0; i < 14 + level * 14; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 40 + level * 25) * unit;
      this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.5, 1.3) * unit, color: pick(level === 2 ? ['#ff9f1c', '#ffd23f', '#fff'] : PARTY_COLORS), life: rand(0.3, 0.7) });
    }
  }

  /** How hard it was hit; can go up while the swing is still speeding up. */
  power(force) {
    const b = this.ball, level = swingLevel(force);
    b.force = Math.max(b.force, force);
    b.fast = 1 + 0.6 * b.force;
    if (level <= b.level) return;
    b.level = level;
    sfx.smash(level);
    if (level === 2 && !b.junk) { this.setFox('wow', 1.4); this.fox.dizzy = 1; }
  }

  cheer(at) {
    const { w, h, unit } = this.stage;
    if (this.rally % 5 === 0) {
      confetti(this.particles, this.stage, 70);
      sfx.cheer();
      const next = Math.min(RACKETS.length - 1, this.rally / 5);
      const fresh = next > this.racket;
      if (fresh) this.racket = next;
      this.popup(`${this.rally} in a row!`, w / 2, h * 0.3, '#ffd23f', 11, 1.6);
      if (fresh) this.popup(`${RACKETS[next].name}!`, w / 2, h * 0.3 + unit * 11, '#ff9fc8', 7, 1.8);
      say(`${this.rally} in a row!${fresh ? ` You get the ${RACKETS[next].name}!` : ''}`);
    } else this.popup(this.rally >= 2 ? String(this.rally) : pick(CHEERS), at.x, Math.max(unit * 20, at.y - unit * 12), '#ffd23f', this.rally >= 2 ? 11 : 7);
  }

  missed() {
    const { w, h } = this.stage, b = this.ball;
    this.ball = null; this.serveIn = 1.3;
    if (this.app.settings.players === 2) this.turn = 1 - this.turn;
    if (b.junk) {   // the raccoon's tricks never cost anything
      this.raccoon.mood = 'laugh'; this.raccoon.leave = 1.4;
      raccoonSays('Hee hee! Too slow!');
      return;
    }
    if (this.rally >= 3) say(pick(['Good rally! Again!', 'So close! Here comes another!']));
    this.popup(pick(['So close!', 'Try again!', 'Whoops!']), w / 2, h * 0.34, '#fff', 7);
    sfx.goal();
    this.rally = 0; this.misses++;
    this.setFox('happy', 1);
  }

  setFox(mood, secs) { this.fox.mood = mood; this.fox.moodT = secs; }

  /** The ball has got to the other end. */
  returned(now) {
    const b = this.ball;
    if (b.junk) return this.splat(b);
    if (this.timeLeft <= 0) return this.finish();
    if (this.pranks < PRANKS.length && 1 - this.timeLeft / ROUND_SECONDS > PRANKS[this.pranks] && this.timeLeft > 8) return this.prank();
    if (!this.hitter()) { this.ball = null; this.serveIn = 1; return; }   // nobody there: hang on to it
    this.foxHits();
  }

  foxHits() {
    this.fox.swing = 0;
    sfx.pock(0.6);
    this.send(this.fox.X);
  }

  // ---- the raccoon -------------------------------------------------------------------------
  prank() {
    const { w } = this.stage;
    this.pranks++;
    this.ball = null; this.serveIn = Infinity;
    const junk = pick(SQUISHY);
    this.raccoon = { X: this.fox.X > 0 ? -0.34 * w : 0.34 * w, t: 0, rise: 0, junk, thrown: false, mood: 'sly', leave: Infinity, splat: null };
    this.fox.to = -this.raccoon.X * 0.7;
    this.setFox('wow', 3);
    sfx.jumpCue();
    say(`Uh oh! The raccoon has a ${junk.name}! Hit it back!`);
  }

  splat(b) {
    const { h, unit } = this.stage, r = this.raccoon, at = this.project(b.to.X, b.to.H, 1);
    this.ball = null; this.serveIn = 1.8; this.splats++;
    r.splat = b.junk.color; r.mood = 'laugh'; r.leave = 1.6;
    sfx.slap();
    for (let i = 0; i < 45; i++) { const a = rand(0, Math.PI * 2), sp = rand(8, 40) * unit; this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.8) * unit, color: pick([b.junk.color, b.junk.color, '#fff']), life: rand(0.4, 1) }); }
    this.popup('SPLAT!', at.x, h * 0.2, b.junk.color, 11, 1.5);
    this.setFox('joy', 1.6);
    raccoonSays(pick(['Hee hee! You got me!', 'Ha ha! Yummy!', 'Eww! Good shot!']));
  }

  updateRaccoon(dt) {
    const r = this.raccoon;
    if (!r) return;
    r.t += dt; r.leave -= dt;
    r.rise = clamp(r.rise + (r.leave > 0 ? dt : -dt) * 4, 0, 1);
    if (!r.thrown && r.t > 1.9 && this.hitter()) { r.thrown = true; sfx.launch(); this.send(r.X, { junk: r.junk }); }
    if (r.leave < 0 && r.rise === 0) this.raccoon = null;
  }

  // ---- update --------------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.app.prompt.set(this.state === 'play' && pose ? '' : coach(pose), now);
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.update(dt, this.app.hands, this.stage);

    const swing = this.watchSwings();
    if (this.state === 'play') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      this.updateRaccoon(dt);
      this.updateBall(dt, now, swing);
    }

    const f = this.fox;
    f.X += (f.to - f.X) * Math.min(1, dt * 5); f.running = Math.abs(f.to - f.X) > unit * 4;
    f.swing += dt; f.dizzy = Math.max(0, f.dizzy - dt); f.moodT -= dt;
    if (f.moodT < 0) f.mood = 'happy';
    this.swish = this.swish.map((s) => Math.max(0, s - dt * 4));
    this.particles = updateParticles(this.particles, dt, h * 0.6);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  /** Every player's swings, by player. */
  watchSwings() {
    const out = [null, null];
    for (const pose of this.app.poses) {
      const i = pose.id;
      if (!this.swings[i] || pose.time === this.seenAt[i]) continue;
      this.seenAt[i] = pose.time;
      out[i] = this.swings[i].feed(this.frames[i].hands(pose, (p) => this.stage.toScreen(p)), pose.time);
      if (out[i]) { out[i].force = golfForce(out[i].speed); this.lastSpeed = out[i].speed; }
    }
    return out;
  }

  updateBall(dt, now, swing) {
    const b = this.ball, { h, unit } = this.stage;
    if (!b) {
      if (this.timeLeft <= 0 && !this.raccoon) return this.finish();
      this.serveIn -= dt;
      if (this.serveIn <= 0 && !this.raccoon && this.hitter()) this.foxHits();
      return;
    }
    if (b.dir === 'out') {
      b.t += dt;
      const s = swing[b.player];
      if (s && b.t < FOLLOW_S) this.power(s.force);
      if (b.level && !b.told && b.t > FOLLOW_S) { b.told = true; if (this.rally % 5) this.popup(b.level === 2 ? 'SUPER SMASH!' : 'Strong!', this.stage.w / 2, h * 0.58, b.level === 2 ? '#ff9f1c' : '#ffd23f', b.level === 2 ? 11 : 7); }
      b.e += (dt / b.dur) * b.fast;
      Object.assign(b, this.outPath(b));
      this.leaveTrail(b);
      if (b.e >= 1) this.returned(now);
      return;
    }

    // Coming in. It hangs about a little when it arrives, and a waiting ball stops altogether.
    if (b.wait > 0 && b.e >= 0.97) b.wait -= dt;
    else b.e += (dt / b.dur) * (b.e > 0.9 ? 0.75 : 1);
    Object.assign(b, this.inPath(b));
    this.leaveTrail(b);
    if (!b.bounced && b.e >= BOUNCE) {
      b.bounced = true; sfx.boing(2);
      if (b.wasWait) say('Swing!');
    }
    if (this.hittable(b)) {
      const at = this.project(b.X, b.H, b.d), who = this.app.poses.some((p) => p.id === b.player) ? swing[b.player] : swing[0] || swing[1];
      if (this.testing !== null && b.e > 0.95) { const f = this.testing; this.testing = null; return this.hit(f, rand(-1, 1), at); }
      if (who) return this.hit(who.force, who.dx, at);
      if (b.e > 0.85 && this.touching(at, unit * BALL_R * at.s)) return this.hit(0, b.X, at);
    }
    if ((b.e - 1) * b.dur > LATE_S * 0.75) this.missed();
  }

  /** Is a racket (or the mouse) in the way of the ball? */
  touching(at, r) {
    const reach = r + this.stage.unit * 2.5;
    if (this.rackets().some((k) => distToSegment(at.x, at.y, k, k.tip) < reach)) return true;
    const m = this.app.hands.mouse?.segment;
    return !!m && distToSegment(at.x, at.y, m.a, m.b) < reach;
  }

  leaveTrail(b) {
    b.trail.push({ X: b.X, H: b.H, d: b.d });
    if (b.trail.length > 10) b.trail.shift();
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now(); this.ball = null; this.raccoon = null;
    this.newBest = this.bestRally > this.best;
    if (this.newBest) { this.best = this.bestRally; localStorage.setItem('tennis.best', String(this.best)); }
    this.app.stickers?.roundOver('tennis', { score: this.score, bestRally: this.bestRally, splats: this.splats });
    this.startBtn.reset(); this.startBtn.y = 0.68; this.startBtn.text = 'Touch the ball to play again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'tennis').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size, life = 1.1) { this.popups.push({ text, x, y, color, size, life }); }

  // ---- drawing ---------------------------------------------------------------------------------
  /** A racket for each hand the camera can see: { x, y, tip, angle, length, player, side }. */
  rackets() {
    const { unit } = this.stage, out = [];
    for (const s of this.app.hands.hands.values()) {
      const pose = this.app.poses.find((p) => p.id === s.player);
      if (!pose || !s.pos || (pose.hands[s.side].visibility ?? 1) < 0.5) continue;
      const [el, wr] = s.side === 'left' ? [LM.LEFT_ELBOW, LM.LEFT_WRIST] : [LM.RIGHT_ELBOW, LM.RIGHT_WRIST];
      const a = this.stage.toScreen(pose.points[el]), b = this.stage.toScreen(pose.points[wr]);
      const angle = Math.atan2(-(b.x - a.x), b.y - a.y);   // 0 points down
      const length = clamp(this.app.hands.bodySize(pose) * 1.1, unit * 17, unit * 30);
      out.push({ x: s.pos.x, y: s.pos.y, angle, length, player: s.player, side: s.side, tip: { x: s.pos.x - Math.sin(angle) * length, y: s.pos.y + Math.cos(angle) * length } });
    }
    return out;
  }

  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(70, 160, 230, 0.35)', 'rgba(20, 110, 80, 0.2)');
    this.drawCourt(ctx);
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });
    const b = this.state === 'play' ? this.ball : null;
    if (this.state === 'play') { this.drawRaccoon(ctx, now); this.drawFox(ctx, now); }
    if (b && b.d > NET) this.drawBall(ctx, b, now);
    this.drawNet(ctx);
    if (b?.dir === 'in') this.drawSpot(ctx, b, now);
    if (this.state !== 'done') for (const r of this.rackets()) this.drawPlayerRacket(ctx, r);
    if (b && b.d <= NET) this.drawBall(ctx, b, now);
    drawParticles(ctx, this.particles);
    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.draw(ctx, this.stage, now);
      this.app.hands.draw(ctx, now, { radius: 3 });
    }
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    this.drawHud(ctx, now);
  }

  drawCourt(ctx) {
    const { w, unit } = this.stage, at = (X, d) => this.project(X, 0, d);
    const quad = (x0, x1, d0, d1) => { ctx.beginPath(); for (const [X, d] of [[x0, d0], [x1, d0], [x1, d1], [x0, d1]]) { const p = at(X, d); ctx.lineTo(p.x, p.y); } ctx.closePath(); };
    const W = w * 0.52;
    ctx.save();
    // The far end is solid, fading out towards the player so they can see themselves.
    const top = at(0, 1.25).y, bottom = at(0, 0).y, g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, 'rgba(47, 143, 91, 0.95)'); g.addColorStop(0.35, 'rgba(47, 143, 91, 0.5)'); g.addColorStop(1, 'rgba(47, 143, 91, 0.25)');
    ctx.fillStyle = g; quad(-W * 3, W * 3, 0, 1.25); ctx.fill();
    const c = ctx.createLinearGradient(0, top, 0, bottom);
    c.addColorStop(0, 'rgba(46, 120, 200, 0.95)'); c.addColorStop(0.35, 'rgba(46, 120, 200, 0.55)'); c.addColorStop(1, 'rgba(46, 120, 200, 0.2)');
    ctx.fillStyle = c; quad(-W, W, 0, 1.08); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineJoin = 'round'; ctx.lineWidth = unit * 0.7;
    quad(-W, W, 0, 1.08); ctx.stroke();
    ctx.lineWidth = unit * 0.5;
    const line = (x0, d0, x1, d1) => { const a = at(x0, d0), b = at(x1, d1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
    line(-W, 0.8, W, 0.8); line(-W, 0.24, W, 0.24); line(0, 0.24, 0, 0.8);
    ctx.restore();
  }

  drawNet(ctx) {
    const { w, unit } = this.stage, W = w * 0.58, H = unit * NET_H;
    const a = this.project(-W, 0, NET), b = this.project(W, 0, NET), t = this.project(-W, H, NET);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = Math.max(1, unit * 0.15);
    ctx.beginPath();
    for (let x = a.x; x <= b.x; x += unit * 2) { ctx.moveTo(x, t.y); ctx.lineTo(x, a.y); }
    for (let y = t.y; y <= a.y; y += unit * 2) { ctx.moveTo(a.x, y); ctx.lineTo(b.x, y); }
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = unit * 1.6;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, t.y); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, t.y); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = unit * 1.2;
    ctx.beginPath(); ctx.moveTo(a.x, t.y); ctx.lineTo(b.x, t.y); ctx.stroke();
    ctx.restore();
  }

  drawFox(ctx, now) {
    const { unit } = this.stage, f = this.fox, p = this.project(f.X, 0, 1), tall = unit * FOX_TALL * p.s;
    const k = clamp(f.swing / 0.3, 0, 1), cheer = f.mood === 'joy';
    // His racket arm: back while he waits, then round and across.
    const paw = f.swing < 0.45 ? [mix(125, 60, k), mix(-90, -190, k)] : [115, -115 + Math.sin(now / 200) * 6];
    const angle = f.swing < 0.45 ? mix(-1.4, -3.9, k) : -2.5;
    const hop = f.running ? Math.abs(Math.sin(now / 70)) * tall * 0.06 : cheer ? Math.abs(Math.sin(now / 110)) * tall * 0.15 : 0;
    const lean = (f.running ? Math.sign(f.to - f.X) * 0.14 : 0) + Math.sin(now / 60) * 0.12 * f.dizzy, s = tall / 345;
    this.shadow(ctx, f.X, 1, tall * 0.28);
    drawFox(ctx, p.x, p.y - hop, tall, { pose: [[-90, -80], paw], mood: f.mood, lean, now });
    ctx.save(); ctx.translate(p.x, p.y - hop); ctx.rotate(lean);
    drawRacket(ctx, paw[0] * s, paw[1] * s, tall * 0.5, angle, '#ff5fa2');
    ctx.restore();
  }

  drawRaccoon(ctx, now) {
    const r = this.raccoon, { unit } = this.stage;
    if (!r) return;
    const p = this.project(r.X, 0, 1), tall = unit * FOX_TALL * p.s * (0.2 + 0.8 * r.rise);
    ctx.save(); ctx.globalAlpha = Math.min(1, r.rise * 2);
    drawRaccoon(ctx, p.x, p.y, tall, { pose: r.mood === 'laugh' ? 'giggle' : r.thrown ? 'stand' : 'cheer', mood: r.mood, splat: r.splat, now });
    if (!r.thrown) drawEmoji(ctx, r.junk.emoji, p.x, p.y - tall * 1.15 - Math.abs(Math.sin(now / 150)) * unit * 2, unit * 3.6);
    ctx.restore();
  }

  shadow(ctx, X, d, r) {
    const p = this.project(X, 0, d);
    ctx.fillStyle = 'rgba(20, 10, 50, 0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }

  /** Where the ball is heading, with a ring closing in on it: when they meet, swing! */
  drawSpot(ctx, b, now) {
    const { unit } = this.stage, at = this.project(b.to.X, b.to.H, 0), r = unit * BALL_R * 1.25;
    const go = this.hittable(b), color = go ? '#8aff5c' : this.app.settings.players === 2 ? PLAYER_COLORS[b.player].left : '#ffd23f';
    ctx.save();
    ctx.globalAlpha = 0.4 + 0.5 * Math.min(1, b.e);
    ctx.strokeStyle = color; ctx.lineWidth = unit * 1.1; ctx.setLineDash([unit * 2.5, unit * 2]);
    ctx.beginPath(); ctx.arc(at.x, at.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]); ctx.lineWidth = unit * 0.8;
    ctx.beginPath(); ctx.arc(at.x, at.y, r * (1 + 1.8 * Math.max(0, 1 - b.e)), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (go && (b.wasWait || this.rally < 3)) label(ctx, this.stage, 'SWING!', at.x, at.y - r - unit * 7, 8 + Math.sin(now / 80) * 0.8, '#8aff5c');
    else if (this.app.settings.players === 2) label(ctx, this.stage, `Player ${b.player + 1}`, at.x, at.y - r - unit * 5, 5, color);
  }

  drawBall(ctx, b, now) {
    const { unit } = this.stage, p = this.project(b.X, b.H, b.d), r = unit * BALL_R * p.s;
    if (b.d > 0) this.shadow(ctx, b.X, b.d, r);
    const hot = b.level === 2 ? '#ff9f1c' : b.dir === 'in' && this.rally >= 10 ? '#ffd23f' : '#ffffff';
    b.trail.forEach((q, i) => {
      const t = this.project(q.X, q.H, q.d), k = (i + 1) / b.trail.length;
      ctx.globalAlpha = k * (b.level === 2 ? 0.6 : 0.25); ctx.fillStyle = b.level === 2 && i % 2 ? '#ff5d2e' : hot;
      ctx.beginPath(); ctx.arc(t.x, t.y, unit * BALL_R * t.s * k * (b.level === 2 ? 1.2 : 0.85), 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (b.junk) return drawEmoji(ctx, b.junk.emoji, p.x, p.y, r * 1.3, b.e * b.spin);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(b.e * b.spin);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = '#d8f23c'; ctx.fill();
    ctx.save(); ctx.clip(); ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.2;
    for (const k of [-1, 1]) { ctx.beginPath(); ctx.arc(k * r * 1.25, 0, r * 0.95, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  drawPlayerRacket(ctx, r) {
    const { unit } = this.stage, color = (PLAYER_COLORS[r.player] || PLAYER_COLORS[0])[r.side], kind = RACKETS[this.racket];
    const pop = 1 + 0.25 * (this.swish[r.player] || 0);
    if (kind.id === 'racket') drawRacket(ctx, r.x, r.y, r.length * pop, r.angle, color);
    else drawClub(ctx, kind, r.x, r.y, r.length * pop, r.angle, Math.sin(performance.now() / 180) * 0.4);
    ctx.fillStyle = color; ctx.strokeStyle = INK; ctx.lineWidth = unit * 0.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, unit * 2.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  drawHud(ctx, now) {
    const { w, unit } = this.stage;
    if (this.state === 'play') {
      drawEmoji(ctx, '🎾', scoreX(this.stage) + unit * 3.5, unit * SCORE_Y, unit * 3.5);
      label(ctx, this.stage, String(this.score), scoreX(this.stage) + unit * 8.5, unit * SCORE_Y, 8, '#fff', 'left');
      if (this.rally >= 2) label(ctx, this.stage, `${this.rally} in a row`, w - unit * 4, unit * 9, 6, '#ffd23f', 'right');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
      if (this.app.settings.debug && this.lastSpeed) label(ctx, this.stage, `swing ${this.lastSpeed.toFixed(1)}`, w - unit * 4, unit * 30, 4, '#fff', 'right');
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You hit ${this.bestRally} in a row!`, newBest: this.newBest && this.bestRally > 0, sinceMs: now - this.doneAt,
        photo: this.photo, saved: this.photoSaved, raccoon: this.splats ? { pose: 'cheer', mood: 'laugh', splat: '#ff4a3d' } : undefined });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best} in a row`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}

/** A tennis racket held at (x, y), drawn the same way as the golf clubs: one unit long, 0 points down. */
export function drawRacket(ctx, x, y, length, angle, color) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(length, length);
  const line = (width, style, trace) => { ctx.beginPath(); trace(); ctx.lineWidth = width; ctx.strokeStyle = style; ctx.stroke(); };
  const handle = () => { ctx.moveTo(0, -0.08); ctx.lineTo(0, 0.4); }, head = () => ctx.ellipse(0, 0.7, 0.24, 0.31, 0, 0, Math.PI * 2);
  ctx.beginPath(); head(); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill();
  ctx.save(); ctx.beginPath(); head(); ctx.clip();
  line(0.012, 'rgba(255,255,255,0.9)', () => { for (let i = -4; i <= 4; i++) { ctx.moveTo(i * 0.06, 0.35); ctx.lineTo(i * 0.06, 1.05); ctx.moveTo(-0.3, 0.7 + i * 0.07); ctx.lineTo(0.3, 0.7 + i * 0.07); } });
  ctx.restore();
  line(0.13, INK, handle); line(0.12, INK, head);
  line(0.075, '#fffdf6', handle); line(0.065, color, head);
  ctx.restore();
}
