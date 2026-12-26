// Fox Run: a little fox (seen from behind) runs down a forest path into the
// screen, and the player's body steers it:
//   - jump  -> hop over logs lying across the path
//   - duck  -> crouch under a low branch across the path
//   - lean or step left/right -> dodge mushrooms and grab stars in the side lanes
// Everything is announced early, misses are just a gentle "bonk", and there's
// no way to lose. Twice a round the raccoon runs ahead with a bag of stars,
// dropping them as she goes: follow her, then catch her. A small mirror picture of the camera sits in the corner.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays } from '../pranks.js';
import { LM } from '../pose.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { FOX_COLORS, drawFoxBack, drawRaccoon } from '../cast.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 60;
const JUMP_THRESHOLD = 0.15;   // hips this far above normal (fraction of torso length) = jumping
const DUCK_THRESHOLD = 0.3;    // shoulders this far below normal = ducking
const LEAN_FULL = 0.7;         // shoulder-centre shift (in shoulder widths) that moves the fox a whole lane
const Z_FAR = 10, Z_PLAYER = 1;
const LANE = 0.2;              // lane width at the player, as a fraction of screen width

const CHASES = [0.3, 0.65];   // when the raccoon runs out, as fractions of the round
const CHASE_Z = 3;            // how far ahead she runs
const CHASE_STARS = 4;        // stars she drops before you catch up
const CHASE_GAP = 1.7;        // seconds between them

const KINDS = {
  log: { need: 'jump', cue: '⬆️ JUMP! ⬆️', color: '#8ac926', sound: 'jumpCue', cheers: ['Great jump!', 'Boing!', 'Up and over!'] },
  branch: { need: 'duck', cue: '⬇️ DUCK! ⬇️', color: '#4cc9f0', sound: 'duckCue', cheers: ['Nice duck!', 'Whoosh!', 'Ducked it!'] },
  mushroom: { need: 'dodge', cue: null, color: '#ff5fa2', cheers: ['Dodged it!', 'Zoom!', 'Nice move!'] },
  star: { need: 'grab', cue: null, color: '#ffd23f', cheers: ['Got it!', 'Shiny!', 'Yay!'] },
};
const RACCOON_CHANCE = 0.12;   // how often the raccoon peeks out from behind a tree

