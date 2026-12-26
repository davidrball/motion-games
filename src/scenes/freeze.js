// Freeze Dance: music plays and everyone dances; when the music stops, FREEZE!
// The game watches the body points and checks that each player holds still for
// a few seconds. Frozen players earn a star; wiggly ones get a giggle and try
// again next time. Six freezes per round. The fox and raccoon dance along; in
// every second freeze the raccoon can't stand still and tries to make you laugh.
//
// Music: if src/music.js exists (the shared music player), this uses its
// 'dance' song and pauses/resumes it for the freezes. Until then it plays the
// little built-in beat at the bottom of this file.

import { sfx, audioOut } from '../audio.js';
import { coach } from '../coach.js';
import { LM } from '../pose.js';
import { say } from '../speech.js';
import { drawFox, drawRaccoon } from '../cast.js';
import { raccoonSays } from '../pranks.js';
import { drawSkeleton } from './bodycheck.js';
import { drawResults } from '../photo.js';
import { PLAYER_COLORS } from '../hands.js';
import { registerStickers } from '../stickers.js';
import { rand, pick, label, drawEmoji, confetti, updateParticles, drawParticles, HoldButton, roundRect, PARTY_COLORS, scoreX, SCORE_Y } from '../ui.js';

registerStickers('freeze', { emoji: '💃', name: 'Freeze Dance', stickers: [
  { id: 'freeze-play', emoji: '💃', rounds: 1, hint: 'Play a round' },
  { id: 'freeze-3', emoji: '❄️', score: 3, hint: 'Freeze 3 times in one round' },
  { id: 'freeze-rounds', emoji: '🪩', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'freeze-total', emoji: '⛄', total: 30, hint: '30 freezes in all' },
  { id: 'freeze-5', emoji: '🧊', score: 5, hint: 'Freeze 5 times in one round' },
  { id: 'freeze-perfect', emoji: '🏆', test: (s) => s.perfect, gold: true, hint: 'Freeze every time in one round' },
] });

const params = new URLSearchParams(location.search);
const FREEZES = 6;
const GRACE_S = 0.7;        // time to actually stop after the music does
const JUDGE_S = 2.8;        // how long to hold the freeze
const SHOW_S = 1.8;         // how long the stars/giggles stay up
// Average movement allowed while frozen, in shoulder-widths per second. Little
// kids wobble, so this is generous. Press D to see everyone's wiggle number.
const STILL = Number(params.get('still')) || 1.1;
const JOINTS = [LM.NOSE, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_ELBOW, LM.RIGHT_ELBOW, LM.LEFT_WRIST, LM.RIGHT_WRIST,
  LM.LEFT_HIP, LM.RIGHT_HIP, LM.LEFT_KNEE, LM.RIGHT_KNEE];
const NOTES = ['🎵', '🎶', '✨', '⭐'];

// The shared music player, if it's there (it arrives with the music feature).
let sharedMusic = null;
import('../music.js').then((m) => { sharedMusic = m.music || null; }).catch(() => {});

export class FreezeGame {
  constructor(app) {
    this.app = app;
    this.music = 'dance';   // song name for the shared music player
    this.best = Number(localStorage.getItem('freeze.best') || 0);
    this.showSkeleton = false;
    this.beat = new DanceBeat();
    this.startBtn = new HoldButton({ emoji: '💃', text: 'Touch to start dancing!', x: 0.5, y: 0.5, r: 11, color: '#9b5de5', onSelect: () => this.startRound() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.85;
    this.reset('ready');
  }

  exit() { this.beat.stop(); }   // the shared music player is switched by the app

  reset(state) {
    this.state = state;    // 'ready' | 'play' | 'done'
    this.phase = 'dance';  // during play: 'dance' | 'freeze' | 'show'
    this.phaseT = 0; this.phaseLen = 0;
    this.freezeN = 0; this.score = 0; this.allFrozen = 0;
    this.clowning = false; this.beatRaccoon = false; this.stoppedAt = 0;
    this.motion = new Map();   // player id -> { prev, time, level, sum, n, result }
    this.particles = []; this.notes = []; this.popups = [];
    this.photo = null; this.photoSaved = false;
    this.startBtn.reset(); this.startBtn.y = 0.5; this.startBtn.text = 'Touch to start dancing!';
  }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 's') this.showSkeleton = !this.showSkeleton;
  }

  startRound() {
    this.reset('play');
    this.app.photos.clear();
    sfx.start();
    say('Dance! When the music stops, freeze!');
    this.startDance(7);
  }

