// First Sound: a big letter in the middle and the question "What starts with B?"
// Picture cards sit around the edges (a bear, a cat, a fish...). Carry the one
// that starts with that letter to the big letter. The game says each picture's
// name when it's picked up, and explains when one doesn't fit.

import { FONT } from '../theme.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say } from '../speech.js';
import { TileThief } from '../pranks.js';
import { drawResults } from '../photo.js';
import { makeTile, updateTiles, edgeSpots, drawOrder, tileScale } from '../grab.js';
import { rand, pick, label, tint, drawEmoji, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS } from '../ui.js';

const ROUNDS = 6;
const CARD = 7;   // stage units

// Letter sounds, spelled so the computer voice says them sensibly.
const SOUNDS = {
  B: 'buh', C: 'kuh', D: 'duh', F: 'fuh', G: 'guh', H: 'huh', K: 'kuh', L: 'luh', M: 'muh',
  P: 'puh', R: 'ruh', S: 'suh', T: 'tuh', W: 'wuh', Z: 'zuh',
};
// C and K make the same sound here, so never use one as a decoy for the other.
const SAME_SOUND = { C: 'K', K: 'C' };

// Pictures by first letter. Only words that start with the plain letter sound
// (no "ch", "sh", "th"), and things a 4-year-old will recognise.
const PICTURES = {
  B: [['ball', '⚽'], ['bus', '🚌'], ['bear', '🐻'], ['bee', '🐝'], ['banana', '🍌'], ['boat', '⛵'], ['bike', '🚲'], ['bird', '🐦'], ['book', '📖']],
  C: [['cat', '🐱'], ['car', '🚗'], ['cake', '🎂'], ['cow', '🐮'], ['corn', '🌽'], ['cookie', '🍪']],
  D: [['dog', '🐶'], ['duck', '🦆'], ['drum', '🥁'], ['door', '🚪'], ['dinosaur', '🦕']],
  F: [['fish', '🐟'], ['frog', '🐸'], ['fox', '🦊'], ['fire', '🔥'], ['flower', '🌸']],
  G: [['goat', '🐐'], ['gift', '🎁'], ['grapes', '🍇'], ['guitar', '🎸'], ['gorilla', '🦍']],
  H: [['hat', '🎩'], ['horse', '🐴'], ['house', '🏠'], ['heart', '❤️'], ['hen', '🐔']],
  K: [['key', '🔑'], ['kite', '🪁'], ['kangaroo', '🦘'], ['koala', '🐨']],
  L: [['lion', '🦁'], ['leaf', '🍃'], ['lemon', '🍋'], ['ladybug', '🐞'], ['lollipop', '🍭']],
  M: [['moon', '🌙'], ['monkey', '🐵'], ['mouse', '🐭'], ['milk', '🥛'], ['mushroom', '🍄']],
  P: [['pig', '🐷'], ['pizza', '🍕'], ['panda', '🐼'], ['pear', '🍐'], ['penguin', '🐧']],
  R: [['rabbit', '🐰'], ['rainbow', '🌈'], ['rocket', '🚀'], ['robot', '🤖'], ['rose', '🌹']],
  S: [['sun', '☀️'], ['snake', '🐍'], ['sock', '🧦'], ['star', '⭐'], ['snail', '🐌'], ['strawberry', '🍓']],
  T: [['tree', '🌳'], ['tiger', '🐯'], ['train', '🚂'], ['turtle', '🐢'], ['tomato', '🍅']],
  W: [['whale', '🐳'], ['watermelon', '🍉'], ['worm', '🪱'], ['wolf', '🐺']],
  Z: [['zebra', '🦓'], ['zero', '0️⃣']],
};
const LETTERS = Object.keys(PICTURES).filter((l) => l !== 'Z');   // Z has too few pictures to be a question

export class SoundGame {
  constructor(app) {
    this.app = app;
    this.startBtn = new HoldButton({ emoji: '🐝', text: 'Touch to start!', x: 0.5, y: 0.62, r: 10, color: '#ff9f1c', onSelect: () => this.startRound() });
    this.recent = [];
    this.thief = new TileThief(app, 'picture');
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.6;
    this.state = 'ready';
    this.thief.clear();
    this.tiles = []; this.particles = []; this.letter = null;
    this.startBtn.reset(); this.startBtn.y = 0.62; this.startBtn.text = 'Touch to start!';
    say("Let's find first sounds!");
  }

