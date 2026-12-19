// Sticker book: rounds earn stickers, which are saved on this computer
// (localStorage) and collected on one page per game.
//
// For a game, it's one line at the end of a round:
//     this.app.stickers.roundOver('fruit', { score: this.score });
// Any new stickers pop up on screen by themselves (drawn by main.js on top of
// every scene), so the game doesn't need to draw anything.
//
// A new game adds its own page from its own file:
//     import { registerStickers } from '../stickers.js';
//     registerStickers('dance', { emoji: '🕺', name: 'Dance', stickers: [
//       { id: 'dance-1', emoji: '🎵', rounds: 1, hint: 'Play a round' },
//       { id: 'dance-2', emoji: '🪩', score: 10, hint: '10 in one round' },
//     ] });
// Each sticker is earned when every condition it lists is met:
//   rounds: n  - this many rounds played in total (this one included)
//   score: n   - at least n in this one round
//   total: n   - at least n added up over every round ever
//   test: (s) => bool - anything else; s = { score, rounds, total, ...stats }
// Keep sticker ids stable: they are what's saved.

import { sprite, drawEmoji, label, rand, pick, PARTY_COLORS } from './ui.js';
import { sfx } from './audio.js';
import { say } from './speech.js';

const STORE_KEY = 'stickers';

/** Pages of the book, in the order games were registered. */
export const BOOK = [];

export function registerStickers(game, { emoji, name, stickers }) {
  const page = { game, emoji, name, stickers: stickers.map((s) => ({ ...s, game })) };
  const i = BOOK.findIndex((p) => p.game === game);
  if (i >= 0) BOOK[i] = page; else BOOK.push(page);
}

// ---- The built-in games' stickers ---------------------------------------------------------
// Score thresholds are set so a small child gets the first ones in their first
// round or two, and the gold one (the last on each page) takes some real playing.

registerStickers('fruit', { emoji: '🍉', name: 'Fruit Splat', stickers: [
  { id: 'fruit-play', emoji: '🍉', rounds: 1, hint: 'Play a round' },
  { id: 'fruit-10', emoji: '🍓', score: 10, hint: '10 fruit in one round' },
  { id: 'fruit-25', emoji: '🍍', score: 25, hint: '25 fruit in one round' },
  { id: 'fruit-rounds', emoji: '🥝', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'fruit-total', emoji: '🧺', total: 150, hint: '150 fruit in all' },
  { id: 'fruit-40', emoji: '🥭', score: 40, gold: true, hint: '40 fruit in one round' },
] });

registerStickers('goalie', { emoji: '⚽', name: 'Goalie', stickers: [
  { id: 'goalie-play', emoji: '⚽', rounds: 1, hint: 'Play a round' },
  { id: 'goalie-5', emoji: '🥅', score: 5, hint: '5 saves in one round' },
  { id: 'goalie-10', emoji: '🧤', score: 10, hint: '10 saves in one round' },
  { id: 'goalie-rounds', emoji: '👟', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'goalie-total', emoji: '🏟️', total: 75, hint: '75 saves in all' },
  { id: 'goalie-18', emoji: '🏆', score: 18, gold: true, hint: '18 saves in one round' },
] });

registerStickers('bubbles', { emoji: '🫧', name: 'Bubbles', stickers: [
  { id: 'bubbles-play', emoji: '🫧', rounds: 1, hint: 'Play a round' },
  { id: 'bubbles-20', emoji: '🐠', score: 20, hint: '20 bubbles in one round' },
  { id: 'bubbles-40', emoji: '🐙', score: 40, hint: '40 bubbles in one round' },
  { id: 'bubbles-rounds', emoji: '🦆', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'bubbles-total', emoji: '🛁', total: 250, hint: '250 bubbles in all' },
  { id: 'bubbles-60', emoji: '🐳', score: 60, gold: true, hint: '60 bubbles in one round' },
] });

registerStickers('run', { emoji: '🦊', name: 'Fox Run', stickers: [
  { id: 'run-play', emoji: '🦊', rounds: 1, hint: 'Play a round' },
  { id: 'run-8', emoji: '🍄', score: 8, hint: '8 stars in one round' },
  { id: 'run-15', emoji: '🌲', score: 15, hint: '15 stars in one round' },
  { id: 'run-rounds', emoji: '🐿️', rounds: 5, hint: 'Play 5 rounds' },
  { id: 'run-total', emoji: '🌙', total: 80, hint: '80 stars in all' },
  { id: 'run-20', emoji: '🌟', score: 20, gold: true, hint: '20 stars in one round' },
] });

