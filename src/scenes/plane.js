// Fox Flight: the fox flies a little plane over the woods, seen from behind,
// and the player's arms are the wings:
//   - tilt your arms -> the plane banks and turns that way
//   - both arms higher or lower -> fly higher or lower
// Fly through golden rings and lines of stars. Rain clouds are just a splash,
// and there's no way to lose. Twice a round the raccoon lands on a wing; wiggle
// your arms and she floats off on her parachute, leaving a trail of stars.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { FOX_COLORS, drawFoxBack, drawRaccoon } from '../cast.js';
import { INK } from '../theme.js';
import { Wings, Wiggle } from '../wings.js';
import { rand, pick, label, sprite, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('plane', { emoji: '✈️', name: 'Fox Flight', stickers: [
  { id: 'plane-play', emoji: '✈️', rounds: 1, hint: 'Play a round' },
  { id: 'plane-10', emoji: '☁️', score: 10, hint: '10 stars in one round' },
  { id: 'plane-20', emoji: '🐦', score: 20, hint: '20 stars in one round' },
  { id: 'plane-rounds', emoji: '🪂', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'plane-total', emoji: '🌍', total: 120, hint: '120 stars in all' },
  { id: 'plane-28', emoji: '🚁', score: 28, gold: true, hint: '28 stars in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;

// The world: x to the right, y up from the ground, z away from us. The plane stays at PLANE_Z.
const PLANE_Z = 6, FAR = 48, SPEED = 9;
const SIDE = 4;                      // how far left or right the plane can go
const LOW = 1.5, MID = 2.8, HIGH = 4.1;
const TURN = 3.4;                    // sideways speed at full tilt
const SPAN = 2.7;                    // wingspan
const RING_R = 1.45;
// How close counts, sideways and up/down. Generous: touching a ring's edge is enough.
const REACH = { ring: [1.6, 1.25], star: [1.4, 1.2], cloud: [1.2, 0.8] };

const VISITS = [0.28, 0.64];         // when the raccoon lands on a wing, as fractions of the round
const VISIT_S = 9;                   // she jumps off by herself after this
const WIGGLES = 2.6;                 // how much arm-wiggling shakes her off (one big tilt across is about 1.5)

const PLANES = [{ body: '#ff5fa2', dark: '#d63a7f', trim: '#ffd23f' }, { body: '#8ac926', dark: '#5f9612', trim: '#4cc9f0' }];
const CHEERS = ['Wheee!', 'Zoom!', 'Through the ring!', 'Great flying!', 'Whoosh!'];

export class PlaneGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('plane.best') || 0);
    this.planes = new Map();   // pose id -> wings + plane state
    this.keys = { tilt: 0, lift: 0 };
    this.startBtn = new HoldButton({ emoji: '✈️', x: 0.5, y: 0.29, r: 10, color: '#4cc9f0', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.things = []; this.particles = []; this.popups = [];
    this.score = 0; this.streak = 0; this.timeLeft = ROUND_SECONDS; this.nextAt = 0; this.lastTick = null;
    this.photo = null; this.photoSaved = false; this.travel = 0; this.pathX = 0; this.spawned = 0;
    this.visits = 0; this.visit = null; this.falling = null;
    this.cam = { x: 0, y: MID, roll: 0 };
    this.trees = Array.from({ length: 80 }, () => this.newTree(rand(5, FAR)));
    this.puffs = Array.from({ length: 7 }, () => this.newPuff(rand(8, FAR)));
    for (const pl of this.planes.values()) { pl.away = 0; pl.soggy = 0; }
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the plane to start!';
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
    this.nextAt = performance.now() + 800;   // rings take a few seconds to arrive
    sfx.start();
    this.popups.push({ text: 'Arms out like wings!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 2.6, color: '#fff' });
  }

  newTree(z) {
    // Woods, with the odd flower patch.
    return { z, x: rand(-32, 32), e: pick(['🌳', '🌲', '🌲', '🌳', '🌳', '🌷']), r: rand(0.6, 0.95) };
  }
  newPuff(z) { return { z, x: rand(6, 22) * (Math.random() < 0.5 ? -1 : 1), y: rand(4.5, 9), r: rand(0.9, 1.8) }; }

  // ---- perspective ----------------------------------------------------------
  /** Screen position and scale (pixels per unit) of a point in the world. */
  project(x, y, z) {
    const { w, h } = this.stage, s = (h * 0.96) / z;
    return { x: w / 2 + (x - this.cam.x) * s, y: h * 0.42 + (this.cam.y + 1.2 - y) * s, s };
  }

  // ---- flying ---------------------------------------------------------------
  fly(dt) {
    const v = this.app.tracker?.video;
    const aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    const poses = this.app.poses, seen = new Set();
    for (const k of ['tilt', 'lift']) this.keys[k] *= Math.exp(-dt * 2.5);
    poses.forEach((pose, i) => {
      seen.add(pose.id);
      let pl = this.planes.get(pose.id);
      if (!pl) {
        pl = { id: pose.id, wings: new Wings(), x: poses.length > 1 ? (i - 0.5) * 3 : 0, y: MID, bank: 0, away: 0, soggy: 0 };
        this.planes.set(pose.id, pl);
      }
      pl.wings.update(pose, dt, aspect, this.state !== 'play');
      const key = (n) => Math.max(-1, Math.min(1, n));
      pl.tilt = key(pl.wings.tilt + (i ? 0 : this.keys.tilt));
      pl.lift = key(pl.wings.lift + (i ? 0 : this.keys.lift));
      pl.bank += (pl.tilt - pl.bank) * Math.min(1, dt * 8);
      pl.x = Math.max(-SIDE, Math.min(SIDE, pl.x + pl.bank * TURN * dt));
      const y = pl.lift > 0 ? MID + (HIGH - MID) * pl.lift : MID + (MID - LOW) * pl.lift;
      pl.y += (y - pl.y) * Math.min(1, dt * 4);
      pl.soggy = Math.max(0, pl.soggy - dt);
      if (this.state === 'done') pl.away += dt;
    });
    for (const id of [...this.planes.keys()]) if (!seen.has(id)) this.planes.delete(id);

    // The view follows part of the way, so the plane still moves across the screen.
    const list = [...this.planes.values()], n = list.length || 1;
    const avg = (f) => list.reduce((a, pl) => a + f(pl), 0) / n;
    const k = Math.min(1, dt * 5);
    this.cam.x += (avg((p) => p.x) * 0.6 - this.cam.x) * k;
    this.cam.y += ((list.length ? MID + (avg((p) => p.y) - MID) * 0.35 : MID) - this.cam.y) * k;
    this.cam.roll += (avg((p) => p.bank) * -0.1 - this.cam.roll) * k;
  }

  /** The plane belonging to the main (closest) player. */
  get lead() { return this.planes.get(this.app.pose?.id) || this.planes.values().next().value; }

  // ---- things in the sky ------------------------------------------------------
  /** Next bit of the path. It wanders, never further than the plane can turn in time. */
  spawn(progress) {
    const n = this.spawned++;
    // The first one is straight ahead; after that each is off to one side of the last.
    if (n) {
      let d = rand(1.8, 2.4 + progress) * (Math.random() < 0.5 ? -1 : 1);
      if (Math.abs(this.pathX + d) > SIDE - 0.4) d = -d;
      this.pathX += d;
    }
    // Everything is at middle height to begin with; high and low ones come later.
    const y = progress < 0.25 ? MID : pick([MID, MID, HIGH - 0.1, LOW + 0.2]);
    if (n > 2 && n % 3 === 0) {
      const curve = pick([-1, 1]) * 0.5;
      for (let i = 0; i < 3; i++) this.add('star', this.pathX + (i - 1) * curve, y, FAR + i * 3);
    } else this.add('ring', this.pathX, y);
    // Rain clouds sit well to the side of the path.
    if (progress > 0.3 && Math.random() < 0.45) {
      const x = this.pathX + (this.pathX > 0 ? -1 : 1) * rand(3.4, 4.5);
      this.add('cloud', x, MID, FAR + 4);
    }
  }
  add(kind, x, y, z = FAR) { this.things.push({ kind, x, y, z, seed: rand(0, 10) }); }

  /** What the lead player should head for next. */
  get target() {
    return this.things.filter((o) => o.kind !== 'cloud' && !o.taken && o.z > PLANE_Z).sort((a, b) => a.z - b.z)[0];
  }

  hit(o, pl, now) {
    const { unit } = this.stage, g = this.project(o.x, o.y, PLANE_Z);
    if (o.kind === 'cloud') {
      if (pl.soggy > 0) return;
      pl.soggy = 1.6; sfx.bonk();
      this.burst(g.x, g.y, ['#4cc9f0', '#a8e4ff', '#fff'], 24);
      this.popups.push({ text: 'Splash!', x: g.x, y: g.y - unit * 14, size: 6, life: 1.1, color: '#a8e4ff' });
      return;
    }
    o.taken = true; this.score++;
    this.app.photos.snap(now);
    this.burst(g.x, g.y, o.kind === 'ring' ? PARTY_COLORS : ['#ffd23f', '#fff'], o.kind === 'ring' ? 26 : 12);
    if (o.kind === 'ring') {
      sfx.cheer();
      this.popups.push({ text: pick(CHEERS), x: g.x, y: g.y - unit * 20, size: 6, life: 1.1, color: '#ffd23f' });
    } else sfx.pop(this.streak++);
  }

  burst(x, y, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) });
    }
  }

  // ---- the raccoon on the wing --------------------------------------------------
  get visitDue() { return this.visits < VISITS.length && this.timeLeft > 14 && 1 - this.timeLeft / ROUND_SECONDS > VISITS[this.visits]; }

  updateVisit(dt, now) {
    // Wait for the sky ahead to clear, so she never makes anyone miss a ring.
    if (!this.visit && this.visitDue && !this.things.length && this.lead) {
      this.visits++;
      this.visit = { id: this.lead.id, side: pick([-1, 1]), t: 0, wiggle: new Wiggle() };
      sfx.jumpCue();
      say('The raccoon is on your wing! Wiggle your arms!');
    }
    const v = this.visit;
    if (!v) return;
    const pl = this.planes.get(v.id);
    if (!pl) { this.visit = null; this.nextAt = now + 500; return; }   // the player left, so she does too
    v.t += dt;
    if (v.t < 0.7) return;   // still landing
    const shaken = v.wiggle.add(pl.tilt, pl.lift) > WIGGLES;
    if (!shaken && v.t < VISIT_S) return;
    const seat = this.wingSeat(pl, v);
    this.falling = { x: seat.x, y: seat.y, side: v.side, t: 0 };
    this.visit = null; this.nextAt = now + 1800;
    if (shaken) {
      sfx.boing(5); raccoonSays(pick(GIGGLES));
      this.burst(seat.x, seat.y, PARTY_COLORS, 40);
      this.popups.push({ text: 'You shook her off!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 1.6, color: '#ffd23f' });
      // A thank-you trail of stars right where the plane is heading.
      this.pathX = Math.max(-2.5, Math.min(2.5, pl.x));
      for (let i = 0; i < 5; i++) this.add('star', this.pathX + Math.sin(i * 0.9) * 0.7, MID, 26 + i * 3);
      this.nextAt = now + 2200;
    } else raccoonSays('Bye bye! Thanks for the ride!');
  }

  /** Screen position of the top of the wing she's sitting on. */
  wingSeat(pl, v) {
    const { g, s, rot } = this.planeAt(pl);
    const land = 1 - Math.min(1, v.t / 0.7);
    const out = v.side * SPAN * 0.36 * s, up = SPAN * 0.06 * s;
    return { x: g.x + Math.cos(rot) * out + Math.sin(rot) * up + v.side * land * this.stage.w * 0.4, y: g.y + Math.sin(rot) * out - Math.cos(rot) * up - land * land * this.stage.h * 0.5, rot };
  }

  // ---- update -----------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.fly(dt);
    const flat = this.state === 'play' && pose && this.lead?.wings.downFor > 1.2;
    this.app.prompt.set(coach(pose) || (flat ? 'Arms out like wings! ✈️' : ''), now);

    const running = this.state === 'play';
    if (!running) {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      this.updateVisit(dt, now);
      if (!this.visit && !this.visitDue && now >= this.nextAt && this.timeLeft > (FAR - PLANE_Z) / SPEED) {
        const progress = 1 - this.timeLeft / ROUND_SECONDS;
        this.spawn(progress);
        this.nextAt = now + 2300 - progress * 500;
      }
    }

    const step = (running ? SPEED : SPEED * 0.5) * dt;
    this.travel += step;
    for (const t of this.trees) { t.z -= step; if (t.z < 4) Object.assign(t, this.newTree(t.z + FAR - 4)); }
    for (const p of this.puffs) { p.z -= step * 0.7; if (p.z < 3) Object.assign(p, this.newPuff(FAR)); }

    for (const o of this.things) {
      const before = o.z;
      o.z -= step;
      if (before < PLANE_Z || o.z >= PLANE_Z) continue;   // only as it passes the planes
      const [rx, ry] = REACH[o.kind];
      const pl = [...this.planes.values()].find((p) => Math.abs(p.x - o.x) < rx && Math.abs(p.y - o.y) < ry);
      if (pl) this.hit(o, pl, now);
      else if (o.kind === 'star') this.streak = 0;
    }
    this.things = this.things.filter((o) => o.z > 1.5 && !(o.taken && o.kind === 'star'));

    if (this.falling) {
      const f = this.falling;
      f.t += dt; f.x += f.side * unit * 9 * dt; f.y += unit * (f.t < 0.5 ? -14 : 16) * dt;
      if (f.y > h + unit * 45) this.falling = null;
    }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.things = []; this.visit = null; this.falling = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('plane.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the plane to fly again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('plane', { score: this.score });
    this.app.photos.save(this.photo, 'plane').then((f) => { this.photoSaved = !!f; });
  }

  // ---- draw -------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    // The whole world leans a little the other way in a turn.
    ctx.save();
    ctx.translate(w / 2, h * 0.42); ctx.rotate(this.cam.roll); ctx.translate(-w / 2, -h * 0.42);
    this.drawWorld(ctx);
    const items = this.things.filter((o) => !o.taken || o.kind === 'ring').sort((a, b) => b.z - a.z);
    for (const o of items) if (o.z > PLANE_Z) this.drawThing(ctx, o, now);
    ctx.restore();

    let i = 0;
    for (const pl of this.planes.values()) this.drawPlane(ctx, pl, now, i++ % 2);
    if (this.falling) this.drawFalling(ctx, now);
    ctx.save();
    ctx.translate(w / 2, h * 0.42); ctx.rotate(this.cam.roll); ctx.translate(-w / 2, -h * 0.42);
    for (const o of items) if (o.z <= PLANE_Z) this.drawThing(ctx, o, now);   // already past: in front of the plane
    ctx.restore();
    if (this.state === 'play') this.drawArrow(ctx, now);

    drawMiniCamera(ctx, this.app);
    drawParticles(ctx, this.particles);
    if (this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500)) {
      this.startBtn.draw(ctx, this.stage, now);
      this.app.hands.draw(ctx, now, { radius: 3 });
    }
    if (this.visit?.t > 0.4) label(ctx, this.stage, 'Wiggle your wings!', w / 2, h * 0.24, 10 * (1 + Math.sin(now / 80) * 0.05), '#ff9fc8');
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

  drawWorld(ctx) {
    const { w, h } = this.stage, hz = h * 0.42, m = w * 0.12;   // m: spare room for the lean
    const sky = ctx.createLinearGradient(0, -m, 0, hz);
    sky.addColorStop(0, '#3aa9f5'); sky.addColorStop(1, '#d6f4ff');
    ctx.fillStyle = sky; ctx.fillRect(-m, -m, w + m * 2, hz + m + 1);
    const slide = -this.cam.x * h * 0.03;
    ctx.fillStyle = 'rgba(255, 245, 190, 0.5)'; ctx.beginPath(); ctx.arc(w * 0.3 + slide, h * 0.27, h * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff1a8'; ctx.beginPath(); ctx.arc(w * 0.3 + slide, h * 0.27, h * 0.065, 0, Math.PI * 2); ctx.fill();
    for (const [color, tall, waves, off] of [['#9fd8c0', 0.075, 7, 2], ['#7fcf6a', 0.04, 11, 0]]) {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-m, hz + 1);
      for (let i = 0; i <= 24; i++) {
        const k = i / 24;
        ctx.lineTo(-m + k * (w + m * 2), hz - h * tall * (1 + Math.sin(k * waves + off + this.cam.x * 0.05)) * 0.6);
      }
      ctx.lineTo(w + m, hz + 1); ctx.fill();
    }
    const grass = ctx.createLinearGradient(0, hz, 0, h);
    grass.addColorStop(0, '#7ccb58'); grass.addColorStop(1, '#3f9a2e');
    ctx.fillStyle = grass; ctx.fillRect(-m, hz, w + m * 2, h - hz + m);
    // Mown stripes rushing underneath, and a river to follow.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    const gap = 5, phase = this.travel % gap;
    for (let z = gap - phase + 1; z < FAR + 10; z += gap) {
      const a = this.project(0, 0, z), b = this.project(0, 0, z + gap / 2);
      ctx.fillRect(-m, b.y, w + m * 2, a.y - b.y);
    }
    const river = (z) => Math.sin((z + this.travel) * 0.13) * 2.2;
    ctx.fillStyle = '#58c4f0'; ctx.beginPath();
    for (let z = 5; z <= 60; z += 1) { const g = this.project(river(z) - 1.1, 0, z); ctx.lineTo(g.x, g.y); }
    for (let z = 60; z >= 5; z -= 1) { const g = this.project(river(z) + 1.1, 0, z); ctx.lineTo(g.x, g.y); }
    ctx.fill();

    const far = [
      ...this.trees.filter((t) => Math.abs(t.x - river(t.z)) > 2).map((t) => ({ z: t.z, e: t.e, x: t.x, y: t.r * 0.9, r: t.e === '🌷' ? t.r * 0.5 : t.r })),
      ...this.puffs.map((p) => ({ ...p, e: '☁️' })),
    ].sort((a, b) => b.z - a.z);
    for (const o of far) {
      const g = this.project(o.x, o.y, o.z), size = o.r * g.s * 2.4;
      if (g.x < -m - size || g.x > w + m + size || g.y - size > h + m) continue;
      ctx.globalAlpha = Math.min(1, (FAR - o.z) / 8 + 0.1);   // fade in at the horizon
      ctx.drawImage(sprite(o.e, 60), g.x - size / 2, g.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  drawThing(ctx, o, now) {
    const g = this.project(o.x, o.y, o.z), { s } = g;
    ctx.save();
    const fade = Math.min(1, (FAR + 4 - o.z) / 6, (o.z - 1.5) / 2);
    ctx.globalAlpha = Math.max(0, fade) * (o.taken ? 0.6 : 1);
    if (o.kind === 'ring') {
      const r = RING_R * s;
      const next = o === this.target;
      const pulse = next ? 1 + Math.sin(now / 110) * 0.03 : 1;
      const hoop = (color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width * s; ctx.beginPath(); ctx.arc(g.x, g.y, r * pulse, 0, Math.PI * 2); ctx.stroke(); };
      if (next) hoop('rgba(255, 255, 255, 0.45)', 0.62);
      hoop(INK, 0.4); hoop(o.taken ? '#8ac926' : '#ffd23f', 0.28);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.08 * s;
      ctx.beginPath(); ctx.arc(g.x, g.y, r * pulse, -2.6, -1.4); ctx.stroke();
    } else if (o.kind === 'star') {
      drawEmoji(ctx, '⭐', g.x, g.y, 0.55 * s, Math.sin(now / 250 + o.seed) * 0.25);
    } else {
      drawEmoji(ctx, '🌧️', g.x, g.y + Math.sin(now / 400 + o.seed) * 0.1 * s, 1.1 * s);
    }
    ctx.restore();
  }

  /** Where a plane is on the screen, its size and how far it's leaning. */
  planeAt(pl) {
    const z = PLANE_Z + pl.away * pl.away * 14;   // at the end of the round they zoom off into the distance
    const g = this.project(pl.x, pl.y + pl.away * 1.5, z);
    const visit = this.visit?.id === pl.id && this.visit.t > 0.7 ? this.visit : null;
    const now = performance.now();
    const rot = pl.bank * 0.55 + (visit ? visit.side * 0.14 : 0) + (pl.soggy > 0 ? Math.sin(now / 45) * 0.12 * pl.soggy : 0);
    return { g, s: g.s, rot: rot + Math.sin(now / 700) * 0.02 };
  }

  drawPlane(ctx, pl, now, i) {
    const { g, s, rot } = this.planeAt(pl);
    if (s < 3) return;
    const c = PLANES[i], u = (SPAN * s) / 200;   // drawn 200 units wide
    const shadow = this.project(pl.x, 0, PLANE_Z);
    if (!pl.away) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(shadow.x, shadow.y, SPAN * s * 0.4, s * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }

    ctx.save();
    ctx.translate(g.x, g.y + Math.sin(now / 300 + i) * s * 0.03); ctx.rotate(rot); ctx.scale(u, u);
    ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    const box = (x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
    // Propeller, a blur beyond the nose.
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(0, 4, 40, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(0, 4); ctx.rotate(now / 25); ctx.fillStyle = 'rgba(43,29,79,0.35)'; ctx.beginPath(); ctx.ellipse(0, 0, 40, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // Wing, with a stripe near each tip.
    box(-100, -5, 200, 15, 7.5, c.body);
    for (const k of [-1, 1]) { ctx.fillStyle = c.trim; ctx.fillRect(k * 74 - 7, -3.4, 14, 11.8); }
    // The pilot, from the shoulders up.
    ctx.save(); ctx.beginPath(); ctx.rect(-60, -120, 120, 116); ctx.clip();
    drawFoxBack(ctx, 0, 28, 84, { now, colors: FOX_COLORS[i], tail: false, lean: pl.bank * -0.12 });
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    // Body, then the tail closest to us.
    ctx.beginPath(); ctx.ellipse(0, 12, 25, 22, 0, 0, Math.PI * 2); ctx.fillStyle = c.body; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 16, 14, 12, 0, 0, Math.PI * 2); ctx.fillStyle = c.dark; ctx.fill();
    box(-36, 14, 72, 9, 4.5, c.trim);
    ctx.beginPath(); ctx.moveTo(-4, 16); ctx.lineTo(-3, -8); ctx.quadraticCurveTo(0, -13, 3, -8); ctx.lineTo(4, 16); ctx.closePath(); ctx.fillStyle = c.trim; ctx.fill(); ctx.stroke();
    ctx.restore();

    if (pl.soggy > 0) for (let k = 0; k < 3; k++) drawEmoji(ctx, '💧', g.x + (k - 1) * s * 0.6, g.y + s * (0.4 + ((now / 500 + k * 0.3) % 1) * 0.8), s * 0.13);
    const v = this.visit;
    if (v?.id === pl.id) {
      const seat = this.wingSeat(pl, v), hop = v.t > 0.7 ? Math.abs(Math.sin(now / 140)) * s * 0.06 : 0;
      drawRaccoon(ctx, seat.x, seat.y - hop, s * 1.15, { pose: 'cheer', mood: v.wiggle.total > 0.8 ? 'wow' : 'laugh', now, lean: seat.rot * 0.5 + Math.sin(now / 160) * 0.1 });
    }
  }

  /** The raccoon floating away under a pink parachute. */
  drawFalling(ctx, now) {
    const f = this.falling, { unit } = this.stage, open = Math.min(1, Math.max(0, (f.t - 0.3) / 0.35));
    const tall = unit * 21, r = unit * 13 * open;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(Math.sin(now / 420) * 0.12);
    if (open > 0) {
      const cy = -tall * 1.55;
      ctx.strokeStyle = INK; ctx.lineWidth = unit * 0.35;
      for (const k of [-1, -0.35, 0.35, 1]) { ctx.beginPath(); ctx.moveTo(k * r, cy); ctx.lineTo(0, -tall * 1.02); ctx.stroke(); }
      ctx.lineWidth = unit * 0.7; ctx.lineJoin = 'round';
      ctx.fillStyle = '#ff5fa2'; ctx.beginPath(); ctx.arc(0, cy, r, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, cy, r * 0.38, r, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, cy, r, Math.PI, 0); ctx.closePath(); ctx.stroke();
    }
    drawRaccoon(ctx, 0, 0, tall, { pose: 'dangle', mood: 'laugh', now });
    ctx.restore();
  }

  /** A big arrow beside the plane when the next ring is off to one side. */
  drawArrow(ctx, now) {
    const pl = this.lead, o = this.target;
    if (!pl || !o || this.visit || (o.z - PLANE_Z) / SPEED > 3.2) return;
    const dx = o.x - pl.x, dy = o.y - pl.y;
    const [rx, ry] = REACH[o.kind];
    const { g, s } = this.planeAt(pl), push = Math.sin(now / 120) * s * 0.12;
    if (Math.abs(dx) > rx * 0.8) drawEmoji(ctx, dx < 0 ? '⬅️' : '➡️', g.x + Math.sign(dx) * (s * 1.95 + push), g.y, s * 0.42);
    else if (Math.abs(dy) > ry * 0.9) drawEmoji(ctx, dy > 0 ? '⬆️' : '⬇️', g.x, g.y - Math.sign(dy) * (s * 1.5 + push), s * 0.42);
  }
}
