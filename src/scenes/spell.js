// Spell It: a picture (like a cat) with the word spelled out underneath in
// dashed outline letters. Letter tiles sit around the edges of the screen;
// touch one to pick it up, carry it to the matching outline, and it snaps in.
// The game says the word, says each letter as you pick it up, and spells the
// whole word out loud when it's done. Wrong letters just bounce home.

import { FONT } from '../theme.js';
import { sfx } from '../audio.js';
import { coach } from '../coach.js';
import { say, letterName } from '../speech.js';
import { TileThief } from '../pranks.js';
import { drawResults } from '../photo.js';
import { rand, pick, label, tint, drawEmoji, confetti, updateParticles, drawParticles, roundRect, HoldButton, PARTY_COLORS } from '../ui.js';

const WORDS_PER_ROUND = 5;
const TILE = 6.2;            // letter tile radius, in stage units
const PICKUP_MS = 250;       // hand must rest on a tile this long to pick it up (stops accidental grabs)
const LOST_HAND_MS = 700;    // a carried letter goes home if the hand disappears this long
const TILE_COLORS = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#8ac926', '#ff9f1c', '#9b5de5'];

// Short words with pictures. Kept to words a 4-year-old knows.
const WORDS = [
  ['OX', '🐂'], ['UP', '⬆️'], ['HI', '👋'],
  ['CAT', '🐱'], ['DOG', '🐶'], ['PIG', '🐷'], ['COW', '🐮'], ['BEE', '🐝'], ['FOX', '🦊'], ['OWL', '🦉'],
  ['ANT', '🐜'], ['BAT', '🦇'], ['HEN', '🐔'], ['SUN', '☀️'], ['BUS', '🚌'], ['CAR', '🚗'], ['HAT', '🎩'],
  ['EGG', '🥚'], ['KEY', '🔑'], ['BED', '🛏️'], ['BOX', '📦'], ['PIE', '🥧'], ['VAN', '🚐'],
  ['FISH', '🐟'], ['FROG', '🐸'], ['DUCK', '🦆'], ['BEAR', '🐻'], ['LION', '🦁'], ['CAKE', '🎂'], ['BALL', '⚽'],
  ['MOON', '🌙'], ['STAR', '⭐'], ['TREE', '🌳'], ['BOAT', '⛵'], ['BIKE', '🚲'], ['MILK', '🥛'], ['SHOE', '👟'],
  ['BOOK', '📖'], ['DOOR', '🚪'], ['RAIN', '🌧️'], ['CORN', '🌽'], ['SOCK', '🧦'], ['SNOW', '❄️'], ['GIFT', '🎁'],
];
const ALPHABET = 'ABCDEFGHIJKLMNOPRSTUVWY';   // decoys (skipping Q, X, Z, which are confusing extras)

export class SpellGame {
  constructor(app) {
    this.app = app;
    this.startBtn = new HoldButton({ emoji: '🔤', text: 'Touch to start spelling!', x: 0.5, y: 0.55, r: 10, color: '#4cc9f0', onSelect: () => this.startRound() });
    this.recentWords = [];
    this.thief = new TileThief(app, 'letter');
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 0.6;
    this.state = 'ready';
    this.thief.clear();
    this.tiles = []; this.slots = []; this.particles = []; this.popups = []; this.word = null;
    this.startBtn.reset(); this.startBtn.y = 0.55; this.startBtn.text = 'Touch to start spelling!';
    say('Let\'s spell! Touch the letters button to start.');
  }

  exit() { window.speechSynthesis?.cancel(); }

  onKey(k) {
    if (k === 'r') this.startRound();
    if (k === 'n' && this.state === 'play') this.nextWord();   // grown-up skip
  }

  startRound() {
    this.state = 'play';
    this.done = 0;
    this.app.photos.clear();
    sfx.start();
    this.nextWord();
  }