  // ------------------------------------------------------------------ music
  musicOn() {
    const m = sharedMusic;
    if (m) {
      if (m.isPaused) m.resume();
      else if (!m.isPlaying) m.play(this.music);
      return;
    }
    this.beat.start();
  }

  musicOff() {
    if (sharedMusic) sharedMusic.pause?.();
    else this.beat.stop();
  }

  // ------------------------------------------------------------------ phases
  startDance(len = rand(5, 10)) {
    this.phase = 'dance'; this.phaseT = 0; this.phaseLen = len;
    this.musicOn();
  }

  startFreeze() {
    this.phase = 'freeze'; this.phaseT = 0; this.phaseLen = GRACE_S + JUDGE_S;
    this.freezeN++;
    this.musicOff();
    sfx.freeze();
    this.stoppedAt = performance.now();
    this.clowning = this.freezeN % 2 === 0; this.beatRaccoon = false;
    say(this.clowning ? "Freeze! Don't laugh at the raccoon!" : 'Freeze!', { rate: 1 });
    for (const m of this.motion.values()) { m.sum = 0; m.n = 0; m.result = null; }
  }

  judge(now) {
    this.phase = 'show'; this.phaseT = 0; this.phaseLen = SHOW_S;
    let frozen = 0, total = 0;
    for (const pose of this.app.poses) {
      const m = this.motion.get(pose.id);
      if (!m) continue;
      total++;
      const avg = m.n ? m.sum / m.n : 0;
      m.result = avg < STILL ? 'still' : 'wiggly';
      if (m.result === 'still') frozen++;
    }
    this.score += frozen;
    const { w, h } = this.stage;
    this.beatRaccoon = this.clowning && total > 0 && frozen === total;
    if (frozen && frozen === total) {
      this.allFrozen++;
      sfx.cheer(); confetti(this.particles, this.stage, 60);
      say(this.beatRaccoon ? "You didn't laugh! You beat the raccoon!" : pick(['Great freezing!', 'You froze like a statue!', 'Super freeze!']));
      this.app.photos.snap(now);
    } else if (frozen) {
      sfx.cheer(); say('Good freezing!');
      this.app.photos.snap(now);
    } else if (this.clowning && total) {
      sfx.bonk(); raccoonSays('Hee hee! I made you wiggle!');
    } else {
      sfx.bonk(); say(pick(['Wiggly! Try again!', 'Oops, you moved! Next time!', 'Wobbly! Get ready to freeze!']));
    }
    if (!total) this.popup('Where did you go?', w / 2, h * 0.4, '#fff', 7);
  }

  // ------------------------------------------------------------------ update
  update(dt, now, pose) {
    const { w, h, unit } = this.stage;
    this.app.prompt.set(this.state === 'play' && pose ? '' : coach(pose), now);
    this.trackMotion(dt, now);

    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      this.phaseT += dt;
      if (this.phase === 'dance' && this.phaseT >= this.phaseLen) this.startFreeze();
      else if (this.phase === 'freeze') {
        if (this.phaseT > GRACE_S) {
          for (const m of this.motion.values()) if (m.fresh) { m.sum += m.level; m.n++; }
        }
        if (this.phaseT >= this.phaseLen) this.judge(now);
      } else if (this.phase === 'show' && this.phaseT >= this.phaseLen) {
        if (this.freezeN >= FREEZES) this.finish();
        else this.startDance();
      }
    }

