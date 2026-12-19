// Sticker book: one page per game. Stickers you've got are shown as shiny
// die-cut stickers; the rest are dark shadows of what's still to win.
// Hold a hand on the big arrows to turn the page.

import { coach } from '../coach.js';
import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { HoldButton, label, tint, drawEmoji, roundRect, rand } from '../ui.js';
import { BOOK, drawSticker } from '../stickers.js';

export class StickerBook {
  constructor(app) {
    this.app = app;
    this.page = 0;
    const turn = (d) => () => this.turn(d);
    this.prev = new HoldButton({ emoji: '⬅️', x: 0.07, y: 0.55, r: 6, holdMs: 700, color: '#4cc9f0', repeat: true, onSelect: turn(-1) });
    this.next = new HoldButton({ emoji: '➡️', x: 0.93, y: 0.55, r: 6, holdMs: 700, color: '#4cc9f0', repeat: true, onSelect: turn(1) });
    this.sparkles = [];
  }

  get stickers() { return this.app.stickers; }

  enter() {
    this.app.stage.videoAlpha = 0.35;
    this.app.stickers.clearReveal();
    // Open on the page with the newest sticker, if there is one.
    const fresh = BOOK.findIndex((p) => p.stickers.some((s) => this.stickers.isNew(s.id)));
    if (fresh >= 0) this.page = fresh;
    this.page = Math.min(this.page, BOOK.length - 1);
    this.openPage();
    const n = this.stickers.count;
    say(n ? `Your sticker book! You have ${n} ${n === 1 ? 'sticker' : 'stickers'}.` : 'Your sticker book! Play a game to win stickers.');
  }

  openPage() {
    this.turnedAt = performance.now();
    const page = BOOK[this.page];
    this.fresh = new Set(page.stickers.filter((s) => this.stickers.isNew(s.id)).map((s) => s.id));
    if (this.fresh.size) sfx.cheer();
    this.stickers.markSeen(page);
    this.prev.reset(); this.next.reset();
  }

  turn(d) {
    this.page = (this.page + d + BOOK.length) % BOOK.length;
    sfx.launch();
    this.openPage();
  }

  onKey(k) {
    if (k === 'arrowleft') this.turn(-1);
    if (k === 'arrowright' || k === ' ') this.turn(1);
  }

  update(dt, now, pose) {
    this.app.prompt.set(coach(pose), now);
    if (BOOK.length > 1) for (const b of [this.prev, this.next]) b.update(dt, this.app.hands, this.app.stage);
    for (const s of this.sparkles) { s.life -= dt; s.y -= this.app.stage.unit * 4 * dt; }
    this.sparkles = this.sparkles.filter((s) => s.life > 0);
  }

  draw(ctx, now) {
    const { stage } = this.app;
    const { w, h, unit } = stage;
    tint(ctx, stage, 'rgba(120, 50, 160, 0.55)', 'rgba(30, 80, 150, 0.5)');
    const page = BOOK[this.page];
    if (!page) return;
    const flip = Math.min(1, (now - this.turnedAt) / 300);

    // The page itself: a big rounded card.
    const pw = w * 0.72, ph = h * 0.7, px = (w - pw) / 2, py = h * 0.2;
    ctx.save();
    ctx.translate(w / 2, 0); ctx.scale(0.85 + 0.15 * flip, 1); ctx.translate(-w / 2, 0);
    ctx.fillStyle = 'rgba(255, 250, 235, 0.92)';
    ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = unit * 3; ctx.shadowOffsetY = unit;
    roundRect(ctx, px, py, pw, ph, unit * 4); ctx.fill();
    ctx.restore();

    // Title: the game's picture (kids) and name (grown-ups), plus how many stickers on this page.
    const got = this.stickers.pageCount(page);
    drawEmoji(ctx, page.emoji, w / 2 - unit * 22, h * 0.1, unit * 6);
    label(ctx, stage, page.name, w / 2 - unit * 13, h * 0.1, 7, '#fff', 'left');
    label(ctx, stage, `${got} / ${page.stickers.length}`, w - unit * 6, h * 0.1, 5, got === page.stickers.length ? '#ffd23f' : '#fff', 'right');

    // Stickers: three across, two down.
    const cols = 3, rows = Math.ceil(page.stickers.length / cols);
    const cw = pw / cols, rh = ph / rows;
    page.stickers.forEach((st, i) => {
      const x = px + cw * (i % cols + 0.5), y = py + rh * (Math.floor(i / cols) + 0.45);
      const r = Math.min(cw, rh) * 0.3;
      const have = this.stickers.has(st.id);
      const tilt = ((i * 37) % 7 - 3) * 0.04;
      if (have) {
        const isFresh = this.fresh.has(st.id);
        // New ones drop in with a bounce and sparkle.
        const k = isFresh ? Math.min(1, Math.max(0, (now - this.turnedAt - 250 - i * 120) / 450)) : 1;
        const bounce = isFresh ? 1 + Math.sin(k * Math.PI) * 0.35 + Math.sin(now / 200) * 0.04 : 1;
        if (k > 0) drawSticker(ctx, st, x, y, r * bounce, { tilt });
        if (isFresh && k > 0 && Math.random() < 0.25) this.sparkles.push({ x: x + rand(-r, r) * 1.3, y: y + rand(-r, r), life: 0.8 });
      } else {
        drawSticker(ctx, st, x, y, r, { tilt, locked: true });
        drawEmoji(ctx, '❓', x, y, r * 0.35);
      }
      // A small hint under each one for grown-ups.
      ctx.save(); ctx.globalAlpha = have ? 0.55 : 0.8;
      ctx.font = `${Math.round(unit * 2.6)}px "Comic Sans MS", "Chalkboard SE", system-ui, sans-serif`;
      ctx.fillStyle = '#3b2a7a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(st.hint || '', x, y + r * 1.45);
      ctx.restore();
    });
    for (const s of this.sparkles) { ctx.globalAlpha = Math.min(1, s.life * 2); drawEmoji(ctx, '✨', s.x, s.y, unit * 2); }
    ctx.globalAlpha = 1;

    // Page dots along the bottom.
    const dot = unit * 1.6, gap = unit * 4.5, x0 = w / 2 - ((BOOK.length - 1) * gap) / 2;
    BOOK.forEach((p, i) => {
      ctx.fillStyle = i === this.page ? '#ffd23f' : 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(x0 + i * gap, h * 0.95, i === this.page ? dot * 1.3 : dot, 0, Math.PI * 2); ctx.fill();
    });

    if (BOOK.length > 1) { this.prev.draw(ctx, stage, now); this.next.draw(ctx, stage, now); }
    this.app.hands.draw(ctx, now);
  }
}
