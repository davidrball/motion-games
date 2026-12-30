// Jungle: an obstacle course that the fox runs into the screen, seen from behind. The
// player does it all with their body:
//   - on the forest path: jump over logs, duck under branches, lean round mushrooms
//   - over the gorge: grab the vines with one arm and then the other
//   - at the cliff: jump off, into the river
//   - in the river: swim with both arms, and lean past the crocodiles
// Then an elephant squirts him back up to the top, and it goes round again until the
// time is up. He always runs by himself, and nothing can be lost: bumping into things
// slows him down for a moment, falling off a vine lands on somebody bouncy, and anybody
// who dithers at the cliff gets a boot from the raccoon.
//
// The course is in course.js and vines.js, reading the body in runmoves.js and
// swimming.js, and the 3D drawing in jungleworld.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { Strider, Reacher } from '../runmoves.js';
import { Swimmer } from '../swimming.js';
import { newFox, courseStep, helpHop, meet, nextUp, layLap, vineIs, place, lapOf, LANE, VINES, VINE0, GORGE, GROUND } from '../course.js';
import { nextArm, sideOf, gripAt, bouncyKind, TALL } from '../vines.js';
import { createJungleWorld } from '../jungleworld.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('jungle', { emoji: '🌴', name: 'Jungle', stickers: [
  { id: 'jungle-play', emoji: '🌴', rounds: 1, hint: 'Play a round' },
  { id: 'jungle-40', emoji: '🍌', score: 40, hint: '40 bananas in one round' },
  { id: 'jungle-100', emoji: '🐒', score: 100, hint: '100 bananas in one round' },
  { id: 'jungle-rounds', emoji: '🐍', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'jungle-total', emoji: '🦛', total: 600, hint: '600 bananas in all' },
  { id: 'jungle-180', emoji: '🦍', score: 180, gold: true, hint: '180 bananas in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 120;   // about two times round
const REACH = 1.9;                   // how close a banana has to be
const CLEAR = 2, RING = 5;           // bananas for getting past something, and through a ring
const NO_ARMS = { left: false, right: false };
const WATER = ['#ffffff', '#c8f6ff', '#7fdcf0'], LEAVES = ['#5cc067', '#8fdc62', '#2f8250'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export class JungleGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('jungle.best') || 0);
    this.keys = { lane: 0, duck: 0, pace: 0, jump: false, reach: false };   // for grown-ups trying it out
    this.world = null; this.worldError = null;
    this.startBtn = new HoldButton({ emoji: '🌴', x: 0.5, y: 0.29, r: 10, color: '#8ac926', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  /** How many foxes, and so how many side-by-side views. */
  get views() { return this.app.settings.players; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createJungleWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.particles = []; this.popups = []; this.drops = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false; this.told = new Set();
    for (const n of this.laps?.keys() || []) this.world?.dropLap(n);
    this.laps = new Map();
    this.foxes = Array.from({ length: this.views }, (_, i) => this.newPlayer(i));
    this.world?.chase.forEach((c) => c.reset());
    this.tendLaps();
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the tree to run!';
  }

  newPlayer(i) {
    const old = this.foxes?.[i], body = old?.body || new Strider(), arms = old?.arms || new Reacher(), swim = old?.swim || new Swimmer();
    body.reset(); arms.reset(); swim.reset();
    return { i, body, arms, swim, here: false, ...newFox(), stride: 0, streak: 0, strokes: 0, paws: null, turn: 0, told: null, nagged: null,
      left: new Map(), laughs: new Map(), hits: new Map(), kick: new Map() };
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    // For grown-ups trying it out: the arrows lean, jump and duck, and T reaches for the next vine, or swims.
    if (k === 'arrowleft' || k === 'arrowright') this.keys.lane = k === 'arrowleft' ? -1 : 1;
    if (k === 'arrowup') this.keys.jump = true;
    if (k === 'arrowdown') this.keys.duck = 0.7;
    if (k === 't') { this.keys.reach = true; this.keys.pace = 1; }
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start(); sfx.monkey();
    say('Run through the jungle! Jump, duck and dodge!');
    for (const f of this.foxes) this.popup(f, 'Run!', '#fff', 1.8);
  }

  // ---- the course ----------------------------------------------------------------------------
  /** Lay out the laps the foxes can see, and clear away the ones behind. */
  tendLaps() {
    const want = new Set(this.foxes.flatMap((f) => [lapOf(Math.max(0, f.s - 14)), lapOf(f.s + 70)]));
    for (const n of want) if (!this.laps.has(n)) this.laps.set(n, layLap(n));
    for (const n of [...this.laps.keys()]) if (!want.has(n)) { this.laps.delete(n); this.world?.dropLap(n); }
    if (this.world) for (const [n, lap] of this.laps) if (!this.world.laps.has(n)) this.world.addLap(n, lap);
  }
  /** Everything in the way that's still laid out, in order. */
  get obstacles() { return [...this.laps].sort((a, b) => a[0] - b[0]).flatMap(([, l]) => l.obstacles); }

  collect(f, now) {
    const mid = f.y + TALL * 0.5;
    for (const [n, lap] of this.laps) {
      if (Math.abs(n - lapOf(f.s)) > 1) continue;
      for (const b of lap.bananas) {
        if (b.got[f.i] || Math.hypot(b.s - f.s, b.x - f.x, b.y - mid) > REACH) continue;
        b.got[f.i] = true; this.score++;
        const at = this.screenOf(f, b.s, b.x, b.y);
        this.burst(at.x, at.y, ['#ffe14d', '#fff6c8'], 8);
        this.app.photos.snap(now); sfx.pop(f.streak++);
      }
    }
  }

  /** Got to something in the way. */
  met(f, { o, ok }, now) {
    const { kind } = o;
    if (ok) {
      this.score += kind === 'ring' ? RING : CLEAR; this.app.photos.snap(now); sfx.swish(1);
      const at = this.screenOf(f, f.s, f.x, f.y + 2); this.burst(at.x, at.y, PARTY_COLORS, kind === 'ring' ? 26 : 12);
      if (kind === 'ring') { sfx.cheer(); this.popup(f, 'Through the ring!', '#ffd23f'); this.splash(f, 20); } else this.popup(f, pick({ log: ['Great jump!', 'Boing!', 'Up and over!'], branch: ['Nice duck!', 'Quack!', 'Under you go!'], mushrooms: ['Nice dodge!', 'Zoom!'], crocs: ['Phew!', 'Missed me!', 'Bye bye, croc!'] }[kind]), '#c6ff9a', 1.1);
      return;
    }
    f.streak = 0;
    if (kind === 'log') { sfx.boing(1); this.popup(f, 'Bonk!', '#fff', 1); }
    if (kind === 'branch') { sfx.slap(); this.popup(f, 'A faceful of leaves!', '#c6ff9a', 1.3); this.scatter(f, 24, LEAVES, 2.4); }
    if (kind === 'mushrooms') { sfx.fart(); this.popup(f, 'Squelch! Stinky mushroom!', '#ffb3c8', 1.3); }
    if (kind === 'crocs') { sfx.burp(); this.popup(f, 'SLURP! A croc licked you!', '#c6ff9a', 1.4); this.splash(f, 20); }
  }

  happened(f, what, now) {
    const lap = lapOf(f.s), id = f.swing && lap * VINES + f.swing.vine;
    if (what === 'hop') sfx.jumpCue();
    if (what === 'leap') { sfx.monkey(); this.popup(f, 'Grab the vines!', '#ffd23f', 1.3); this.tell('vines', 'Grab the vines! One arm, then the other arm!'); f.streak = 0; }
    if (what === 'reach') { f.left.set(f.swing.vine + lap * VINES, { at: now, th: f.swing.th }); sfx.swish(0.8); }
    if (what === 'grab') {
      sfx.slap(); this.scatter(f, 6, LEAVES, 3);
      f.laughs.set(id, now);
      const kind = vineIs(lap, f.swing.vine), n = f.swing.streak;
      if (kind === 'snake') { sfx.hiss(); this.popup(f, "Hey! I'm a snake!", '#ffd23f', 1.3); say("Hey! That tickles! I'm a snake!", { pitch: 1.8, rate: 1.1 }); }
      else if (kind === 'tail') { sfx.monkey(); this.popup(f, "That's my tail!", '#ffd9b0', 1.3); say("Ooh ooh! That's my tail!", { pitch: 1.7, rate: 1.1 }); }
      else if (n === 4 || n === 7) { this.score += CLEAR; sfx.cheer(); this.popup(f, n === 4 ? 'Swinging!' : 'Jungle champion!', '#ffd23f', 1.1); }
    }
    if (what === 'wrong') { sfx.boing(0); this.popup(f, 'Other arm!', '#fff', 0.8); }
    if (what === 'slip') { f.left.set(id, { at: now, th: 0.1 }); sfx.duckCue(); this.popup(f, 'Uh oh!', '#fff', 1); f.streak = 0; }
    if (what === 'bounce') {
      f.hits.set(id, now); const animal = bouncyKind(id); sfx.boing(1); sfx.boing(4); this.app.photos.snap(now);
      if (animal === 'hippo') { sfx.fart(); this.popup(f, 'BOING! Pardon me!', '#d9c4ff'); }
      else if (animal === 'elephant') { sfx.splash(); this.splash(f, 30); this.popup(f, 'SPLOOSH!', '#9fe3ff'); }
      else { sfx.burp(); this.popup(f, 'RIBBIT! Boing!', '#c6ff9a'); }
    }
    if (what === 'land') { sfx.cheer(); f.streak = 0; this.popup(f, 'You did it!', '#ffd23f', 1.2); }
    if (what === 'edge') this.tell('edge', 'A cliff! Jump off, into the water!');
    if (what === 'jump' || what === 'kick') { sfx.launch(); f.streak = 0; }
    if (what === 'jump') { this.popup(f, 'WHEEEE!', '#fff'); say('Wheee!', { pitch: 1.6 }); }
    if (what === 'kick') { f.kick.set(lap, now); sfx.boing(3); this.popup(f, 'Off you go! Hee hee!', '#ff9fc8'); raccoonSays('Off you go! Hee hee!'); }
    if (what === 'pose') { this.score += CLEAR; sfx.cheer(); this.popup(f, 'Super dive!', '#ffd23f', 1.2); }
    if (what === 'splash') { sfx.splash(); this.splash(f, 60); this.app.photos.snap(now); this.popup(f, 'SPLASH!', '#9fe3ff', 1.2); this.tell('swim', 'Swim! Swim with your arms!'); f.streak = 0; }
    if (what === 'blast') { sfx.launch(); sfx.splash(); this.splash(f, 50); this.popup(f, 'WHOOOOSH!', '#9fe3ff'); raccoonSays(pick(GIGGLES)); this.tell('blast', 'The elephant is squirting you back up!'); f.streak = 0; }
    if (what === 'home') { sfx.boing(2); this.popup(f, 'Round we go again!', '#fff', 1.4); f.streak = 0; }
  }

  // ---- update -----------------------------------------------------------------------------------
  run(f, dt, now) {
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9, playing = this.state === 'play';
    const pose = this.app.poses.find((p) => p.id === f.i) || (this.views === 1 ? this.app.pose : null), { body, arms, swim } = f;
    f.here = !!pose;
    if (pose) { body.feed(pose, pose.time, aspect, !playing); arms.feed(pose, body.size, pose.time); swim.feed(pose, pose.time, aspect, !playing); } else swim.idle(dt);
    const keys = f.i ? { lane: 0, duck: 0, pace: 0 } : this.keys, jumped = body.takeJump(), up = arms.take();
    const moves = { lane: clamp((pose ? body.lane : 0) + keys.lane, -1, 1), jump: jumped || !!keys.jump, duck: (!!pose && body.duck) || keys.duck > 0, swim: Math.max(swim.pace, keys.pace), reach: up };
    if (keys.reach) moves.reach = f.swing && nextArm(f.swing) === 'right' ? { left: false, right: true } : { left: true, right: false };
    if (!f.i) this.keys.jump = this.keys.reach = false;
    if (!playing) return;

    const all = this.obstacles;
    helpHop(f, all);
    for (const what of courseStep(f, moves, dt)) this.happened(f, what, now);
    for (const m of meet(f, f.i, all, moves)) this.met(f, m, now);
    this.collect(f, now);
    f.stride += dt * (f.mode === 'run' ? 3 + f.speed * 1.1 : 6);
    if (f.mode === 'swim' && swim.strokes !== f.strokes) { f.strokes = swim.strokes; sfx.stroke(moves.swim); this.splash(f, 6); }

    // Say what's coming, for those who can't read yet.
    f.next = f.mode === 'run' || f.mode === 'swim' ? nextUp(f, f.i, all, f.mode === 'run' ? 1.6 : 2) : null;
    if (f.next && f.told !== f.next && this.asks(f)) { f.told = f.next; const { kind } = f.next; if (kind === 'branch') sfx.duckCue(); say({ log: 'Jump!', branch: 'Duck!', mushrooms: 'Dodge the mushrooms!', crocs: 'Dodge the crocodiles!', ring: 'Through the ring!' }[kind], { rate: 1.1 }); }
    const s = f.swing;
    if (f.mode === 'vine' && s.mode === 'vine' && !s.wants && s.on > 1.8 && f.nagged !== s.vine) { f.nagged = s.vine; const a = nextArm(s); say(a === 'any' ? 'Reach up!' : `Reach up with your ${a} arm!`, { rate: 1.1 }); }
  }
  /** Which way to go for the next thing: -1, 0 or 1. */
  sideTo(f) { const o = f.next, x = o.kind === 'ring' ? o.x : o.free * LANE; return Math.abs(x - f.x) < LANE * 0.5 ? 0 : Math.sign(x - f.x); }
  /** Does the next thing need anything doing about it? */
  asks(f) { return f.next.kind === 'log' || f.next.kind === 'branch' || this.sideTo(f) !== 0; }

  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.foxes.length !== this.views) this.reset('ready');   // switched between 1 and 2 players
    this.keys.lane *= Math.exp(-dt * 1.2); this.keys.pace *= Math.exp(-dt * 0.8); this.keys.duck = Math.max(0, this.keys.duck - dt);
    for (const f of this.foxes) this.run(f, dt, now);
    this.tendLaps();
    const slow = this.state === 'play' && this.foxes.some((f) => f.here && f.mode === 'swim' && f.t > 3 && f.swim.still > 2.5);
    this.app.prompt.set(coach(pose) || (slow ? 'Swim with your arms! 🌊' : ''), now);

    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
    }
    for (const d of this.drops) { d.life -= dt; d.vy -= 16 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.life < 0.3) d.size *= Math.exp(-dt * 8); }
    this.drops = this.drops.filter((d) => d.life > 0).slice(-140);
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 4 * dt; p.life -= dt; p.age += dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  /** Draw the jungle at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.popups = [];
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('jungle.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the tree to run again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('jungle', { score: this.score });
    this.app.photos.save(this.photo, 'jungle').then((s) => { this.photoSaved = !!s; });
  }

  // ---- helpers -------------------------------------------------------------------------------------
  /** Big words in fox `f`'s view, taking the place of any still there. */
  popup(f, text, color, life = 1.6, y = 0.3) {
    this.popups = this.popups.filter((p) => p.f !== f);
    this.popups.push({ f, text, x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * y, size: this.views > 1 ? 5 : 7.5, life, color, age: 0 });
  }
  /** Explain something out loud the first time it happens in a round. */
  tell(id, words) { if (!this.told.has(id)) { this.told.add(id); say(words, { interrupt: false }); } }
  burst(x, y, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit; this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }
  /** Bits flying up in the jungle itself, round fox `f`. */
  scatter(f, n, colors, up = 1, wide = 3) {
    const p = place(f.s, f.x);
    for (let i = 0; i < n; i++) { const a = rand(0, 7), sp = rand(0.3, 1) * wide; this.drops.push({ x: p.x + Math.cos(a) * 0.6, y: f.y + up, z: p.z + Math.sin(a) * 0.6, vx: Math.cos(a) * sp, vy: rand(2, 6), vz: Math.sin(a) * sp, size: rand(0.08, 0.2), color: pick(colors), life: rand(0.6, 1.2) }); }
  }
  splash(f, n) { this.scatter(f, n, WATER, f.mode === 'swim' ? 1.9 - Math.min(0, f.y + 1.3) : 1, n > 40 ? 6 : 3.5); if (n > 40) for (const d of this.drops.slice(-n)) d.vy *= 1.9; }
  /** Where something is on the screen, in fox `f`'s view (kept inside it). */
  screenOf(f, s, x, y) {
    const { stage, views: n } = this, vw = stage.w / n, q = place(s, x), p = this.world?.toStage(stage, f.i, n, q.x, y, q.z);
    if (!p?.ahead) return { x: vw * (f.i + 0.5), y: stage.h * 0.6 };
    return { x: clamp(p.x, vw * (f.i + 0.05), vw * (f.i + 0.95)), y: clamp(p.y, stage.h * 0.1, stage.h * 0.9) };
  }

  // ---- draw ------------------------------------------------------------------------------------
  /** How vine `j` of lap `n` hangs in fox `f`'s jungle right now. */
  vineAngle(f, n, j, now) {
    const s = f.swing, mine = lapOf(f.s) === n, idle = Math.sin(now / 1300 + j * 1.7) * 0.05, fl = f.mode === 'leap' ? f.fl : s?.mode === 'fly' ? s.fl : null;
    if (mine && s?.mode === 'vine' && s.vine === j) return s.th;
    if (mine && fl?.to === j && fl.kind !== 'slip') return lerp(idle, -0.62, ease(fl.t / fl.T));
    const l = f.left.get(n * VINES + j), t = l && (now - l.at) / 1000;
    return l && t < 5 ? idle + l.th * Math.exp(-t * 0.9) * Math.cos(t * 2.8) : idle;
  }

  /** What fox `f` is doing with himself, for drawing. */
  look(f, now, dt) {
    const s = f.swing, wave = Math.sin(now / 70) * 14, up = [[-122, -335], [122, -335]], out = [[-140, -205 + wave], [140, -205 - wave]];
    let want = null, turn = 0, run = 0, lean = 0;
    if (f.mode === 'run') { run = f.hop ? 0.7 : this.state === 'play' ? Math.sin(f.stride) : 0; if (f.hop) want = [[-135, -215], [135, -215]]; else if (f.slow) want = out; lean = clamp((f.lastX === undefined ? 0 : (f.x - f.lastX) / Math.max(dt, 0.01)) * 0.03, -0.25, 0.25); }
    if (f.mode === 'leap') want = up;
    if (f.mode === 'vine' && s.mode === 'vine') {
      const k = sideOf(s.vine), g = gripAt(s.vine, s.th), hold = [((g.x - f.x) / TALL) * 345, -338], other = s.wants ? [-k * 125, -320] : [-k * 135, -170 + wave * 0.6];
      want = k > 0 ? [other, hold] : [hold, other]; lean = k * 0.1; run = Math.cos(s.phase) * 0.6;
    }
    if (f.mode === 'vine' && s.mode === 'fly') {
      const { kind, to, t, T } = s.fl, k = sideOf(to);
      if (kind === 'swap') want = k > 0 ? [[-135, -210], up[1]] : [up[0], [135, -210]]; else want = kind === 'slip' ? out : up;
      if (kind === 'bounce') turn = ease(t / T / 0.85) * Math.PI * 4;
      if (kind === 'land') turn = ease(t / T) * Math.PI * 2;
    }
    if (f.mode === 'edge') { want = [[-130, -120 + wave * 1.6], [130, -120 - wave * 1.6]]; lean = Math.sin(now / 160) * 0.08; }
    if (f.mode === 'dive') { want = f.dived ? up : [[-150, -200 + wave * 2], [150, -200 - wave * 2]]; turn = ease(f.fl.t / f.fl.T) * Math.PI * (f.dived ? 6 : 4); }
    if (f.mode === 'swim') {
      const { hands } = f.swim, c = now / 330, live = f.here && hands && this.keys.pace < 0.2 && f.swim.pace > 0.05;
      want = live ? hands.map(({ x, y }) => [clamp(x * 120, -190, 190), clamp(-215 + y * 90, -340, -160)]) : [[-120, -235 - Math.sin(c) * 60], [120, -235 + Math.sin(c) * 60]];
      lean = Math.sin(now / 400) * 0.06;
    }
    if (f.mode === 'blast') { want = [[-145, -235 + wave * 2], [145, -235 - wave * 2]]; turn = ease((f.fl.t - 0.3) / 2) * Math.PI * 4; }
    f.lastX = f.x;
    const rest = [[-78, -66 - run * 22], [78, -66 + run * 22]], goal = want || rest, k = 1 - Math.exp(-dt * 16);
    f.paws = (f.paws || goal).map((p, i) => [lerp(p[0], goal[i][0], k), lerp(p[1], goal[i][1], k)]);
    f.lean = lerp(f.lean || 0, lean, 1 - Math.exp(-dt * 8));
    return { paws: f.paws, run, squash: 1 - f.duck * 0.4, lean: f.lean, turn };
  }

  /** The vine to grab next, to put a glowing ring on. */
  target(f, now) {
    const s = f.swing; if (this.state !== 'play' || f.mode !== 'vine' || s.mode !== 'vine' || s.vine >= s.last || s.wants) return null;
    const n = lapOf(f.s), g = gripAt(s.vine + 1, this.vineAngle(f, n, s.vine + 1, now));
    return { s: f.s - s.u + g.u, x: g.x, y: GORGE + g.y, color: PARTY_COLORS[Math.floor(now / 150) % PARTY_COLORS.length] };
  }

  draw(ctx, now) {
    const { w, h, unit } = this.stage, n = this.views;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world) {
      this.tendLaps();
      [0, 1].forEach((i) => { const f = this.foxes[i]; this.world.setFox(i, f, f && this.look(f, now, dt), now); if (f) this.world.follow(i, f, dt); });
      this.world.views = this.foxes.map((f) => ({ f, now, seen: f, target: this.target(f, now), vineAngle: (lap, j) => this.vineAngle(f, lap, j, now) }));
      this.world.setDrops(this.drops);
      this.world.draw(ctx, this.stage, n, now);
    } else {
      ctx.fillStyle = '#3f9a4e'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Growing the jungle…', w / 2, h * 0.6, 6);
    }
    if (this.state === 'play') for (const f of this.foxes) this.drawCue(ctx, f, now);
    if (n > 1) { ctx.fillStyle = '#fffdf6'; ctx.fillRect(w / 2 - unit * 0.5, 0, unit, h); }

    drawMiniCamera(ctx, this.app);
    drawParticles(ctx, this.particles);
    const waiting = this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500);
    if (waiting) this.startBtn.draw(ctx, this.stage, now);
    // Glowing hands get in the way of the game, so only while reaching for Quit.
    if (waiting || this.app.quitBtn?.hover) this.app.hands.draw(ctx, now, { radius: 3 });
    for (const p of this.popups) { ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2); label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color); ctx.restore(); }
    if (this.state === 'play') {
      const x = scoreX(this.stage);
      drawEmoji(ctx, '🍌', x + unit * 4, unit * SCORE_Y, unit * 4);
      label(ctx, this.stage, String(this.score), x + unit * 9.5, unit * (SCORE_Y + 0.5), 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
      if (this.app.settings.debug) this.foxes.forEach((f, i) => label(ctx, this.stage, `${f.mode} · lean ${f.body.lane.toFixed(2)}${f.body.up ? ' · UP' : ''}${f.body.duck ? ' · DUCK' : ''} · hands ${(f.arms.arms.left.height ?? 0).toFixed(1)} ${(f.arms.arms.right.height ?? 0).toFixed(1)} · swim ${f.swim.pace.toFixed(2)}`, w - unit * 3, h * 0.42 + i * unit * 5, 3, '#fff', 'right'));
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} bananas!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  /** What to do right now, big, in fox `f`'s view. */
  drawCue(ctx, f, now) {
    const { w, h, unit } = this.stage, vw = w / this.views, x = vw * (f.i + 0.5), y = h * (this.views > 1 ? 0.29 : 0.24), small = this.views > 1 ? 0.62 : 1, bob = Math.abs(Math.sin(now / 130)) * unit * 2.5, pulse = 1 + Math.sin(now / 90) * 0.06;
    const words = (text, arrow, color = '#ffd23f', at = 0) => {
      // Words about something that has only just happened come first, then these take over.
      if (!this.popups.some((p) => p.f === f && p.age < 0.6)) { this.popups = this.popups.filter((p) => p.f !== f); label(ctx, this.stage, text, x, y, 11 * small * pulse, color); }
      const away = at ? [[at, 0]] : [[-1, 0], [1, 0]], r = unit * 7 * small;
      if (arrow) for (const [k] of away) drawEmoji(ctx, arrow, x + k * (vw * (at ? 0.36 : 0.23) + (at ? bob : 0)), at ? h * 0.5 : y + (arrow === '⬇️' ? bob : -bob), r);
    };
    if (f.next && this.asks(f)) {
      const { kind } = f.next, side = kind === 'log' || kind === 'branch' ? 0 : this.sideTo(f);
      if (kind === 'log') { if (!f.hop) words('JUMP!', '⬆️'); } else if (kind === 'branch') { if (f.duck < 0.5) words('DUCK!', '⬇️'); } else words(kind === 'ring' ? 'THIS WAY!' : 'MOVE!', side < 0 ? '⬅️' : '➡️', '#ffd23f', side);
    } else if (f.mode === 'edge') words('JUMP OFF!', '⬆️');
    else if (f.mode === 'swim' && f.t > 1.2 && f.t < 4 && !f.next) words('SWIM!', null, '#9fe3ff');
    else if (f.mode === 'vine' && f.swing.mode === 'vine' && !f.swing.wants && f.swing.on > 0.15) {
      const arm = nextArm(f.swing);
      if (arm === 'any') words('LET GO!', '⬆️'); else words(arm === 'left' ? 'LEFT ARM!' : 'RIGHT ARM!', '✋', arm === 'left' ? '#7fdcff' : '#ff9fc8', arm === 'left' ? -1 : 1);
    }
  }
}
