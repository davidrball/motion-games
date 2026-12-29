// Golf: three silly courses of three holes. Stand like a golfer, hands together,
// and swing. The harder the swing, the bigger the drive; the camera chases the
// ball and the next shot is played from where it lands. On the green a small
// swing putts it.
//
// Made for a small child: every shot is aimed at the flag by itself (stepping to
// the side turns it a little), any swing gets nearer the hole, the hole is big,
// and the third putt always drops. Clubs are picked on the left. On one hole a
// round the raccoon runs off with the ball; a swing makes her drop it, further on.
//
// The swing is spotted in golfswing.js, the holes and the ball are in
// golfcourse.js, the 3D drawing in golfworld.js and the clubs in clubs.js.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { LM } from '../pose.js';
import { INK } from '../theme.js';
import { FOX_COLORS, drawFoxBack } from '../cast.js';
import { raccoonSays, GIGGLES } from '../pranks.js';
import { registerStickers } from '../stickers.js';
import { drawMiniCamera } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { PLAYER_COLORS } from '../hands.js';
import { swingLevel } from '../swing.js';
import { CLUBS, PUTTER, drawClub } from '../clubs.js';
import { GolfSwing, PuttSwing, golfForce } from '../golfswing.js';
import { createGolfWorld } from '../golfworld.js';
import { COURSES, YARDS, newBall, hit, step, isPutt, aimSpot, headingTo, toCup, cupOf, surfaceAt, groundAt, floorAt, dryLand, scoreName, starsFor } from '../golfcourse.js';
import { rand, pick, label, drawEmoji, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('golf', { emoji: 'club:driver', name: 'Golf', stickers: [
  { id: 'golf-play', emoji: '⛳', rounds: 1, hint: 'Play a round' },
  { id: 'golf-drive', emoji: '🚀', test: (s) => s.longest >= 200, hint: 'Hit a 200 yard drive' },
  { id: 'golf-chicken', emoji: 'club:chicken', test: (s) => s.clubs >= 3, hint: 'Use 3 different clubs in one round' },
  { id: 'golf-silly', emoji: '🌋', test: (s) => s.silly >= 3, hint: 'Hit 3 silly things in one round' },
  { id: 'golf-rounds', emoji: '🐶', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'golf-birdie', emoji: '🏆', test: (s) => s.birdies >= 3, gold: true, hint: 'A birdie, or better, on every hole' },
] });

const INTRO_S = 4.2;          // flying over the hole
const TRAIL_S = 1.1;
const DOWNSWING_S = 0.09;     // the fox's club catching up with the player's
const THIEF_S = 7;            // the raccoon drops the ball by herself after this
const SHOULDER = [0, -108], ARM = 45;   // the golfer's swing, in the fox's own units
const NICE = ['Nice shot!', 'Great swing!', 'What a hit!', 'Lovely!'];
const THINGS = {
  cow: { stars: 1, text: 'MOO!', sound: () => sfx.moo() }, cupcake: { stars: 1, text: 'YUM!', sound: () => sfx.boing(5) },
  ring: { stars: 2, text: 'THROUGH THE DONUT!', sound: () => sfx.cheer(), say: 'Through the donut!' },
  duck: { stars: 2, text: 'QUACK!', sound: () => sfx.quack(4), say: 'The duck ate the ball!', out: 'PTOOEY!', outSound: () => sfx.quack(1) },
  volcano: { stars: 2, text: 'UH OH...', sound: () => sfx.rumble(1.9), say: 'It went in the volcano!', out: 'KABOOM!', outSound: () => { sfx.smash(2); sfx.fire(); } },
  dino: { stars: 2, text: 'CHOMP!', sound: () => sfx.roar(), say: 'The dinosaur ate it!', out: 'BUUURP!', outSound: () => sfx.burp() },
  pug: { stars: 2, text: 'PUGZILLA!', sound: () => { sfx.woof(); sfx.roar(); }, out: 'KA-POW!', outSound: () => { sfx.smash(2); sfx.launch(); } },
  ufo: { stars: 2, text: 'BEAM ME UP!', sound: () => sfx.warble(), say: 'The aliens have the ball!', out: 'BYE BYE!', outSound: () => sfx.launch() },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export class GolfGame {
  constructor(app) {
    this.app = app;
    this.best = Number(localStorage.getItem('golf.best') || 0);
    this.longestEver = Number(localStorage.getItem('golf.longest') || 0);
    this.world = null; this.worldError = null;
    this.club = [0, 0];      // each player's pick, as places in CLUBS
    this.startBtns = COURSES.map((c, i) => new HoldButton({ emoji: c.emoji, text: c.name, x: 0.45 + i * 0.18, y: 0.38, r: 9.5, color: c.color, fresh: true, onSelect: () => this.startRound(c) }));
    // Down the left side, under the Quit button.
    this.clubBtns = CLUBS.map((c, i) => new HoldButton({ emoji: `club:${c.id}`, x: 0.07, y: 0.44 + i * 0.122, r: 4.9, holdMs: 800, color: c.color, repeat: true, fresh: true, onSelect: () => this.pickClub(i) }));
    this.full = new GolfSwing(); this.small = new PuttSwing();
  }

  get stage() { return this.app.stage; }
  get players() { return this.app.settings.players; }
  get hole() { return this.course.holes[this.holeNo]; }
  get me() { return this.balls[this.turn]; }
  get ball() { return this.me.ball; }
  get putting() { return isPutt(this.hole, this.ball); }
  /** Whichever club this shot is played with: the plain one becomes a putter on the green. */
  get clubNow() { const c = CLUBS[this.club[this.turn]]; return c.id === 'driver' && this.putting ? PUTTER : c; }

  enter() {
    this.stage.videoAlpha = 0;   // we draw our own world, plus a small camera picture
    this.loading ||= createGolfWorld().then((w) => { this.world = w; }, (err) => { console.error('3D is not available', err); this.worldError = err; });
    this.reset('ready');
  }

  reset(state, course = COURSES[0]) {
    this.state = state;     // 'ready' | 'play' | 'done'
    this.course = course;
    this.particles = []; this.popups = []; this.trail = [];
    this.score = 0; this.longest = 0; this.birdies = 0; this.silly = 0; this.used = new Set();
    this.card = [];         // strokes for each hole, per player
    this.photo = null; this.photoSaved = false;
    this.thiefHole = 1 + Math.floor(Math.random() * 2);
    this.setHole(0);
    this.startBtns.forEach((b, i) => { b.reset(); b.x = 0.45 + i * 0.18; b.y = 0.38; b.holdMs = 1100; });
  }

  setHole(n) {
    this.holeNo = n; this.turn = 0;
    this.balls = Array.from({ length: this.players }, () => ({ ball: newBall(), strokes: 0, out: false }));
    for (const m of this.balls) m.ball.y = groundAt(this.hole, 0, 0);
    this.thief = null; this.thiefDue = n === this.thiefHole;
    this.cut = true;        // the camera jumps straight to the new hole
    this.setPhase('intro');
  }

  setPhase(p) {   // 'intro' | 'aim' | 'fly' | 'after' | 'thief' | 'holed'
    this.phase = p; this.phaseT = 0;
    this.full.reset(); this.small.reset(); this.swungAt = null; this.lift = 0; this.notReady = 0;
    if (p === 'aim') { this.off = 0; this.clubBtns.forEach((b) => { b.progress = 0; b.fired = false; }); }
  }

  startRound(course = this.course) {
    this.reset('play', course);
    this.app.photos.clear();
    sfx.start();
    say(this.hole.say);
  }

  pickClub(i) {
    this.club[this.turn] = i;
    say(CLUBS[i].say); this.playClub(CLUBS[i]);
    this.full.reset(); this.small.reset();
  }
  playClub(c) { sfx[c.sound](3); }

  onKey(k) {
    if (k === 'r') return this.startRound();
    if (this.state !== 'play') return;
    if (k === 't') { this.tests = (this.tests ?? -1) + 1; this.trySwing([0.45, 1, 0][this.tests % 3]); }   // grown-up test swings: middling, super, gentle
    if (k === 'n') { if (this.phase === 'intro') this.phaseT = INTRO_S; else if (this.phase !== 'holed') this.nextHole(); }
    if (k === 'q') this.pickClub((this.club[this.turn] + 1) % CLUBS.length);
    if (k === 'arrowleft') this.nudge = (this.nudge || 0) - 0.08;
    if (k === 'arrowright') this.nudge = (this.nudge || 0) + 0.08;
  }

  // ---- the player ------------------------------------------------------------------
  turnPose() {
    if (this.players === 1) return this.app.pose;
    return this.app.poses.find((p) => p.id === this.turn) || null;
  }

  /** The hands measured from the shoulders in body sizes, straight from the camera with no smoothing. */
  handsOf(pose) {
    const P = pose.raw || pose.points, at = (i) => this.stage.toScreen(P[i]);
    const ls = at(LM.LEFT_SHOULDER), rs = at(LM.RIGHT_SHOULDER), sx = (ls.x + rs.x) / 2, sy = (ls.y + rs.y) / 2;
    // Side-on the shoulders overlap, so go by the length of the body.
    let size = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (P[LM.LEFT_HIP].visibility > 0.3 || P[LM.RIGHT_HIP].visibility > 0.3) {
      const lh = at(LM.LEFT_HIP), rh = at(LM.RIGHT_HIP);
      size = Math.max(size, Math.hypot((lh.x + rh.x) / 2 - sx, (lh.y + rh.y) / 2 - sy) * 0.8);
    } else if (this.size) size = this.size;
    this.size = this.sizeOf === this.turn && this.size ? mix(this.size, size, 0.06) : size;
    // How side-on the player is (0 facing the TV, 1 side-on), from how narrow the shoulders look.
    const side = clamp((0.7 - Math.hypot(ls.x - rs.x, ls.y - rs.y) / Math.max(1, this.size)) / 0.4, 0, 1);
    this.sideOn = this.sizeOf === this.turn ? mix(this.sideOn ?? side, side, 0.06) : side;
    this.sizeOf = this.turn;
    const hand = (i) => { if (P[i].visibility < 0.3 || this.size < 5) return null; const p = at(i); return { x: (p.x - sx) / this.size, y: (p.y - sy) / this.size, visibility: P[i].visibility }; };
    return { left: hand(LM.LEFT_WRIST), right: hand(LM.RIGHT_WRIST) };
  }

  /** Watch for a swing. Returns its force (0..1), or null. */
  watchSwing(pose, dt) {
    // Reaching for a button isn't a swing.
    if ([...this.clubBtns, this.app.quitBtn].some((b) => b?.hover && b.progress > 0.2)) { this.full.reset(); this.small.reset(); return null; }
    if (!pose || pose.time === this.poseTime) return null;
    this.poseTime = pose.time;
    const hands = this.handsOf(pose), putt = this.putting && this.phase === 'aim', spot = putt ? this.small : this.full;
    // How far up the hands are, for the fox to copy.
    const ys = [hands.left, hands.right].filter(Boolean).map((p) => p.y);
    if (ys.length) this.lift = mix(this.lift, spot.up ? clamp((1.3 - Math.min(...ys)) / 1.7, putt ? 0.15 : 0, putt ? 0.35 : 1) : 0, 0.5);
    // On the green a proper swing counts too, for a player who doesn't stand still for a putt.
    const swing = spot.feed(hands, pose.time) || (putt ? this.full.feed(hands, pose.time) : null);
    if (swing) { this.lastSwing = swing.speed;
      // Side-on, part of the swing is towards the camera and can't be seen, so big shots get some help.
      return putt ? swing.force : golfForce(swing.speed * (1 + 0.3 * this.sideOn));
    }
    // Standing to one side turns the shot a little. It holds still during the backswing.
    if (!spot.up && this.phase === 'aim') {
      const x = (pose.points[LM.LEFT_SHOULDER].x + pose.points[LM.RIGHT_SHOULDER].x) / 2 - 0.5, side = Math.sign(x) * Math.max(0, Math.abs(x) - 0.07);
      this.lean = this.players === 1 ? clamp(side * 1.6, -0.35, 0.35) : 0;   // two players stand at the sides anyway
    }
    return null;
  }

  trySwing(force) {
    if (this.phase === 'thief') return this.scare();
    if (this.phase === 'intro') { this.phaseT = INTRO_S; return; }
    if (this.phase !== 'aim' || this.swungAt !== null) return;
    this.swungAt = this.phaseT; this.force = force;   // the ball goes when the fox's club gets there
  }

  // ---- update ------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    if (this.balls.length !== this.players) this.reset('ready');   // switched between 1 and 2 players
    this.phaseT += dt;
    const turn = this.state === 'play' ? this.turnPose() : pose;
    this.updatePrompt(dt, now, turn);

    if (this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500)) {
      for (const b of this.startBtns) b.update(dt, this.app.hands, this.stage);
    } else if (this.state === 'play') this.play(dt, now, turn);

    for (const o of this.trail) o.age += dt;
    this.trail = this.trail.filter((o) => o.age < TRAIL_S);
    this.particles = updateParticles(this.particles, dt, h * 0.6);
    for (const p of this.popups) { p.y -= unit * 4 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
    this.watchSpeed(dt);
  }

  updatePrompt(dt, now, pose) {
    let text = '';
    if (this.state !== 'play') text = coach(pose);
    else if (!pose) text = this.players === 2 ? `Player ${this.turn + 1}, come and play!` : coach(null);
    else if (this.phase === 'aim' && this.putting) {
      this.notReady = this.small.ready || this.small.up ? 0 : this.notReady + dt;
      if (this.notReady > 2.5) text = 'Hands together, nice and still...';
    }
    this.app.prompt.set(text, now);
  }

  /** Draw at a lower resolution if this computer is struggling. */
  watchSpeed(dt) {
    this.pace = (this.pace ?? 1 / 60) + (dt - (this.pace ?? 1 / 60)) * 0.02;
    if (this.world && this.pace > 1 / 32 && this.world.quality > 0.5) { this.world.quality = Math.max(0.5, this.world.quality - 0.2); this.pace = 1 / 60; }
  }

  play(dt, now, pose) {
    if (!this.world && !this.worldError) { this.phaseT = 0; return; }   // still loading
    if (this.phase === 'intro' && this.phaseT > INTRO_S) this.tee();
    else if (this.phase === 'aim') this.updateAim(dt, pose);
    else if (this.phase === 'fly') this.updateFly(dt, now);
    else if (this.phase === 'after' && this.phaseT > (this.ball.putt ? 0.6 : 1.5)) this.nextShot();
    else if (this.phase === 'thief') this.updateThief(dt, pose);
    else if (this.phase === 'holed' && this.phaseT > 3.6) this.nextShot();
  }

  tee() {
    this.setPhase('aim');
    if (this.players === 2) this.sayTurn();
    else if (this.holeNo === 0) say('Hands together, and swing!', { interrupt: false });
  }

  sayTurn() {
    this.popup(`Player ${this.turn + 1}!`, this.stage.w / 2, this.stage.h * 0.3, PLAYER_COLORS[this.turn].right, 9);
    say(`Player ${this.turn + 1}!`, { interrupt: false });
  }

  updateAim(dt, pose) {
    if (this.swungAt !== null) { if (this.phaseT - this.swungAt > DOWNSWING_S) this.strike(); return; }
    for (const b of this.clubBtns) b.update(dt, this.app.hands, this.stage);
    const force = this.phaseT > 0.3 ? this.watchSwing(pose, dt) : null;
    const want = this.putting ? 0 : clamp((pose ? this.lean || 0 : 0) + (this.nudge || 0), -0.35, 0.35);
    this.off += (want - this.off) * Math.min(1, dt * 4);
    if (force !== null) this.trySwing(force);
  }

  strike() {
    const { w, h } = this.stage, b = this.ball, club = this.clubNow, putt = this.putting;
    const sandy = surfaceAt(this.hole, b.x, b.z) === 'sand', level = putt ? 0 : swingLevel(this.force);
    this.heading = headingTo(b, aimSpot(this.hole, b)) + this.off;
    this.drive = this.me.strokes === 0;
    hit(this.hole, b, this.force, this.off, club);
    this.me.strokes++; this.used.add(club.id === 'putter' ? 'driver' : club.id);
    this.playClub(club);
    if (level) sfx.smash(level);
    if (level) this.popup(level === 2 ? '🔥 SUPER SWING! 🔥' : 'Strong!', w / 2, h * 0.32, level === 2 ? '#ff9f1c' : '#ffd23f', level === 2 ? 11 : 7);
    if (club.id === 'chicken') this.burst(this.screenOf(b), ['#ffd23f', '#fffdf6'], 26);
    if (sandy) this.burst(this.screenOf(b), ['#f6e3a4', '#e8cf86'], 30);
    this.app.photos.snap();
    this.level = level; this.nudge = 0; this.lift = 0;
    this.setPhase('fly'); this.swungAt = 0;
  }

  updateFly(dt, now) {
    const b = this.ball;
    step(this.hole, b, dt, (name, t) => this.happened(name, t, now));
    if (b.state === 'fly' && !b.putt) {
      const c = b.club?.trail || ['#fff'], n = this.level === 2 ? 3 : 2;
      for (let i = 0; i < n; i++) this.trail.push({ x: b.x - b.vx * dt * (i / n) + rand(-0.2, 0.2), y: b.y - b.vy * dt * (i / n) + rand(-0.2, 0.2), z: b.z - b.vz * dt * (i / n), age: 0, size: this.level === 2 ? 1.5 : 1, color: this.level === 2 && Math.random() < 0.6 ? pick(['#ff9f1c', '#ff5d2e', '#ffd23f']) : pick(c) });
    }
    if (this.phase !== 'fly') return;
    if (b.state === 'rest') this.stopped();
  }

  /** The ball met something. */
  happened(name, t, now) {
    const { w, h } = this.stage, b = this.ball, at = this.screenOf(b);
    if (name === 'land') { if (t.hard > 4) { if (t.kind === 'sand') { sfx.slap(); this.burst(at, ['#f6e3a4', '#e8cf86'], 20); this.popup('Plop!', at.x, at.y - h * 0.08, '#f6e3a4', 6); } else if (b.club?.bouncy) sfx.boing(4); else sfx.kick(); } return; }
    if (name === 'splash') { sfx.splash(); this.burst(at, ['#8fd6ff', '#ffffff', '#3fb8ea'], 45); this.popup('SPLASH!', at.x, at.y - h * 0.1, '#8fd6ff', 9); say('Splash! The fish will throw it back!'); return; }
    if (name === 'tree') { sfx.bonk(); this.burst(at, ['#5cc04c', '#8fd45f'], 24); this.popup('Bonk!', at.x, at.y - h * 0.08, '#fff', 6); return; }
    if (name === 'holed') return this.holed();
    if (name === 'out' && t.kind === 'water') { sfx.jumpCue(); this.burst(at, ['#8fd6ff', '#ffffff'], 20); this.popup('🐟 Here you go!', at.x, at.y - h * 0.1, '#fff', 6); return; }
    const o = THINGS[t?.kind];
    if (!o) return;
    if (name === 'out') { o.outSound(); this.burst(at, t.kind === 'volcano' ? ['#ff9f1c', '#ff5d2e', '#ffd23f'] : PARTY_COLORS, 60); this.popup(o.out, w / 2, h * 0.28, '#ffd23f', 12); this.level = 2; return; }
    this.world?.kick(t, b); o.sound();
    if (t.kind === 'pug') setTimeout(() => (t.mode === 'fire' ? sfx.fire() : sfx.laser()), 350);
    this.score += o.stars; this.silly++;
    this.popup(`${o.text} +${o.stars} ⭐`, w / 2, h * 0.3, '#ff9fc8', t.kind === 'ring' ? 8 : 10);
    this.burst(at, PARTY_COLORS, 40);
    if (t.kind === 'pug') say(t.mode === 'fire' ? 'Pugzilla breathes fire!' : 'Pugzilla laser eyes!'); else if (o.say) say(o.say);
    this.app.photos.snap(now);
  }

  stopped() {
    const b = this.ball, { w, h } = this.stage;
    this.setPhase('after');
    if (b.putt) { this.popup('So close!', w / 2, h * 0.32, '#fff', 8); say('So close! Try again!'); return; }
    const yards = Math.round(Math.hypot(b.x - b.from.x, b.z - b.from.z) * YARDS);
    if (this.drive) {
      this.longest = Math.max(this.longest, yards);
      if (yards > this.longestEver) {
        if (this.longestEver) { this.popup('⭐ Longest drive ever! ⭐', w / 2, h * 0.45, '#ffd23f', 7); sfx.cheer(); }
        this.longestEver = yards; localStorage.setItem('golf.longest', String(yards));
      }
    }
    this.popup(`${yards} yards!`, w / 2, h * 0.32, '#ffd23f', 11);
    const green = surfaceAt(this.hole, b.x, b.z) === 'green';
    say(green ? 'On the green! Time to putt!' : `${yards} yards! ${pick(NICE)}`);
    if (green) sfx.cheer();
  }

  nextShot() {
    if (this.thiefDue && !this.me.out && toCup(this.hole, this.ball) > 45) return this.steal();
    for (let i = 1; i <= this.players; i++) {   // take turns, skipping anyone who has finished
      const t = (this.turn + i) % this.players;
      if (this.balls[t].out) continue;
      const other = t !== this.turn;
      this.turn = t; this.setPhase('aim');
      if (other) this.sayTurn();
      return;
    }
    this.nextHole();
  }

  holed() {
    const { w, h } = this.stage, n = this.me.strokes, par = this.hole.par, stars = starsFor(n, par);
    this.me.out = true; this.score += stars;
    if (n < par) this.birdies++;
    (this.card[this.holeNo] ||= [])[this.turn] = n;
    this.setPhase('holed');
    sfx.cup(); setTimeout(() => sfx.fanfare(), 250);
    const name = scoreName(n, par);
    this.popup(name, w / 2, h * 0.3, '#ffd23f', 15, 3);
    this.popup(`${'⭐'.repeat(stars)}  in ${n} ${n === 1 ? 'shot' : 'shots'}`, w / 2, h * 0.45, '#fff', 8, 3);
    say(n <= par ? `${name.toLowerCase()} Great golfing!` : `It's in the hole! In ${n} shots!`);
    confetti(this.particles, this.stage, 140);
    this.app.photos.snap();
  }

  nextHole() {
    if (this.holeNo + 1 >= this.course.holes.length) return this.finish();
    this.setHole(this.holeNo + 1);
    say(this.hole.say);
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('golf.best', String(this.best)); }
    this.app.stickers.roundOver('golf', { score: this.score, longest: this.longest, birdies: this.birdies, silly: this.silly, clubs: this.used.size });
    this.startBtns.forEach((b, i) => { b.reset(); b.x = 0.36 + i * 0.15; b.y = 0.74; b.holdMs = 1600;   // low down and a longer hold, so tired arms don't start a new round
    });
    sfx.fanfare(); confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'golf').then((f) => { this.photoSaved = !!f; });
  }

  // ---- the raccoon steals the ball -------------------------------------------------------
  steal() {
    const b = this.ball;
    this.thiefDue = false;
    this.setPhase('thief');
    this.thief = { x: b.x + 24, z: b.z - 8, has: false, t: 0 };
    sfx.jumpCue(); say('Hey! The raccoon is stealing the ball! Swing to scare her!');
    this.popup('Stop, thief!', this.stage.w / 2, this.stage.h * 0.3, '#ff9fc8', 9, 2);
  }

  updateThief(dt, pose) {
    const r = this.thief, b = this.ball;
    r.t += dt;
    if (r.dropped) {   // she tumbles off laughing
      r.y = Math.max(0, Math.sin(Math.min(1, r.t / 0.8) * Math.PI) * 6); r.spin = r.t * 9; r.x += 14 * dt;
      if (r.t > 1.3) { this.thief = null; this.setPhase('aim'); }
      return;
    }
    if (!r.has) {
      const d = Math.hypot(b.x - r.x, b.z - r.z), k = Math.min(1, (22 * dt) / Math.max(0.01, d));
      r.x += (b.x - r.x) * k; r.z += (b.z - r.z) * k;
      if (d < 1) { r.has = true; r.t = 0; raccoonSays('Mine! Hee hee!'); sfx.boing(3); }
      return;
    }
    // Off towards the flag: she never takes it the wrong way.
    const c = cupOf(this.hole), a = headingTo(r, c) + Math.sin(r.t * 2.5) * 0.7;
    r.x += Math.sin(a) * 9 * dt; r.z -= Math.cos(a) * 9 * dt;
    b.x = r.x; b.z = r.z; b.y = floorAt(this.hole, r.x, r.z) + 5.2;
    const swung = r.t > 0.6 && (this.watchSwing(pose, dt) !== null || this.app.hands.segments().some((s) => s.force > 0.25));
    if (swung) this.scare();
    else if (r.t > THIEF_S || toCup(this.hole, r) < 28) this.drop('Oops! Butterfingers!');
  }

  scare() {
    if (!this.thief?.has || this.thief.dropped) return;
    this.score += 1; this.app.photos.snap();
    this.popup('Got her! +1 ⭐', this.stage.w / 2, this.stage.h * 0.3, '#ffd23f', 10);
    sfx.save(); this.drop(pick(GIGGLES));
  }

  drop(words) {
    const r = this.thief, b = this.ball;
    r.dropped = r.cheer = true; r.t = 0;
    const p = surfaceAt(this.hole, r.x, r.z) === 'water' ? dryLand(this.hole, { x: r.x, z: r.z }) : r;
    b.x = p.x; b.z = p.z; b.y = groundAt(this.hole, b.x, b.z);
    raccoonSays(words);
  }

  // ---- little helpers --------------------------------------------------------------------
  popup(text, x, y, color, size, life = 1.6) {
    const { w } = this.stage;
    this.popups = this.popups.filter((p) => Math.abs(p.y - y) > this.stage.h * 0.09);   // new words push out old ones in the same place
    this.popups.push({ text, x: clamp(x, w * 0.25, w * 0.75), y: Math.max(this.stage.h * 0.2, y), color, size, life });
  }
  burst({ x, y }, colors, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), sp = rand(10, 45) * unit; this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 15 * unit, r: rand(0.5, 1.3) * unit, color: pick(colors), life: rand(0.4, 0.9) }); }
  }
  screenOf(o) {
    const { w, h } = this.stage;
    if (!this.world) return { x: w / 2, y: h * 0.7 };
    const p = this.world.toStage(this.stage, 0, 1, o.x, o.y + 0.5, o.z);
    return { x: clamp(p.x, 0, w), y: clamp(p.y, 0, h), ahead: p.ahead };
  }

  // ---- draw ---------------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    const dt = Math.min(0.05, (now - (this.drawnAt ?? now)) / 1000); this.drawnAt = now;
    if (this.world) this.drawWorld(ctx, now, dt);
    else {
      ctx.fillStyle = '#9adcff'; ctx.fillRect(0, 0, w, h);
      label(ctx, this.stage, this.worldError ? "This browser can't show 3D, sorry!" : 'Mowing the grass…', w / 2, h * 0.6, 6);
    }
    const playing = this.state === 'play';
    if (playing && this.phase !== 'intro') { this.drawFlagLabel(ctx, now); if (this.showGolfer) this.drawGolfer(ctx, now); }
    drawMiniCamera(ctx, this.app);
    if (playing) this.drawHud(ctx, now);
    drawParticles(ctx, this.particles);
    if (this.state === 'ready' || (this.state === 'done' && now - this.doneAt > 2500)) for (const b of this.startBtns) b.draw(ctx, this.stage, now);
    // Glowing hands get in the way of the shot, so only while reaching for the clubs or Quit.
    if (!playing || this.app.hands.segments().some((s) => s.b.x < w * 0.3)) this.app.hands.draw(ctx, now, { radius: playing ? 2.2 : 3 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You got ${this.score} stars!`, newBest: this.newBest && this.score > 0, sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
      if (now - this.doneAt > 600) label(ctx, this.stage, `Longest drive: ${this.longest} yards`, this.photo ? w * 0.36 : w / 2, h * 0.2 + unit * 30, 5, '#fff');
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, h - unit * 4, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }

  /** Is the ball still by the golfer's feet? */
  get showGolfer() { return this.phase === 'aim' || (this.phase === 'fly' && this.phaseT < (this.ball.putt ? 1.2 : 0.55)); }

  drawWorld(ctx, now, dt) {
    const { world, hole, ball: b } = this;
    world.build(hole);
    this.moveCamera(now, dt);
    for (let i = 0; i < 2; i++) world.setBall(i, this.balls[i] && !this.balls[i].out && this.state !== 'done' ? this.balls[i].ball : null);
    world.setTrail(this.trail, TRAIL_S);
    const aiming = this.state === 'play' && this.phase === 'aim' && this.swungAt === null;
    world.setAim(aiming ? b : null, headingTo(b, aimSpot(hole, b)) + (this.off || 0), this.clubNow, now);
    world.setRaccoon(this.thief, now);
    // The pole gets out of the way of a putt.
    world.pole.position.y += ((this.state === 'play' && b.putt && this.phase !== 'aim' ? 11 : 0) - world.pole.position.y) * Math.min(1, dt * 5);
    world.draw(ctx, this.stage, 1, now);
  }

  moveCamera(now, dt) {
    const { world, hole, ball: b } = this, c = cupOf(hole), gy = groundAt(hole, c.x, c.z);
    const behind = (o, heading, back, up, ahead, lookY) => [
      { x: o.x - Math.sin(heading) * back, y: o.y + up, z: o.z + Math.cos(heading) * back },
      { x: o.x + Math.sin(heading) * ahead, y: o.y + lookY, z: o.z - Math.cos(heading) * ahead }];
    const address = () => { const a = headingTo(b, aimSpot(hole, b)); return isPutt(hole, b) ? behind(b, headingTo(b, c), 8, 4.6, 8, 0) : behind(b, a, 10, 4.8, 22, 2.2); };
    let view, k = 1 - Math.exp(-dt * 3.2);
    if (this.state !== 'play') {   // drift around over the first hole
      const t = now / 9000; view = [{ x: Math.sin(t) * 16, y: 13, z: 26 }, { x: 0, y: 2, z: -60 }]; if (this.cut) k = 1;
    } else if (this.phase === 'intro') {
      // From behind the flag, back over the hole to the tee.
      const [tp, tl] = address(), q = ease((this.phaseT - 1) / (INTRO_S - 1.2)), high = Math.sin(q * Math.PI) * 26;
      const from = { x: c.x + 11, y: gy + 8, z: c.z + 20 }, look = { x: c.x, y: gy + 4, z: c.z };
      view = [{ x: mix(from.x, tp.x, q), y: mix(from.y, tp.y, q) + high, z: mix(from.z, tp.z, q) }, { x: mix(look.x, tl.x, ease(q * 1.2 - 0.2)), y: mix(look.y, tl.y, q), z: mix(look.z, tl.z, ease(q * 1.2 - 0.2)) }];
      k = this.cut ? 1 : 1 - Math.exp(-dt * 8);
    } else if (this.phase === 'aim') view = address();
    else if (this.phase === 'thief') { const r = this.thief || b; view = behind({ x: r.x, y: floorAt(hole, r.x, r.z), z: r.z }, headingTo(r, c), 17, 7, 6, 2); }
    else if (this.phase === 'holed') { const a = now / 2600; view = [{ x: c.x + Math.sin(a) * 13, y: gy + 7, z: c.z + Math.cos(a) * 13 }, { x: c.x, y: gy + 3, z: c.z }]; k = 1 - Math.exp(-dt * 2); }
    else if (b.putt) view = behind(b, headingTo(b.from, c), 7, 4.2, 6, 0);
    else if (b.state === 'caught' && b.by.kind === 'pug') {   // step back to fit the whole pug in, with the ball
      const t = b.by, mx = (b.x + t.x) / 2, mz = (b.z + t.z) / 2;
      view = [{ x: b.x - Math.sign(t.x) * 9, y: 15, z: b.z + 46 }, { x: mx, y: (b.y + 24) / 2, z: mz }];
    }
    else if (b.state === 'caught') { const a = headingTo(b, c); view = behind(b, a, 26, 13, 0, b.by.kind === 'ufo' ? 9 : 5); }
    else {
      // Chase the ball: hang back while it takes off, then keep it in the middle of the picture.
      const v = Math.hypot(b.vx, b.vz), a = b.state === 'fly' && v > 2 ? Math.atan2(b.vx, -b.vz) : headingTo(b.from, b);
      this.chase = a;
      view = behind(b, a, 13, b.state === 'fly' ? 4.5 : 6, 5, 0);
      if (b.lob) view = behind(b, headingTo(b, c), 20, 10, 6, 0);
      k = 1 - Math.exp(-dt * (this.phaseT < 0.35 ? 1.5 : 5));
    }
    world.aimCamera(view[0], view[1], k);
    this.cut = false;
  }

  /** The fox playing the shot: his club copies the player's hands on the way back, then swings through. */
  drawGolfer(ctx, now) {
    const { unit, h } = this.stage, at = this.screenOf(this.ball.from && this.phase === 'fly' ? { ...this.ball.from, y: groundAt(this.hole, this.ball.from.x, this.ball.from.z) } : this.ball);
    if (!at.ahead) return;
    const putt = this.phase === 'fly' ? this.ball.putt : this.putting, club = this.phase === 'fly' && putt && this.ball.club.id === 'putter' ? PUTTER : this.phase === 'fly' ? this.ball.club : this.clubNow;
    const rest = -0.75, top = putt ? -1.4 : -2.7, through = putt ? 0.35 : 2.5;
    let a;
    if (this.phase === 'aim') {
      const back = mix(rest, top, this.lift / (putt ? 0.35 : 1)) + Math.sin(now / 380) * 0.03;
      a = this.swungAt === null ? back : mix(Math.min(back, top * 0.7), rest, (this.phaseT - this.swungAt) / DOWNSWING_S);
    } else a = mix(rest, through, 1 - (1 - Math.min(1, this.phaseT / 0.32)) ** 2);
    // Floppy clubs lag behind.
    const speed = clamp((a - (this.lastA ?? a)) * 6, -1.5, 1.5); this.lastA = a;
    this.bend = mix(this.bend || 0, speed + Math.sin(now / 300) * 0.12, 0.3);
    const tall = unit * (putt ? 31 : 36), s = tall / 345, x = at.x - unit * 13.5, y = Math.min(h * 0.985, at.y + unit * 4);
    const paw = [SHOULDER[0] - Math.sin(a) * ARM, SHOULDER[1] + Math.cos(a) * ARM];
    const fade = this.phase === 'fly' && !putt ? clamp((0.55 - this.phaseT) / 0.15, 0, 1) : 1;
    ctx.save(); ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(30, 20, 60, 0.25)'; ctx.beginPath(); ctx.ellipse(x, y, unit * 9, unit * 2, 0, 0, 7); ctx.fill();
    drawClub(ctx, club, x + paw[0] * s, y + paw[1] * s, unit * 13, a + (a > 0 ? 0.35 : -0.3), clamp(this.bend, -1.4, 1.4));
    drawFoxBack(ctx, x, y, tall, { colors: FOX_COLORS[this.turn], paws: [[paw[0] - 9, paw[1] - 4], [paw[0] + 9, paw[1] + 4]], now: now * 0.4 });
    ctx.restore();
  }

  drawFlagLabel(ctx, now) {
    if (this.phase === 'holed' || this.popups.length) return;
    const { unit, w, h } = this.stage, c = cupOf(this.hole), p = this.world?.toStage(this.stage, 0, 1, c.x, groundAt(this.hole, c.x, c.z) + 10, c.z);
    const yards = Math.round(toCup(this.hole, this.ball) * YARDS);
    if (!p?.ahead || yards < 14 || p.x < 0 || p.x > w) return;
    const y = clamp(p.y - unit * 5 + Math.sin(now / 250) * unit * 0.8, h * 0.2, h * 0.8);
    drawEmoji(ctx, '⛳', p.x - unit * 5.5, y, unit * 3);
    label(ctx, this.stage, String(yards), p.x - unit * 1.5, y, 5, '#fff', 'left');
  }

  drawHud(ctx, now) {
    const { w, h, unit } = this.stage, { hole, me } = this;
    label(ctx, this.stage, `⭐ ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
    const bw = unit * 48, x = w / 2 - bw / 2 - unit * 2, y = unit * 3;
    ctx.fillStyle = 'rgba(43, 29, 79, 0.75)'; roundRect(ctx, x, y, bw, unit * 8.5, unit * 3); ctx.fill();
    const line = this.phase === 'holed' ? `Par ${hole.par} · ${me.strokes} ${me.strokes === 1 ? 'shot' : 'shots'}` : `Par ${hole.par} · Shot ${me.strokes + (this.phase === 'aim' || this.phase === 'intro' || this.phase === 'thief' ? 1 : 0)}`;
    label(ctx, this.stage, `Hole ${this.holeNo + 1} · ${line}`, x + bw / 2, y + unit * 4.5, 4.6, this.players === 2 ? PLAYER_COLORS[this.turn].right : '#fff');
    if (this.phase === 'intro') {
      const pop = ease(this.phaseT / 0.35) * clamp((INTRO_S - this.phaseT) * 3, 0, 1);
      label(ctx, this.stage, hole.name, w / 2, h * 0.32, 13 * pop, '#ffd23f');
      label(ctx, this.stage, `${Math.round(toCup(hole, newBall()) * YARDS)} yards`, w / 2, h * 0.32 + unit * 13, 7 * pop, '#fff');
      return;
    }
    if (this.phase === 'aim') this.drawClubs(ctx, now);
    if (this.phase === 'aim' && this.swungAt === null && this.phaseT > 0.6) {
      const bob = Math.sin(now / 180) * unit;
      label(ctx, this.stage, this.putting ? 'Little swing!' : me.strokes ? 'Swing!' : 'BIG swing!', w * 0.72, h * 0.62 + bob, 7, '#ffd23f');
    }
    if (this.app.settings.debug && this.lastSwing) label(ctx, this.stage, `swing ${this.lastSwing.toFixed(1)}`, w - unit * 4, h * 0.5, 4, '#fff', 'right');
  }

  drawClubs(ctx, now) {
    const { unit } = this.stage, mine = this.club[this.turn];
    const c0 = this.clubBtns[0].center(this.stage), c1 = this.clubBtns.at(-1).center(this.stage);
    ctx.fillStyle = 'rgba(43, 29, 79, 0.45)'; roundRect(ctx, c0.x - unit * 7.4, c0.y - unit * 7.2, unit * 14.8, c1.y - c0.y + unit * 14.2, unit * 6); ctx.fill();
    this.clubBtns.forEach((b, i) => {
      if (i === mine) {
        const c = b.center(this.stage);
        ctx.save(); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = unit * 1.6; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = unit * 3;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r + unit * 1.6 + Math.sin(now / 250) * unit * 0.25, 0, 7); ctx.stroke(); ctx.restore();
      }
      b.draw(ctx, this.stage, now);
      if (i === mine || b.hover || b.pointed) { const c = b.center(this.stage); label(ctx, this.stage, CLUBS[i].name, c.x + unit * 9, c.y, 4.6, i === mine ? '#ffd23f' : '#fff', 'left'); }
    });
  }
}
