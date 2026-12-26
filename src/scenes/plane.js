// Fox Flight: fly the fox's little plane anywhere over a 3D island. The player's
// arms are the wings:
//   - tilt your arms -> the plane banks and turns that way
//   - both arms higher or lower -> climb or dive
// Golden rings and stars always lead on from wherever the plane is, so there's no
// getting lost. Thermals (columns of warm air) carry the plane up to the
// stars by the clouds; rainstorms push it down. Nobody ever crashes: the plane
// skims over the ground. Twice a round the raccoon lands on a wing; wiggle your
// arms and she floats off on her parachute, leaving a trail of stars.
//
// The flying and the island's shape are in island.js, the 3D drawing in flightworld.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { INK } from '../theme.js';
import { Wings, Wiggle } from '../wings.js';
import { createWorld, PLANE_COLORS } from '../flightworld.js';
import { groundAt, forward, turnTo, headingTo, flyStep, THERMALS, STORMS, EDGE, CEILING, CLOUD_Y } from '../island.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('plane', { emoji: '✈️', name: 'Fox Flight', stickers: [
  { id: 'plane-play', emoji: '✈️', rounds: 1, hint: 'Play a round' },
  { id: 'plane-10', emoji: '☁️', score: 15, hint: '15 stars in one round' },
  { id: 'plane-20', emoji: '🐦', score: 30, hint: '30 stars in one round' },
  { id: 'plane-rounds', emoji: '🪂', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'plane-total', emoji: '🌍', total: 200, hint: '200 stars in all' },
  { id: 'plane-28', emoji: '🚁', score: 50, gold: true, hint: '50 stars in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 90;   // longer than other games: there's an island to see
const RING_REACH = 4.8, STAR_REACH = 3.6;   // generous: touching a ring's edge is enough
const STEP = 30;                     // distance between rings
const VISITS = [0.3, 0.66];          // when the raccoon lands on a wing, as fractions of the round
const VISIT_S = 9;                   // she jumps off by herself after this
const WIGGLES = 2.6;                 // how much arm-wiggling shakes her off (one big tilt across is about 1.5)
const CHEERS = ['Wheee!', 'Zoom!', 'Through the ring!', 'Great flying!', 'Whoosh!'];
const STARTS = [{ x: -5, z: 72 }, { x: 5, z: 72 }];   // over the village, looking across the island

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const floorAt = (x, z) => Math.max(0, groundAt(x, z));

export class PlaneGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('plane.best3d') || 0);
    this.keys = { tilt: 0, lift: 0 };
    this.world = null; this.worldError = null;
    this.startBtn = new HoldButton({ emoji: '✈️', x: 0.5, y: 0.29, r: 10, color: '#4cc9f0', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  /** How many planes, and so how many side-by-side views. */
  get views() { return this.app.settings.players; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.particles = []; this.popups = []; this.cloudStars = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false;
    this.visits = 0; this.visit = null; this.falling = null;
    this.fliers = Array.from({ length: this.views }, (_, i) => this.newFlier(i));
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the plane to start!';
  }

  newFlier(i) {
    const s = STARTS[i];
    return { i, x: s.x, z: s.z, y: 16, heading: 0, bank: 0, vy: 0, tilt: 0, lift: 0, thermal: 0, storm: 0,
      wings: this.fliers?.[i]?.wings || new Wings(), soggy: 0, streak: 0, path: [], laid: 0, routedAt: -99, fresh: true };
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    // Arrow keys nudge the plane, for grown-ups trying it out.
    if (k === 'arrowleft') this.keys.tilt = -1;
    if (k === 'arrowright') this.keys.tilt = 1;
    if (k === 'arrowup') this.keys.lift = 1;
    if (k === 'arrowdown') this.keys.lift = -1;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    for (const t of THERMALS) this.starCircle(t);
    sfx.start();
    this.popups.push({ text: 'Arms out like wings!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 2.6, color: '#fff' });
  }

  // ---- rings and stars ----------------------------------------------------------
  item(kind, x, y, z, heading = 0) { return { kind, x, y, z, heading, born: performance.now(), next: false }; }

  /** The reward at the top of a thermal: stars hanging just under the clouds. */
  starCircle(t) {
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; this.cloudStars.push(this.item('star', t.x + Math.cos(a) * 9, CLOUD_Y - 6, t.z + Math.sin(a) * 9)); }
    this.cloudStars.push(this.item('star', t.x, CLOUD_Y - 5, t.z));
  }

  /** Lay the next bit of flier `f`'s path, leading on from the last bit (or from the plane). */
  lay(f) {
    const last = f.path[f.path.length - 1];
    const from = last || { x: f.x, y: f.y, z: f.z, heading: f.heading };
    const n = f.laid++, easy = this.timeLeft > ROUND_SECONDS * 0.75;
    const clearOf = (x, z) => Math.hypot(x, z) < EDGE - 20 && !STORMS.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 7);

    // Every so often the path leads into a thermal, then carries on from high up.
    if (n > 2 && f.laid - f.routedAt > 4) {
      const t = THERMALS.map((o) => ({ o, d: Math.hypot(o.x - from.x, o.z - from.z), a: Math.abs(turnTo(from.heading, headingTo(from, o))) }))
        .filter(({ d, a }) => d > 20 && d < 62 && a < 0.9).sort((a, b) => a.d - b.d)[0]?.o;
      if (t) {
        f.routedAt = f.laid;
        const h = headingTo(from, t), v = forward(h), y = clamp(from.y, floorAt(t.x, t.z) + 6, 22);
        f.path.push({ ...this.item('ring', t.x - v.x * 9, y, t.z - v.z * 9, h), thermal: t });
        for (let i = 0; i < 4; i++) f.path.push(this.item('star', t.x + v.x * (i * 4 - 5), y + 4 + i * 6, t.z + v.z * (i * 4 - 5), h));
        return;
      }
    }
    // Otherwise a gentle bend one way or the other, avoiding storms and the sea.
    let best = null;
    for (let k = 0; k < 14 && !best; k++) {
      const spread = (n ? 0.3 : 0) + k * 0.16, bend = n ? rand(0.25, 0.4 + (easy ? 0.1 : 0.35)) + k * 0.12 : spread;
      for (const side of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
        const h = from.heading + side * bend, v = forward(h), x = from.x + v.x * STEP, z = from.z + v.z * STEP;
        if (clearOf(x, z)) { best = { h, v, x, z }; break; }
      }
    }
    if (!best) { const h = headingTo(from, { x: 0, z: 0 }), v = forward(h); best = { h, v, x: from.x + v.x * STEP, z: from.z + v.z * STEP }; }
    const { h, v, x, z } = best;
    const y = clamp(from.y + (easy ? rand(-1.5, 1.5) : rand(-8, 6)), floorAt(x, z) + 6, 36);
    if (n > 1 && n % 3 === 2) for (let i = 0; i < 4; i++) { const k = 0.55 + i * 0.15; const px = from.x + v.x * STEP * k, pz = from.z + v.z * STEP * k; f.path.push(this.item('star', px, Math.max(floorAt(px, pz) + 5, from.y + (y - from.y) * k), pz, h)); }
    else f.path.push(this.item('ring', x, y, z, h));
  }

  /** Keep the path going, and forget anything that has been flown past. */
  tendPath(f) {
    const v = forward(f.heading);
    f.path = f.path.filter((o) => {
      const dx = o.x - f.x, dz = o.z - f.z, ahead = dx * v.x + dz * v.z;
      if (o.taken || ahead < -5) { if (!o.taken) f.streak = 0; return false; }
      return true;
    });
    // Turned right away from it: start a new path from here.
    const first = f.path[0];
    if (first && Math.abs(turnTo(f.heading, headingTo(f, first))) > 1.25 && Math.hypot(first.x - f.x, first.z - f.z) > 12) f.path = [];
    // Carried far above or below it (a thermal or a storm did that).
    else if (first && !first.thermal && !f.path.some((o) => Math.abs(o.y - f.y) < 11)) f.path = [];
    for (let guard = 0; guard < 4 && f.path.filter((o) => o.kind === 'ring').length < 2 && f.path.length < 7; guard++) this.lay(f);
    f.path.forEach((o, i) => { o.next = i === 0; });
  }

  collect(f, o, now) {
    const { unit } = this.stage, at = this.screenOf(f, o);
    o.taken = true; this.score++;
    this.app.photos.snap(now);
    const ring = o.kind === 'ring';
    this.burst(at.x, at.y, ring ? PARTY_COLORS : ['#ffd23f', '#fff'], ring ? 26 : 10);
    if (ring) {
      sfx.cheer();
      this.popups.push({ text: pick(CHEERS), x: at.x, y: at.y - unit * 16, size: 6, life: 1.1, color: '#ffd23f' });
    } else sfx.pop(f.streak++);
  }

  /** Where something is on the screen, in flier `f`'s view (kept inside it). */
  screenOf(f, o) {
    const { stage, views: n } = this, vw = stage.w / n;
    if (!this.world) return { x: vw * (f.i + 0.5), y: stage.h / 2 };
    const p = this.world.toStage(stage, f.i, n, o.x, o.y, o.z);
    return { x: clamp(p.x, vw * (f.i + 0.1), vw * (f.i + 0.9)), y: clamp(p.y, stage.h * 0.2, stage.h * 0.85) };
  }

  burst(x, y, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) });
    }
  }

  // ---- flying ---------------------------------------------------------------------
  fly(dt, now) {
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    for (const k of ['tilt', 'lift']) this.keys[k] *= Math.exp(-dt * 2.5);
    for (const f of this.fliers) {
      const pose = this.app.poses.find((p) => p.id === f.i) || (this.views === 1 ? this.app.pose : null);
      if (pose) f.wings.update(pose, dt, aspect, this.state !== 'play');
      f.here = !!pose;
      const keys = f.i ? { tilt: 0, lift: 0 } : this.keys;
      // Nobody there, or the round is over: the plane looks after itself.
      const auto = !pose || this.state === 'done';
      f.tilt = clamp((auto ? 0 : f.wings.tilt) + keys.tilt, -1, 1);
      f.lift = clamp((auto ? 0 : f.wings.lift) + keys.lift, -1, 1);
      const next = f.path[0], near = next && Math.hypot(next.x - f.x, next.z - f.z) < 32;
      const ahead = forward(f.heading), cruise = { x: f.x + ahead.x, y: 16, z: f.z + ahead.z };
      const aim = this.state !== 'play' ? cruise : near ? next : null;
      const was = { thermal: f.thermal, storm: f.storm };
      flyStep(f, f.tilt, f.lift, dt, aim);
      if (this.state !== 'play') continue;
      if (f.thermal > 0 && !was.thermal && !(now - f.upAt < 4000)) {
        f.upAt = now; sfx.launch(); sfx.jumpCue();
        this.popups.push({ text: 'Up, up, up!', x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * 0.3, size: 7, life: 1.6, color: '#ffe066' });
        this.tell('thermal', 'Warm air! It lifts you up!');
      }
      if (f.storm > 0) f.soggy = 0.8; else f.soggy = Math.max(0, f.soggy - dt);
      if (f.storm > 0 && !was.storm && !(now - f.downAt < 4000)) {
        f.downAt = now; sfx.roll(1.8);
        this.popups.push({ text: 'Splish splash!', x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * 0.3, size: 7, life: 1.6, color: '#a8e4ff' });
        this.tell('storm', 'Rain! It pushes you down!');
      }
    }
  }

  /** Explain something out loud the first time it happens in a round. */
  tell(id, words) { if (!this.told?.has(id)) { (this.told ||= new Set()).add(id); say(words, { interrupt: false }); } }

  // ---- the raccoon on the wing --------------------------------------------------------
  updateVisit(dt, now) {
    if (!this.visit && this.visits < VISITS.length && this.timeLeft > 14 && 1 - this.timeLeft / ROUND_SECONDS > VISITS[this.visits]) {
      // Not while the plane is being thrown about already.
      const f = pick(this.fliers.filter((o) => o.here && !o.thermal && !o.storm));
      if (!f) return;
      this.visits++;
      this.visit = { f, side: pick([-1, 1]), t: 0, wiggle: new Wiggle() };
      sfx.jumpCue();
      say('The raccoon is on your wing! Wiggle your arms!');
    }
    const v = this.visit;
    if (!v) return;
    const { f } = v;
    v.t += dt;
    if (v.t < 0.7) return;   // still landing
    const shaken = v.wiggle.add(f.tilt, f.lift) > WIGGLES;
    if (!shaken && v.t < VISIT_S && f.here) return;
    this.visit = null;
    const fw = forward(f.heading), r = { x: -fw.z, z: fw.x };
    this.falling = { x: f.x + r.x * v.side * 3, y: f.y + 2, z: f.z + r.z * v.side * 3, vx: fw.x * 9 + r.x * v.side * 3, vz: fw.z * 9 + r.z * v.side * 3, t: 0 };
    if (!shaken) return raccoonSays('Bye bye! Thanks for the ride!');
    sfx.boing(5); raccoonSays(pick(GIGGLES));
    const at = this.screenOf(f, this.falling);
    this.burst(at.x, at.y, PARTY_COLORS, 40);
    this.popups.push({ text: 'You shook her off!', x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * 0.3, size: 7, life: 1.6, color: '#ffd23f' });
    // A thank-you trail of stars right where the plane is heading.
    f.path = Array.from({ length: 5 }, (_, i) => {
      const x = f.x + fw.x * (16 + i * 5), z = f.z + fw.z * (16 + i * 5);
      return this.item('star', x, Math.max(f.y, floorAt(x, z) + 5), z, f.heading);
    });
  }

  // ---- update -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.fliers.length !== this.views) this.reset('ready');   // switched between 1 and 2 players
    this.fly(dt, now);
    const flat = this.state === 'play' && pose && this.fliers.some((f) => f.here && f.wings.downFor > 1.2);
    this.app.prompt.set(coach(pose) || (flat ? 'Arms out like wings! ✈️' : ''), now);

    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      for (const f of this.fliers) {
        // Anyone can take anything they fly through.
        for (const o of [...this.fliers.flatMap((g) => g.path), ...this.cloudStars]) {
          if (!o.taken && Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z) < (o.kind === 'ring' ? RING_REACH : STAR_REACH)) this.collect(f, o, now);
        }
      }
      this.cloudStars = this.cloudStars.filter((o) => !o.taken);
      for (const f of this.fliers) this.tendPath(f);
      this.updateVisit(dt, now);
    }

    if (this.falling) {
      const f = this.falling;
      f.t += dt; f.vx *= 1 - dt * 0.8; f.vz *= 1 - dt * 0.8;
      f.x += f.vx * dt; f.z += f.vz * dt; f.y += (f.t < 0.5 ? 3 : -2.2) * dt;
      if (f.t > 9 || f.y < floorAt(f.x, f.z) - 4) this.falling = null;
    }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  /** Draw the island at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.visit = null; this.falling = null; this.cloudStars = []; this.told = null;
    for (const f of this.fliers) { f.path = []; f.soggy = 0; }
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('plane.best3d', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the plane to fly again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('plane', { score: this.score });
    this.app.photos.save(this.photo, 'plane').then((f) => { this.photoSaved = !!f; });
  }

  // ---- draw -----------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage, n = this.views;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world) this.drawIsland(ctx, now, dt, n);
    else {
      ctx.fillStyle = '#9adcff'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Warming up the engine…', w / 2, h * 0.6, 6);
    }

    for (const f of this.fliers) {
      ctx.save(); ctx.beginPath(); ctx.rect((w / n) * f.i, 0, w / n, h); ctx.clip();
      this.drawWeather(ctx, f, now, n);
      if (this.state === 'play') { this.drawArrow(ctx, f, now, n); this.drawHeight(ctx, f, n); }
      ctx.restore();
    }
    if (n > 1) { ctx.fillStyle = '#fffdf6'; ctx.fillRect(w / 2 - unit * 0.5, 0, unit, h); }

    drawMiniCamera(ctx, this.app);
    drawParticles(ctx, this.particles);
    if (this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500)) {
      this.startBtn.draw(ctx, this.stage, now);
      this.app.hands.draw(ctx, now, { radius: 3 });
    }
    if (this.visit?.t > 0.4) label(ctx, this.stage, 'Wiggle your wings!', w * ((this.visit.f.i + 0.5) / n), h * 0.24, (n > 1 ? 7 : 10) * (1 + Math.sin(now / 80) * 0.05), '#ff9fc8');
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'play') {
      label(ctx, this.stage, `⭐ ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} stars!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  drawIsland(ctx, now, dt, n) {
    const { world } = this;
    for (let i = 0; i < 2; i++) {
      const f = this.fliers[i];
      if (!f) { world.hidePlane(i); continue; }
      world.pose(i, f, now, this.visit?.f === f ? this.visit : null);
      // At the end the plane flies off into the distance.
      if (this.state !== 'done' || f.fresh) world.follow(i, f, f.fresh ? 1 : 1 - Math.exp(-dt * 5)); f.fresh = false;
    }
    world.syncItems([...this.fliers.flatMap((f) => f.path), ...this.cloudStars], now);
    const c = this.falling;
    world.chute.visible = !!c;
    if (c) { world.chute.position.set(c.x, c.y, c.z); world.chute.material.rotation = Math.sin(now / 420) * 0.15; }
    world.draw(ctx, this.stage, n, now);
  }

  /** Rain on the "window" in a storm, streaks of warm air in a thermal. */
  drawWeather(ctx, f, now, n) {
    const { w, h, unit } = this.stage, x0 = (w / n) * f.i, vw = w / n;
    const wet = f.storm, warm = f.thermal;
    if (wet > 0) { ctx.fillStyle = `rgba(40, 60, 110, ${0.3 * wet})`; ctx.fillRect(x0, 0, vw, h); }
    const k = Math.max(wet, warm);
    if (k <= 0) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.6 * k;
    ctx.strokeStyle = wet > warm ? '#bfe6ff' : '#fff3b0'; ctx.lineWidth = unit * (wet > warm ? 0.45 : 0.8);
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const x = x0 + ((i * 0.618) % 1) * vw, run = (now / 700 + i * 0.37) % 1;
      const y = (wet > warm ? run : 1 - run) * h * 1.2 - h * 0.1, len = unit * (6 + (i % 4) * 2);
      ctx.moveTo(x, y); ctx.lineTo(x, y + len);
    }
    ctx.stroke(); ctx.restore();
  }

  /** How high the plane is: a strip from the ground to the clouds. */
  drawHeight(ctx, f, n) {
    const { w, h, unit } = this.stage;
    const x = (w / n) * f.i + unit * 5, top = h * 0.44, bottom = h * 0.9, tall = bottom - top;
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.25, '#8fd6ff'); grad.addColorStop(0.8, '#bfeaff'); grad.addColorStop(1, '#76c552');
    ctx.fillStyle = grad; ctx.strokeStyle = INK; ctx.lineWidth = unit * 0.6;
    roundRect(ctx, x - unit * 1.6, top, unit * 3.2, tall, unit * 1.6); ctx.fill(); ctx.stroke();
    drawEmoji(ctx, '☁️', x, top - unit * 1.5, unit * 3);
    const y = bottom - unit * 1.5 - clamp(f.y / CEILING, 0, 1) * (tall - unit * 3);
    ctx.fillStyle = PLANE_COLORS[f.i].body; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x + unit * 1, y); ctx.lineTo(x + unit * 5, y - unit * 2.4); ctx.lineTo(x + unit * 5, y + unit * 2.4); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  /** A big arrow beside the plane when the next ring is off to one side, or well above or below. */
  drawArrow(ctx, f, now, n) {
    const o = f.path[0];
    if (!o || this.visit?.f === f || f.thermal > 0) return;
    const { w, h, unit } = this.stage, cx = (w / n) * (f.i + 0.5), cy = h * 0.55, push = Math.sin(now / 120) * unit * 1.5;
    const side = turnTo(f.heading, headingTo(f, o)), d = Math.hypot(o.x - f.x, o.z - f.z), up = o.y - f.y;
    const size = unit * (n > 1 ? 6 : 7.5);
    if (Math.abs(side) * d > 3.5 && Math.abs(side) > 0.1) drawEmoji(ctx, side < 0 ? '⬅️' : '➡️', cx + Math.sign(side) * (unit * (n > 1 ? 26 : 36) + push), cy, size);
    else if (Math.abs(up) > 4 && d < 40) drawEmoji(ctx, up > 0 ? '⬆️' : '⬇️', cx, cy - Math.sign(up) * (unit * 25 + push), size);
  }
}
