// Picture menu: hold a hand over a big button (or click it) to pick a game.
//
// Two levels so the screen stays calm: first three big category buttons
// (Learning, Fun, Sports), then the games in that category. Buttons sit up
// high and out at the sides, so a kid standing still with their arms down
// isn't touching anything. Each game screen sits where no hand can already be:
// a game that sits near the category button you just held ignores that hand until
// it has moved away, so the same hand can't launch a game by staying put.
import { coach } from '../coach.js';
import { HoldButton, CORNER, label, tint, drawEmoji } from '../ui.js';
import { music } from '../music.js';
import { say } from '../speech.js';
import { sfx } from '../audio.js';
import { drawFox, drawRaccoon, drawGrass } from '../cast.js';

export const CATEGORIES = [
  { id: 'learn', emoji: '📚', text: 'Learning', color: '#ffd23f', x: 0.15, y: 0.45, games: [
    ['🔤', 'Spell It', '#ffd23f', 'spell'],
    ['🔢', 'Numbers', '#8ac926', 'numbers'],
    ['🐝', 'Sounds', '#ff9f1c', 'sounds'],
  ] },
  { id: 'fun', emoji: '🎉', text: 'Fun', color: '#ff5fa2', x: 0.5, y: 0.27,
    slots: [[0.1, 0.78], [0.26, 0.25], [0.74, 0.25], [0.9, 0.45], [0.9, 0.78], [0.1, 0.45], [0.42, 0.25], [0.58, 0.25]], games: [
    ['🍉', 'Fruit', '#ffd23f', 'fruit'],
    ['🫧', 'Bubbles', '#9b5de5', 'bubbles'],
    ['🦊', 'Fox Run', '#4cc9f0', 'run'],
    ['✈️', 'Fly', '#8ac926', 'plane'],
    ['💃', 'Freeze', '#9b5de5', 'freeze'],
    ['🤿', 'Scuba', '#ff9f1c', 'scuba'],
    ['🌴', 'Jungle', '#ffd23f', 'jungle'],   // where the Fun button was, so these two are `fresh` (below)
    ['🛝', 'Playground', '#ff5fa2', 'playground'],
  ] },
  { id: 'sports', emoji: '🏆', text: 'Sports', color: '#4cc9f0', x: 0.85, y: 0.45,
    slots: [[0.1, 0.75], [0.3, 0.25], [0.5, 0.25], [0.7, 0.25], [0.9, 0.75], [0.1, 0.45], [0.9, 0.45]], games: [
    ['⚽', 'Goalie', '#4cc9f0', 'goalie'],
    ['🎾', 'Tennis', '#ffd23f', 'tennis'],
    ['⛳', 'Golf', '#8ac926', 'golf'],
    ['🎳', 'Bowling', '#4cc9f0', 'bowling'],
    ['🎈', 'Balloon', '#ff5fa2', 'balloon'],
    ['🏒', 'Hockey', '#9b5de5', 'hockey'],
    ['🧘', 'Yoga', '#ff9f1c', 'yoga'],
  ] },
];

// Where the games go on a category screen. Low corners and high middle, all
// clear of the body's resting spot (bottom middle) and of the category buttons.
// A category can have its own `slots` when these would sit on its button.
const SLOTS = {
  3: [[0.12, 0.75], [0.5, 0.26], [0.88, 0.75]],
  4: [[0.1, 0.75], [0.3, 0.25], [0.7, 0.25], [0.9, 0.75]],
};

// The raccoon pops up at the bottom right now and then, holding a little game
// picture swiped from under one of the category buttons. Touch the raccoon (or
// just wait) and she puts it back. It's only for fun: the buttons always work.
const RACCOON = { x: 0.7, tall: 27, hidden: 3500, up: 7000, caught: 1300 };
const HEE_HEE = ['Hee hee!', 'You got me!', 'Tee hee!'];