  exit() { window.speechSynthesis?.cancel(); }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 'n' && this.state === 'play') this.nextQuestion();
  }

  startRound() {
    this.state = 'play'; this.done = 0;
    this.app.photos.clear();
    sfx.start();
    this.nextQuestion();
  }

  nextQuestion() {
    let pool = LETTERS.filter((l) => !this.recent.includes(l));
    const letter = pick(pool.length ? pool : LETTERS);
    this.recent = [...this.recent, letter].slice(-5);
    this.letter = letter; this.solvedAt = null;
    const answer = pick(PICTURES[letter]);
    // Three decoys from three other letters that don't sound the same.
    const others = Object.keys(PICTURES).filter((l) => l !== letter && l !== SAME_SOUND[letter]).sort(() => Math.random() - 0.5).slice(0, 3);
    const cards = [answer, ...others.map((l) => pick(PICTURES[l]))].sort(() => Math.random() - 0.5);
    const spots = edgeSpots(this.stage, cards.length, rand);
    this.tiles = cards.map(([word, emoji], i) => makeTile({ word, emoji, home: spots[i], right: word === answer[0] }));
    this.thief.plan(this.done === 1 || this.done === 4);
    this.ask();
  }

  ask() { say(`What starts with ${this.letter}? ${SOUNDS[this.letter]}, ${SOUNDS[this.letter]}.`, { rate: 0.8 }); }

  get target() { return { x: this.stage.w / 2, y: this.stage.h * 0.5, r: this.stage.unit * 12 }; }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.app.prompt.set(coach(pose), now);
    if (this.state !== 'play') this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      this.thief.update(dt, now, this.tiles);
      if (this.solvedAt === null) {
        updateTiles(this.tiles, this.app.hands, dt, now, {
          radius: unit * CARD,
          onPickup: (t) => say(t.word, { rate: 0.9 }),
          onCarry: (t) => {
            const g = this.target;
            if (Math.hypot(t.x - g.x, t.y - g.y) > g.r) return null;
            if (t.right) { t.x = g.x; t.y = g.y; this.solved(t, now); return 'accept'; }
            const first = t.word[0].toUpperCase();
            say(`${t.word} starts with ${first}. ${SOUNDS[first] || ''}. Try another one!`, { rate: 0.85 });
            return 'reject';
          },
        });
      } else if (now - this.solvedAt > 4000) {
        this.done++;
        if (this.done >= ROUNDS) this.finish(); else this.nextQuestion();
      }
    }
    this.particles = updateParticles(this.particles, dt, h * 0.5);
  }

  solved(t, now) {
    this.thief.leave();
    this.solvedAt = now; this.solvedWord = t.word;
    this.app.photos.snap(now);
    sfx.cheer();
    say(`Yes! ${t.word} starts with ${this.letter}! ${SOUNDS[this.letter]}, ${t.word}!`, { rate: 0.85 });
    const { unit } = this.stage;
    const g = this.target;
    for (let i = 0; i < 36; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 55) * unit;
      this.particles.push({ x: g.x, y: g.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.5) * unit, color: pick(PARTY_COLORS), life: rand(0.5, 1.1) });
    }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.thief.clear();
    this.tiles = []; this.letter = null;
    sfx.fanfare();
    confetti(this.particles, this.stage);
    say('You found all the first sounds! Amazing!');
    this.photo = this.app.photos.pick(); this.photoSaved = false;
    this.app.stickers.roundOver('sounds');
    this.app.photos.save(this.photo, 'sounds').then((f) => { this.photoSaved = !!f; });
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch to play again!';
  }

  // -------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(255, 220, 240, 0.35)', 'rgba(220, 200, 255, 0.3)');

    if (this.state === 'play' && this.letter) {
      label(ctx, this.stage, `What starts with ${this.letter}?`, w / 2, h * 0.17, 8, '#fff');
      // The big letter: the place to bring the right picture.
      const g = this.target;
      const done = this.solvedAt !== null;
      const pulse = done ? 1 + Math.abs(Math.sin((now - this.solvedAt) / 150)) * 0.1 : 1 + Math.sin(now / 500) * 0.03;
      ctx.save();
      ctx.fillStyle = done ? 'rgba(255, 230, 120, 0.85)' : 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.setLineDash([unit * 2, unit * 1.4]); ctx.lineWidth = unit * 0.7; ctx.strokeStyle = '#ff9f1c'; ctx.stroke();
      ctx.restore();
      label(ctx, this.stage, `${this.letter}${this.letter.toLowerCase()}`, g.x, g.y + unit, 13 * pulse, '#ff5fa2');
      if (done) label(ctx, this.stage, this.solvedWord, g.x, g.y + g.r + unit * 5, 6, '#ffd23f');

      this.thief.draw(ctx, now);
      for (const t of drawOrder(this.tiles)) this.drawCard(ctx, t, now);
      this.thief.drawFront(ctx, now);
    }

    drawParticles(ctx, this.particles);
    if (this.state !== 'play') this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3 });

    if (this.state === 'ready') {
      label(ctx, this.stage, 'First Sound!', w / 2, h * 0.2, 12, '#ff9f1c');
      label(ctx, this.stage, 'Bb → 🐻 🚌 ⚽', w / 2, h * 0.37, 7, '#fff');
    }
    if (this.state === 'play') {
      for (let i = 0; i < ROUNDS; i++) {
        ctx.save(); ctx.globalAlpha = i < this.done ? 1 : 0.25;
        drawEmoji(ctx, '⭐', w / 2 + (i - (ROUNDS - 1) / 2) * unit * 6.5, unit * 4, unit * 2.5);
        ctx.restore();
      }
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You found ${ROUNDS} first sounds!`, newBest: false, sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
  }

  drawCard(ctx, t, now) {
    const { unit } = this.stage;
    const r = unit * CARD * tileScale(t);
    const shake = t.wiggle * Math.sin(now / 30) * unit * 1.2;
    ctx.save();
    ctx.translate(t.x + shake, t.y);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = unit * 1.2;
    ctx.fillStyle = '#fffdf6';
    roundRect(ctx, -r, -r, r * 2, r * 2, r * 0.25); ctx.fill();
    ctx.restore();
    drawEmoji(ctx, t.emoji, t.x + shake, t.y - r * 0.12, r * 0.62);
    // The word, small, under the picture (nice for grown-ups and early readers).
    ctx.save();
    ctx.font = `bold ${Math.round(r * 0.28)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#2b1d6b';
    ctx.fillText(t.word, t.x + shake, t.y + r * 0.72);
    ctx.restore();
  }
}
