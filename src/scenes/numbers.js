// Number Pop: an addition problem shown with pictures you can count
// ("3 apples + 2 apples = ?"). Number tiles sit around the edges; carry the
// right one to the ? box. When it's right, the pictures bounce one by one
// while the game counts them out loud.

import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { TileThief } from '../pranks.js';
import { drawResults } from '../photo.js';
import { makeTile, updateTiles, edgeSpots, drawOrder, tileScale } from '../grab.js';
import { rand, pick, label, tint, drawEmoji, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS } from '../ui.js';

const PROBLEMS_PER_ROUND = 5;
const TILE = 6.5;   // stage units
const THINGS = ['🍎', '🍌', '🐥', '⭐', '🍓', '🐟', '🎈', '🍪', '🚗', '🐞', '🌸', '🧁'];
const NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const TILE_COLORS = ['#ff5fa2', '#4cc9f0', '#8ac926', '#ff9f1c', '#9b5de5'];

export class NumberGame {
  constructor(app) {
    this.app = app;
    this.startBtn = new HoldButton({ emoji: '🔢', text: 'Touch to start!', x: 0.5, y: 0.6, r: 10, color: '#8ac926', onSelect: () => this.startRound() });
    this.thief = new TileThief(app, 'number');
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.6;
    this.state = 'ready';
    this.thief.clear();
    this.tiles = []; this.particles = []; this.problem = null;
    this.startBtn.reset(); this.startBtn.y = 0.6; this.startBtn.text = 'Touch to start!';
    say("Let's count and add!");
  }