export class RunGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('run.best') || 0);
    this.players = new Map();   // pose id -> body tracking + fox state
    this.startBtn = new HoldButton({ emoji: '🦊', text: 'Touch the fox to start!', x: 0.5, y: 0.45, r: 10, color: '#4cc9f0', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.things = []; this.trees = []; this.particles = []; this.popups = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.nextAt = 0; this.lastTick = null; this.cue = null;
    this.photo = null; this.photoSaved = false; this.travel = 0; this.recent = [];
    this.chase = null; this.chases = 0;
    for (let i = 0; i < 12; i++) this.trees.push(this.newTree(rand(Z_PLAYER, Z_FAR)));
    this.startBtn.reset(); this.startBtn.y = 0.45; this.startBtn.text = 'Touch the fox to start!';
  }

  onKey(k) { if (k === 'r') this.startRound(); }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    this.nextAt = performance.now() + 2200;
    sfx.start();
    this.popups.push({ text: 'Lean to move the fox!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 2.2, color: '#fff' });
  }

  newTree(z) {
    const e = pick(['🌳', '🌲', '🌲', '🌳', '🌷']);
    return { z, side: Math.random() < 0.5 ? -1 : 1, off: rand(2.0, 3.2), e, raccoon: e !== '🌷' && Math.random() < RACCOON_CHANCE };
  }

  // ---- perspective --------------------------------------------------------
  get horizon() { return this.stage.h * 0.36; }
  get ground() { return this.stage.h * 0.93; }
  /** Screen position of a point on the ground at depth z and lane position x (lanes are -1, 0, 1). */
  project(x, z) {
    const s = Z_PLAYER / z;
    return { x: this.stage.w / 2 + x * LANE * this.stage.w * s, y: this.horizon + (this.ground - this.horizon) * s, s };
  }

  // ---- body tracking ------------------------------------------------------
  trackPlayers(dt) {
    const seen = new Set();
    const learning = this.state !== 'play';
    for (const pose of this.app.poses) {
      const p = pose.points;
      const hip = (p[LM.LEFT_HIP].y + p[LM.RIGHT_HIP].y) / 2;
      const sh = (p[LM.LEFT_SHOULDER].y + p[LM.RIGHT_SHOULDER].y) / 2;
      const cx = (p[LM.LEFT_SHOULDER].x + p[LM.RIGHT_SHOULDER].x) / 2;
      const sw = Math.max(0.03, Math.abs(p[LM.LEFT_SHOULDER].x - p[LM.RIGHT_SHOULDER].x));
      let pl = this.players.get(pose.id);
      if (!pl) {
        // Start from how they stood in the setup box, if they did it.
        const c = this.app.tracker.lock.calibFor(pose);
        pl = c ? { baseHip: c.hipY, baseSh: c.shoulderY, baseX: c.cx, baseSw: c.shoulderWidth }
          : { baseHip: hip, baseSh: sh, baseX: cx, baseSw: sw };
        Object.assign(pl, { state: 'stand', stateFor: 0, lane: 0, hop: 0, squash: 1, wobble: 0 });
        this.players.set(pose.id, pl);
      }
      seen.add(pose.id);
      const torso = Math.max(0.05, pl.baseHip - pl.baseSh);
      const prev = pl.state;
      if (hip < pl.baseHip - JUMP_THRESHOLD * torso) pl.state = 'jump';
      else if (sh > pl.baseSh + DUCK_THRESHOLD * torso) pl.state = 'duck';
      else pl.state = 'stand';
      pl.stateFor = prev === pl.state ? pl.stateFor + dt : 0;
      const rate = pl.state === 'stand' ? 1.5 : pl.stateFor > 2.5 ? 0.5 : 0;
      const k = Math.min(1, dt * rate);
      pl.baseHip += (hip - pl.baseHip) * k; pl.baseSh += (sh - pl.baseSh) * k;
      pl.baseSw += (sw - pl.baseSw) * Math.min(1, dt * 0.5);
      // Where "the middle" is: learned while waiting to start, then only drifts very slowly.
      pl.baseX += (cx - pl.baseX) * Math.min(1, dt * (learning ? 2 : 0.05));
      const lean = (cx - pl.baseX) / (pl.baseSw * LEAN_FULL);
      pl.leanTarget = Math.max(-1, Math.min(1, lean));
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);

    // Fox animation follows the body (with a little springiness).
    const n = this.players.size;
    let i = 0;
    for (const pl of this.players.values()) {
      const spread = n > 1 ? (i++ - (n - 1) / 2) * 0.5 : 0;   // two foxes stand side by side
      pl.lane += ((pl.leanTarget ?? 0) + spread - pl.lane) * Math.min(1, dt * 8);
      pl.lane = Math.max(-1.3, Math.min(1.3, pl.lane));
      pl.hop += ((pl.state === 'jump' ? 1 : 0) - pl.hop) * Math.min(1, dt * 12);
      pl.squash += ((pl.state === 'duck' ? 0.55 : 1) - pl.squash) * Math.min(1, dt * 12);
      pl.wobble = Math.max(0, pl.wobble - dt * 2);
    }
  }

  laneOf(pl) { return pl.lane < -0.45 ? -1 : pl.lane > 0.45 ? 1 : 0; }

  spawn() {
    const progress = 1 - this.timeLeft / ROUND_SECONDS;
    const options = ['log', 'branch', 'mushroom', 'mushroom', 'star', 'star'];
    let kind = pick(options);
    // Avoid three of the same in a row.
    if (this.recent.length >= 2 && this.recent.every((k) => k === kind)) kind = pick(options.filter((k) => k !== kind));
    this.recent = [...this.recent, kind].slice(-2);
    // Mushrooms usually pop up right where the fox is, so you have to move; stars sit
    // in a lane the fox isn't in, so you have to go and get them.
    const main = this.app.pose && this.players.get(this.app.pose.id);
    const here = main ? this.laneOf(main) : 0;
    let lane = 0;
    if (kind === 'mushroom') lane = Math.random() < 0.6 ? here : pick([-1, 0, 1]);
    if (kind === 'star') lane = pick([-1, 0, 1].filter((l) => l !== here));
    this.things.push({ kind, lane, z: Z_FAR, speed: (Z_FAR - Z_PLAYER) / (3.4 - progress * 1.0), judged: new Map(), cued: false, seed: rand(0, 10) });
  }

  // ---- the raccoon with the bag of stars ------------------------------------
  updateChase(dt, now) {
    if (this.state === 'play' && !this.chase && this.chases < CHASES.length && this.timeLeft > 12 && 1 - this.timeLeft / ROUND_SECONDS > CHASES[this.chases]
      && !this.things.length) {   // wait for the path to clear first
      this.chases++;
      this.chase = { t: 0, z: CHASE_Z, lane: 2.4, to: 0, dropped: 0, dropIn: 1.6, mood: 'sly' };
      sfx.jumpCue();
      say('The raccoon took the stars! Follow her!');
      this.cue = { text: 'Follow the raccoon!', color: '#ff9fc8', until: now + 1800 };
    }
    const c = this.chase;
    if (!c) return;
    c.t += dt;
    c.lane += (c.to - c.lane) * Math.min(1, dt * 4);
    if (c.away) {   // caught or got away: off the side she goes
      if (Math.abs(c.lane) > 3) { this.chase = null; this.nextAt = now + 1200; }
      return;
    }
    if (c.dropped < CHASE_STARS) {
      c.dropIn -= dt;
      if (c.dropIn < 0.7 && !c.moved) { c.moved = true; c.to = pick([-1, 0, 1].filter((l) => l !== c.to)); }
      if (c.dropIn <= 0) {
        c.dropped++; c.dropIn = CHASE_GAP; c.moved = false;
        this.things.push({ kind: 'star', lane: c.to, z: CHASE_Z - 0.1, speed: 1.15, judged: new Map(), cued: false, seed: rand(0, 10) });
        sfx.tick();
      }
      return;
    }
    // Out of puff: she slows down and the fox catches up.
    if (c.z === CHASE_Z) { c.to = pick([-1, 0, 1]); c.mood = 'wow'; }
    c.z -= dt * 0.75;
    if (!c.called && c.z < 2.3) { c.called = true; this.cue = { text: 'Catch her!', color: '#ff9fc8', until: now + 1500 }; }
    if (c.z < 1.25) {
      const who = [...this.players.values()].find((pl) => this.laneOf(pl) === c.to);
      c.away = true; c.mood = 'laugh'; c.to = (c.to || pick([-1, 1])) * 4;
      if (who) {
        this.success({ kind: 'star' }, who, now); this.score += 2;
        confetti(this.particles, this.stage, 60);
        raccoonSays('Hee hee! You caught me!');
      } else { sfx.boing(3); raccoonSays('Hee hee! Too slow!'); }
    }
  }

  drawChase(ctx, now) {
    const c = this.chase, g = this.project(c.lane, c.z), { h } = this.stage;
    // Drawn a bit bigger than life so she's easy to spot from across the room.
    const tall = h * 0.42 * Math.pow(g.s, 0.8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(g.x, g.y, tall * 0.26, tall * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    const hop = Math.abs(Math.sin(now / 90)) * tall * 0.07;
    drawRaccoon(ctx, g.x, g.y - hop, tall, { pose: 'wave', mood: c.mood, now, lean: Math.sin(now / 90) * 0.06 });
    if (!c.away) drawEmoji(ctx, '⭐', g.x + tall * 0.45, g.y - hop - tall * 0.72, tall * 0.16, Math.sin(now / 200) * 0.2);
  }

  // ---- update -------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.trackPlayers(dt);
    this.app.prompt.set(coach(pose, { needFullBody: true }), now);

    const running = this.state === 'play';
    if (!running) {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      this.updateChase(dt, now);
      const chaseDue = this.chases < CHASES.length && this.timeLeft > 12 && 1 - this.timeLeft / ROUND_SECONDS > CHASES[this.chases];
      if (!this.chase && !chaseDue && now >= this.nextAt && this.timeLeft > 3.5) {
        this.spawn();
        const progress = 1 - this.timeLeft / ROUND_SECONDS;
        this.nextAt = now + (2600 - progress * 800) * rand(0.9, 1.15);
      }
    }

    // Scenery scrolls past (slowly while waiting, so the world feels alive).
    const speed = running ? 3 : 0.8;
    this.travel += speed * dt;
    for (const t of this.trees) { t.z -= speed * dt; if (t.z < 0.6) Object.assign(t, this.newTree(Z_FAR + rand(0, 2))); }

    for (const o of this.things) {
      o.z -= o.speed * dt;
      const kind = KINDS[o.kind];
      if (!o.cued && o.z < Z_PLAYER + o.speed * 1.4 && running) {
        o.cued = true;
        let text = kind.cue;
        if (o.kind === 'mushroom') text = o.lane === 0 ? '⬅️ MOVE! ➡️' : o.lane < 0 ? 'MOVE! ➡️' : '⬅️ MOVE!';
        if (o.kind === 'star') text = o.lane < 0 ? '⬅️ ⭐ GET IT!' : o.lane > 0 ? 'GET IT! ⭐ ➡️' : '⭐ GET IT! ⭐';
        this.cue = { text, color: kind.color, until: now + 1400 };
        if (kind.sound) sfx[kind.sound](); else sfx.tick();
      }
      // Judge each fox while the thing passes it.
      const inWindow = o.z < Z_PLAYER + 0.45 && o.z > Z_PLAYER - 0.3;
      for (const [id, pl] of this.players) {
        let j = o.judged.get(id);
        if (!j) { j = { done: false, blocked: false }; o.judged.set(id, j); }
        if (j.done) continue;
        const lane = this.laneOf(pl);
        if (o.kind === 'star' || o.kind === 'mushroom') {
          // Lane things are decided as they reach the fox.
          if (o.z < Z_PLAYER + 0.1) {
            j.done = true;
            const inLane = lane === o.lane;
            if (o.kind === 'star') { if (inLane) { o.taken = true; this.success(o, pl, now); } }
            else if (inLane) this.miss(o, pl);
            else this.success(o, pl, now);
          }
        } else if (inWindow && pl.state === kind.need) {
          j.done = true; this.success(o, pl, now);
        } else if (o.z <= Z_PLAYER - 0.3) {
          j.done = true; this.miss(o, pl);
        }
      }
    }
    this.things = this.things.filter((o) => o.z > 0.35 && !o.taken);

    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 6 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  foxPos(pl) {
    const g = this.project(pl.lane, Z_PLAYER);
    return { x: g.x, y: g.y - pl.hop * this.stage.h * 0.14 };
  }

  success(o, pl, now) {
    if (this.state !== 'play') return;
    const { unit } = this.stage;
    this.app.photos.snap(now);
    this.score++;
    o.kind === 'star' ? sfx.cheer() : sfx.save();
    const f = this.foxPos(pl);
    for (let i = 0; i < 20; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 45) * unit;
      this.particles.push({ x: f.x, y: f.y - unit * 12, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(PARTY_COLORS), life: rand(0.4, 0.9) });
    }
    this.popups.push({ text: pick(KINDS[o.kind].cheers), x: f.x, y: f.y - this.stage.h * 0.3, size: 6, life: 1.1, color: '#ffd23f' });
  }

  miss(o, pl) {
    if (this.state !== 'play' || o.kind === 'star') return;
    sfx.bonk();
    pl.wobble = 1;
    const f = this.foxPos(pl);
    this.popups.push({ text: pick(['Oops!', 'Bonk!', 'Next time!']), x: f.x, y: f.y - this.stage.h * 0.3, size: 5, life: 1, color: '#fff' });
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.things = []; this.cue = null; this.chase = null;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('run.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the fox to run again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('run', { score: this.score });
    this.app.photos.save(this.photo, 'run').then((f) => { this.photoSaved = !!f; });
  }

  // ---- draw ---------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    this.drawWorld(ctx, now);

    // Things on the path, far ones first.
    const items = [
      ...this.trees.map((t) => ({ z: t.z, draw: () => this.drawTree(ctx, t) })),
      ...this.things.map((o) => ({ z: o.z, draw: () => this.drawThing(ctx, o, now) })),
      ...(this.chase ? [{ z: this.chase.z, draw: () => this.drawChase(ctx, now) }] : []),
    ].sort((a, b) => b.z - a.z);
    for (const it of items) if (it.z > Z_PLAYER) it.draw();
    let i = 0;
    for (const pl of this.players.values()) this.drawRunner(ctx, pl, now, FOX_COLORS[i++ % 2]);
    for (const it of items) if (it.z <= Z_PLAYER) it.draw();   // things that already passed are in front

    this.drawCamera(ctx);
    drawParticles(ctx, this.particles);
    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.draw(ctx, this.stage, now);
    }
    this.app.hands.draw(ctx, now, { radius: 3 });

    if (this.cue && now < this.cue.until) {
      const pulse = 1 + Math.sin(now / 80) * 0.06;
      label(ctx, this.stage, this.cue.text, w / 2, h * 0.2, 11 * pulse, this.cue.color);
    }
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
    const { w, h } = this.stage;
    const hz = this.horizon;
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#5ec8ff'); sky.addColorStop(1, '#c9f0ff');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hz + 1);
    // Far hills
    ctx.fillStyle = '#7fcf6a';
    ctx.beginPath(); ctx.moveTo(0, hz);
    for (let x = 0; x <= w; x += w / 16) ctx.lineTo(x, hz - h * 0.04 * (1 + Math.sin(x / w * 9)));
    ctx.lineTo(w, hz); ctx.fill();
    const grass = ctx.createLinearGradient(0, hz, 0, h);
    grass.addColorStop(0, '#6cc04a'); grass.addColorStop(1, '#3f9a2e');
    ctx.fillStyle = grass; ctx.fillRect(0, hz, w, h - hz);

    // The path: a wide trapezoid to the horizon, with stripes that rush toward you.
    const edge = 1.7;
    const nearL = this.project(-edge, 0.6), nearR = this.project(edge, 0.6), farL = this.project(-edge, 60), farR = this.project(edge, 60);
    ctx.fillStyle = '#e8c98a';
    ctx.beginPath(); ctx.moveTo(farL.x, farL.y); ctx.lineTo(farR.x, farR.y); ctx.lineTo(nearR.x, nearR.y); ctx.lineTo(nearL.x, nearL.y); ctx.fill();
    ctx.fillStyle = 'rgba(190, 150, 90, 0.5)';
    const phase = this.travel % 1;
    for (let k = 0; k < 14; k++) {
      const z1 = 0.6 + k - phase + 1, z2 = z1 + 0.45;
      if (z1 < 0.6) continue;
      const a = this.project(-edge, z1), b = this.project(edge, z1), c = this.project(edge, z2), d = this.project(-edge, z2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.fill();
    }
    // Faint lane lines so the side lanes read clearly.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
    for (const x of [-0.5, 0.5]) {
      const a = this.project(x, 0.6), b = this.project(x, 60);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }

  drawTree(ctx, t) {
    const g = this.project(t.side * t.off, t.z);
    const r = this.stage.h * 0.11 * g.s;
    if (r < 2) return;
    // Peeking out on the path side of the trunk.
    if (t.raccoon) drawRaccoon(ctx, g.x - t.side * r * 0.75, g.y, r * 1.5, { pose: 'wave', now: performance.now(), lean: -t.side * 0.18, flip: t.side > 0 });
    drawEmoji(ctx, t.e, g.x, g.y - r * 0.9, r);
  }

  drawThing(ctx, o, now) {
    const { h } = this.stage;
    const g = this.project(o.lane, o.z);
    const s = g.s;
    if (o.kind === 'log') {
      // A log lying across the whole path.
      const l = this.project(-1.5, o.z), r = this.project(1.5, o.z);
      const th = h * 0.07 * s;
      ctx.fillStyle = '#8b5a2b';
      ctx.beginPath(); ctx.roundRect(l.x, g.y - th, r.x - l.x, th, th / 2); ctx.fill();
      ctx.fillStyle = '#c58b4e';
      ctx.beginPath(); ctx.ellipse(r.x, g.y - th / 2, th * 0.35, th / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6b4220'; ctx.lineWidth = Math.max(1, th * 0.06);
      ctx.beginPath(); ctx.ellipse(r.x, g.y - th / 2, th * 0.18, th / 4, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (o.kind === 'branch') {
      // A low leafy canopy between two tree trunks. The gap underneath is shorter
      // than the fox, so it plainly needs a duck. A couple of birds sit on top.
      const l = this.project(-1.55, o.z), r = this.project(1.55, o.z);
      const top = g.y - h * 0.42 * s, bottom = g.y - h * 0.13 * s, trunk = Math.max(3, h * 0.04 * s);
      const width = r.x - l.x;
      // Shade on the path under the canopy shows the low opening.
      ctx.fillStyle = 'rgba(40, 60, 20, 0.35)';
      ctx.fillRect(l.x, bottom, width, g.y - bottom);
      ctx.fillStyle = '#7a4a22';
      ctx.fillRect(l.x - trunk / 2, top, trunk, g.y - top);
      ctx.fillRect(r.x - trunk / 2, top, trunk, g.y - top);
      ctx.fillStyle = '#3e9b3a';
      ctx.beginPath(); ctx.roundRect(l.x - trunk, top, width + trunk * 2, bottom - top, width * 0.06); ctx.fill();
      // Leafy bumps along the bottom edge and the top, and some hanging vines.
      ctx.fillStyle = '#4caf50';
      for (let k = 0; k <= 10; k++) {
        const x = l.x + (width * k) / 10;
        ctx.beginPath(); ctx.arc(x, bottom, width * 0.045, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x, top, width * 0.05, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#2f7d2c'; ctx.lineWidth = Math.max(1.5, width * 0.008); ctx.lineCap = 'round';
      for (let k = 1; k < 10; k += 2) {
        const x = l.x + (width * k) / 10, len = h * 0.03 * s * (1 + Math.sin(k + o.seed));
        ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x + Math.sin(now / 300 + k) * len * 0.2, bottom + len); ctx.stroke();
      }
      for (const x of [-0.6, 0.7]) {
        const b = this.project(x, o.z);
        const bob = Math.sin(now / 200 + x * 3 + o.seed);
        drawEmoji(ctx, '🐦', b.x, top - h * 0.04 * s + bob * h * 0.004 * s, h * 0.05 * s);
      }
    } else if (o.kind === 'mushroom') {
      const r = h * 0.09 * s;
      drawEmoji(ctx, '🍄', g.x, g.y - r * 0.9, r);
    } else if (o.kind === 'star') {
      const r = h * 0.06 * s;
      ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = r;
      drawEmoji(ctx, '⭐', g.x, g.y - h * 0.12 * s + Math.sin(now / 200 + o.seed) * r * 0.2, r, Math.sin(now / 300) * 0.2);
      ctx.restore();
    }
  }

  /** The fox seen from behind, moving with the player's body. */
  drawRunner(ctx, pl, now, colors) {
    const f = this.foxPos(pl);
    const size = this.stage.h * 0.27;
    const run = this.state === 'play' && pl.hop < 0.3 ? Math.sin(now / 70) : 0;
    // Shadow stays on the ground while hopping.
    const ground = this.project(pl.lane, Z_PLAYER);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(ground.x, ground.y, size * 0.28 * (1 - pl.hop * 0.3), size * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    drawFoxBack(ctx, f.x, f.y - Math.abs(run) * size * 0.03, size, { run, now, colors, squash: pl.squash,
      lean: pl.wobble * Math.sin(now / 40) * 0.25 + (pl.leanTarget ?? 0) * 0.12 });
  }

  /** Small mirror picture of the camera in the top-right corner, with skeletons. */
  drawCamera(ctx) {
    const { stage } = this;
    const v = this.app.tracker?.video;
    if (!v || v.readyState < 2) return;
    const { w, unit } = stage;
    const pw = w * 0.2, ph = (pw * v.videoHeight) / v.videoWidth;
    const x = w - pw - unit * 2, y = unit * 2;
    ctx.save();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 4, y - 4, pw + 8, ph + 8);
    ctx.translate(x + pw, y); ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0, pw, ph);
    ctx.restore();
    // Skeletons, mapped into the little picture.
    const mini = { unit: unit * 0.3, toScreen: (p) => ({ x: x + p.x * pw, y: y + p.y * ph }) };
    for (const p of this.app.poses) drawSkeleton(ctx, mini, p, { width: 2 });
  }
}