// The learning games always finish the same way, so their stickers count rounds.
registerStickers('spell', { emoji: '🔤', name: 'Spell It', stickers: [
  { id: 'spell-1', emoji: '🐱', rounds: 1, hint: 'Finish a round' },
  { id: 'spell-2', emoji: '🚌', rounds: 2, hint: 'Finish 2 rounds' },
  { id: 'spell-3', emoji: '🐸', rounds: 3, hint: 'Finish 3 rounds' },
  { id: 'spell-5', emoji: '✏️', rounds: 5, hint: 'Finish 5 rounds' },
  { id: 'spell-8', emoji: '📚', rounds: 8, hint: 'Finish 8 rounds' },
  { id: 'spell-12', emoji: '🦉', rounds: 12, gold: true, hint: 'Finish 12 rounds' },
] });

registerStickers('numbers', { emoji: '🔢', name: 'Numbers', stickers: [
  { id: 'numbers-1', emoji: '🐟', rounds: 1, hint: 'Finish a round' },
  { id: 'numbers-2', emoji: '🍪', rounds: 2, hint: 'Finish 2 rounds' },
  { id: 'numbers-3', emoji: '🎈', rounds: 3, hint: 'Finish 3 rounds' },
  { id: 'numbers-5', emoji: '🧮', rounds: 5, hint: 'Finish 5 rounds' },
  { id: 'numbers-8', emoji: '🚀', rounds: 8, hint: 'Finish 8 rounds' },
  { id: 'numbers-12', emoji: '👑', rounds: 12, gold: true, hint: 'Finish 12 rounds' },
] });

registerStickers('sounds', { emoji: '🐝', name: 'Sounds', stickers: [
  { id: 'sounds-1', emoji: '🐝', rounds: 1, hint: 'Finish a round' },
  { id: 'sounds-2', emoji: '🐶', rounds: 2, hint: 'Finish 2 rounds' },
  { id: 'sounds-3', emoji: '🥁', rounds: 3, hint: 'Finish 3 rounds' },
  { id: 'sounds-5', emoji: '🎺', rounds: 5, hint: 'Finish 5 rounds' },
  { id: 'sounds-8', emoji: '🦁', rounds: 8, hint: 'Finish 8 rounds' },
  { id: 'sounds-12', emoji: '🌈', rounds: 12, gold: true, hint: 'Finish 12 rounds' },
] });

// ---- Saved collection + the "new sticker!" pop-up ------------------------------------------

const REVEAL_MS = 7500;

export class Stickers {
  constructor() {
    this.data = this.load();
    this.reveal = null;   // { list, at, sparkles }
  }

  load() {
    try {
      const d = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return { got: d.got || {}, seen: d.seen || {}, rounds: d.rounds || {}, totals: d.totals || {} };
    } catch {
      return { got: {}, seen: {}, rounds: {}, totals: {} };
    }
  }

  save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); } catch (err) { console.warn('Could not save stickers', err); }
  }

  has(id) { return !!this.data.got[id]; }
  isNew(id) { return this.has(id) && !this.data.seen[id]; }
  get count() { return BOOK.reduce((n, p) => n + p.stickers.filter((s) => this.has(s.id)).length, 0); }
  get total() { return BOOK.reduce((n, p) => n + p.stickers.length, 0); }
  get unseen() { return BOOK.some((p) => p.stickers.some((s) => this.isNew(s.id))); }
  pageCount(page) { return page.stickers.filter((s) => this.has(s.id)).length; }

  markSeen(page) {
    let changed = false;
    for (const s of page.stickers) if (this.isNew(s.id)) { this.data.seen[s.id] = true; changed = true; }
    if (changed) this.save();
  }

  /**
   * Call once when a round of `game` ends. `stats.score` is this round's score
   * (leave it out for games without one); any other stats are passed to `test`.
   * Returns the newly earned stickers and starts their pop-up.
   */
  roundOver(game, stats = {}) {
    const d = this.data;
    const score = Number(stats.score) || 0;
    d.rounds[game] = (d.rounds[game] || 0) + 1;
    d.totals[game] = (d.totals[game] || 0) + score;
    const s = { ...stats, score, rounds: d.rounds[game], total: d.totals[game] };
    const page = BOOK.find((p) => p.game === game);
    const fresh = (page?.stickers || []).filter((st) => !this.has(st.id) && earned(st, s));
    for (const st of fresh) d.got[st.id] = Date.now();
    this.save();
    if (fresh.length) this.show(fresh);
    return fresh;
  }

  show(list) {
    this.reveal = { list, at: performance.now() + 900, sparkles: [], spoken: false };   // a beat after the round-end fanfare
  }

  /** Hide the pop-up (e.g. when leaving a game). */
  clearReveal() { this.reveal = null; }

  /** Drawn by main.js on top of every scene. */
  draw(ctx, stage, now) {
    const r = this.reveal;
    if (!r) return;
    const t = now - r.at;
    if (t < 0) return;
    if (t > REVEAL_MS) { this.reveal = null; return; }
    if (!r.spoken) {
      r.spoken = true;
      sfx.cheer(); setTimeout(() => sfx.pop(5), 180);
      say(r.list.length > 1 ? `You got ${r.list.length} new stickers!` : 'You got a new sticker!', { interrupt: false });
    }
    const { w, h, unit } = stage;
    const n = r.list.length;
    // Pop in big in the middle, hold, then shrink down into the bottom-left corner.
    const pop = easeOutBack(Math.min(1, t / 450));
    const settle = smooth(Math.min(1, Math.max(0, (t - 2600) / 700)));
    const fade = Math.min(1, Math.max(0, (REVEAL_MS - t) / 500));
    const big = unit * (n > 2 ? 11 : 14), small = unit * 6;
    const size = (big + (small - big) * settle) * pop;
    const cx = w / 2 + (unit * 4 + size * 1.25 * n - w / 2) * settle;
    const cy = h * 0.52 + (h - unit * 4 - size * 1.3 - h * 0.52) * settle;

    ctx.save();
    ctx.globalAlpha = fade;
    if (settle < 1) {
      // Dim the game and glow behind the stickers while they're big, so they're the star of the show.
      ctx.fillStyle = `rgba(20, 10, 50, ${0.6 * (1 - settle) * Math.min(1, t / 300)})`; ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, big * (n + 1.5));
      g.addColorStop(0, `rgba(255, 230, 120, ${0.55 * (1 - settle)})`); g.addColorStop(1, 'rgba(255, 230, 120, 0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    const gap = size * 2.5;
    r.list.forEach((st, i) => {
      const x = cx + (i - (n - 1) / 2) * gap;
      const wob = Math.sin(now / 180 + i) * 0.08 * (1 - settle);
      drawSticker(ctx, st, x, cy, size, { tilt: (i % 2 ? 0.08 : -0.08) + wob });
      if (settle < 1 && Math.random() < 0.5) {
        const a = rand(0, Math.PI * 2), d = size * rand(1.2, 1.8);
        r.sparkles.push({ x: x + Math.cos(a) * d, y: cy + Math.sin(a) * d, life: 0.6, color: pick(PARTY_COLORS) });
      }
    });
    for (const s of r.sparkles) {
      s.life -= 1 / 60;
      ctx.globalAlpha = fade * Math.max(0, s.life / 0.6);
      drawEmoji(ctx, '✨', s.x, s.y, unit * 2.2 * (0.5 + s.life));
    }
    r.sparkles = r.sparkles.filter((s) => s.life > 0);
    ctx.globalAlpha = fade * (1 - settle);
    label(ctx, stage, n > 1 ? 'New stickers!' : 'New sticker!', cx, cy - big * 1.7, 8 * pop, '#ffd23f');
    ctx.restore();
  }
}