  exit() { window.speechSynthesis?.cancel(); }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 'n' && this.state === 'play') this.nextProblem();
  }

  startRound() {
    this.state = 'play'; this.done = 0;
    this.app.photos.clear();
    sfx.start();
    this.nextProblem();
  }

  nextProblem() {
    const max = this.done < 2 ? 5 : 10;            // start with small sums
    const sum = Math.floor(rand(2, max + 1));
    const a = Math.floor(rand(1, sum));
    const b = sum - a;
    this.problem = { a, b, sum, thing: pick(THINGS) };
    this.solvedAt = null; this.wrongAt = null;
    const choices = new Set([sum]);
    while (choices.size < 4) {
      const c = sum + pick([-2, -1, 1, 2, 3]);
      if (c >= 1 && c <= 10) choices.add(c);
    }
    const nums = [...choices].sort(() => Math.random() - 0.5);
    const spots = edgeSpots(this.stage, nums.length, rand);
    this.tiles = nums.map((n, i) => makeTile({ n, home: spots[i], color: TILE_COLORS[i % TILE_COLORS.length] }));
    this.thief.plan(this.done === 1 || this.done === 3);
    say(`What is ${NAMES[a]} plus ${NAMES[b]}?`);
  }

  get box() { return { x: this.stage.w / 2, y: this.stage.h * 0.72, r: this.stage.unit * TILE * 1.3 }; }

  // Where each counted picture sits: the first group on the left, the second on the right.
  itemPositions() {
    const { w, h, unit } = this.stage;
    const { a, b } = this.problem;
    const s = unit * 9;
    const group = (n, cx) => Array.from({ length: n }, (_, i) => {
      const cols = Math.min(n, n > 6 ? 4 : 3), row = Math.floor(i / cols), col = i % cols;
      const rowCount = Math.min(cols, n - row * cols);
      return { x: cx + (col - (rowCount - 1) / 2) * s, y: h * 0.42 + (row - (Math.ceil(n / cols) - 1) / 2) * s };
    });
    return [...group(a, w * 0.33), ...group(b, w * 0.67)];
  }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.app.prompt.set(coach(pose), now);
    if (this.state !== 'play') this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      this.thief.update(dt, now, this.tiles);
      if (this.solvedAt === null) {
        updateTiles(this.tiles, this.app.hands, dt, now, {
          radius: unit * TILE,
          onPickup: (t) => say(NAMES[t.n], { rate: 0.9 }),
          onCarry: (t) => {
            const b = this.box;
            if (Math.hypot(t.x - b.x, t.y - b.y) > b.r) return null;
            if (t.n === this.problem.sum) { t.x = b.x; t.y = b.y; this.solved(now); return 'accept'; }
            this.wrongAt = now;
            say(`That's ${NAMES[t.n]}. Let's count them again!`);
            return 'reject';
          },
        });
      } else if (now - this.solvedAt > 1500 + this.problem.sum * 550 + 1800) {
        this.done++;
        if (this.done >= PROBLEMS_PER_ROUND) this.finish(); else this.nextProblem();
      }
    }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
  }

  solved(now) {
    this.thief.leave();
    const { a, b, sum } = this.problem;
    this.solvedAt = now;
    this.app.photos.snap(now);
    sfx.cheer();
    const count = NAMES.slice(1, sum + 1).join(', ');
    say(`Yes! ${count}. ${NAMES[a]} plus ${NAMES[b]} is ${NAMES[sum]}!`, { rate: 0.8 });
    this.burst(this.box.x, this.box.y, 30);
  }

  burst(x, y, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) {
      const ang = rand(0, Math.PI * 2), sp = rand(15, 50) * unit;
      this.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: rand(0.6, 1.5) * unit, color: pick(PARTY_COLORS), life: rand(0.5, 1.1) });
    }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.thief.clear();
    this.tiles = []; this.problem = null;
    sfx.fanfare();
    confetti(this.particles, this.stage);
    say(`You solved ${NAMES[PROBLEMS_PER_ROUND]} problems! Great counting!`);
    this.photo = this.app.photos.pick(); this.photoSaved = false;
    this.app.stickers.roundOver('numbers');
    this.app.photos.save(this.photo, 'numbers').then((f) => { this.photoSaved = !!f; });
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch to play again!';
  }

  // -------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(200, 255, 220, 0.35)', 'rgba(150, 220, 255, 0.3)');

    if (this.state === 'play' && this.problem) {
      const { a, b, sum, thing } = this.problem;
      // Panel behind the pictures.
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      roundRect(ctx, w * 0.17, h * 0.26, w * 0.66, h * 0.33, unit * 4); ctx.fill();

      // The pictures. After solving, they bounce one at a time as they're counted.
      const counting = this.solvedAt !== null ? Math.floor((now - this.solvedAt - 900) / 550) : -1;
      this.itemPositions().forEach((p, i) => {
        const active = i === counting;
        const hop = active ? unit * 2.5 : 0;
        drawEmoji(ctx, thing, p.x, p.y - hop, unit * (active ? 4.8 : 3.9));
        if (counting >= i) label(ctx, this.stage, String(i + 1), p.x, p.y + unit * 5, 3, '#2b1d6b');
      });
      label(ctx, this.stage, '+', w / 2, h * 0.42, 12, '#ff5fa2');

      // The sum written out.
      const answer = this.solvedAt !== null ? String(sum) : '?';
      label(ctx, this.stage, `${a} + ${b} = ${answer}`, w / 2, h * 0.15, 11, '#fff');

      // Answer box.
      const bx = this.box;
      ctx.save();
      ctx.fillStyle = this.solvedAt !== null ? 'rgba(255,230,120,0.7)' : 'rgba(255,255,255,0.45)';
      roundRect(ctx, bx.x - bx.r, bx.y - bx.r, bx.r * 2, bx.r * 2, bx.r * 0.3); ctx.fill();
      ctx.setLineDash([unit * 1.5, unit * 1]); ctx.lineWidth = unit * 0.6; ctx.strokeStyle = 'rgba(40,20,90,0.7)'; ctx.stroke();
      ctx.restore();
      if (this.solvedAt === null) label(ctx, this.stage, '?', bx.x, bx.y + unit * 0.5, 10, 'rgba(40,20,90,0.6)');

      this.thief.draw(ctx, now);
      for (const t of drawOrder(this.tiles)) this.drawTile(ctx, t, now);
      this.thief.drawFront(ctx, now);
    }

    drawParticles(ctx, this.particles);
    if (this.state !== 'play') this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3 });

    if (this.state === 'ready') {
      label(ctx, this.stage, 'Number Pop!', w / 2, h * 0.2, 12, '#8ac926');
      label(ctx, this.stage, '🍎🍎 + 🍎 = 3', w / 2, h * 0.36, 7, '#fff');
    }
    if (this.state === 'play') {
      for (let i = 0; i < PROBLEMS_PER_ROUND; i++) {
        ctx.save(); ctx.globalAlpha = i < this.done ? 1 : 0.25;
        drawEmoji(ctx, '⭐', w / 2 + (i - (PROBLEMS_PER_ROUND - 1) / 2) * unit * 7, unit * 4, unit * 2.5);
        ctx.restore();
      }
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You solved ${PROBLEMS_PER_ROUND} problems!`, newBest: false, sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
  }

  drawTile(ctx, t, now) {
    const { unit } = this.stage;
    const r = unit * TILE * tileScale(t);
    const shake = t.wiggle * Math.sin(now / 30) * unit * 1.2;
    ctx.save();
    ctx.translate(t.x + shake, t.y);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = unit * 1.2;
    ctx.fillStyle = t.color;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = unit * 0.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.restore();
    label(ctx, this.stage, String(t.n), t.x + shake, t.y + r * 0.08, (r / unit) * 1.35, '#fff');
  }
}