  pickWord() {
    // Mostly three-letter words, with some two- and four-letter ones mixed in.
    const lenWanted = pick([2, 3, 3, 3, 4, 4]);
    let pool = WORDS.filter(([w]) => w.length === lenWanted && !this.recentWords.includes(w));
    if (!pool.length) pool = WORDS.filter(([w]) => !this.recentWords.includes(w));
    const choice = pick(pool);
    this.recentWords = [...this.recentWords, choice[0]].slice(-12);
    return choice;
  }

  nextWord() {
    const { w, h, unit } = this.stage;
    const [word, emoji] = this.pickWord();
    this.word = word; this.emoji = emoji;
    this.wordDoneAt = null;
    // Outline slots across the middle.
    const gap = unit * TILE * 2.6;
    const x0 = w / 2 - (gap * (word.length - 1)) / 2;
    this.slots = [...word].map((ch, i) => ({ ch, x: x0 + gap * i, y: h * 0.62, filled: null }));
    // Tiles around the edges: the word's letters plus a few decoys, shuffled into spots.
    const decoys = [];
    while (decoys.length < Math.min(4, word.length + 1)) {
      const c = pick([...ALPHABET]);
      if (!word.includes(c) && !decoys.includes(c)) decoys.push(c);
    }
    const letters = [...word, ...decoys].sort(() => Math.random() - 0.5);
    const spots = this.edgeSpots(letters.length);
    this.tiles = letters.map((ch, i) => ({
      ch, home: spots[i], x: spots[i].x, y: spots[i].y, color: TILE_COLORS[i % TILE_COLORS.length],
      heldBy: null, hoverMs: 0, placed: false, wiggle: 0,
    }));
    this.thief.plan(this.done === 1 || this.done === 3);
    this.say(`Can you spell ${word.toLowerCase()}?`);
  }

  /** Spread positions down the left and right sides and along the top corners. */
  edgeSpots(n) {
    const { w, h } = this.stage;
    const all = [
      [0.1, 0.32], [0.1, 0.52], [0.1, 0.72], [0.9, 0.32], [0.9, 0.52], [0.9, 0.72],
      [0.24, 0.2], [0.76, 0.2], [0.22, 0.88], [0.78, 0.88], [0.4, 0.9], [0.6, 0.9],
    ].sort(() => Math.random() - 0.5);
    return all.slice(0, n).map(([x, y]) => ({ x: (x + rand(-0.015, 0.015)) * w, y: (y + rand(-0.02, 0.02)) * h }));
  }

  say(text) { say(text); }

  // -------------------------------------------------------------------------
  update(dt, now, pose) {
    const { h, unit } = this.stage;
    this.app.prompt.set(coach(pose), now);
    if (this.state !== 'play') this.startBtn.update(dt, this.app.hands, this.stage);

    if (this.state === 'play') {
      const hands = this.app.hands.segments();
      const handKey = (s) => `${s.player}:${s.side}`;
      const handsNow = new Map(hands.map((s) => [handKey(s), s.b]));
      const reach = unit * TILE;
      this.thief.update(dt, now, this.tiles);

      for (const t of this.tiles) {
        if (t.placed) continue;
        if (t.heldBy) {
          const p = handsNow.get(t.heldBy);
          if (p) {
            t.lastSeen = now;
            t.x += (p.x - t.x) * Math.min(1, dt * 20); t.y += (p.y - t.y) * Math.min(1, dt * 20);
            this.tryDrop(t, now);
          } else if (now - (t.lastSeen ??= now) > LOST_HAND_MS) {
            t.heldBy = null;   // hand went missing: the letter floats home
          }
        } else {
          // Ease back home when not held.
          t.x += (t.home.x - t.x) * Math.min(1, dt * 6); t.y += (t.home.y - t.y) * Math.min(1, dt * 6);
          if (t.stolen) continue;   // the raccoon has it
          // Pick up: a free hand resting on the tile.
          const busy = new Set(this.tiles.filter((o) => o.heldBy).map((o) => o.heldBy));
          const hand = hands.find((s) => !busy.has(handKey(s)) && Math.hypot(s.b.x - t.x, s.b.y - t.y) < reach + unit * 3);
          t.hoverMs = hand ? t.hoverMs + dt * 1000 : 0;
          if (hand && t.hoverMs >= PICKUP_MS) {
            t.heldBy = handKey(hand); t.lastSeen = now; t.hoverMs = 0;
            sfx.tick();
            say(letterName(t.ch), { rate: 0.9 });
          }
        }
        t.wiggle = Math.max(0, t.wiggle - dt * 2.5);
      }

      if (this.wordDoneAt === null && this.slots.every((s) => s.filled)) this.wordComplete(now);
      if (this.wordDoneAt !== null && now - this.wordDoneAt > 4200) {
        this.done++;
        if (this.done >= WORDS_PER_ROUND) this.finish(); else this.nextWord();
      }
    }

    this.particles = updateParticles(this.particles, dt, h * 0.5);
    for (const p of this.popups) { p.y -= unit * 5 * dt; p.life -= dt; }
    this.popups = this.popups.filter((p) => p.life > 0);
  }

