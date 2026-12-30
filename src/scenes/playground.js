// Playground: an obstacle course through a playground, running into the screen behind
// the fox. The player does what the fox does:
//   - running: lean or step to the side for stars, jump over the foam logs, and running
//     on the spot goes faster
//   - the caterpillar tunnel: duck down
//   - the ladder: reach up with one arm, then the other
//   - the slide: jump on, lean from side to side, arms up for "wheee"
//   - the ball pit: SPLASH
//   - monkey bars: one arm, then the other, up high
//   - trampolines: jump, for a somersault
//   - the balance beam: arms out to the sides
// Then round again, for as long as the round lasts. There's no way to lose: if a move
// doesn't come, the fox manages slowly by himself. Twice a round the raccoon whizzes down
// the slide in front on a tea tray, and wants catching.
//
// The course and how he gets round it are in playcourse.js, reading the player in
// playmoves.js, and the 3D drawing in playworld.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { Player } from '../playmoves.js';
import { createPlayWorld } from '../playworld.js';
import { newRunner, step, foxAt, segAt, segOf, newSled, sledStep, NO_MOVES, LAP_Z, PAD, ease } from '../playcourse.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('playground', { emoji: '🛝', name: 'Playground', stickers: [
  { id: 'playground-play', emoji: '🛝', rounds: 1, hint: 'Play a round' },
  { id: 'playground-25', emoji: '🐛', score: 25, hint: '25 stars in one round' },
  { id: 'playground-60', emoji: '🐒', score: 60, hint: '60 stars in one round' },
  { id: 'playground-rounds', emoji: '🤸', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'playground-total', emoji: '🏰', total: 400, hint: '400 stars in all' },
  { id: 'playground-100', emoji: '👑', score: 100, gold: true, hint: '100 stars in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 120;   // time for a couple of laps
const LAP_STARS = 5, SLED_STARS = 3, SLEDS = 2;
// What to do on each part: big words on the screen, and a sentence the first time.
const CUES = {
  tunnel: { text: '⬇️ DUCK! ⬇️', color: '#8ac926', say: 'A caterpillar! Duck down and crawl through his tummy!' },
  ladder: { text: 'CLIMB!', color: '#ffd23f', say: 'Climb the ladder! Reach up with one hand, then the other!' },
  deck: { text: '⬆️ JUMP! ⬆️', color: '#ff9fc8', say: 'Jump on the slide!' },
  slide: { text: 'ARMS UP!', color: '#ffd23f', say: 'Wheee! Put your arms up!' },
  bars: { text: 'SWING!', color: '#4cc9f0', say: "Monkey bars! One hand, then the other! Don't fall in the custard!" },
  tramps: { text: '⬆️ JUMP! ⬆️', color: '#ff9fc8', say: 'Trampolines! Jump, jump, jump!' },
  beam: { text: 'ARMS OUT!', color: '#8df0ff', say: 'Arms out like an airplane! Mind the crocodiles!' },
};
const HELP = { ladder: 'One hand, then the other!', bars: 'One hand, then the other!' };
const CHEERS = { over: ['Great jump!', 'Boing!', 'Up and over!'], boing: ['Somersault!', 'So high!', 'Woohoo!', 'Super jump!'] };

const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

export class PlaygroundGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('playground.best') || 0);
    this.keys = { lean: 0, duck: 0, jump: false, move: 0, hand: 0 };
    this.world = null; this.worldError = null;
    this.startBtn = new HoldButton({ emoji: '🛝', x: 0.5, y: 0.29, r: 10, color: '#ffd23f', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  /** How many foxes, and so how many side-by-side views. */
  get count() { return this.app.settings.players; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createPlayWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.particles = []; this.popups = []; this.bits = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.lastTick = null; this.sleds = 0;
    this.photo = null; this.photoSaved = false; this.told = new Set();
    this.kids = Array.from({ length: this.count }, (_, i) => this.newKid(i));
    this.world?.cut();
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the slide to start!';
  }

  newKid(i) {
    const moves = this.kids?.[i]?.moves || new Player();
    moves.reset();
    return { i, moves, f: newRunner(3), here: false, now: NO_MOVES, paws: null, stride: 0, hand: 0, swing: 0, sled: null, streak: 0, cue: null, up: 0, waiting: 0, look: {} };
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    // For grown-ups trying it out: the arrows lean, jump and duck, and T does whatever move is needed right now.
    if (k === 'arrowleft') this.keys.lean = -1.2;
    if (k === 'arrowright') this.keys.lean = 1.2;
    if (k === 'arrowup') this.keys.jump = true;
    if (k === 'arrowdown') this.keys.duck = 1.2;
    if (k === 't') { this.keys.move = 1.2; this.keys.hand++; this.keys.reach = true; }
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start();
    say('Ready, steady, go! Get the stars!');
    this.popups.push({ text: 'Lean to get the stars!', x: this.stage.w / 2, y: this.stage.h * 0.3, size: 7, life: 2.4, color: '#fff' });
  }

  // ---- reading the player --------------------------------------------------------------
  read(kid, dt) {
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9, { keys } = this;
    const pose = this.app.poses.find((p) => p.id === kid.i) || (this.count === 1 ? this.app.pose : null);
    kid.here = !!pose;
    if (pose) kid.moves.feed(pose, pose.time, aspect, this.state !== 'play'); else kid.moves.idle(dt);
    let m = pose ? kid.moves.take() : { ...NO_MOVES };
    if (!kid.i) {
      const on = keys.move > 0, kind = segAt(kid.f.s).kind;
      m = { ...m, lean: Math.abs(keys.lean) > 0.1 ? Math.max(-1, Math.min(1, keys.lean)) : m.lean, jump: m.jump || keys.jump || (keys.reach && (kind === 'run' || kind === 'deck' || kind === 'tramps')),
        duck: m.duck || keys.duck > 0 || (on && kind === 'tunnel'), wide: m.wide || (on && kind === 'beam'), up: m.up || (on && kind === 'slide'),
        grabs: keys.reach ? [keys.hand % 2 ? 'left' : 'right'] : m.grabs };
      keys.jump = false; keys.reach = false; keys.duck -= dt; keys.move -= dt; keys.lean *= Math.exp(-dt * 1.6);
    }
    return m;
  }

  // ---- what happens on the course ----------------------------------------------------------
  /** Big words in this player's view, taking the place of any still there. */
  popup(kid, text, color = '#ffd23f', size = 7) { this.popups = this.popups.filter((p) => p.kid && p.kid !== kid); this.popups.push({ kid, text, x: this.midOf(kid), y: this.stage.h * (this.count > 1 ? 0.33 : 0.24), size: size * (this.count > 1 ? 0.72 : 1), life: 1.4, color }); }
  midOf(kid) { return this.stage.w * ((kid.i + 0.5) / this.count); }
  /** Explain something out loud the first time it happens in a round. */
  tell(id, words) { if (!this.told.has(id)) { this.told.add(id); say(words); } }

  screenOf(kid, o) {
    const vw = this.stage.w / this.count, p = this.world?.toStage(this.stage, kid.i, this.count, o.x, o.y, o.z);
    return p?.ahead ? { x: Math.max(vw * kid.i, Math.min(vw * (kid.i + 1), p.x)), y: p.y } : { x: this.midOf(kid), y: this.stage.h * 0.6 };
  }
  burst(at, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, 7), sp = rand(15, 50) * unit; this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }
  /** Things flying about in the 3D world. */
  throwBits(at, n, { colors = PARTY_COLORS, size = 0.5, out = 7, up = 13, spread = 1.5, ahead = 0 } = {}) {
    for (let i = 0; i < n; i++) { const a = rand(0, 7), v = rand(0.3, 1) * out; this.bits.push({ x: at.x + rand(-spread, spread), y: at.y + rand(0, 1), z: at.z + rand(-spread, spread), vx: Math.cos(a) * v, vz: Math.sin(a) * v - ahead, vy: rand(0.4, 1) * up, age: 0, life: rand(1.1, 1.9), size: size * rand(0.8, 1.1), color: pick(colors) }); }
  }

  happened(kid, e, now) {
    const { f } = kid;
    if (e.type === 'enter') {
      const kind = e.seg.kind, cue = CUES[kind];
      kid.cue = cue ? { ...cue, kind, t: 0 } : null;
      if (cue && kind !== 'slide') { this.tell(kind, cue.say); (kind === 'tunnel' ? sfx.duckCue : sfx.jumpCue).call(sfx); }
      if (kind === 'slide' && this.sleds < SLEDS && !this.kids.some((o) => o.sled)) {
        this.sleds++; kid.sled = newSled(f); kid.cue = { text: 'CATCH HER!', color: '#ff9fc8', kind, t: 0 };
        raccoonSays('Hee hee! You can\'t catch me!');
      }
    }
    if (e.type === 'star') { this.score++; kid.streak++; sfx.pop(kid.streak); this.burst(this.screenOf(kid, foxAt(f)), ['#ffd23f', '#fff6c8'], 8); }
    if (e.type === 'jump') sfx.boing(2);
    if (e.type === 'over') { sfx.save(); this.app.photos.snap(now); this.popup(kid, pick(CHEERS.over)); }
    if (e.type === 'bonk') { sfx.bonk(); this.popup(kid, e.where === 'tunnel' ? 'Bonk! Duck down!' : pick(['Oops!', 'Bonk!']), '#fff', 6); }
    if (e.type === 'grab') { kid.hand = e.hand === 'left' ? -1 : 1; kid.swing = kid.hand; (segAt(f.s).kind === 'bars' ? sfx.swish : sfx.tock).call(sfx, 0.6); if (Math.random() < 0.3) this.app.photos.snap(now); }
    if (e.type === 'help') this.popup(kid, HELP[segAt(f.s).kind], '#fff', 6);
    if (e.type === 'whee') { sfx.launch(); sfx.boing(4); if (!kid.sled) this.tell('slide', CUES.slide.say); }
    if (e.type === 'splash') {
      sfx.splash(); sfx.pins(8); this.app.photos.snap(now); this.throwBits({ ...foxAt(f), y: 1.2, z: foxAt(f).z - 2 }, 45, { size: 0.42, ahead: 6 });
      this.popup(kid, 'SPLASH!', '#ff9fc8', 10); this.score += 2;
    }
    if (e.type === 'boing') {
      sfx.boing(e.big ? 5 : 1);
      if (e.big) { sfx.launch(); this.score++; this.app.photos.snap(now); this.popup(kid, pick(CHEERS.boing)); this.throwBits({ ...foxAt(f) }, 14, { size: 0.22, up: 9, spread: 0.6 }); }
    }
    if (e.type === 'lap') {
      this.score += LAP_STARS; sfx.fanfare(); confetti(this.particles, this.stage, 70);
      this.popup(kid, `Lap ${f.lap}! +${LAP_STARS} ⭐`, '#ffd23f', 9); say(pick(['You did it! Round again!', 'Hooray! One more time!']));
      // Everything in the air comes too, if there's nobody else to see it left behind.
      if (this.count === 1) for (const b of this.bits) b.z += LAP_Z;
    }
  }

  chase(kid, dt, now) {
    const r = kid.sled;
    if (!r) return;
    if (r.over) { r.over += dt; r.up = Math.sin(Math.min(1, r.over / 1.1) * Math.PI) * 5; r.s = Math.max(r.s, kid.f.s) + 8 * dt; if (r.over > 1.1) kid.sled = null; return; }
    const end = sledStep(r, kid.f, dt);
    if (end === 'caught') {
      r.over = 0.01; this.score += SLED_STARS; sfx.fart(); sfx.cheer(); this.app.photos.snap(now); raccoonSays(pick(GIGGLES));
      this.popup(kid, `Caught her! +${SLED_STARS} ⭐`, '#ff9fc8', 8); this.throwBits(foxAt(kid.f), 20, { size: 0.25, up: 10, spread: 0.6 });
    } else if (end === 'away') { r.over = 0.01; raccoonSays('Hee hee! Too slow!'); }
  }

  // ---- how the fox looks --------------------------------------------------------------------
  /** Paws and all, from what he's doing. Paws are [x, y] from between his feet, him being 345 tall. */
  pose(kid, dt, now) {
    const { f, now: m } = kid, seg = segAt(f.s), t = now / 1000, k = 1 - Math.exp(-dt * 16);
    kid.stride += dt * (f.speed * 1.25);
    kid.swing *= Math.exp(-dt * 1.8);
    const wob = f.wobble * Math.sin(now / 45), run = f.speed > 0.6 && f.hop < 0.1 ? Math.sin(kid.stride) : 0;
    let paws = [[-78, -66 - run * 30], [78, -66 + run * 30]], look = { run, lean: f.lane * 0.1 + wob * 0.16 }, up = f.hop < 0.1 ? Math.abs(Math.sin(kid.stride)) * 0.16 * Math.min(1, f.speed / 6) : 0;
    if (f.hop > 0.1) paws = [[-120, -215], [120, -215]];
    if (seg.kind === 'tunnel') { look = { run, squash: 0.62, lean: wob * 0.2 }; paws = [[-70, -20 - Math.max(0, run) * 40], [70, -20 - Math.max(0, -run) * 40]]; up = 0; }
    if (seg.kind === 'ladder') { const h = kid.hand || 1; paws = [[-100, h < 0 ? -335 : -205], [100, h > 0 ? -335 : -205]]; look = { run: Math.sin(f.s * Math.PI / 1.4) * 0.9, lean: kid.swing * 0.08 }; up = 0; }
    if (seg.kind === 'bars') {
      const h = kid.hand || 1, gap = Math.max(0, Math.min(1, (f.goal ?? f.s) - f.s));
      paws = [[-112, h < 0 ? -325 : -325 + gap * 110], [112, h > 0 ? -325 : -325 + gap * 110]];
      look = { run: Math.sin(t * 5) * 0.4, lean: Math.sin(t * 2.4) * 0.05 + kid.swing * 0.22 }; up = 0;
    }
    if (seg.kind === 'slide') { const w = Math.sin(t * 13) * 14; paws = m.up ? [[-95 + w, -320], [95 + w, -320]] : [[-105, -90], [105, -90]]; look = { squash: 0.8, lean: f.lane * 0.5 }; up = 0; }
    if (seg.kind === 'pit') { paws = [[-125, -230 + Math.sin(t * 12) * 30], [125, -230 - Math.sin(t * 12) * 30]]; look = { lean: Math.sin(t * 6) * 0.12 }; up = -0.1; }
    if (seg.kind === 'tramps' && f.pad) {
      const p = f.pad, c = p.t / p.long;
      if (p.air) { look = { turn: p.big ? ease((c - 0.12) / 0.7) * Math.PI * 2 * (p.k % 2 ? -1 : 1) : 0 }; paws = [[-130, -235], [130, -235]]; up = 0; }
      else { const dip = Math.sin(Math.min(1, p.t / 0.35) * Math.PI) * 0.6 + Math.abs(Math.sin(p.t * 7)) * 0.12; look = { squash: 1 - dip * 0.35 }; up = -dip * 0.4; }
    }
    if (seg.kind === 'beam') { const fl = m.wide ? Math.sin(t * 3) * 10 : Math.sin(t * 15) * 70; paws = m.wide ? [[-165, -118 + fl], [165, -118 - fl]] : [[-125, -120 + fl], [125, -120 - fl]]; look = { run, lean: m.wide ? Math.sin(t * 3) * 0.05 : Math.sin(t * 8) * 0.24 }; }
    if (this.state === 'done') { paws = [[-110, -300], [110, -300]]; up = Math.abs(Math.sin(t * 6)) * 0.7; look = {}; }
    kid.paws = kid.paws ? kid.paws.map((p, i) => mix(p, paws[i], k)) : paws;
    kid.up += (up - kid.up) * (1 - Math.exp(-dt * 20));
    kid.look = { ...look, paws: kid.paws };
  }

  // ---- update -------------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.kids.length !== this.count) this.reset('ready');   // switched between 1 and 2 players
    this.app.prompt.set(coach(pose), now);
    const playing = this.state === 'play';
    if (!playing) {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
      for (const kid of this.kids) { this.read(kid, dt); kid.now = NO_MOVES; }
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
      if (this.world) for (const kid of this.kids) {
        kid.now = this.read(kid, dt);
        for (const e of step(kid.f, kid.now, dt)) this.happened(kid, e, now);
        this.chase(kid, dt, now);
        this.warn(kid, dt);
      } else this.roundEnd += dt * 1000;   // the clock doesn't run while the world is still loading
    }
    for (const kid of this.kids) this.pose(kid, dt, now);
    for (const b of this.bits) { b.age += dt; b.vy -= 26 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < b.size && b.vy < 0) { b.y = b.size; b.vy *= -0.45; b.vx *= 0.7; b.vz *= 0.7; } }
    this.bits = this.bits.filter((b) => b.age < b.life);
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  /** Say what's coming a little before it's needed. */
  warn(kid, dt) {
    const { f, cue } = kid, seg = segAt(f.s), d = f.s - seg.s0;
    if (cue) cue.t += dt;
    if (seg.kind === 'run') {
      const log = seg.hurdles.find((h) => h > d && h - d < 13), ahead = seg.s0 + seg.len - f.s < 11 && segAt(f.s + 11).kind === 'tunnel';
      if (log && cue?.log !== log) { kid.cue = { text: '⬆️ JUMP! ⬆️', color: '#8ac926', kind: 'log', log, t: 0 }; sfx.jumpCue(); this.tell('log', 'Jump over the log!'); }
      else if (!log && cue?.kind === 'log') kid.cue = null;
      if (ahead && cue?.kind !== 'tunnel') { kid.cue = { ...CUES.tunnel, kind: 'tunnel', t: 0 }; sfx.duckCue(); this.tell('tunnel', CUES.tunnel.say); }
    }
  }
  /** Is the player already doing what the words say? Then there's no need to go on about it. */
  coping(kid) {
    const { cue, f, now: m } = kid;
    if (cue.kind === 'tunnel') return m.duck && segAt(f.s).kind === 'tunnel';
    if (cue.kind === 'beam') return m.wide;
    if (cue.kind === 'slide') return cue.t > 2.2;
    if (cue.kind === 'ladder' || cue.kind === 'bars') return cue.t > 1.2 && f.idle < 1.5;
    if (cue.kind === 'tramps') return !!f.pad?.big || cue.t < 0.2;
    if (cue.kind === 'log') return f.hop > 0.2;
    return !!f.off;
  }

  /** Draw at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    for (const kid of this.kids) { kid.sled = null; kid.cue = null; }
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('playground.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the slide to go again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.stickers.roundOver('playground', { score: this.score });
    this.app.photos.save(this.photo, 'playground').then((f) => { this.photoSaved = !!f; });
  }

  // ---- draw ------------------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage, n = this.count;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world && this.kids.length === n) {
      this.world.setPlay(this.kids, now, dt); this.world.setBits(this.bits);
      this.world.draw(ctx, this.stage, n, now);
    } else {
      ctx.fillStyle = '#8fdcff'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Building the playground…', w / 2, h * 0.6, 6);
    }
    if (n > 1) { ctx.fillStyle = '#fffdf6'; ctx.fillRect(w / 2 - unit * 0.5, 0, unit, h); }
    if (this.state === 'play') for (const kid of this.kids) this.drawCue(ctx, kid, now);

    drawMiniCamera(ctx, this.app);
    drawParticles(ctx, this.particles);
    const waiting = this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500);
    if (waiting) this.startBtn.draw(ctx, this.stage, now);
    // Glowing hands get in the way of the game, so only while reaching for a button.
    if (waiting || this.app.quitBtn?.hover) this.app.hands.draw(ctx, now, { radius: 3 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'play') {
      const x = scoreX(this.stage);
      drawEmoji(ctx, '⭐', x + unit * 4, unit * SCORE_Y, unit * 4);
      label(ctx, this.stage, String(this.score), x + unit * 9.5, unit * (SCORE_Y + 0.5), 8, '#fff', 'left');
      drawTimer(ctx, this.stage, this.timeLeft, ROUND_SECONDS);
      if (this.app.settings.debug) this.kids.forEach(({ now: m, moves }, i) => label(ctx, this.stage, `lean ${m.lean.toFixed(2)} · run ${m.pace.toFixed(2)}${m.duck ? ' · DUCK' : ''}${m.wide ? ' · WIDE' : ''}${m.up ? ' · UP' : ''} · last hand ${moves.lastHand ?? '-'}`, w - unit * 3, h * 0.42 + i * unit * 5, 3, '#fff', 'right'));
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} stars!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  /** What to do: big words, and for climbing a hand on the side that should reach next. */
  drawCue(ctx, kid, now) {
    const { cue, f } = kid, { h, unit } = this.stage, n = this.count, cx = this.midOf(kid), kind = segAt(f.s).kind, small = n > 1 ? 0.68 : 1;
    if (kind === 'ladder' || kind === 'bars') {
      const next = f.last === 'left' ? 1 : f.last === 'right' ? -1 : 1, bob = Math.sin(now / 110) * unit * 1.6;
      ctx.save(); ctx.translate(cx + next * unit * 25 * small, h * 0.42 + bob); ctx.scale(next < 0 ? -1 : 1, 1); drawEmoji(ctx, '✋', 0, 0, unit * 6.5 * small); ctx.restore();
    }
    if (cue && !this.coping(kid) && !this.popups.some((p) => p.kid === kid && p.life > 0.5)) label(ctx, this.stage, cue.text, cx, h * (n > 1 ? 0.31 : 0.21), 10.5 * small * (1 + Math.sin(now / 80) * 0.05), cue.color);
  }
}
