// Hockey: a breakaway. The fox has the puck and it's only him and the goalie.
// Rock from side to side like a skater to go faster, stand to one side to steer,
// and swing an arm to shoot, any time. Each of the goalies is sillier than the last.
//
// Made for a small child: the fox always glides along a little, every shot goes
// at the net by itself, a saved puck comes straight back, and the third shot
// always goes in. A really hard shot knocks the goalie into the net.
//
// The body is read in skating.js, the rink and goalies' rules are in
// hockeyrink.js and the 3D drawing in hockeyworld.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { INK } from '../theme.js';
import { FOX_COLORS, drawFox, drawFoxBack } from '../cast.js';
import { raccoonSays } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { PLAYER_COLORS } from '../hands.js';
import { swingLevel } from '../swing.js';
import { CLUBS, drawClub } from '../clubs.js';
import { readBody, Skater, ShotSpotter } from '../skating.js';
import { createHockeyWorld } from '../hockeyworld.js';
import { GOAL_Z, NET, STOP_Z, lineup, newSkater, skate, speedOf, atGoal, layRink, touches, newKeeper, keep, shoot, flyPuck, bouncePuck, starsFor } from '../hockeyrink.js';
import { rand, pick, label, drawEmoji, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('hockey', { emoji: '🏒', name: 'Hockey', stickers: [
  { id: 'hockey-play', emoji: '🏒', rounds: 1, hint: 'Play a round' },
  { id: 'hockey-fast', emoji: '⛸️', test: (s) => s.topSpeed >= 0.85, hint: 'Skate really fast' },
  { id: 'hockey-super', emoji: '🔥', test: (s) => s.supers >= 2, hint: '2 super shots in one round' },
  { id: 'hockey-rounds', emoji: '🐧', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'hockey-total', emoji: '🥅', total: 200, hint: '200 stars in all' },
  { id: 'hockey-first', emoji: '🏆', test: (s) => s.firstShots >= 5, gold: true, hint: '5 goals with the first shot in one round' },
] });

const INTRO_S = 2.9;        // meeting the goalie
const GOAL_S = 3.8;
const SWING_S = 0.32;
const WAIT_S = 14;          // the fox has a go himself if nobody shoots for this long
const FOX_TALL = 4.4;       // in the rink's own units
/** A different stick for every turn. Most are borrowed from the golf bag. */
const club = (id) => CLUBS.find((c) => c.id === id);
const STICKS = [
  { id: 'stick', say: null, sound: 'whack' },
  { id: 'chicken', club: club('chicken'), say: 'You have a rubber chicken!', sound: 'squawk' },
  { id: 'broom', say: 'You have a broom!', sound: 'whack' },
  { id: 'fish', club: club('fish'), say: 'You have a floppy fish!', sound: 'slap' },
  { id: 'noodle', club: club('noodle'), say: 'You have a pool noodle!', sound: 'boing' },
];
const CHEERS = ['GOAL!!!', 'SCORE!!!', 'WHAT A SHOT!', 'IT’S IN!'];
const SAVES = { penguin: 'Peng-nope!', raccoon: 'Nope! Hee hee!', octopus: 'Splat! Saved!', pug: 'BOING!', runaway: 'Quack! Saved!' };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class HockeyGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('hockey.best') || 0);
    this.world = null; this.worldError = null;
    this.bodies = [0, 1].map(() => ({ skater: new Skater(), shots: new ShotSpotter(), time: null }));
    this.keys = { pace: 0, steer: 0 };
    this.startBtn = new HoldButton({ emoji: '🏒', x: 0.5, y: 0.32, r: 10, color: '#4cc9f0', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  get players() { return this.app.settings.players; }
  /** Whose turn it is. */
  get who() { return this.players === 2 ? this.turnNo % 2 : 0; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createHockeyWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state) {
    this.state = state;     // 'ready' | 'play' | 'done'
    this.particles = []; this.popups = []; this.bits = [];
    this.score = 0; this.goals = []; this.supers = 0; this.firstShots = 0; this.topSpeed = 0;
    this.photo = null; this.photoSaved = false; this.told = new Set(); this.swungAt = null; this.waited = 0;
    this.goalies = lineup(this.players); this.playersAt = this.players;
    this.sticks = this.goalies.map((_, i) => STICKS[i % STICKS.length]);
    this.setTurn(0);
    this.startBtn.reset(); this.startBtn.y = 0.32; this.startBtn.text = 'Touch the stick to start!';
  }

  setTurn(n) {
    this.turnNo = n; this.tries = 0;
    this.fox = newSkater(); this.items = layRink(); this.puck = null; this.goalAt = null;
    this.keeper = newKeeper(this.goalies[n], rand(0, 6));
    this.cut = true;      // the camera jumps to the new view
    this.setPhase('intro');
  }

  setPhase(p) {   // 'intro' | 'skate' | 'shot' | 'back' | 'goal'
    this.phase = p; this.phaseT = 0; this.slowFor = 0;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    sfx.start();
    this.announce();
  }

  announce() {
    const g = this.goalies[this.turnNo];
    // With two players the same goalie can come twice.
    if (this.turnNo && this.goalies[this.turnNo - 1] === g) say(`Player ${this.who + 1}! Your turn!`);
    else say(`${this.players === 2 ? `Player ${this.who + 1}! ` : ''}${g.say}`);
    if (g.id === 'pug') sfx.woof();
  }

  onKey(k) {
    if (k === 'r') return this.startRound();
    // Grown-ups trying it out: arrows skate and steer, T shoots, N skips ahead.
    if (k === 'arrowup') this.keys.pace = 1;
    if (k === 'arrowleft') this.keys.steer = clamp(this.keys.steer - 0.4, -1, 1);
    if (k === 'arrowright') this.keys.steer = clamp(this.keys.steer + 0.4, -1, 1);
    if (this.state !== 'play') return;
    if (k === 't') { this.tests = (this.tests ?? -1) + 1; this.takeShot([0.45, 1, 0][this.tests % 3]); }
    if (k === 'n') { if (this.phase === 'intro') this.phaseT = INTRO_S; else this.nextTurn(); }
  }

  // ---- the player ---------------------------------------------------------------------
  /** Read the body: skating goes into this.body.skater, and a shot comes back as its force (or null). */
  watch(dt, now) {
    const playing = this.state === 'play', body = this.body = this.bodies[this.who];
    const pose = this.players === 1 ? this.app.pose : this.app.poses.find((p) => p.id === this.who) || (playing ? null : this.app.pose);
    this.here = !!pose;
    for (const k of ['pace', 'steer']) this.keys[k] *= Math.exp(-dt * 0.7);
    if (!pose) { body.skater.idle(dt); return null; }
    if (pose.time === body.time) return null;
    body.time = pose.time;
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    const seen = readBody(pose, aspect);
    // Waiting to start, or meeting the goalie: work out where the middle is.
    body.skater.feed(seen, pose.time, !playing || this.phase === 'intro');
    if (body.skater.stride && playing && this.rolling) this.pushOff(body.skater.stride);
    const quit = this.app.quitBtn;
    if (quit?.hover && quit.progress > 0.15) { body.shots.reset(); return null; }   // reaching for a button isn't a shot
    const shot = body.shots.feed(seen, body.skater.size, pose.time, atGoal(this.fox) && this.phase === 'skate');
    if (shot) this.lastSwing = shot.speed;
    return shot ? shot.force : null;
  }

  /** Is the fox free to skate? */
  get rolling() { return this.phase === 'skate' || this.phase === 'shot' || this.phase === 'back'; }

  /** One stride: a scrape and a spray of snow from the skate that pushed. */
  pushOff(way) {
    if (atGoal(this.fox)) return;
    sfx.skate(speedOf(this.fox));
    for (let i = 0; i < 8; i++) this.bit(this.fox.x + way * 1.1, 0.3, this.fox.z + 0.4, { vx: way * rand(2, 9), vy: rand(2, 7), vz: rand(1, 6), size: rand(0.1, 0.28), life: rand(0.3, 0.6), color: '#ffffff' });
  }

  // ---- update -------------------------------------------------------------------------
  update(dt, now) {
    const { h, unit } = this.stage;
    if (this.playersAt !== this.players) this.reset('ready');   // switched between 1 and 2 players
    if (this.state === 'play' && !this.world && !this.worldError) dt = 0;   // still loading
    this.phaseT += dt;
    const force = this.watch(dt, now);
    this.app.prompt.set(this.state === 'play' && this.players === 2 && !this.here ? `Player ${this.who + 1}, come and play!` : coach(this.here ? this.app.pose : null), now);

    if (this.state === 'play') this.play(dt, now, force);
    else {
      keep(this.keeper, null, dt);
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    }

    for (const b of this.bits) { b.age += dt; b.vy -= 16 * (b.weight ?? 1) * dt; b.x += b.vx * dt; b.y = Math.max(0.05, b.y + b.vy * dt); b.z += b.vz * dt; }
    this.bits = this.bits.filter((b) => b.age < b.life);
    this.particles = updateParticles(this.particles, dt, h * 0.6);
    for (const p of this.popups) { p.y -= unit * 4 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  /** Draw at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    if (!dt) return;
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  play(dt, now, force) {
    const { fox, keeper: k } = this;
    if (this.swungAt !== null && now - this.swungAt > 1200) this.swungAt = null;
    for (const key of ['happy', 'jolt']) if (k[key] > 0) k[key] -= dt;
    if (k.down) k.down += dt;
    if (this.phase === 'intro') {
      keep(k, null, dt);
      if (this.phaseT > INTRO_S) this.go();
      return;
    }
    if (this.rolling) this.skateOn(dt, now);
    this.moveItems(dt);
    const was = k.x;
    keep(k, this.phase === 'shot' ? this.puck : null, dt);
    k.lean = dt ? clamp((k.x - was) / dt / 14, -1, 1) : 0;

    if (this.phase === 'skate') {
      if (force !== null && this.phaseT > 0.4) return this.takeShot(force);
      this.waited = atGoal(fox) ? this.waited + dt : 0;
      if (this.waited > 0.8) this.tell('shoot', 'Shoot! Swing your arm!');
      if (this.waited > WAIT_S) this.takeShot(0.35);
    } else if (this.phase === 'shot') this.follow(dt, now);
    else if (this.phase === 'back') { if (bouncePuck(this.puck, fox, dt)) { this.puck = null; this.body.shots.reset(); this.setPhase('skate'); } }
    else if (this.phase === 'goal') { this.goalAt += dt; if (this.phaseT > GOAL_S) this.nextTurn(); }
  }

  go() {
    this.setPhase('skate'); this.waited = 0; this.cut = true; this.swungAt = null;
    this.body.shots.reset();
    sfx.jumpCue();
    this.popup(this.players === 2 ? `Player ${this.who + 1}, SKATE!` : 'SKATE!', this.stage.w / 2, this.stage.h * 0.3, this.players === 2 ? PLAYER_COLORS[this.who].right : '#ffd23f', 12);
    const stick = this.sticks[this.turnNo];
    if (this.turnNo === 0) say('Skate from side to side! Go go go!'); else if (stick.say) say(stick.say);
  }

  /** Explain something out loud the first time in a round. */
  tell(id, words) { if (!this.told.has(id)) { this.told.add(id); say(words); } }

  skateOn(dt, now) {
    const { fox } = this, { skater } = this.body;
    const pace = Math.max(skater.pace, this.keys.pace > 0.3 ? this.keys.pace : 0);
    // Two players stand at the sides, so where each of them stands is learned while meeting the goalie.
    skate(fox, pace, clamp(skater.steer + this.keys.steer, -1, 1), dt);
    const quick = speedOf(fox);
    if (!fox.boost) this.topSpeed = Math.max(this.topSpeed, Math.min(quick, pace));   // the arrows on the ice don't count
    this.slowFor = pace < 0.2 && !atGoal(fox) ? this.slowFor + dt : 0;
    if (this.slowFor > 5) this.tell('skate', 'Rock from side to side to skate!');
    if (quick > 0.8 && !(now - this.zoomAt < 9000)) { this.zoomAt = now; sfx.launch(); this.popup('ZOOM!', this.stage.w / 2, this.stage.h * 0.3, '#4cc9f0', 9); }
    for (const o of this.items) if (touches(fox, o)) this.meet(o, now);
  }

  /** The fox skated into something. */
  meet(o, now) {
    const at = this.screenOf(o.x, 2.5, o.z), { h } = this.stage;
    o.hit = true;
    if (o.kind === 'boost') { this.fox.boost = 1.5; sfx.launch(); sfx.sparkle(); this.popup('WHOOSH!', at.x, h * 0.32, '#ff9f1c', 8); return; }
    this.score++;
    if (o.kind === 'star') { o.gone = true; this.starRun = now - this.starAt < 2500 ? this.starRun + 1 : 0; this.starAt = now; sfx.pop(this.starRun); this.burst(at, ['#ffd23f', '#fff'], 12); return; }
    this.app.photos.snap(now);
    if (o.kind === 'snowman') {
      o.gone = true; sfx.slap(); sfx.boing(2);
      for (let i = 0; i < 45; i++) this.bit(o.x + rand(-1, 1), rand(0.3, 4), o.z, { vx: rand(-8, 8), vy: rand(2, 12), vz: rand(-22, -4), size: rand(0.2, 0.75), life: rand(0.6, 1.3), color: pick(['#ffffff', '#e3f2ff', '#cfe6ff']) });
      this.popup('POOF! +1 ⭐', at.x, h * 0.32, '#ffffff', 8);
    } else {
      o.vx = (o.x >= this.fox.x ? 1 : -1) * 5; o.vz = -this.fox.speed - 14; o.vy = 7; o.y = 0;
      sfx.quack(2); sfx.boing(4); this.popup('WHEEE! +1 ⭐', at.x, h * 0.32, '#8fd6ff', 8);
    }
  }

  /** Penguins that have been bumped go sliding off down the ice. */
  moveItems(dt) {
    for (const o of this.items) if (o.hit && o.kind === 'penguin') {
      o.x += o.vx * dt; o.z += o.vz * dt; o.vy -= 18 * dt; o.y = Math.max(0, o.y + o.vy * dt);
      if (Math.abs(o.x) > 13) o.vx *= -1;
      if (o.z < GOAL_Z + 9) o.gone = true;
    }
    this.items = this.items.filter((o) => !o.gone);
  }

  // ---- shooting --------------------------------------------------------------------------
  takeShot(force) {
    if (this.phase !== 'skate') return;
    const { w, h } = this.stage, { fox, keeper: k } = this, level = swingLevel(force), stick = this.sticks[this.turnNo];
    this.puck = shoot({ x: fox.x + 1.6, z: fox.z }, k, force, this.tries);
    this.tries++; this.shotFrom = fox.z; this.level = level; this.swungAt = performance.now();
    if (stick.sound === 'boing') sfx.boing(4); else sfx[stick.sound]();
    if (level) sfx.smash(level);
    if (level === 2) { this.supers++; sfx.fire(); }
    if (level) this.popup(level === 2 ? '🔥 SUPER SHOT! 🔥' : 'Strong shot!', w / 2, h * 0.3, level === 2 ? '#ff9f1c' : '#ffd23f', level === 2 ? 11 : 7);
    if (this.puck.sure && !k.kind.fills) { k.down = 0.01; this.popup('🍌 Whoops!', w / 2, h * 0.42, '#ffd23f', 8); sfx.duckCue(); }   // the goalie slips over: this one is going in
    this.app.photos.snap();
    this.setPhase('shot');
  }

  follow(dt, now) {
    const p = this.puck, k = this.keeper, hot = this.level === 2;
    const r = flyPuck(p, k, dt);
    for (let i = 0; i < (hot ? 4 : 1); i++) this.bit(p.x + rand(-0.3, 0.3), p.y + 0.3 + rand(-0.2, 0.3), p.z + rand(0, p.speed * dt), { vx: rand(-1, 1), vy: rand(0, 2), vz: 0, weight: hot ? -0.2 : 0.3, size: hot ? rand(0.4, 0.9) : 0.25, life: hot ? 0.55 : 0.3, color: hot ? pick(['#ff9f1c', '#ff5d2e', '#ffd23f']) : '#bfe3ff' });
    if (r === 'goal') this.scored(now);
    else if (r === 'save') this.saved(now);
  }

  saved() {
    const { w, h } = this.stage, k = this.keeper, p = this.puck, id = k.kind.id;
    p.state = 'back'; p.fx = p.x; p.fz = p.z; p.back = 0;
    k.happy = 1.1; k.jolt = 1;
    if (id === 'pug') { sfx.boing(0); sfx.woof(); } else if (id === 'runaway') { sfx.bonk(); sfx.quack(2); } else sfx.bonk();
    this.popup(SAVES[id], w * 0.72, h * 0.62, '#ff9fc8', 9);
    if (id === 'raccoon') raccoonSays('Nope! Hee hee!');
    else say(id === 'pug' ? 'It bounced off his tummy! Shoot again!' : 'Saved! Shoot again!');
    this.setPhase('back');
  }

  scored(now) {
    const { w, h } = this.stage, k = this.keeper, p = this.puck, stars = starsFor(this.tries, this.shotFrom), long = this.shotFrom - GOAL_Z > 45;
    p.state = 'in';
    if (this.tries === 1) this.firstShots++;
    this.goals[this.turnNo] = this.tries; this.score += stars;
    k.blown = p.blast; k.down ||= 0.01; this.goalAt = 0;
    this.setPhase('goal');
    sfx.horn(); sfx.cheer(); if (p.blast) sfx.smash(2);
    this.popup(pick(CHEERS), w / 2, h * 0.27, '#ffd23f', 16, 3);
    this.popup(`+${stars} ${'⭐'.repeat(stars)}`, w / 2, h * 0.43, '#fff', 8, 3);
    const id = k.kind.id;
    say(k.kind.fills ? 'Goal! Down goes Pugzilla!' : long ? 'Goal! From miles away!' : p.blast ? 'Goal! You knocked the goalie over!' : `Goal! ${pick(['What a shot!', 'Amazing!', 'You did it!'])}`);
    if (id === 'pug') sfx.rumble(1);
    confetti(this.particles, this.stage, 140);
    this.app.photos.snap(now);
  }

  nextTurn() {
    if (this.turnNo + 1 >= this.goalies.length) return this.finish();
    this.setTurn(this.turnNo + 1);
    this.announce();
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now(); this.puck = null; this.items = []; this.goalAt = null; this.cut = true;
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('hockey.best', String(this.best)); }
    this.app.stickers.roundOver('hockey', { score: this.score, topSpeed: this.topSpeed, supers: this.supers, firstShots: this.firstShots });
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the stick to play again!';
    sfx.fanfare(); confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'hockey').then((f) => { this.photoSaved = !!f; });
  }

  // ---- little helpers -----------------------------------------------------------------
  bit(x, y, z, more) { this.bits.push({ x, y, z, age: 0, ...more }); }
  popup(text, x, y, color, size, life = 1.5) {
    const { w, h } = this.stage;
    this.popups = this.popups.filter((p) => Math.abs(p.y - y) > h * 0.09);   // new words push out old ones in the same place
    this.popups.push({ text, x: clamp(x, w * 0.25, w * 0.75), y, color, size, life });
  }
  burst({ x, y }, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), sp = rand(10, 45) * unit; this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 15 * unit, r: rand(0.5, 1.3) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }
  screenOf(x, y, z) {
    const { w, h } = this.stage;
    if (!this.world) return { x: w / 2, y: h * 0.7 };
    const p = this.world.toStage(this.stage, 0, 1, x, y, z);
    return p.ahead ? { x: clamp(p.x, 0, w), y: clamp(p.y, 0, h) } : { x: w / 2, y: h * 0.7 };
  }

  // ---- draw -------------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world) this.drawWorld(ctx, now, dt);
    else {
      ctx.fillStyle = '#cfe9ff'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Freezing the ice…', w / 2, h * 0.6, 6);
    }
    const playing = this.state === 'play';
    if (playing && this.world) {
      if (this.rolling) { this.drawSpeed(ctx, now); this.drawSkater(ctx, now); }
      if (this.phase === 'goal') { const up = clamp(this.phaseT * 3, 0, 1); drawFox(ctx, w * 0.17, h * (1.35 - 0.37 * up) - Math.abs(Math.sin(now / 170)) * unit * 5, unit * 38, { pose: 'cheer', mood: 'joy', now, colors: FOX_COLORS[this.who] }); }
    }
    drawMiniCamera(ctx, this.app);
    if (playing) this.drawHud(ctx, now);
    drawParticles(ctx, this.particles);
    const waiting = this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500);
    if (waiting) this.startBtn.draw(ctx, this.stage, now);
    // Glowing hands get in the way of the game, so only while reaching for Quit.
    if (!playing || this.app.quitBtn?.hover) this.app.hands.draw(ctx, now, { radius: 3 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'done') drawResults(ctx, this.app, { line: `You got ${this.score} stars!`, newBest: this.newBest && this.score > 0, sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    if (!playing && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  drawWorld(ctx, now, dt) {
    const { world, fox: f, keeper: k } = this;
    this.moveCamera(now, dt);
    world.setKeeper(k, now, dt);
    world.syncItems(this.state === 'play' && this.phase !== 'intro' ? this.items.filter((o) => o.z < f.z + 2) : [], now);
    // On the stick the puck wobbles from side to side.
    let p = this.puck;
    if (this.state !== 'play' || this.phase === 'intro') p = null;
    else if (!p) p = { x: f.x + 1.6 + Math.sin(now / 160) * 0.35, y: 0, z: f.z - 1.6 };
    else if (p.state === 'in') p = { x: k.net + p.aim * 0.8, y: Math.max(0, 1.4 - this.phaseT * 6), z: GOAL_Z - NET.deep * 0.55 };
    world.setPuck(p, now);
    world.setBits(this.bits);
    world.celebrate(this.goalAt, now, dt);
    world.draw(ctx, this.stage, 1, now);
  }

  moveCamera(now, dt) {
    const { world, fox: f, keeper: k } = this;
    let at, look, ease = 1 - Math.exp(-dt * 7), fov = 58;
    if (this.state !== 'play') {   // drift about over the ice
      const t = now / 7000; at = { x: Math.sin(t) * 7, y: 7, z: GOAL_Z + 34 }; look = { x: 0, y: 9, z: GOAL_Z }; ease = this.cut ? 1 : 1 - Math.exp(-dt * 2);
    } else if (this.phase === 'intro') {   // swoop in on the goalie
      const q = Math.min(1, this.phaseT / INTRO_S), e = 1 - (1 - q) ** 3;
      at = { x: 9 * (1 - e) + k.net * 0.4, y: 7.5 - 2.7 * e, z: GOAL_Z + 40 - 24 * e }; look = { x: k.net * 0.6, y: 3.4, z: GOAL_Z };
    } else if (this.phase === 'goal') {
      const a = Math.sin(now / 1500) * 0.35; at = { x: k.net * 0.7 + Math.sin(a) * 17, y: 5.5, z: GOAL_Z + Math.cos(a) * 17 }; look = { x: k.net * 0.7, y: 3.2, z: GOAL_Z }; ease = 1 - Math.exp(-dt * 3.5);
    } else {
      const near = clamp((STOP_Z + 26 - f.z) / 26, 0, 1);   // look up at the goal as it gets close
      // ...and step to the side, so he isn't in the way of the goalie.
      at = { x: f.x * 0.75 + this.body.skater.sway * 0.35 + near * 5, y: 5.4 + near * 1.6, z: f.z + 10.5 };
      look = { x: f.x * 0.45 * (1 - near) + near * 1.2, y: 1.4 + near * 1.6, z: f.z - 15 };
      fov = 58 + 16 * speedOf(f);
      if (this.phase === 'shot') { const far = clamp((f.z - STOP_Z) / 60, 0, 1); fov -= 26 * far; look.z = f.z + (GOAL_Z - f.z) * 0.8; look.x = k.net * 0.5 * far; }
    }
    this.fov = this.cut ? fov : this.fov + (fov - this.fov) * Math.min(1, dt * 4);
    world.aimCamera(at, look, this.cut ? 1 : ease, this.fov);
    this.cut = false;
  }

  /** Lines rushing past at the edges when he's really moving. */
  drawSpeed(ctx, now) {
    const quick = clamp((speedOf(this.fox) - 0.35) / 0.6, 0, 1);
    if (!quick) return;
    const { w, h, unit } = this.stage, big = Math.hypot(w, h) / 2;
    ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = unit * 0.6; ctx.globalAlpha = 0.65 * quick;
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4, r = big * (0.62 + ((now / 330 + i * 0.29) % 1) * 0.5);
      ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); ctx.lineTo(w / 2 + Math.cos(a) * (r + unit * 9), h / 2 + Math.sin(a) * (r + unit * 9)); ctx.stroke();
    }
    ctx.restore();
  }

  /** The fox from behind, leaning the way the player leans, with his stick on the ice. */
  drawSkater(ctx, now) {
    const { fox: f } = this, { skater } = this.body, { unit } = this.stage;
    const foot = this.world.toStage(this.stage, 0, 1, f.x, 0, f.z), top = this.world.toStage(this.stage, 0, 1, f.x, FOX_TALL, f.z);
    if (!foot.ahead) return;
    const tall = foot.y - top.y, s = tall / 345;
    // With the arrow keys, or just gliding, he still skates a little.
    const glide = Math.sin(now / 260) * (0.25 + 0.75 * speedOf(f)) * (atGoal(f) ? 0.2 : 1);
    const sway = Math.abs(skater.sway) > 0.25 || this.keys.pace < 0.2 ? skater.sway * 0.8 + glide * 0.2 : glide;
    const swing = this.swungAt === null ? -1 : (now - this.swungAt) / 1000 / SWING_S;
    // Back, through the puck, and up on the other side.
    const a = swing < 0 || swing > 2.6 ? -0.5 + sway * 0.12 : swing < 1 ? -1.7 + swing * 3.1 : 1.4 - Math.min(1, (swing - 1) / 1.6) * 1.9;
    const paws = [[22 - a * 12, -88], [62 - a * 18, -70]];
    const lean = sway * 0.24, squash = 1 - 0.16 * skater.crouch - 0.05 * Math.abs(sway);
    ctx.save();
    ctx.fillStyle = 'rgba(40, 60, 120, 0.25)'; ctx.beginPath(); ctx.ellipse(foot.x, foot.y, tall * 0.3, tall * 0.06, 0, 0, 7); ctx.fill();
    ctx.translate(foot.x, foot.y); ctx.rotate(lean);
    // Skates.
    ctx.lineCap = 'round';
    for (const k of [-1, 1]) { const up = Math.max(0, -k * sway) * 26, x = k * 30 * s, y = (-up + 5) * s; ctx.strokeStyle = INK; ctx.lineWidth = 11 * s; ctx.beginPath(); ctx.moveTo(x - 24 * s, y); ctx.lineTo(x + 24 * s, y); ctx.stroke(); ctx.strokeStyle = '#dfe9f5'; ctx.lineWidth = 5 * s; ctx.stroke(); }
    ctx.rotate(-lean);
    drawFoxBack(ctx, 0, -8 * s, tall, { colors: FOX_COLORS[this.who], run: -sway, paws, now: now * 0.6, lean, squash });
    ctx.rotate(lean); ctx.scale(s, s * squash);
    // A helmet, with holes for his ears.
    ctx.lineJoin = 'round'; ctx.fillStyle = PLAYER_COLORS[this.who].left; ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-92, -222); ctx.bezierCurveTo(-84, -330, 84, -330, 92, -222); ctx.quadraticCurveTo(0, -196, -92, -222); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#fffdf6'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(0, -298); ctx.lineTo(0, -216); ctx.stroke();
    drawStick(ctx, this.sticks[this.turnNo], paws[0][0] + 26, paws[0][1] + 4, 118, a, clamp(a * 1.2, -1.4, 1.4));
    ctx.restore();
  }

  drawHud(ctx, now) {
    const { w, h, unit } = this.stage, g = this.goalies[this.turnNo], n = this.goalies.length;
    label(ctx, this.stage, `⭐ ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
    // One picture per goalie: beaten ones are lit up with a tick, the rest wait their turn.
    const step = unit * 9, x0 = w / 2 - unit * 2 - ((n - 1) * step) / 2, y = unit * 7.5;
    ctx.fillStyle = 'rgba(43, 29, 79, 0.75)'; roundRect(ctx, x0 - unit * 6, unit * 2, (n - 1) * step + unit * 12, unit * 11, unit * 4); ctx.fill();
    this.goalies.forEach((o, i) => {
      const x = x0 + i * step, on = i === this.turnNo;
      ctx.save(); ctx.globalAlpha = on || this.goals[i] ? 1 : 0.6;
      if (on) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y, unit * (4.3 + Math.sin(now / 200) * 0.2), 0, 7); ctx.fill(); }
      drawEmoji(ctx, o.emoji, x, y, unit * 3); ctx.restore();
      if (this.goals[i]) drawEmoji(ctx, '✅', x + unit * 2.6, y + unit * 2.6, unit * 1.7);
    });
    if (this.phase === 'intro') {
      const pop = clamp(this.phaseT / 0.3, 0, 1) * clamp((INTRO_S - this.phaseT) * 4, 0, 1);
      const y = h * (g.fills ? 0.76 : 0.27);   // clear of the pug's face
      label(ctx, this.stage, g.name, w / 2, y, 13 * pop, '#ffd23f');
      if (this.players === 2) label(ctx, this.stage, `Player ${this.who + 1}`, w / 2, y + unit * 13, 8 * pop, PLAYER_COLORS[this.who].right);
      return;
    }
    if (this.phase !== 'skate' || this.popups.length) return;
    if (atGoal(this.fox)) {
      label(ctx, this.stage, 'SHOOT!', w * 0.75, h * 0.62, 13 * (1 + Math.sin(now / 90) * 0.07), '#ff9f1c');
      label(ctx, this.stage, 'Big arm swing!', w * 0.75, h * 0.62 + unit * 11, 6, '#fff');
    } else if (this.slowFor > 1.5) {
      const way = Math.sin(now / 260);
      label(ctx, this.stage, 'Side to side!', w / 2 + way * unit * 3, h * 0.3, 9, '#ffd23f');
      drawEmoji(ctx, way < 0 ? '⬅️' : '➡️', w / 2 + Math.sign(way) * unit * 36, h * 0.3, unit * (4 + Math.abs(way) * 2));
    }
    if (this.app.settings.debug) label(ctx, this.stage, `pace ${this.body.skater.pace.toFixed(2)} · steer ${this.body.skater.steer.toFixed(2)}${this.lastSwing ? ` · shot ${this.lastSwing.toFixed(1)}` : ''}`, w - unit * 4, h * 0.5, 4, '#fff', 'right');
  }
}

/** Draw a stick hanging from (x, y); `a` turns it (0 points down). */
function drawStick(ctx, stick, x, y, length, a, bend) {
  if (stick.club) return drawClub(ctx, stick.club, x, y, length, a, bend);
  ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
  ctx.translate(x, y); ctx.rotate(a); ctx.scale(length, length);
  const line = (d, color, width) => { const p = new Path2D(d); ctx.strokeStyle = INK; ctx.lineWidth = width + 0.07; ctx.stroke(p); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(p); };
  if (stick.id === 'broom') {
    line('M0,-0.35 L0,0.72', '#c58b4e', 0.07);
    const p = new Path2D('M-0.09,0.68 L0.09,0.68 L0.24,1.05 L-0.24,1.05 Z'); ctx.fillStyle = '#ffd23f'; ctx.fill(p); ctx.strokeStyle = INK; ctx.lineWidth = 0.04; ctx.stroke(p);
    ctx.lineWidth = 0.02; ctx.stroke(new Path2D('M-0.04,0.78 L-0.12,1 M0,0.78 L0,1 M0.04,0.78 L0.12,1')); line('M-0.08,0.72 H0.08', '#ff5fa2', 0.05);
  } else {
    line('M0,-0.35 L0,0.92 L0.34,1', '#ffb347', 0.09);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.09; ctx.stroke(new Path2D('M0.13,0.95 L0.34,1')); line('M0,-0.35 L0,-0.2', '#fffdf6', 0.09);
  }
  ctx.restore();
}