  tryDrop(t, now) {
    const { unit } = this.stage;
    for (const s of this.slots) {
      if (s.filled || Math.hypot(t.x - s.x, t.y - s.y) > unit * TILE * 1.3) continue;
      if (s.ch === t.ch) {
        s.filled = t; t.placed = true; t.heldBy = null; t.x = s.x; t.y = s.y;
        sfx.pop(this.slots.filter((x) => x.filled).length + 2);
        this.burst(s.x, s.y, 10);
      } else if (!t.bounced || now - t.bounced > 800) {
        // Wrong letter for this spot: a little wiggle and it goes back home.
        t.bounced = now; t.wiggle = 1; t.heldBy = null;
        sfx.bonk();
      }
      return;
    }
  }

  wordComplete(now) {
    this.wordDoneAt = now;
    this.thief.leave();
    this.app.photos.snap(now);
    sfx.cheer();
    const spelled = [...this.word].map(letterName).join(', ');
    say(`${spelled}. ${this.word.toLowerCase()}! Great job!`, { rate: 0.8 });
    const { w, h } = this.stage;
    this.burst(w / 2, h * 0.33, 40);
    this.popups.push({ text: pick(['Great job!', 'You did it!', 'Super speller!', 'Hooray!']), x: w / 2, y: h * 0.82, size: 8, life: 2.5, color: '#ffd23f' });
  }