function earned(st, s) {
  if (st.rounds != null && s.rounds < st.rounds) return false;
  if (st.score != null && s.score < st.score) return false;
  if (st.total != null && s.total < st.total) return false;
  if (st.test && !st.test(s)) return false;
  return true;
}

const easeOutBack = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const smooth = (k) => k * k * (3 - 2 * k);

// ---- Drawing a sticker --------------------------------------------------------------------

// A die-cut sticker: the emoji with a thick white (or gold) border around its outline.
const cutCache = new Map();
function cutOut(emoji, radius, color) {
  const key = `${emoji}@${radius}@${color}`;
  if (!cutCache.has(key)) {
    if (cutCache.size > 200) cutCache.clear();
    const img = sprite(emoji, radius);
    const pad = Math.ceil(img.width * 0.09);
    const c = document.createElement('canvas');
    c.width = c.height = img.width + pad * 2;
    const g = c.getContext('2d');
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) g.drawImage(img, pad + Math.cos(a) * pad, pad + Math.sin(a) * pad);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, pad, pad);
    cutCache.set(key, c);
  }
  return cutCache.get(key);
}

// The shape of a sticker you haven't got yet: a flat shadow, so you can see what to aim for.
const shadowCache = new Map();
function silhouette(emoji, radius) {
  const key = `${emoji}@${radius}`;
  if (!shadowCache.has(key)) {
    if (shadowCache.size > 200) shadowCache.clear();
    const img = sprite(emoji, radius);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = 'rgba(20, 10, 60, 0.55)'; g.fillRect(0, 0, c.width, c.height);
    shadowCache.set(key, c);
  }
  return shadowCache.get(key);
}

/** Draw sticker `st` centred at (x, y) with roughly `radius` px radius. */
export function drawSticker(ctx, st, x, y, radius, { tilt = 0, locked = false } = {}) {
  const rr = Math.max(4, Math.round(radius / 4) * 4);   // round so the caches get reused
  const img = locked ? silhouette(st.emoji, rr) : cutOut(st.emoji, rr, st.gold ? '#ffd23f' : '#ffffff');
  const base = sprite(st.emoji, rr).width;
  const s = (radius * 2.4) / base;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(s, s);
  if (!locked) { ctx.shadowColor = st.gold ? 'rgba(255, 200, 40, 0.9)' : 'rgba(0,0,0,0.45)'; ctx.shadowBlur = base * (st.gold ? 0.25 : 0.08); ctx.shadowOffsetY = base * 0.03; }
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
}