export class Menu {
  constructor(app) {
    this.app = app;
    this.category = null;   // null = the three category buttons
    this.categoryButtons = CATEGORIES.map((c) => new HoldButton({ emoji: c.emoji, text: c.text, x: c.x, y: c.y, r: 12, color: c.color,
      onSelect: () => this.open(c.id) }));
    this.gameButtons = {};
    for (const c of CATEGORIES) {
      const slots = c.slots || SLOTS[c.games.length];
      this.gameButtons[c.id] = c.games.map(([emoji, text, color, scene], i) => new HoldButton({ emoji, text, x: slots[i][0], y: slots[i][1], r: 9.5, color,
        fresh: Math.hypot(slots[i][0] - c.x, slots[i][1] - c.y) < 0.2,   // the hand that just held the category doesn't count until it moves away
        onSelect: () => app.setScene(scene) }));
    }
    // Back to the categories: same corner and longer hold as the in-game Quit button.
    this.back = new HoldButton({ emoji: '⬅️', text: 'Back', ...CORNER, holdMs: 1500, onSelect: () => this.open(null) });

    this.players = new HoldButton({ emoji: '👤', text: '1 player', x: 0.92, y: 0.14, r: 6, corner: 'right', color: '#ffd23f', repeat: true,
      onSelect: () => app.setPlayers(app.settings.players === 1 ? 2 : 1) });
    // Music volume: each hold steps off -> quiet -> normal -> loud.
    this.musicBtn = new HoldButton({ emoji: '🎵', text: '', x: 0.72, y: 0.14, r: 6, color: '#4cc9f0', repeat: true,
      onSelect: () => music.cycleLevel() });
    // Small credits button in the corner (the free songs ask for a credit).
    this.creditsBtn = new HoldButton({ emoji: '📜', text: 'Credits', x: 0.94, y: 0.84, r: 3.2, color: '#9b5de5', onSelect: () => app.setScene('credits') });
    this.book = new HoldButton({ emoji: '📒', text: 'Stickers', x: 0.08, y: 0.14, r: 6, corner: 'left', fresh: true, color: '#8ac926', onSelect: () => app.setScene('stickers') });
    // Silly Dogs: when a dog wanders into any game, it breathes fire, farts, ...
    this.dogsBtn = new HoldButton({ emoji: '🐶', text: '', x: 0.28, y: 0.14, r: 6, color: '#ff9f1c', repeat: true,
      onSelect: () => app.dogs.set(!app.dogs.on) });
    this.extras = [this.players, this.musicBtn, this.creditsBtn, this.book, this.dogsBtn];
  }

  /** Show a category's games, or the category buttons again with null. */
  open(id, { quiet = false } = {}) {
    this.category = CATEGORIES.find((c) => c.id === id) || null;
    this.buttons.forEach((b) => b.reset());
    if (this.category && !quiet) say(`${this.category.text} games!`);
  }

  /** The buttons on screen right now. */
  get buttons() {
    return this.category ? [...this.gameButtons[this.category.id], this.back] : [...this.categoryButtons, ...this.extras];
  }

  enter() {
    // Coming back from a game keeps its category open, so "one more go" is one hold away.
    this.app.stage.videoAlpha = 0.6;
    this.buttons.forEach((b) => b.reset());
    this.setRaccoon('hidden', performance.now());
  }

  setRaccoon(state, now) {
    this.raccoon = { ...this.raccoon, state, at: now };
    if (state === 'up') {
      const i = Math.floor(Math.random() * CATEGORIES.length);
      this.raccoon.loot = { cat: i, game: Math.floor(Math.random() * CATEGORIES[i].games.length) };
    }
    if (state === 'caught') { this.raccoon.words = HEE_HEE[Math.floor(Math.random() * HEE_HEE.length)]; sfx.boing(4); }
  }