  burst(x, y, n) {
    const { unit } = this.stage;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(15, 50) * unit;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.6, 1.5) * unit, color: pick(PARTY_COLORS), life: rand(0.5, 1.1) });
    }
  }

  finish() {
    this.state = 'done'; this.doneAt = performance.now();
    this.thief.clear();
    this.tiles = []; this.slots = []; this.word = null;
    sfx.fanfare();
    confetti(this.particles, this.stage);
    say(`You spelled ${WORDS_PER_ROUND} words! Amazing!`);
    this.photo = this.app.photos.pick();
    this.photoSaved = false;
    this.app.stickers.roundOver('spell');
    this.app.photos.save(this.photo, 'spell').then((f) => { this.photoSaved = !!f; });
    this.startBtn.reset(); this.startBtn.y = 0.72; this.startBtn.text = 'Touch to spell more!';
  }

  // -------------------------------------------------------------------------
  draw(ctx, now) {
    const { w, h, unit } = this.stage;
    tint(ctx, this.stage, 'rgba(255, 240, 200, 0.35)', 'rgba(255, 200, 150, 0.3)');

    if (this.state === 'play' && this.word) {
      // Picture card.
      const done = this.wordDoneAt !== null;
      const bounce = done ? 1 + Math.abs(Math.sin((now - this.wordDoneAt) / 150)) * 0.15 : 1 + Math.sin(now / 700) * 0.03;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      roundRect(ctx, w / 2 - unit * 15, h * 0.33 - unit * 14, unit * 30, unit * 28, unit * 4); ctx.fill();
      ctx.restore();
      drawEmoji(ctx, this.emoji, w / 2, h * 0.33, unit * 11 * bounce);

      // Slots: shaded boxes with dashed outline letters.
      for (const s of this.slots) {
        const r = unit * TILE * 1.15;
        ctx.save();
        ctx.fillStyle = s.filled ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.3)';
        roundRect(ctx, s.x - r, s.y - r, r * 2, r * 2, r * 0.3); ctx.fill();
        if (!s.filled) {
          ctx.font = `bold ${Math.round(unit * TILE * 1.7)}px ${FONT}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.setLineDash([unit * 1.2, unit * 0.9]); ctx.lineWidth = unit * 0.45; ctx.strokeStyle = 'rgba(40, 20, 90, 0.75)';
          ctx.strokeText(s.ch, s.x, s.y + unit * 0.5);
          ctx.fillStyle = 'rgba(40, 20, 90, 0.08)'; ctx.fillText(s.ch, s.x, s.y + unit * 0.5);
        }
        ctx.restore();
      }

      // Tiles (held ones last, so they're on top).
      const order = [...this.tiles].sort((a, b) => (a.heldBy ? 1 : 0) - (b.heldBy ? 1 : 0));
      this.thief.draw(ctx, now);
      for (const t of order) this.drawTile(ctx, t, now, done);
      this.thief.drawFront(ctx, now);
    }

    drawParticles(ctx, this.particles);
    if (this.state !== 'play') this.startBtn.draw(ctx, this.stage, now);
    this.app.hands.draw(ctx, now, { radius: 3 });
    for (const p of this.popups) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2);
      label(ctx, this.stage, p.text, p.x, p.y, p.size, p.color);
      ctx.restore();
    }

    if (this.state === 'ready') {
      label(ctx, this.stage, 'Spell It!', w / 2, h * 0.2, 12, '#ff5fa2');
      drawEmoji(ctx, '🐱', w * 0.3, h * 0.33, unit * 7, Math.sin(now / 500) * 0.1);
      drawEmoji(ctx, '🔤', w * 0.7, h * 0.33, unit * 7, -Math.sin(now / 500) * 0.1);
    }
    if (this.state === 'play') {
      // Progress: a star for each word spelled this round.
      for (let i = 0; i < WORDS_PER_ROUND; i++) {
        ctx.save(); ctx.globalAlpha = i < this.done ? 1 : 0.25;
        drawEmoji(ctx, '⭐', w / 2 + (i - (WORDS_PER_ROUND - 1) / 2) * unit * 7, unit * 6, unit * 3);
        ctx.restore();
      }
    }
    if (this.state === 'done') {
      drawResults(ctx, this.app, { line: `You spelled ${WORDS_PER_ROUND} words!`, newBest: false,
        sinceMs: now - this.doneAt, photo: this.photo, saved: this.photoSaved });
    }
  }

  drawTile(ctx, t, now, glow) {
    const { unit } = this.stage;
    const r = unit * TILE * (t.heldBy ? 1.12 : 1);
    const shake = t.wiggle * Math.sin(now / 30) * unit * 1.2;
    const hover = t.hoverMs > 0 ? 1 + (t.hoverMs / PICKUP_MS) * 0.12 : 1;
    ctx.save();
    ctx.translate(t.x + shake, t.y); ctx.scale(hover, hover);
    ctx.shadowColor = glow && t.placed ? '#ffd23f' : 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = glow && t.placed ? unit * 4 : unit * 1.2; ctx.shadowOffsetY = glow ? 0 : unit * 0.4;
    ctx.fillStyle = t.color;
    roundRect(ctx, -r, -r, r * 2, r * 2, r * 0.3); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = unit * 0.5; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.font = `bold ${Math.round(r * 1.45)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = r * 0.16; ctx.strokeStyle = 'rgba(30,10,70,0.9)';
    ctx.strokeText(t.ch, 0, r * 0.08);
    ctx.fillStyle = '#fff'; ctx.fillText(t.ch, 0, r * 0.08);
    ctx.restore();
  }
}
