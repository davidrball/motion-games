// Scuba: the fox goes diving on a reef. The player swims with their own arms:
//   - any swimming strokes push him along, and more of them go faster
//   - leaning (or stepping to the side) steers
//   - both arms held up swims up, both arms down low sinks
// He always drifts along a little and turns gently towards the next thing by himself,
// so nobody gets stuck or lost. Trails of gold coins lead from wherever he is to a
// treasure chest or a silly creature, and there's no way to lose.
//
// Out on the reef:
//   - treasure chests with something daft inside, which he then wears on his head
//   - a pug-fish who holds his breath, then burps you away in a giant bubble
//   - a ticklish octopus who squirts rainbow ink
//   - a whale who swallows you and blows you out of the top, into the sky
//   - jellyfish to bounce on
//   - the raccoon, twice a round, making off with the coins in a leaky submarine
//
// Reading the strokes is in swimming.js, the reef and how he moves in reef.js, and
// the 3D drawing in reefworld.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { INK } from '../theme.js';
import { drawFox, drawFoxBack, FOX_COLORS } from '../cast.js';
import { Swimmer } from '../swimming.js';
import { createReefWorld } from '../reefworld.js';
import { SURFACE, STOPS, EDGE, LEAKY, bedAt, floorAt, forward, turnTo, headingTo, nextStop, trailTo, diveStep, subStep } from '../reef.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('scuba', { emoji: '🤿', name: 'Scuba', stickers: [
  { id: 'scuba-play', emoji: '🤿', rounds: 1, hint: 'Play a round' },
  { id: 'scuba-40', emoji: '🐠', score: 40, hint: '40 coins in one round' },
  { id: 'scuba-90', emoji: '🐙', score: 90, hint: '90 coins in one round' },
  { id: 'scuba-rounds', emoji: '🐢', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'scuba-total', emoji: '🐳', total: 600, hint: '600 coins in all' },
  { id: 'scuba-170', emoji: '👑', score: 170, gold: true, hint: '170 coins in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 120;   // longer than other games: exploring is the point
const COIN_REACH = 3.4, CHEST_COINS = 5;
const REST_MS = { chest: 40000, pug: 30000, octopus: 30000, whale: 40000 };   // before a place is worth another visit
const SUB_VISITS = [0.27, 0.68];     // when the raccoon turns up, as fractions of the round
const SUB_S = 18, SUB_COINS = 6;
const GULP_S = 1.6, SPLASH_G = 17;
const FOX_TALL = 3.1;
const STARTS = [{ x: -3, z: 42 }, { x: 4, z: 46 }];
const FINDS = [['🧦', 'A stinky sock!'], ['🍕', 'A soggy pizza!'], ['🦆', 'A quacky duck!'], ['🍌', 'A banana!'], ['👑', 'A golden crown!'], ['🧸', 'A teddy bear!'],
  ['🧀', 'Smelly cheese!'], ['🍩', 'A wet donut!'], ['🎩', 'A fancy hat!'], ['🌮', 'A fishy taco!'], ['👙', "The raccoon's swimsuit!"], ['🥕', 'A carrot!']];
const INK_COLORS = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#8ac926', '#b06cf0', '#ff9f1c'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export class ScubaGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('scuba.best') || 0);
    this.keys = { steer: 0, rise: 0, pace: 0 };
    this.world = null; this.worldError = null;
    this.startBtn = new HoldButton({ emoji: '🤿', x: 0.5, y: 0.29, r: 10, color: '#4cc9f0', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  /** How many divers, and so how many side-by-side views. */
  get views() { return this.app.settings.players; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createReefWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.particles = []; this.coinBurst = []; this.popups = []; this.bubbles = []; this.loose = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false; this.told = new Set();
    this.reef = STOPS.map(() => ({ at: 0, busy: false }));
    this.sub = null; this.subs = 0;
    this.finds = [...FINDS].sort(() => Math.random() - 0.5);
    this.divers = Array.from({ length: this.views }, (_, i) => this.newDiver(i));
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the mask to dive!';
  }

  newDiver(i) {
    const s = STARTS[i], swim = this.divers?.[i]?.swim || new Swimmer();
    swim.reset();
    return { i, swim, ...s, y: bedAt(s.x, s.z) + 7, heading: 0, bank: 0, vy: 0, speed: 2, px: 0, py: 0, pz: 0,
      path: [], stop: null, lastKind: null, lostFor: 0, streak: 0, strokes: 0, kick: 0, stride: 0, breath: rand(1, 2),
      hat: null, bubble: 0, ink: [], gulp: null, flung: null, bounceAt: 0, fresh: true, here: false };
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    // For grown-ups trying it out: the arrows steer, and T is a few strokes.
    if (k === 'arrowleft') this.keys.steer = -1;
    if (k === 'arrowright') this.keys.steer = 1;
    if (k === 'arrowup') this.keys.rise = 1;
    if (k === 'arrowdown') this.keys.rise = -1;
    if (k === 't') this.keys.pace = 1;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start(); sfx.splash();
    say('Swim with your arms! Follow the gold coins!');
    this.popups.push({ text: 'Swim with your arms!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 2.6, color: '#fff' });
  }

  // ---- where to go next -----------------------------------------------------------
  coin(o, more) { return { ...o, born: performance.now(), ...more }; }
  spotOf(s) {
    if (s.kind === 'whale' && this.world) return this.world.mouth();
    return { x: s.x, z: s.z, y: bedAt(s.x, s.z) + s.y };
  }

  /** Lay a trail of coins to the next treasure or creature. */
  lay(f) {
    const other = this.divers.find((o) => o !== f)?.stop;
    f.stop = nextStop(f, (s) => !this.reef[s.id].busy && s !== other);
    f.path = f.stop ? trailTo(f, this.spotOf(f.stop)).map((o) => this.coin(o)) : [];
    f.lostFor = 0;
  }

  /** What diver `f` should be swimming towards. */
  aimOf(f) {
    if (this.sub && !this.sub.away && this.sub.f === f) return this.sub;
    return f.path[0] || (f.stop ? this.spotOf(f.stop) : null);
  }

  tendPath(f, dt) {
    if (this.sub && !this.sub.away && this.sub.f === f) { f.path = []; f.stop = null; return; }   // busy chasing the raccoon
    if (f.stop && this.reef[f.stop.id].busy) f.stop = null;
    if (!f.stop) return this.lay(f);
    const v = forward(f.heading);
    f.path = f.path.filter((o) => {
      if (o.taken) return false;
      if ((o.x - f.x) * v.x + (o.z - f.z) * v.z > -4 || Math.hypot(o.x - f.x, o.z - f.z) > 12) return true;
      f.streak = 0; return false;   // swum past it
    });
    // Gone exploring somewhere else? Then lead on from there instead.
    const aim = this.aimOf(f), off = Math.abs(turnTo(f.heading, headingTo(f, aim))), d = Math.hypot(aim.x - f.x, aim.z - f.z);
    f.lostFor = off > 1.2 || (f.path.length && d > 20) ? f.lostFor + dt : 0;
    if (f.lostFor > 1.6) this.lay(f);
  }

  // ---- finding things ---------------------------------------------------------------
  collect(f, o) {
    const at = this.screenOf(f, o);
    o.taken = true; this.score++;
    this.app.photos.snap(performance.now());
    this.burst(at.x, at.y, ['#ffd23f', '#fff6c8'], 10);
    sfx.pop(f.streak++);
  }

  /** `n` coins at once, tumbling out of `from`. */
  jackpot(f, from, n, words, color = '#ffd23f') {
    const at = this.screenOf(f, from), { unit } = this.stage;
    this.score += n;
    this.app.photos.snap(performance.now());
    for (let i = 0; i < n * 2; i++) { const a = rand(-2.8, -0.3), sp = rand(35, 75) * unit; this.coinBurst.push({ x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(2.5, 4) * unit, life: rand(0.9, 1.5) }); }
    this.burst(at.x, at.y, PARTY_COLORS, 26);
    this.popup(f, words, color);
  }

  arrive(f, s, now) {
    const r = this.reef[s.id], at = this.spotOf(s);
    r.at = now; r.busy = true; r.until = now + REST_MS[s.kind];
    f.lastKind = s.kind;
    if (f.stop === s) { f.stop = null; f.path = []; }
    if (s.kind === 'chest') {
      const find = this.finds.shift(); this.finds.push(find);
      f.hat = { emoji: find[0], t: 0 };
      sfx.cheer(); say(find[1]);
      this.jackpot(f, at, CHEST_COINS, find[1]);
      this.puff(at, 14);
    } else if (s.kind === 'pug') {
      const v = forward(headingTo(at, f));
      f.bubble = 3.4; f.px = v.x * 19; f.pz = v.z * 19; f.py = 5;
      sfx.burp(); say('Buuurp! Excuse me!', { pitch: 0.5, rate: 0.8 });
      this.jackpot(f, at, 5, 'BUUURP!', '#c6ff9a');
      this.puff(at, 40, 3);
    } else if (s.kind === 'octopus') {
      sfx.boing(3); sfx.boing(6); say('Hee hee hee! That tickles!', { pitch: 1.9, rate: 1.2 });
      this.jackpot(f, at, 5, 'Rainbow ink!', '#ff9fc8');
      for (let i = 0; i < 9; i++) f.ink.push({ x: rand(0.06, 0.94), y: rand(0.1, 0.85), r: rand(7, 15), color: INK_COLORS[i % 6], t: -i * 0.07, seed: rand(0, 9) });
      this.puff(at, 20, 2);
    } else {
      f.gulp = { t: 0 }; f.bubble = 0;
      sfx.gulp(); say('Gulp!', { pitch: 0.4, rate: 0.7 });
      this.popup(f, 'GULP!', '#a8d4ff');
    }
  }

  /** Inside the whale, then out of the top of it and into the sky. */
  whaleRide(f, dt, now) {
    if (f.gulp) {
      f.gulp.t += dt;
      const g = this.world.whale.position;
      f.x = g.x; f.y = g.y + 5; f.z = g.z; f.vy = 0; f.speed = 0; f.bank = 0; f.path = [];
      if (f.gulp.t < GULP_S) return;
      f.gulp = null; f.flung = { t: 0, up: 0 }; f.vy = Math.sqrt(2 * SPLASH_G * (SURFACE + 13 - f.y)); f.speed = 4;
      sfx.launch(); sfx.splash(); say('Wheee!', { pitch: 1.7, rate: 1 });
      this.jackpot(f, f, 8, 'Wheeee!');
      this.puff(f, 40, 3);
      return;
    }
    const v = forward(f.heading), was = f.y;
    f.flung.t += dt; f.vy -= SPLASH_G * dt;
    f.y += f.vy * dt; f.x += v.x * f.speed * dt; f.z += v.z * f.speed * dt;
    if (f.vy > 0) this.bubbles.push(this.newBubble(f, 1.4));
    if ((was < SURFACE) !== (f.y < SURFACE)) { sfx.splash(); const at = this.screenOf(f, { ...f, y: SURFACE }); this.burst(at.x, at.y, ['#ffffff', '#bff1ff', '#4fc3ee'], 40); }
    if (f.vy < 0 && f.y < SURFACE - 3) { f.flung = null; f.vy = -5; f.lastKind = 'whale'; }
  }

  // ---- the raccoon's submarine ----------------------------------------------------------
  subDue(now) {
    if (this.sub || this.subs >= SUB_VISITS.length || this.timeLeft < 14 || 1 - this.timeLeft / ROUND_SECONDS < SUB_VISITS[this.subs]) return;
    const f = pick(this.divers.filter((o) => o.here && !o.gulp && !o.flung && !o.bubble));
    if (!f) return;
    const v = forward(f.heading), x = f.x + v.x * 13, z = f.z + v.z * 13;
    if (Math.hypot(x, z) > EDGE - 6) return;
    this.subs++;
    this.sub = { f, x, z, y: Math.max(floorAt(x, z) + 5, f.y + 4), base: clamp(f.y, 11, 22), heading: f.heading, bank: 0, speed: 6, phase: rand(0, 6), t: 0, dropAt: 0.8 };
    sfx.jumpCue(); say('The raccoon has our coins! Catch her submarine!');
    this.popup(f, 'Catch the submarine!', '#ff9fc8');
  }

  updateSub(dt, now) {
    const r = this.sub;
    if (!r) return;
    if (Math.random() < dt * (r.t > LEAKY || r.away ? 30 : 9)) this.bubbles.push(this.newBubble(r, 1.2));
    if (r.away) {   // spinning off up to the surface
      r.t += dt; r.y += (3 + r.t * 7) * dt;
      if (r.y > SURFACE + 3) this.sub = null;
      return;
    }
    subStep(r, r.f, dt);
    if (r.t > r.dropAt) { r.dropAt += 1; this.loose.push(this.coin({ x: r.x, y: r.y, z: r.z })); }   // coins fall out of the holes
    if (r.t > LEAKY && !r.called) { r.called = true; raccoonSays('Uh oh! My submarine is leaking!'); this.popup(r.f, "It's leaking! Get her!", '#ff9fc8'); }
    const who = this.divers.find((f) => f.here && !f.gulp && !f.flung && Math.hypot(r.x - f.x, r.y - f.y, r.z - f.z) < 5);
    if (who && r.t > 1.5) {
      sfx.save(); raccoonSays(pick(GIGGLES)); this.jackpot(who, r, SUB_COINS, 'You caught her!'); this.puff(r, 30, 2);
    } else if (r.t > SUB_S || !r.f.here) raccoonSays('Hee hee! Bye bye!');
    else return;
    r.away = true; r.t = 0;
  }

  // ---- bubbles and words -------------------------------------------------------------------
  newBubble(at, wide = 0.5) { return { x: at.x + rand(-wide, wide), y: at.y + rand(-wide, wide), z: at.z + rand(-wide, wide), size: rand(0.1, 0.38), up: rand(2.5, 5), wob: rand(0, 6), t: 0 }; }
  puff(at, n, wide = 1.3) { for (let i = 0; i < n; i++) this.bubbles.push(this.newBubble(at, wide)); }

  /** Big words in diver `f`'s view, taking the place of any still there. */
  popup(f, text, color) { this.popups = this.popups.filter((p) => p.f && p.f !== f); this.popups.push({ f, text, x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * 0.3, size: this.views > 1 ? 5.5 : 7.5, life: 1.9, color }); }
  /** Explain something out loud the first time it happens in a round. */
  tell(id, words) { if (!this.told.has(id)) { this.told.add(id); say(words, { interrupt: false }); } }

  /** Where something is on the screen, in diver `f`'s view (kept inside it). */
  screenOf(f, o) {
    const { stage, views: n } = this, vw = stage.w / n;
    if (!this.world) return { x: vw * (f.i + 0.5), y: stage.h / 2 };
    const p = this.world.toStage(stage, f.i, n, o.x, o.y, o.z);
    if (!p.ahead) return { x: vw * (f.i + 0.5), y: stage.h * 0.6 };
    return { x: clamp(p.x, vw * (f.i + 0.1), vw * (f.i + 0.9)), y: clamp(p.y, stage.h * 0.2, stage.h * 0.85) };
  }
  burst(x, y, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit; this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }

  // ---- swimming ---------------------------------------------------------------------------
  swim(f, dt, now) {
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    const pose = this.app.poses.find((p) => p.id === f.i) || (this.views === 1 ? this.app.pose : null), { swim, keys } = this.with(f);
    f.here = !!pose;
    if (pose) swim.feed(pose, pose.time, aspect, this.state !== 'play'); else swim.idle(dt);
    if (f.gulp || f.flung) return this.whaleRide(f, dt, now);
    const auto = !pose || this.state !== 'play';   // nobody there, or not started: he looks after himself
    const moves = { pace: clamp((auto ? 0 : swim.pace) + keys.pace, 0, 1), steer: clamp((auto ? 0 : swim.steer) + keys.steer, -1, 1), rise: clamp((auto ? 0 : swim.rise) + keys.rise, -1, 1) };
    const playing = this.state === 'play';
    if (f.bubble > 0) {   // tumbling along in a burp: just enjoy it
      f.bubble = Math.max(0, f.bubble - dt); moves.pace = 0; moves.rise = 0.4;
      if (!f.bubble) { sfx.pop(2); this.puff(f, 16, 2); }
    }
    const ahead = forward(f.heading);
    diveStep(f, moves, dt, playing ? this.aimOf(f) : { x: f.x + ahead.x * 9, z: f.z + ahead.z * 9, y: 12 });
    f.stride += dt * (0.5 + moves.pace * 1.6);
    f.kick = Math.max(0, f.kick - dt * 2);
    if (!auto && swim.strokes !== f.strokes) { f.strokes = swim.strokes; f.kick = 1; sfx.stroke(moves.pace); for (const k of [-1, 1]) { const side = { x: f.x - ahead.z * k * 1.5, y: f.y, z: f.z + ahead.x * k * 1.5 }; this.puff(side, 2, 0.4); } }
    if ((f.breath -= dt) < 0) { f.breath = rand(2, 3); if (playing) sfx.bubbles(); this.puff({ x: f.x + ahead.x, y: f.y + 1.6, z: f.z + ahead.z }, 5, 0.4); }
    if (f.hat) f.hat.t += dt;
  }
  /** Diver `f`'s swimmer; the arrow keys belong to the first one. */
  with(f) { return { swim: f.swim, keys: f.i ? { steer: 0, rise: 0, pace: 0 } : this.keys }; }

  explore(f, dt, now) {
    if (f.gulp || f.flung) return;
    for (const o of [...this.divers.flatMap((g) => g.path), ...this.loose]) if (!o.taken && Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z) < COIN_REACH) this.collect(f, o);
    for (const s of STOPS) {
      if (this.reef[s.id].busy) continue;
      const at = this.spotOf(s), d = Math.hypot(at.x - f.x, at.z - f.z), near = Math.hypot(d, (at.y - f.y) * (s.kind === 'chest' ? 0.8 : 0.6));
      if (d < 26 && f.stop === s) {
        if (s.kind === 'pug') this.tell('pug', 'Look! A giant pug fish! Swim up to him!');
        if (s.kind === 'octopus') this.tell('octopus', 'An octopus! Go and tickle him!');
        if (s.kind === 'whale') this.tell('whale', 'A whale! Look at that big mouth!');
      }
      if (near < s.r && !(f.bubble > 0) && (s.kind !== 'whale' || this.world)) { this.arrive(f, s, now); if (f.gulp) return; }
    }
    // Jellyfish are trampolines.
    for (const g of this.world?.jellies || []) {
      const p = g.position, d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < 4 && Math.abs(p.y + 1 - f.y) < 3.4 && now - f.bounceAt > 1500) {
        f.bounceAt = now; f.py = 13; g.boing = 0.9; sfx.boing(2); sfx.boing(5);
        this.popup(f, 'Boing!', '#ff9fe0');
        for (let i = 0; i < 4; i++) this.loose.push(this.coin({ x: f.x + forward(f.heading).x * (2 + i * 2.2), z: f.z + forward(f.heading).z * (2 + i * 2.2), y: Math.min(SURFACE - 3, f.y + 5 + i) }));
      }
    }
    if (f.y > SURFACE - 1.6 && !(now - f.topAt < 9000)) { f.topAt = now; sfx.splash(); this.tell('top', "You're at the top! Put your arms down to dive!"); }
  }

  // ---- update -------------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.divers.length !== this.views) this.reset('ready');   // switched between 1 and 2 players
    for (const k of ['steer', 'rise', 'pace']) this.keys[k] *= Math.exp(-dt * (k === 'pace' ? 0.9 : 2.2));
    for (const f of this.divers) this.swim(f, dt, now);
    const idle = this.state === 'play' && pose && this.divers.some((f) => f.here && f.swim.still > 4 && f.swim.rise <= 0 && !f.gulp && !f.flung);
    this.app.prompt.set(coach(pose) || (idle ? 'Swim with your arms! 🤿' : ''), now);

    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      for (const r of this.reef) if (r.busy && now > r.until) r.busy = false;
      for (const f of this.divers) this.explore(f, dt, now);
      this.loose = this.loose.filter((o) => !o.taken && now - o.born < 14000);
      for (const o of this.loose) o.y = Math.max(floorAt(o.x, o.z) + 2, o.y - 0.5 * dt);
      this.subDue(now); this.updateSub(dt, now);
      for (const f of this.divers) if (!f.gulp && !f.flung && !(f.bubble > 0)) this.tendPath(f, dt);
    }

    for (const b of this.bubbles) { b.t += dt; b.y += b.up * dt; b.x += Math.sin(b.t * 5 + b.wob) * 0.7 * dt; }
    this.bubbles = this.bubbles.filter((b) => b.y < SURFACE && b.t < 6).slice(-160);
    for (const f of this.divers) { for (const o of f.ink) o.t += dt; f.ink = f.ink.filter((o) => o.t < 3.6); }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    this.coinBurst = updateParticles(this.coinBurst, dt, h * 0.8);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  /** Draw the reef at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.sub = null; this.loose = [];
    for (const f of this.divers) { f.path = []; f.stop = null; f.gulp = f.flung = null; f.bubble = 0; f.ink = []; f.y = Math.min(f.y, SURFACE - 2); }
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('scuba.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the mask to dive again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('scuba', { score: this.score });
    this.app.photos.save(this.photo, 'scuba').then((f) => { this.photoSaved = !!f; });
  }

  // ---- draw ------------------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage, n = this.views;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world) this.drawReef(ctx, now, dt, n);
    else {
      ctx.fillStyle = '#0b6fa8'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Filling up the sea…', w / 2, h * 0.6, 6);
    }
    for (const f of this.divers) {
      ctx.save(); ctx.beginPath(); ctx.rect((w / n) * f.i, 0, w / n, h); ctx.clip();
      if (this.world && this.state !== 'done') this.drawDiver(ctx, f, now, n);
      this.drawInk(ctx, f, n);
      if (f.gulp) this.drawBelly(ctx, f, now, n);
      if (this.state === 'play') this.drawArrow(ctx, f, now, n);
      ctx.restore();
    }
    if (n > 1) { ctx.fillStyle = '#fffdf6'; ctx.fillRect(w / 2 - unit * 0.5, 0, unit, h); }

    drawMiniCamera(ctx, this.app);
    drawParticles(ctx, this.particles);
    for (const p of this.coinBurst) { ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2); drawEmoji(ctx, '🪙', p.x, p.y, p.r, p.x / unit / 8); ctx.restore(); }
    const waiting = this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500);
    if (waiting) this.startBtn.draw(ctx, this.stage, now);
    // Glowing hands get in the way of the game, so only while reaching for Quit.
    if (waiting || this.app.quitBtn?.hover) this.app.hands.draw(ctx, now, { radius: 3 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'play') {
      const x = scoreX(this.stage);
      drawEmoji(ctx, '🪙', x + unit * 4, unit * SCORE_Y, unit * 4);
      label(ctx, this.stage, String(this.score), x + unit * 9.5, unit * (SCORE_Y + 0.5), 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
      if (this.app.settings.debug) this.divers.forEach((f, i) => label(ctx, this.stage, `swim ${f.swim.pace.toFixed(2)} · steer ${f.swim.steer.toFixed(2)} · up ${f.swim.rise.toFixed(2)} (hands ${(f.swim.height ?? 0).toFixed(2)})`, w - unit * 3, h * 0.42 + i * unit * 5, 3, '#fff', 'right'));
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} gold coins!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  drawReef(ctx, now, dt, n) {
    const { world } = this;
    world.setReef(this.reef, this.divers, now, dt);
    for (const f of this.divers) { if (!f.gulp) world.follow(f.i, f, f.fresh ? 1 : 1 - Math.exp(-dt * (f.flung ? 6 : 4.5))); f.fresh = false; }
    world.syncCoins([...this.divers.flatMap((f) => f.path), ...this.loose].filter((o) => !o.taken), now, new Set(this.divers.map((f) => f.path[0])));
    world.setSub(this.sub, now);
    world.setBubbles(this.bubbles);
    world.draw(ctx, this.stage, n, now);
  }

  /** The fox from behind in his diving gear. His arms do what the player's arms do. */
  drawDiver(ctx, f, now, n) {
    if (f.gulp) return;
    const { stage } = this, at = this.world.toStage(stage, f.i, n, f.x, f.y, f.z), top = this.world.toStage(stage, f.i, n, f.x, f.y + FOX_TALL, f.z);
    if (!at.ahead) return;
    const tall = Math.abs(at.y - top.y), s = tall / 345, colors = FOX_COLORS[f.i], bob = Math.sin(now / 500 + f.i) * 6;
    ctx.save(); ctx.translate(at.x, at.y); ctx.scale(s, s); ctx.lineJoin = ctx.lineCap = 'round';
    if (f.flung) {   // up in the sky, turning somersaults
      ctx.rotate(f.flung.t * 5); drawFox(ctx, 0, 172, 345, { pose: 'cheer', mood: 'joy', now, colors });
      ctx.restore(); return;
    }
    ctx.rotate(f.bank * 0.42 + (f.bubble > 0 ? Math.sin(f.bubble * 3) * 0.7 : 0)); ctx.translate(0, 172 + bob);
    // Flippers, kicking.
    const kick = Math.sin(f.stride * 7);
    for (const k of [-1, 1]) {
      ctx.save(); ctx.translate(k * 32, -14); ctx.rotate(-k * 0.28 + kick * 0.16); ctx.scale(1, 0.85 + kick * k * 0.3);
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(-32, 88); ctx.quadraticCurveTo(0, 104, 32, 88); ctx.lineTo(15, 0); ctx.closePath();
      ctx.fillStyle = f.i ? '#ff5fa2' : '#ffd23f'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke();
      ctx.lineWidth = 4; ctx.beginPath(); for (const x of [-10, 10]) { ctx.moveTo(x * 0.5, 20); ctx.lineTo(x * 1.4, 78); } ctx.stroke(); ctx.restore();
    }
    // Paws where the player's hands are; with nobody there, a lazy breaststroke.
    const c = f.stride * 2.6, wide = 70 + 60 * (0.5 - Math.cos(c) / 2), lazy = [[-wide, -120 - Math.sin(c) * 50], [wide, -120 - Math.sin(c) * 50]];
    const reach = ({ x, y }) => { const px = x * 105, py = y * 95, d = Math.hypot(px, py), m = Math.min(1, 165 / Math.max(1, d)); return [px * m, -112 + py * m]; };
    const live = f.here && f.swim.hands && this.keys.pace < 0.2;
    const want = live ? f.swim.hands.map(reach) : lazy;
    f.paws = (f.paws || want).map((p, i) => [p[0] + (want[i][0] - p[0]) * 0.35, p[1] + (want[i][1] - p[1]) * 0.35]);
    drawFoxBack(ctx, 0, 0, 345, { colors, now, tail: false, paws: f.paws });
    this.drawGear(ctx, f, now, colors);
    ctx.restore();
    if (f.bubble > 0) {
      const r = tall * 0.78 * Math.min(1, (3.4 - f.bubble) * 5) * (1 + Math.sin(now / 90) * 0.03), g = ctx.createRadialGradient(at.x - r * 0.3, at.y - r * 0.35, r * 0.1, at.x, at.y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.7, 'rgba(190,255,160,0.18)'); g.addColorStop(1, 'rgba(210,255,190,0.65)');
      ctx.save(); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = stage.unit * 0.6; ctx.beginPath(); ctx.arc(at.x, at.y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = stage.unit * 1.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(at.x, at.y, r * 0.82, 3.5, 4.3); ctx.stroke(); ctx.restore();
    }
  }

  /** Air tank, tail, mask strap, snorkel, and whatever came out of the last chest. */
  drawGear(ctx, f, now, colors) {
    const line = (w = 7) => { ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.stroke(); };
    // Tail streaming out below the tank.
    ctx.save(); ctx.translate(0, -34); ctx.rotate(Math.sin(now / 260) * 0.35); ctx.beginPath(); ctx.moveTo(-9, -8); ctx.bezierCurveTo(-46, 20, -40, 78, 0, 112); ctx.bezierCurveTo(40, 78, 46, 20, 9, -8); ctx.closePath(); ctx.fillStyle = colors.fur; ctx.fill(); line();
    ctx.beginPath(); ctx.moveTo(-26, 74); ctx.lineTo(-12, 64); ctx.lineTo(0, 78); ctx.lineTo(12, 64); ctx.lineTo(26, 74); ctx.quadraticCurveTo(16, 98, 0, 112); ctx.quadraticCurveTo(-16, 98, -26, 74); ctx.closePath(); ctx.fillStyle = '#fff4e3'; ctx.fill(); line(5); ctx.restore();
    ctx.beginPath(); ctx.roundRect(-25, -124, 50, 96, 22); ctx.fillStyle = f.i ? '#ff9f1c' : '#4cc9f0'; ctx.fill(); line();
    ctx.beginPath(); ctx.roundRect(-25, -86, 50, 15, 3); ctx.fillStyle = '#fffdf6'; ctx.fill(); line(5);
    ctx.beginPath(); ctx.roundRect(-10, -138, 20, 16, 5); ctx.fillStyle = '#8f8aa8'; ctx.fill(); line(5);
    ctx.beginPath(); ctx.moveTo(-16, -112); ctx.lineTo(-16, -94); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 6; ctx.stroke();
    // The mask's strap round the back of his head, and a snorkel up one side.
    ctx.beginPath(); ctx.moveTo(-103, -222); ctx.quadraticCurveTo(0, -196, 103, -222); line(27); ctx.strokeStyle = '#ff5fa2'; ctx.lineWidth = 15; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(106, -190); ctx.quadraticCurveTo(128, -200, 126, -240); ctx.lineTo(124, -338); line(25); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 13; ctx.stroke();
    if (f.hat && f.hat.t < 25) { const pop = ease(f.hat.t / 0.35), big = 1 + 0.9 * (1 - ease((f.hat.t - 1.2) / 0.5)); drawEmoji(ctx, f.hat.emoji, 0, -322 - 60 * (big - 1), 52 * pop * big, Math.sin(now / 300) * 0.12); }
  }

  /** Rainbow ink splatted on the glass, sliding off. */
  drawInk(ctx, f, n) {
    const { w, h, unit } = this.stage, x0 = (w / n) * f.i, vw = w / n;
    for (const o of f.ink) {
      if (o.t < 0) continue;
      const r = o.r * unit * (n > 1 ? 0.7 : 1) * Math.min(1, o.t * 9), x = x0 + o.x * vw, y = o.y * h + o.t * o.t * unit * 2.5;
      ctx.save(); ctx.globalAlpha = 0.85 * clamp((3.6 - o.t) / 1.6, 0, 1); ctx.fillStyle = o.color; ctx.beginPath();
      for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2, d = r * (0.78 + 0.22 * Math.sin(a * 5 + o.seed) * Math.cos(a * 3 + o.seed * 2)); ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * (1 + o.t * 0.06)); }
      ctx.fill(); ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.14, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill(); ctx.restore();
    }
  }

  /** Dark, pink and squelchy, with two surprised eyes. */
  drawBelly(ctx, f, now, n) {
    const { w, h, unit } = this.stage, vw = w / n, cx = vw * (f.i + 0.5), t = f.gulp.t, shut = ease(t / 0.35);
    ctx.fillStyle = `rgba(74, 18, 52, ${shut})`; ctx.fillRect(vw * f.i, 0, vw, h);
    ctx.save(); ctx.globalAlpha = shut; ctx.strokeStyle = '#8a2b5c'; ctx.lineWidth = unit * 4;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(cx, h / 2, (0.18 + i * 0.13) * vw + Math.sin(now / 110 + i) * unit * 2, (0.22 + i * 0.16) * h, 0, 0, 7); ctx.stroke(); }
    const look = Math.sin(now / 160) * unit * 1.6, open = Math.sin(t * 9) > -0.85 ? 1 : 0.1;
    for (const k of [-1, 1]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(cx + k * unit * 6, h * 0.55, unit * 4.6, unit * 5.6 * open, 0, 0, 7); ctx.fill(); ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(cx + k * unit * 6 + look, h * 0.55, unit * 2, unit * 2.6 * open, 0, 0, 7); ctx.fill(); }
    ctx.restore();
  }

  /** A big arrow beside the fox when the next coin is off to one side. */
  drawArrow(ctx, f, now, n) {
    const o = this.aimOf(f);
    if (!o || f.gulp || f.flung || f.bubble > 0) return;
    const { w, h, unit } = this.stage, cx = (w / n) * (f.i + 0.5), cy = h * 0.55, push = Math.sin(now / 120) * unit * 1.5;
    const side = turnTo(f.heading, headingTo(f, o)), d = Math.hypot(o.x - f.x, o.z - f.z), up = o.y - f.y, size = unit * (n > 1 ? 6 : 7.5);
    if (Math.abs(side) > 0.45 && d > 5) drawEmoji(ctx, side < 0 ? '⬅️' : '➡️', cx + Math.sign(side) * (unit * (n > 1 ? 26 : 38) + push), cy, size);
    else if (Math.abs(up) > 4.5 && d < 22) drawEmoji(ctx, up > 0 ? '⬆️' : '⬇️', cx + unit * (n > 1 ? 24 : 34), cy - Math.sign(up) * push, size);
  }
}