  updateRaccoon(dt, now) {
    const { stage, hands } = this.app;
    const r = this.raccoon;
    if (now - r.at > RACCOON[r.state]) this.setRaccoon(r.state === 'hidden' ? 'up' : 'hidden', now);
    if (r.state === 'up' && now - r.at > 600) {
      const x = stage.w * RACCOON.x, y = stage.h * 0.97 - stage.unit * RACCOON.tall * 0.55;
      if (hands.segments().some((s) => Math.hypot(s.b.x - x, s.b.y - y) < stage.unit * 13)) this.setRaccoon('caught', now);
    }
    // 1 = all the way up, 0 = out of sight below the screen.
    this.raccoon.rise = (this.raccoon.rise || 0) + ((this.raccoon.state === 'hidden' ? 0 : 1) - (this.raccoon.rise || 0)) * Math.min(1, dt * 7);
  }

  drawCast(ctx, now) {
    const { stage } = this.app;
    const { w, h, unit } = stage;
    const r = this.raccoon, caught = r.state === 'caught';
    if (r.rise > 0.02) {
      const x = w * RACCOON.x, y = h * 0.97 + (1 - r.rise) * unit * RACCOON.tall * 1.2;
      drawRaccoon(ctx, x, y, unit * RACCOON.tall, { pose: caught ? 'giggle' : 'wave', mood: caught ? 'laugh' : 'sly', now });
      if (r.state === 'up') {
        const { cat, game } = r.loot;
        drawEmoji(ctx, CATEGORIES[cat].games[game][0], x + unit * 13, y - unit * 20, unit * 3.4, Math.sin(now / 130) * 0.15);
      }
      if (caught) label(ctx, stage, r.words, x, y - unit * (RACCOON.tall + 4), 5, '#ffd23f');
    }
    const nobody = !this.app.pose;
    drawGrass(ctx, stage, 6);
    drawFox(ctx, w * 0.3, h * 0.975, unit * 29, { pose: caught ? 'cheer' : nobody ? 'wave' : 'point', mood: caught ? 'joy' : 'happy', now });
  }

  onKey(k) {
    if (k === 'backspace') this.open(null);
  }

  update(dt, now, pose) {
    this.app.prompt.set(coach(pose), now);
    const two = this.app.settings.players === 2;
    this.players.emoji = two ? '👥' : '👤';
    this.players.text = two ? '2 players' : '1 player';
    this.musicBtn.emoji = music.level === 0 ? '🔇' : '🎵';
    this.musicBtn.text = `Music ${music.levelName}`;
    this.dogsBtn.text = `Silly dogs ${this.app.dogs.status}`;
    this.updateRaccoon(dt, now);
    // `buttons` is a fresh list, so a button that switches screens mid-loop is safe.
    for (const b of this.buttons) b.update(dt, this.app.hands, this.app.stage);
  }

  draw(ctx, now) {
    const { stage } = this.app;
    const cat = this.category;
    tint(ctx, stage, 'rgba(90, 40, 170, 0.45)', 'rgba(20, 90, 140, 0.35)');
    const buttons = this.buttons;
    this.drawCast(ctx, now);
    if (cat) {
      label(ctx, stage, `${cat.text} games`, stage.w / 2, stage.h * 0.08, 7.5, cat.color);
    } else {
      label(ctx, stage, 'Pick a game!', stage.w / 2, stage.h * 0.08, 8, '#ffd23f');
    }
    for (const b of buttons) b.draw(ctx, stage, now);
    if (!cat) {
      // A little peek at each category's games under its name.
      for (let i = 0; i < CATEGORIES.length; i++) {
        const c = this.categoryButtons[i].center(stage);
        const games = CATEGORIES[i].games;
        const step = stage.unit * 6.5;
        const { state, loot } = this.raccoon;
        games.forEach(([emoji], j) => (state === 'up' && loot.cat === i && loot.game === j) || drawEmoji(ctx, emoji, c.x + (j - (games.length - 1) / 2) * step, c.y + c.r + stage.unit * 11, stage.unit * 2.4));
      }
      if (this.app.stickers.unseen) {
        // A sparkly badge on the sticker book when there's a new sticker to look at.
        const c = this.book.center(stage);
        drawEmoji(ctx, '✨', c.x + c.r * 0.8, c.y - c.r * 0.8, stage.unit * (2.5 + Math.sin(now / 200) * 0.5));
      }
    }
    this.app.hands.draw(ctx, now);
  }
}
