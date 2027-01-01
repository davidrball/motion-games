// Boxing test: is the camera's depth guess good enough to spot a punch at the TV?
//
// An experiment rather than a finished game (X key, not on the menu). It asks for
// punches and for moves that aren't punches, and scores the three detectors in
// punch.js on the same movements. The body positions are saved to punchtests/ on
// this computer, so the detectors can be tuned on real players afterwards.

import { PunchWatch, METHODS } from '../punch.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { drawRaccoon } from '../cast.js';
import { pick, label, tint, roundRect, drawEmoji, updateParticles, drawParticles, rand, HoldButton, PARTY_COLORS } from '../ui.js';

const MOVES = {
  left: { count: 5, punch: 'left', text: 'PUNCH! 👈', say: 'Left!' },
  right: { count: 5, punch: 'right', text: 'PUNCH! 👉', say: 'Right!' },
  wave: { count: 3, emoji: '👋', text: 'Wave to the side!', say: 'Wave!' },
  up: { count: 3, emoji: '🙌', text: 'Hands up high!', say: 'Hands up!' },
  still: { count: 2, emoji: '🧊', text: 'Stay still!', say: 'Stay still!' },
  step: { count: 2, emoji: '👣', text: 'Step closer, then back!', say: 'Step closer, then back!' },
};
const NAMES = { depth: 'Depth guess', speed: 'Hand speed (today)', shape: 'Arm shape' };
const COLORS = { depth: '#4cc9f0', speed: '#ffd23f', shape: '#8ac926' };
const MOVE_MS = 2300, GAP_MS = 1300;   // time to do a move, then to get the fists back up
const LAMP_MS = 450;
const KEEP = [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26];   // body points worth saving

/** All the moves in a random order, never the same one three times running. */
function shuffled() {
  const list = Object.entries(MOVES).flatMap(([id, m]) => Array(m.count).fill(id));
  for (let tries = 0; tries < 50; tries++) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    if (!list.some((m, i) => m === list[i - 1] && m === list[i - 2])) break;
  }
  return list;
}

/**
 * Scores per method. `trials` are { move, hits: [{ side, method }] }.
 * caught: punches seen with the right hand; wrongHand: punches where the other hand
 * fired; fooled: other moves that set it off. Exported for tests.
 */
export function scoreTrials(trials) {
  const out = {};
  for (const m of METHODS) {
    const s = out[m] = { caught: 0, punches: 0, wrongHand: 0, fooled: 0, others: 0 };
    for (const t of trials) {
      const side = MOVES[t.move].punch, hits = t.hits.filter((h) => h.method === m);
      if (side) { s.punches++; if (hits.some((h) => h.side === side)) s.caught++; if (hits.some((h) => h.side !== side)) s.wrongHand++; }
      else { s.others++; if (hits.length) s.fooled++; }
    }
  }
  return out;
}

export class BoxingTest {
  constructor(app) {
    this.app = app;
    this.music = null;   // quiet, so the instructions are easy to hear
    this.watch = new PunchWatch();
    this.startBtn = new HoldButton({ emoji: '🥊', text: 'Hold to start', x: 0.5, y: 0.26, r: 10, color: '#ff5fa2', onSelect: () => this.start() });
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.8;
    this.reset('ready');
    say('Boxing! Put your fists up, and punch at the TV when I say left or right!');
  }

  reset(state) {
    this.state = state;   // 'ready' | 'play' | 'done'
    this.trials = []; this.frames = []; this.particles = []; this.lamps = {};
    this.pow = null; this.scores = null; this.saved = null; this.lastPose = null;
    this.watch.reset();
    this.startBtn.reset();
  }

  start() {
    this.reset('play');
    this.order = shuffled();
    this.t0 = performance.now();
    this.nextAt = this.t0 + 2200;
    this.move = null;
    sfx.start();
    say('Fists up!');
  }

  onKey(k) { if (k === 'r') this.start(); }