    // Music notes fly off dancing hands.
    if (this.state === 'play' && this.phase === 'dance') {
      for (const s of this.app.hands.segments()) {
        if (s.speed > 40 && Math.random() < dt * 6) {
          this.notes.push({ e: pick(NOTES), x: s.b.x, y: s.b.y, vx: rand(-8, 8) * unit, vy: -rand(10, 20) * unit, life: 1.2, rot: rand(-0.4, 0.4) });
        }
      }
    }
    for (const n of this.notes) { n.x += n.vx * dt; n.y += n.vy * dt; n.life -= dt; }
    this.notes = this.notes.filter((n) => n.life > 0);
    this.particles = updateParticles(this.particles, dt, h * 0.4);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  /** How much each player is moving: average joint speed in shoulder-widths per second, smoothed. */
  trackMotion(dt, now) {
    for (const m of this.motion.values()) m.fresh = false;
    for (const pose of this.app.poses) {
      let m = this.motion.get(pose.id);
      if (!m) { m = { prev: null, time: 0, level: 0, sum: 0, n: 0, result: null, fresh: false }; this.motion.set(pose.id, m); }
      if (pose.time === m.time) continue;   // no new camera frame yet
      const P = pose.points;
      const sw = Math.max(0.03, Math.abs(P[LM.LEFT_SHOULDER].x - P[LM.RIGHT_SHOULDER].x));
      if (m.prev && pose.time - m.time < 300) {
        const fdt = (pose.time - m.time) / 1000;
        let sum = 0, n = 0;
        for (const i of JOINTS) {
          if (P[i].visibility < 0.5 || m.prev[i].visibility < 0.5) continue;
          sum += Math.hypot(P[i].x - m.prev[i].x, P[i].y - m.prev[i].y); n++;
        }
        if (n) {
          const v = sum / n / sw / fdt;
          m.level += (v - m.level) * Math.min(1, fdt / 0.25);
          m.fresh = true;
        }
      }
      m.prev = P.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility }));
      m.time = pose.time;
    }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.musicOff();
    this.newBest = this.score > this.best;
    if (this.newBest) { this.best = this.score; localStorage.setItem('freeze.best', String(this.best)); }
    this.app.stickers?.roundOver('freeze', { score: this.score, perfect: this.allFrozen === FREEZES });
    this.startBtn.reset(); this.startBtn.y = 0.68; this.startBtn.text = 'Touch to dance again!';
    sfx.fanfare();
    confetti(this.particles, this.stage);
    this.photo = this.app.photos.pick();
    this.app.photos.save(this.photo, 'freeze').then((f) => { this.photoSaved = !!f; });
  }

  popup(text, x, y, color, size) { this.popups.push({ text, x, y, color, size, life: 1.3 }); }

  // ------------------------------------------------------------------ draw
  draw(ctx, now, pose) {
    const { w, h, unit } = this.stage;
    const frozen = this.state === 'play' && this.phase !== 'dance';
    this.drawRoom(ctx, now, frozen);
    if (this.showSkeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.stage, p, { color: 'rgba(255,255,255,0.35)', width: 1 });

    if (this.state === 'play') {
      if (this.phase === 'dance') {
        const pulse = 1 + Math.abs(Math.sin(now / 250)) * 0.12;
        label(ctx, this.stage, 'Dance!', w / 2, h * 0.17, 12 * pulse, PARTY_COLORS[Math.floor(now / 500) % PARTY_COLORS.length]);
      } else {
        for (const p of this.app.poses) this.drawIce(ctx, p, now);
        if (this.phase === 'freeze') {
          label(ctx, this.stage, 'FREEZE!', w / 2, h * 0.17, 15, '#bdf3ff');
          const k = Math.max(0, (this.phaseT - GRACE_S) / JUDGE_S);
          if (k > 0) {   // a shrinking bar while you hold it
            const bw = w * 0.3, bx = (w - bw) / 2, by = h * 0.17 + unit * 10;
            ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, bx, by, bw, unit * 2.5, unit * 1.25); ctx.fill();
            ctx.fillStyle = '#bdf3ff'; roundRect(ctx, bx, by, Math.max(unit * 2.5, bw * (1 - k)), unit * 2.5, unit * 1.25); ctx.fill();
          }
        }
      }
    }

    if (this.state === 'play') this.drawDancers(ctx, now);

    for (const n of this.notes) {
      ctx.save(); ctx.globalAlpha = Math.min(1, n.life);
      drawEmoji(ctx, n.e, n.x, n.y, unit * 3, n.rot);
      ctx.restore();
    }
    drawParticles(ctx, this.particles);
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 2500)) this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3.5 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }
    this.drawHud(ctx, now);
  }

  /** The fox and the raccoon on either side of the dance floor. */
  drawDancers(ctx, now) {
    const { w, h, unit } = this.stage;
    const tall = unit * 27, floor = h * 0.98;
    const hop = (t) => Math.abs(Math.sin(t / 190)) * unit * 3, sway = (t) => Math.sin(t / 380) * 0.16;
    const dancing = this.phase === 'dance';
    // The fox shows how it's done: a perfect statue, stuck mid-dance.
    const t = dancing ? now : this.stoppedAt;
    drawFox(ctx, w * 0.1, floor - hop(t), tall, { pose: 'cheer', mood: 'joy', now: t, lean: sway(t) });
    if (dancing || !this.clowning) {
      drawRaccoon(ctx, w * 0.9, floor - hop(t + 95), tall, { pose: 'cheer', mood: 'laugh', now: t, lean: -sway(t) });
      return;
    }
    // Clowning: she creeps in closer, wiggling and pulling faces.
    const inK = Math.min(1, this.phaseT / 0.8), judged = this.phase === 'show';
    const x = w * (judged ? 0.8 : 0.9 - 0.1 * inK), step = Math.floor(now / 550) % 4;
    drawRaccoon(ctx, x, floor - (judged ? 0 : hop(now)), tall * 1.1, {
      now, flip: step % 2 === 1, lean: judged ? 0 : Math.sin(now / 130) * 0.2,
      pose: judged ? (this.beatRaccoon ? 'stand' : 'giggle') : ['cheer', 'giggle', 'wave', 'sneak'][step],
      mood: judged ? (this.beatRaccoon ? 'wow' : 'laugh') : ['laugh', 'wow', 'sly', 'laugh'][step],
    });
    if (!judged) label(ctx, this.stage, ['Blblbl!', 'Boop!', 'Wiggle!', 'Honk!'][step], x, floor - tall * 1.25 - unit * 2, 5, '#ff9fc8');
  }

  /** Disco lights while dancing; an icy blue room while frozen. */
  drawRoom(ctx, now, frozen) {
    const { w, h, unit } = this.stage;
    ctx.save();
    if (frozen) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(120, 200, 255, 0.45)'); g.addColorStop(1, 'rgba(200, 240, 255, 0.3)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // Frost in the corners
      for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
        const f = ctx.createRadialGradient(x, y, 0, x, y, unit * 35);
        f.addColorStop(0, 'rgba(255,255,255,0.55)'); f.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = f; ctx.fillRect(0, 0, w, h);
      }
    } else {
      ctx.fillStyle = 'rgba(40, 10, 80, 0.35)'; ctx.fillRect(0, 0, w, h);
      // Sweeping colored spotlights from the disco ball
      const bx = w / 2, by = -unit * 2;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + Math.sin(now / (900 + i * 170) + i * 1.7) * 0.9;
        const spread = 0.12, len = h * 1.3;
        ctx.fillStyle = PARTY_COLORS[i % PARTY_COLORS.length] + '30';
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a - spread) * len, by + Math.sin(a - spread) * len);
        ctx.lineTo(bx + Math.cos(a + spread) * len, by + Math.sin(a + spread) * len);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    this.drawDiscoBall(ctx, w / 2, unit * 4, unit * 5, now, frozen);
  }

  drawDiscoBall(ctx, x, y, r, now, frozen) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - r); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#9aa7b8'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const t = frozen ? 0 : now / 400, tile = r / 3;
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const lit = Math.sin(t + i * 1.3 + j * 2.1) > 0.3;
        ctx.fillStyle = lit ? (frozen ? '#e8fbff' : PARTY_COLORS[(i + j + 6) % PARTY_COLORS.length]) : '#d8e0ea';
        ctx.fillRect(x + i * tile - tile / 2 + 1, y + j * tile - tile / 2 + 1, tile - 2, tile - 2);
      }
    }
    ctx.restore();
  }

  /** An ice block around each player while they freeze; it shakes if they move. */
  drawIce(ctx, pose, now) {
    const { unit } = this.stage;
    const pts = pose.points.filter((p, i) => i <= 28 && p.visibility > 0.5).map((p) => this.stage.toScreen(p));
    if (pts.length < 4) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const pad = unit * 4;
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad * 2, y1 = Math.max(...ys) + pad;
    const m = this.motion.get(pose.id);
    const wiggle = m ? Math.min(1, m.level / (STILL * 2)) : 0;
    const shown = this.phase === 'show' ? m?.result : null;
    const shake = (this.phase === 'freeze' && this.phaseT > GRACE_S ? wiggle : 0) * Math.sin(now / 25) * unit * 0.8;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = shown === 'wiggly' ? 'rgba(255, 150, 200, 0.18)' : 'rgba(190, 240, 255, 0.28)';
    ctx.strokeStyle = shown === 'wiggly' ? 'rgba(255, 95, 162, 0.9)' : 'rgba(230, 250, 255, 0.95)';
    ctx.lineWidth = unit * 0.8;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, unit * 3); ctx.fill(); ctx.stroke();
    // Shine streaks
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = unit * 0.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0 + unit * 3, y0 + unit * 8); ctx.lineTo(x0 + unit * 6, y0 + unit * 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0 + unit * 3, y0 + unit * 14); ctx.lineTo(x0 + unit * 10, y0 + unit * 4); ctx.stroke();
    ctx.restore();
    const top = { x: (x0 + x1) / 2, y: y0 - unit * 5 };
    if (shown === 'still') {
      drawEmoji(ctx, '⭐', top.x, top.y, unit * 6 * (1 + Math.sin(now / 150) * 0.08));
      label(ctx, this.stage, 'Frozen!', top.x, top.y + unit * 9, 5, '#ffd23f');
    } else if (shown === 'wiggly') {
      drawEmoji(ctx, '🙈', top.x, top.y, unit * 5.5, Math.sin(now / 120) * 0.25);
      label(ctx, this.stage, 'Wiggly!', top.x, top.y + unit * 9, 5, '#ff5fa2');
    } else if (this.app.settings.players === 2) {
      drawEmoji(ctx, '❄️', top.x, top.y, unit * 4);
    }
  }

  drawHud(ctx, now) {
    const { w, h, unit } = this.stage;
    if (this.state === 'play') {
      label(ctx, this.stage, `⭐ ${this.score}`, scoreX(this.stage), unit * SCORE_Y, 8, '#fff', 'left');
      // One snowflake per freeze in the round, filled in as they happen.
      for (let i = 0; i < FREEZES; i++) {
        ctx.save(); ctx.globalAlpha = i < this.freezeN ? 1 : 0.3;
        drawEmoji(ctx, '❄️', w - unit * (6 + (FREEZES - 1 - i) * 6), unit * 9, unit * 2.4);
        ctx.restore();
      }
    }
    if (this.app.settings.debug) {
      let i = 0;
      for (const [id, m] of this.motion) {
        label(ctx, this.stage, `wiggle P${id + 1}: ${m.level.toFixed(2)} (still < ${STILL})`, w - unit * 4, h - unit * (12 + i++ * 5), 3.5,
          (PLAYER_COLORS[id] || PLAYER_COLORS[0]).right, 'right');
      }
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You froze ${this.score} ${this.score === 1 ? 'time' : 'times'}!`, newBest: this.newBest && this.score > 0,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
    if (this.state !== 'play' && this.best > 0) label(ctx, this.stage, `Best: ${this.best}`, w - unit * 4, unit * 6, 4.5, 'rgba(255,255,255,0.8)', 'right');
  }
}

// ---------------------------------------------------------------------------
// A small built-in dance loop (kick, clap, hi-hat, bass and a bouncy tune),
// synthesized with Web Audio. Used until the shared music player is around.
const BPM = 118;
const BASS = [131, 131, 165, 165, 175, 175, 196, 165];         // one note per beat, two bars
const TUNE = [523, 659, 784, 659, 880, 784, 659, 587, 523, 587, 659, 784, 659, 523, 587, 523];   // eighth notes

class DanceBeat {
  constructor() { this.timer = null; this.bus = null; }

  start() {
    const out = audioOut();
    if (!out || this.timer) return;
    const { ac, master } = out;
    this.ac = ac;
    this.bus = ac.createGain(); this.bus.gain.value = 0.5; this.bus.connect(master);
    this.step = 0; this.nextT = ac.currentTime + 0.05;
    const sixteenth = 60 / BPM / 4;
    this.timer = setInterval(() => {
      while (this.nextT < ac.currentTime + 0.12) { this.playStep(this.step, this.nextT); this.nextT += sixteenth; this.step++; }
    }, 25);
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer); this.timer = null;
    const bus = this.bus, t = this.ac.currentTime;
    bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + 0.05);
    setTimeout(() => bus.disconnect(), 400);
  }

  playStep(step, t) {
    const s16 = step % 16, beat = Math.floor(step / 4);
    if (s16 % 4 === 0) this.drum(t, 150, 45, 0.6, 0.18);                     // kick on every beat
    if (s16 === 4 || s16 === 12) this.noise(t, 0.12, 0.25, 1500);           // clap
    if (step % 2 === 0) this.noise(t, 0.03, 0.08, 8000);                    // hi-hat
    if (s16 % 4 === 2) this.note(t, BASS[beat % BASS.length], 'triangle', 0.22, 0.25);
    if (step % 2 === 0) {
      const n = TUNE[(step / 2) % TUNE.length];
      if ((step / 2) % 4 !== 3) this.note(t, n, 'square', 0.05, 0.14);
    }
  }

  note(t, freq, type, vol, dur) {
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + dur + 0.02);
  }

  drum(t, from, to, vol, dur) {
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + dur + 0.02);
  }

  noise(t, dur, vol, freq) {
    if (!this.noiseBuf) {
      this.noiseBuf = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = this.ac.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus); src.start(t, Math.random() * 0.5, dur + 0.02);
  }
}
