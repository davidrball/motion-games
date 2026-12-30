// Jungle: the fox swings from vine to vine, side-on, and the player's body does it:
//   - rocking from side to side builds the swing up
//   - throwing BOTH arms up lets go, and he flies to the next vine
//   - a really big swing flies right over a vine to the one after
// Dots show where he'd land, and turn gold when the swing is big enough. Letting go too
// soon only drops him on a hippo, an elephant or a toad, which bounces him up to the
// next vine, so there's no way to lose. Bananas are all along the way.
//
// Some vines aren't vines (a ticklish snake, a monkey's tail). Twice a round the raccoon
// hogs the next vine: beat your chest like a gorilla and a real one turns up to help.
//
// The rules of swinging and reading the body are in vines.js, the drawings in jungleart.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { raccoonSays, GIGGLES, Tumble } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { drawFox, drawRaccoon, FOX_COLORS } from '../cast.js';
import { Climber, newSwinger, swingStep, nicePath, flightAt, vineEnd, vineX, vineKind, bouncyKind, bananasFor, ENOUGH, SUPER, TALL, LONG, BOUNCY, GAP } from '../vines.js';
import { Scenery, lightAt, drawVine, drawBouncy, drawGorilla } from '../jungleart.js';
import { rand, pick, label, drawEmoji, drawTimer, confetti, updateParticles, drawParticles, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('jungle', { emoji: '🌴', name: 'Jungle', stickers: [
  { id: 'jungle-play', emoji: '🌴', rounds: 1, hint: 'Play a round' },
  { id: 'jungle-30', emoji: '🍌', score: 30, hint: '30 bananas in one round' },
  { id: 'jungle-70', emoji: '🐒', score: 70, hint: '70 bananas in one round' },
  { id: 'jungle-rounds', emoji: '🐍', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'jungle-total', emoji: '🦛', total: 400, hint: '400 bananas in all' },
  { id: 'jungle-120', emoji: '🦍', score: 120, gold: true, hint: '120 bananas in one round' },
] });

const ROUND_SECONDS = Number(new URLSearchParams(location.search).get('round')) || 90;
const PRANKS = [0.3, 0.68];          // when the raccoon hogs a vine, as fractions of the round
const PRANK_S = 11, BEATS = 1.3;     // she gets bored after this long; seconds of chest-beating to scare her off
const PRANK_BANANAS = 6, SUPER_BANANAS = 7;
const REACH = 1.9;                   // how close a banana has to be
const BODY = TALL * 0.45;            // from his paws to his middle
const VIEW = [13, 15.5];             // how much jungle fits up the screen, for one and two players
const FLOOR = -1.2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export class JungleGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('jungle.best') || 0);
    this.keys = { pace: 0, sway: 0, thump: 0, go: false };   // for grown-ups trying it out
    this.scenery = new Scenery();
    this.startBtn = new HoldButton({ emoji: '🌴', x: 0.5, y: 0.29, r: 10, color: '#8ac926', fresh: true, onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }
  /** How many foxes, and so how many side-by-side views. */
  get views() { return this.app.settings.players; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.reset('ready');
  }

  reset(state) {
    this.state = state;
    this.particles = []; this.popups = [];
    this.score = 0; this.timeLeft = ROUND_SECONDS; this.lastTick = null;
    this.photo = null; this.photoSaved = false; this.told = new Set();
    this.foxes = Array.from({ length: this.views }, (_, i) => this.newFox(i));
    this.startBtn.reset(); this.startBtn.y = 0.29; this.startBtn.text = 'Touch the tree to swing!';
  }

  newFox(i) {
    const body = this.foxes?.[i]?.body || new Climber();
    body.reset();
    const f = { i, body, ...newSwinger(), here: false, bananas: [], laid: -1, left: new Map(), hits: new Map(), laughs: new Map(), coon: null, pranks: 0, tumble: null, gorilla: 0, beat: 0, cam: null, streak: 0, wasTh: 0, spin: 0 };
    this.lay(f);
    return f;
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    // For grown-ups trying it out: left and right rock, T throws the arms up, and the up arrow is a gorilla.
    if (k === 'arrowleft' || k === 'arrowright') { this.keys.sway = k === 'arrowleft' ? -1 : 1; this.keys.pace = Math.min(1, this.keys.pace + 0.35); }
    if (k === 'arrowup') this.keys.thump = 0.6;
    if (k === 't') this.keys.go = true;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    this.roundEnd = performance.now() + ROUND_SECONDS * 1000;
    sfx.start(); sfx.monkey();
    say('Rock from side to side to swing! Then throw both arms up!');
    for (const f of this.foxes) this.popup(f, 'Rock side to side!', '#fff', 2.6);
  }

  // ---- bananas --------------------------------------------------------------------------
  /** Keep bananas laid out a few vines ahead. */
  lay(f) {
    while (f.laid < f.vine + 3) { f.laid++; for (const p of bananasFor(f.laid)) f.bananas.push({ ...p, seed: rand(0, 9) }); }
    f.bananas = f.bananas.filter((b) => !b.taken && b.x > f.x - 12);
  }
  /** `n` more along a flight that has just begun. */
  along(f, n, gold) {
    for (let j = 0; j < n; j++) { const p = flightAt(f.flight, f.flight.T * (0.18 + (0.7 * j) / Math.max(1, n - 1))); f.bananas.push({ x: p.x, y: p.y - BODY, gold, seed: j }); }
  }
  middle(f) { const th = f.mode === 'vine' ? f.th : 0; return { x: f.x + Math.sin(th) * BODY, y: f.y - Math.cos(th) * BODY }; }

  collect(f, now) {
    const m = this.middle(f);
    for (const b of f.bananas) {
      if (b.taken || Math.hypot(b.x - m.x, b.y - m.y) > REACH) continue;
      b.taken = true; this.score++;
      const at = this.toScreen(f, b.x, b.y);
      this.burst(at.x, at.y, b.gold ? PARTY_COLORS : ['#ffe14d', '#fff6c8'], b.gold ? 14 : 8);
      this.app.photos.snap(now);
      sfx.pop(f.streak++);
    }
  }

  // ---- the raccoon, and the gorilla ----------------------------------------------------------
  prank(f, dt, now) {
    if (!f.coon && f.mode === 'vine' && f.here && f.pranks < PRANKS.length && this.timeLeft > 14 && 1 - this.timeLeft / ROUND_SECONDS > PRANKS[f.pranks]) {
      f.pranks++; f.coon = { vine: f.vine + 1, t: 0, scare: 0 };
      f.body.chest.reset();
      sfx.jumpCue(); this.popup(f, 'Hey! That vine is mine!', '#ff9fc8', 2.2);
      raccoonSays('Hee hee! This vine is mine!');
      say('Beat your chest like a gorilla!', { interrupt: false });
    }
    const c = f.coon, beating = f.body.chest.beating || (!f.i && this.keys.thump > 0);
    f.gorilla += ((c ? 1 : 0) - f.gorilla) * Math.min(1, dt * (c ? 3.5 : 2));
    f.beat += ((c && beating ? 1 : 0) - f.beat) * Math.min(1, dt * 9);
    if (!c) return;
    c.t += dt;
    if (beating) { c.scare += dt; if (now - (c.thumped || 0) > 190) { c.thumped = now; sfx.thump(); } }
    if (c.scare > BEATS) { sfx.roar(); this.chase(f, now, 'OOGA OOGA!'); }
    else if (f.vine >= c.vine) this.chase(f, now, 'Bonk! Got her!');
    else if (c.t > PRANK_S) { raccoonSays('Fine! You have it!'); this.offSheGoes(f); }
  }
  chase(f, now, words) {
    const m = vineEnd(f.coon.vine, 0), at = this.toScreen(f, m.x, m.y - BODY);
    this.score += PRANK_BANANAS; this.app.photos.snap(now);
    this.burst(at.x, at.y, PARTY_COLORS, 34);
    this.popup(f, words, '#ffd23f'); sfx.cheer(); raccoonSays(pick(GIGGLES));
    this.offSheGoes(f);
  }
  offSheGoes(f) {
    const m = vineEnd(f.coon.vine, 0), at = this.toScreen(f, m.x, m.y - BODY);
    f.tumble = new Tumble(this.stage, at.x, at.y, { dir: 1, tall: (TALL * this.scale) / this.stage.unit });
    f.coon = null;
  }

  // ---- update -----------------------------------------------------------------------------------
  swing(f, dt, now) {
    const v = this.app.tracker?.video, aspect = v?.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    const pose = this.app.poses.find((p) => p.id === f.i) || (this.views === 1 ? this.app.pose : null), { body } = f, playing = this.state === 'play';
    f.here = !!pose || (!f.i && this.keys.pace > 0.05);
    if (pose) body.feed(pose, pose.time, aspect, !playing); else body.idle(dt);
    const keys = f.i ? { pace: 0, sway: 0, go: false } : this.keys, threw = body.takeThrow() || keys.go;
    if (!f.i) this.keys.go = false;
    const lazy = !playing || !f.here;   // nobody there, or not started: a gentle swing by himself
    const what = swingStep(f, { pace: lazy ? 0.25 : clamp(body.rock.pace + keys.pace, 0, 1), sway: lazy ? 0 : clamp(body.rock.sway + keys.sway, -1, 1), letGo: playing && threw }, dt);
    if (!playing) return;

    if (f.mode === 'vine' && f.wasTh * f.th < 0 && f.power > 0.2) sfx.swish(f.power);
    f.wasTh = f.th;
    if (what === 'go') {
      const { kind } = f.flight;
      f.left.set(f.vine, { at: now, wide: f.wide, phase: f.phase }); f.streak = 0;
      if (kind === 'super') { this.along(f, SUPER_BANANAS, true); this.popup(f, 'SUPER SWING!', '#ffd23f', 1.6, 0.72); sfx.smash(2); sfx.monkey(); say('Super swing!', { rate: 1 }); }
      else if (kind === 'hop') { sfx.jumpCue(); this.popup(f, pick(['Wheee!', 'Whoosh!', 'Yahoo!']), '#fff'); }
      else { sfx.duckCue(); this.popup(f, 'Uh oh!', '#fff'); }
    } else if (what === 'bounce') {
      f.hits.set(f.vine, now); this.along(f, 2);
      const animal = bouncyKind(f.vine), at = this.toScreen(f, f.x, BOUNCY.y);
      sfx.boing(1); sfx.boing(4); this.app.photos.snap(now);
      if (animal === 'hippo') { sfx.fart(); this.popup(f, 'BOING! Pardon me!', '#d9c4ff', 1.6, 0.62); }
      else if (animal === 'elephant') { sfx.splash(); this.burst(at.x, at.y, ['#dff8ff', '#9fe3ff'], 40); this.popup(f, 'SPLOOSH!', '#9fe3ff', 1.6, 0.62); }
      else { sfx.burp(); this.popup(f, 'RIBBIT! Boing!', '#c6ff9a', 1.6, 0.62); }
      this.tell('bounce', 'Boing! Rock more to swing further!');
    } else if (what === 'grab') {
      const kind = vineKind(f.vine), at = this.toScreen(f, f.x, f.y);
      sfx.slap(); this.burst(at.x, at.y, ['#5cc067', '#8fdc62'], 14);
      f.laughs.set(f.vine, now);
      if (kind === 'snake') { sfx.hiss(); this.popup(f, "Hey! I'm a snake!", '#ffd23f'); say("Hey! That tickles! I'm a snake!", { pitch: 1.8, rate: 1.1 }); }
      if (kind === 'tail') { sfx.monkey(); this.popup(f, "That's my tail!", '#ffd9b0'); say("Ooh ooh! That's my tail!", { pitch: 1.7, rate: 1.1 }); }
      this.lay(f);
    }
    if (f.mode === 'vine' && f.power >= ENOUGH && f.on > 0.6 && !f.coon) this.tell('ready', 'Now throw both arms up!');
    this.collect(f, now);
    this.prank(f, dt, now);
  }

  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.foxes.length !== this.views) this.reset('ready');   // switched between 1 and 2 players
    this.keys.pace *= Math.exp(-dt * 0.5); this.keys.sway *= Math.exp(-dt * 1.5); this.keys.thump = Math.max(0, this.keys.thump - dt);
    for (const f of this.foxes) { this.swing(f, dt, now); this.follow(f, dt); if (f.tumble && !f.tumble.update(dt)) f.tumble = null; }
    const stuck = this.state === 'play' && this.foxes.find((f) => f.here && f.mode === 'vine' && f.on > 3 && !f.coon);
    let hint = '';
    if (stuck && stuck.body.arms.up && !stuck.wants) hint = 'Arms down, then throw them up!';
    else if (stuck && stuck.power < ENOUGH && stuck.body.still > 2.5) hint = 'Rock side to side! 🌴';
    this.app.prompt.set(coach(pose) || hint, now);

    if (this.state !== 'play') {
      if (this.state === 'ready' || now - this.doneAt > 2500) this.startBtn.update(dt, this.app.hands, this.stage);
    } else {
      this.timeLeft = (this.roundEnd - now) / 1000;
      const secs = Math.ceil(this.timeLeft);
      if (secs <= 5 && secs > 0 && secs !== this.lastTick) { this.lastTick = secs; sfx.tick(); }
      if (this.timeLeft <= 0) return this.finish();
    }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 4 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    for (const f of this.foxes) f.coon = f.tumble = null;
    this.popups = [];
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('jungle.best', String(this.best)); }
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch the tree to swing again!';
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
    this.popups.push({ f, text, x: this.stage.w * ((f.i + 0.5) / this.views), y: this.stage.h * y, size: this.views > 1 ? 5 : 7.5, life, color });
  }
  /** Explain something out loud the first time it happens in a round. */
  tell(id, words) { if (!this.told.has(id)) { this.told.add(id); say(words, { interrupt: false }); } }
  burst(x, y, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit; this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.4) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }

  // ---- the view --------------------------------------------------------------------------------------
  get tallView() { return VIEW[this.views - 1]; }
  /** Pixels to one jungle unit. */
  get scale() { return this.stage.h / this.tallView; }

  /** Glide the view along with fox `f`, showing more of what's ahead. */
  follow(f, dt) {
    const w = this.stage.w / this.views / this.scale, first = !f.cam;
    const x = (f.mode === 'vine' ? vineX(f.vine) + (f.x - vineX(f.vine)) * 0.3 : f.x) + (this.views > 1 ? 2.6 : 3.4) + (f.coon ? (this.views > 1 ? 0.9 : 2) : 0) - w / 2 - (this.state === 'ready' ? w * 0.24 + 3 : 0);   // waiting to start: clear of the fox explaining the game
    const y = FLOOR + Math.max(0, f.y - (this.tallView - 5)) * 0.95, k = first ? 1 : 1 - Math.exp(-dt * (f.mode === 'vine' ? 2.6 : 5));
    f.cam ||= { x, y };
    f.cam.x += (x - f.cam.x) * k; f.cam.y += (y - f.cam.y) * k;
    f.cam.w = w; f.cam.h = this.tallView;
  }
  toScreen(f, x, y) { const s = this.scale, cam = f.cam || { x: 0, y: FLOOR }; return { x: (this.stage.w / this.views) * f.i + (x - cam.x) * s, y: this.stage.h - (y - cam.y) * s }; }

  /** How vine `i` hangs in fox `f`'s jungle right now. */
  angleOf(f, i, now) {
    if (f.mode === 'vine' && f.vine === i) return f.th;
    if (f.coon?.vine === i && this.views > 1) return -0.5 + Math.sin(now / 700) * 0.05;   // half a screen is narrow: she leans in to be seen
    const idle = Math.sin(now / 1300 + i * 1.7) * 0.05;
    if (f.flight?.to === i && f.flight.kind !== 'short') return idle + (-0.55 - idle) * ease(f.flight.t / f.flight.T);
    const l = f.left.get(i), t = l && (now - l.at) / 1000;
    return l && t < 5 ? idle + l.wide * Math.exp(-t * 0.9) * Math.sin(l.phase + t * 2.8) : idle;
  }

  draw(ctx, now) {
    const { w, h, unit } = this.stage, n = this.views;
    for (const f of this.foxes) {
      if (!f.cam) this.follow(f, 0);
      ctx.save(); ctx.beginPath(); ctx.rect((w / n) * f.i, 0, w / n, h); ctx.clip();
      this.drawJungle(ctx, f, now);
      if (f.tumble) f.tumble.draw(ctx, now);
      if (this.state === 'play') this.drawCue(ctx, f, now);
      ctx.restore();
    }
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
      if (this.app.settings.debug) this.foxes.forEach((f, i) => label(ctx, this.stage, `rock ${f.body.rock.pace.toFixed(2)} · swing ${f.power.toFixed(2)} · arms ${f.body.arms.height.toFixed(2)}${f.body.arms.armed ? '' : ' (come down first)'} · thump ${f.body.chest.pace.toFixed(2)}`, w - unit * 3, h * 0.42 + i * unit * 5, 3, '#fff', 'right'));
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} bananas!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  drawJungle(ctx, f, now) {
    const s = this.scale, cam = { ...f.cam, scale: s * (this.stage.canvas.width / this.stage.w) }, light = lightAt((f.x - 4) / GAP);
    const from = Math.floor((cam.x - 6) / GAP), to = Math.ceil((cam.x + cam.w + 6) / GAP), good = f.power >= ENOUGH, since = (m, i) => (m.has(i) ? (now - m.get(i)) / 1000 : null);
    ctx.save();
    ctx.translate((this.stage.w / this.views) * f.i, this.stage.h); ctx.scale(s, s); ctx.translate(-cam.x, cam.y);
    this.scenery.behind(ctx, cam, light, now);
    const playing = this.state === 'play', aim = playing && f.mode === 'vine' && good && !f.coon ? f.vine + (f.power >= SUPER ? 2 : 1) : null;
    for (let i = from; i <= to; i++) {
      const laughing = since(f.laughs, i);
      drawVine(ctx, i, vineKind(i), this.angleOf(f, i, now), { held: f.mode === 'vine' && f.vine === i, now, laugh: laughing !== null && laughing < 2.5, next: aim === i ? 0.7 + Math.sin(now / 130) * 0.3 : 0 });
    }
    this.scenery.overhead(ctx, cam, light, now);
    if (f.gorilla > 0.02) drawGorilla(ctx, vineX(f.vine) + (this.views > 1 ? 5 : 6.4), -0.2 + (1 - ease(f.gorilla)) * 6.5 + f.beat * Math.sin(now / 75) * 0.08, this.views > 1 ? 0.95 : 1.25, { beat: f.beat, now });
    for (let i = from; i <= to; i++) if (!(f.gorilla > 0.05 && i === f.vine)) drawBouncy(ctx, bouncyKind(i), vineX(i) + BOUNCY.x, { now, hit: since(f.hits, i) });
    this.scenery.shallows(ctx, cam, light, now);
    if (playing) {
      if (f.mode === 'vine' && !f.coon) this.drawPath(ctx, f, now, good);
      for (const b of f.bananas) if (!b.taken && b.x > cam.x - 1 && b.x < cam.x + cam.w + 1) { const y = -b.y + Math.sin(now / 350 + b.seed) * 0.12; if (b.gold) { ctx.fillStyle = 'rgba(255,240,120,0.45)'; ctx.beginPath(); ctx.arc(b.x, y, 0.95, 0, 7); ctx.fill(); } this.emoji(ctx, '🍌', b.x, y, b.gold ? 0.72 : 0.6, Math.sin(now / 420 + b.seed) * 0.25); }
    }
    if (f.coon) this.drawCoon(ctx, f, now);
    if (this.state !== 'done') this.drawSwinger(ctx, f, now);
    this.scenery.front(ctx, cam);
    ctx.restore();
  }

  /** An emoji at a size in jungle units, but painted sharp. */
  emoji(ctx, e, x, y, r, turn = 0) { const s = this.scale; ctx.save(); ctx.translate(x, y); ctx.scale(1 / s, 1 / s); drawEmoji(ctx, e, 0, 0, r * s, turn); ctx.restore(); }

  /** Dots to where he'd go if he let go at the top of this swing. */
  drawPath(ctx, f, now, good) {
    const fl = nicePath(f.vine, f.power), n = fl.kind === 'super' ? 17 : 11, run = (now / 500) % 1;
    for (let i = 0; i < n; i++) {
      const p = flightAt(fl, (fl.T * (i + run)) / n), r = good ? 0.17 : 0.11;
      ctx.globalAlpha = (good ? 0.95 : 0.6) * Math.min(1, (i + run) * 0.8, (n - i - run) * 0.8);
      ctx.fillStyle = '#2b1d4f'; ctx.beginPath(); ctx.arc(p.x, -p.y + BODY, r * 1.5, 0, 7); ctx.fill();
      ctx.fillStyle = fl.kind === 'super' ? PARTY_COLORS[(i + Math.floor(now / 500)) % 6] : good ? '#ffd23f' : '#fff'; ctx.beginPath(); ctx.arc(p.x, -p.y + BODY, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawCoon(ctx, f, now) {
    const { vine, t, scare } = f.coon, th = this.angleOf(f, vine, now), at = vineEnd(vine, th), scared = scare > 0.1, drop = 1 - ease(t / 0.5);
    ctx.save(); ctx.translate(at.x, -at.y - drop * 6); ctx.rotate(-th + Math.sin(now / (scared ? 45 : 330)) * (scared ? 0.09 : 0.06));
    drawRaccoon(ctx, 0, TALL, TALL * 0.985, { pose: 'dangle', mood: scared ? 'wow' : t < 3 ? 'laugh' : 'sly', now });
    ctx.restore();
  }

  drawSwinger(ctx, f, now) {
    const colors = FOX_COLORS[f.i], hi = TALL * 0.985;
    ctx.save();
    if (f.mode === 'vine') {
      // He trails a little behind the vine, legs swinging.
      ctx.translate(f.x, -f.y); ctx.rotate(-f.th * 1.12 - Math.cos(f.phase) * f.wide * -0.16);
      const shoved = f.on < 0.4 ? (0.4 - f.on) * 0.5 : 0;
      drawFox(ctx, 0, TALL + shoved, hi, { pose: 'dangle', mood: f.coon ? 'wow' : f.power > 0.4 ? 'joy' : 'happy', now, colors });
    } else {
      const { kind, t, T } = f.flight, k = t / T, turns = { hop: 1, super: 3, bounce: 2, short: 0 }[kind], reach = ease((k - 0.72) / 0.25);
      const turn = kind === 'short' ? Math.sin(now / 90) * 0.12 : ease(k / 0.85) * turns * Math.PI * 2 - (1 - k) * 0.2 + reach * 0.5;
      ctx.translate(f.x, -f.y + BODY); ctx.rotate(turn);
      const wave = Math.sin(now / 60) * 18, up = [[-9, -350], [9, -362]], out = kind === 'short' ? [[-140, -200 + wave], [140, -200 - wave]] : [[-148, -222 + wave * 0.4], [148, -222 - wave * 0.4]];
      drawFox(ctx, 0, TALL - BODY, hi, { pose: reach > 0 && kind !== 'short' ? out.map((p, i) => p.map((v, j) => v + (up[i][j] - v) * reach)) : out, mood: kind === 'short' ? 'wow' : 'joy', now, colors });
    }
    ctx.restore();
  }

  /** What to do right now, big, in fox `f`'s view. */
  drawCue(ctx, f, now) {
    if (f.mode !== 'vine' || !f.here || this.popups.some((p) => p.f === f && p.life > 0.3)) return;
    const { w, h, unit } = this.stage, x = (w / this.views) * (f.i + 0.5), y = h * (this.views > 1 ? 0.3 : 0.25), small = this.views > 1 ? 0.68 : 1, pulse = 1 + Math.sin(now / 110) * 0.06;
    if (f.coon) {
      label(ctx, this.stage, 'BEAT YOUR CHEST!', x, y, 8.5 * small * pulse, '#ff9fc8');
      const bw = unit * 40 * small, k = clamp(f.coon.scare / BEATS, 0, 1);
      ctx.fillStyle = 'rgba(43,29,79,0.7)'; ctx.beginPath(); ctx.roundRect(x - bw / 2, y + unit * 6, bw, unit * 3.4, unit * 1.7); ctx.fill();
      ctx.fillStyle = '#ffd23f'; if (k > 0) { ctx.beginPath(); ctx.roundRect(x - bw / 2, y + unit * 6, Math.max(unit * 3.4, bw * k), unit * 3.4, unit * 1.7); ctx.fill(); }
      drawEmoji(ctx, '🦍', x - bw / 2 - unit * 4 * small, y + unit * 7.5, unit * 3.6 * small);
    } else if (f.wants) return;
    else if (f.power >= ENOUGH) {
      const size = (f.power >= SUPER ? 8.5 : 9) * small, text = f.power >= SUPER ? 'SUPER! ARMS UP!' : 'ARMS UP!', half = text.length * size * 0.31;
      label(ctx, this.stage, text, x, y, size * pulse, f.power >= SUPER ? PARTY_COLORS[Math.floor(now / 130) % 6] : '#ffd23f');
      for (const k of [-1, 1]) drawEmoji(ctx, '⬆️', x + k * unit * (half + 5), y - Math.abs(Math.sin(now / 160)) * unit * 2, unit * size * 0.42);
    } else label(ctx, this.stage, '⬅️ Rock! ➡️', x + Math.sin(now / 350) * unit * 5, y, 7 * small, '#fff');
  }
}