  update(dt, now, pose) {
    this.app.prompt.set(this.state === 'done' || (this.state === 'play' && pose) ? '' : coach(pose), now);
    this.particles = updateParticles(this.particles, dt, this.stage.h * 0.5);
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 4000)) this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play' && now >= this.nextAt) {
      if (this.move) {   // that one's over: fists back up
        this.move = null;
        if (!this.order.length) { this.finish(now); return; }
        this.nextAt = now + GAP_MS;
      } else {
        this.move = { move: this.order.shift(), at: now - this.t0, hits: [] };
        this.trials.push(this.move);
        this.nextAt = now + MOVE_MS;
        say(MOVES[this.move.move].say);
      }
    }

    if (!pose || pose.time === this.lastPose) return;
    this.lastPose = pose.time;
    const v = this.app.tracker.video, aspect = v.videoWidth / v.videoHeight;
    if (this.state === 'play') this.record(pose, aspect);
    for (const hit of this.watch.feed(pose.raw, pose.world, aspect, pose.time)) this.hit(hit, now);
  }

  hit({ side, method }, now) {
    this.lamps[`${side}:${method}`] = now;
    if (this.state !== 'play' || !this.move) return;
    this.move.hits.push({ side, method, ms: Math.round(now - this.t0 - this.move.at) });
    // Any detector that means "a punch" bops the raccoon, so the test never feels unfair.
    if (method !== 'speed' && MOVES[this.move.move].punch === side && !this.move.bopped) {
      this.move.bopped = true;
      const { unit } = this.stage, at = this.pad(side);
      this.pow = { ...at, side, t: now, text: pick(['POW!', 'BAM!', 'BOP!', 'WHAM!']) };
      sfx.smash(2);
      for (let i = 0; i < 26; i++) { const a = rand(0, Math.PI * 2), sp = rand(20, 70) * unit; this.particles.push({ x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.6) * unit, color: pick(PARTY_COLORS), life: rand(0.4, 0.9) }); }
    }
  }

  record(pose, aspect) {
    const n = (x) => (x === undefined ? null : Math.round(x * 1e4) / 1e4);
    this.aspect = aspect;
    this.frames.push({
      t: Math.round(pose.time - this.t0),
      p: KEEP.map((i) => { const q = pose.raw[i]; return [n(q.x), n(q.y), n(q.z), n(q.visibility)]; }),
      w: pose.world && KEEP.map((i) => { const q = pose.world[i]; return [n(q.x), n(q.y), n(q.z)]; }),
    });
  }

  finish(now) {
    this.state = 'done'; this.doneAt = now;
    this.scores = scoreTrials(this.trials);
    this.startBtn.reset(); this.startBtn.text = 'Again';
    sfx.fanfare();
    say('Great boxing!');
    const { tracker } = this.app;
    const body = JSON.stringify({ version: 1, model: tracker.model, fps: Math.round(tracker.fps), aspect: this.aspect, points: KEEP, moveMs: MOVE_MS,
      tuning: this.watch.k, scores: this.scores, trials: this.trials, frames: this.frames });
    fetch('/punchtests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      .then((r) => { this.saved = r.ok; }, () => { this.saved = false; });
  }

  /** Where the punch pad for a hand is. The player sees a mirror, so their left is on the left. */
  pad(side) { const { w, h } = this.stage; return { x: w * (side === 'left' ? 0.2 : 0.8), y: h * 0.42 }; }

  // -------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage);
    if (this.state === 'done') this.drawScores(ctx);
    else { this.drawPads(ctx, now); this.drawLamps(ctx, now); }
    if (this.state === 'play') this.drawCue(ctx, now);
    if (this.state === 'ready') label(ctx, this.stage, 'Fists up, then punch at the TV!', w / 2, h * 0.5, 6);
    drawParticles(ctx, this.particles);
    if (this.pow && now - this.pow.t < 700) label(ctx, this.stage, this.pow.text, this.pow.x, this.pow.y - unit * 20, 13, '#ff9f1c');
    if (this.state !== 'play' && (this.state === 'ready' || now - this.doneAt > 4000)) this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3 });
  }

  drawPads(ctx, now) {
    const { unit } = this.stage;
    for (const side of ['left', 'right']) {
      const { x, y } = this.pad(side), on = this.move && MOVES[this.move.move].punch === side;
      const hit = this.pow?.side === side && now - this.pow.t < 700 ? 1 - (now - this.pow.t) / 700 : 0;
      ctx.save(); ctx.globalAlpha = on || hit || this.state === 'ready' ? 1 : 0.35;
      drawRaccoon(ctx, x, y + unit * 25, unit * 32, { pose: hit ? 'cheer' : 'stand', mood: hit ? 'laugh' : 'sly', now });
      drawEmoji(ctx, '🎯', x, y + unit * (17 - hit * 14), unit * (on ? 10 + Math.sin(now / 90) : 8), hit * 6);
      ctx.restore();
    }
  }

  drawCue(ctx, now) {
    const { w, h, unit } = this.stage;
    label(ctx, this.stage, `${this.trials.length} / 20`, w * 0.5, unit * 5, 4);
    if (!this.move) return label(ctx, this.stage, 'Fists up!', w / 2, h * 0.16, 7);
    const m = MOVES[this.move.move], pop = 1 + 0.3 * Math.max(0, 1 - (now - this.t0 - this.move.at) / 200);
    if (m.emoji) drawEmoji(ctx, m.emoji, w / 2, h * 0.3, unit * 8 * pop);
    label(ctx, this.stage, m.text, w / 2, h * 0.16, 9 * pop, m.punch ? '#ff5fa2' : '#8ac926');
  }

  /** One light per detector and hand, and a bar for how far forward the depth guess says the hand is. */
  drawLamps(ctx, now) {
    const { w, h, unit } = this.stage;
    for (const side of ['left', 'right']) {
      const x0 = side === 'left' ? unit * 5 : w - unit * 33;
      METHODS.forEach((m, i) => {
        const y = h - unit * (20 - i * 5), lit = now - (this.lamps[`${side}:${m}`] ?? -Infinity) < LAMP_MS;
        ctx.beginPath(); ctx.arc(x0, y, unit * 1.7, 0, Math.PI * 2);
        ctx.fillStyle = lit ? COLORS[m] : 'rgba(20, 10, 50, 0.55)'; ctx.fill();
        ctx.strokeStyle = COLORS[m]; ctx.lineWidth = unit * 0.4; ctx.stroke();
        label(ctx, this.stage, NAMES[m], x0 + unit * 3, y, 2.8, lit ? COLORS[m] : '#fff', 'left');
      });
      const d = Math.max(0, Math.min(1, (this.watch.now?.[side]?.depth ?? 0) / 0.6)), bw = unit * 28;
      ctx.fillStyle = 'rgba(20, 10, 50, 0.55)'; roundRect(ctx, x0 - unit * 1.7, h - unit * 5.5, bw, unit * 2, unit); ctx.fill();
      ctx.fillStyle = COLORS.depth; roundRect(ctx, x0 - unit * 1.7, h - unit * 5.5, Math.max(unit * 2, bw * d), unit * 2, unit); ctx.fill();
    }
  }

  drawScores(ctx) {
    const { w, h, unit } = this.stage;
    const bw = Math.min(w * 0.94, unit * 122), bx = (w - bw) / 2, by = h * 0.46, col = (k) => bx + bw * k;
    ctx.fillStyle = 'rgba(30, 10, 70, 0.8)'; roundRect(ctx, bx, by, bw, h * 0.46, unit * 3); ctx.fill();
    label(ctx, this.stage, 'Punches caught', col(0.55), by + unit * 5, 3.6);
    label(ctx, this.stage, 'Fooled by other moves', col(0.83), by + unit * 5, 3.6);
    METHODS.forEach((m, i) => {
      const s = this.scores[m], y = by + unit * (13 + i * 8.5);
      label(ctx, this.stage, NAMES[m], col(0.03), y, 4.4, COLORS[m], 'left');
      label(ctx, this.stage, `${s.caught} of ${s.punches}`, col(0.55), y, 5.5);
      label(ctx, this.stage, `${s.fooled} of ${s.others}`, col(0.83), y, 5.5);
    });
    const note = this.saved === null ? 'Saving…' : this.saved ? 'Saved on this computer' : "Couldn't save the results (is play.bat up to date and restarted?)";
    label(ctx, this.stage, note, w / 2, by + unit * 41, 3);
  }
}
