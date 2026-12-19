// Picture menu: hold a hand over a big button to pick a game.
import { coach } from '../coach.js';
import { HoldButton, label, tint, drawEmoji } from '../ui.js';
import { music } from '../music.js';

export class Menu {
  constructor(app) {
    this.app = app;
    const game = (emoji, text, x, y, color, scene) => new HoldButton({ emoji, text, x, y, r: 8.5, color, onSelect: () => app.setScene(scene) });
    this.buttons = [
      // Moving games first, learning games at the end of the bottom row.
      game('🍉', 'Fruit', 0.14, 0.37, '#ff5fa2', 'fruit'),
      game('⚽', 'Goalie', 0.32, 0.37, '#4cc9f0', 'goalie'),
      game('🫧', 'Bubbles', 0.5, 0.37, '#9b5de5', 'bubbles'),
      game('🦊', 'Fox Run', 0.68, 0.37, '#ff8c2a', 'run'),
      game('🎳', 'Bowling', 0.86, 0.37, '#4cc9f0', 'bowling'),
      game('🎈', 'Balloon', 0.14, 0.75, '#ff5fa2', 'balloon'),
      game('💃', 'Freeze', 0.32, 0.75, '#9b5de5', 'freeze'),
      game('🔤', 'Spell It', 0.5, 0.75, '#ffd23f', 'spell'),
      game('🔢', 'Numbers', 0.68, 0.75, '#8ac926', 'numbers'),
      game('🐝', 'Sounds', 0.86, 0.75, '#ff9f1c', 'sounds'),
    ];
    this.players = new HoldButton({ emoji: '👤', text: '1 player', x: 0.92, y: 0.12, r: 4.5, color: '#ffd23f', repeat: true,
      onSelect: () => app.setPlayers(app.settings.players === 1 ? 2 : 1) });
    // Music volume: each hold steps off -> quiet -> normal -> loud.
    this.musicBtn = new HoldButton({ emoji: '🎵', text: '', x: 0.72, y: 0.12, r: 4.5, color: '#4cc9f0', repeat: true,
      onSelect: () => music.cycleLevel() });
    // Small credits button in the corner (the free songs ask for a credit).
    this.creditsBtn = new HoldButton({ emoji: '📜', text: 'Credits', x: 0.94, y: 0.84, r: 3.2, color: '#9b5de5', onSelect: () => app.setScene('credits') });
    this.buttons.push(this.players, this.musicBtn, this.creditsBtn);
    this.book = new HoldButton({ emoji: '📒', text: 'Stickers', x: 0.08, y: 0.12, r: 4.5, color: '#8ac926', onSelect: () => app.setScene('stickers') });
    this.buttons.push(this.book);
  }

  enter() {
    this.app.stage.videoAlpha = 0.6;
    this.buttons.forEach((b) => b.reset());
  }

  update(dt, now, pose) {
    this.app.prompt.set(coach(pose), now);
    const two = this.app.settings.players === 2;
    this.players.emoji = two ? '👥' : '👤';
    this.players.text = two ? '2 players' : '1 player';
    this.musicBtn.emoji = music.level === 0 ? '🔇' : '🎵';
    this.musicBtn.text = `Music ${music.levelName}`;
    for (const b of this.buttons) b.update(dt, this.app.hands, this.app.stage);
  }

  draw(ctx, now) {
    const { stage } = this.app;
    tint(ctx, stage, 'rgba(90, 40, 170, 0.45)', 'rgba(20, 90, 140, 0.35)');
    label(ctx, stage, 'Pick a game!', stage.w / 2, stage.h * 0.1, 9, '#ffd23f');
    for (const b of this.buttons) b.draw(ctx, stage, now);
    if (this.app.stickers.unseen) {
      // A sparkly badge on the sticker book when there's a new sticker to look at.
      const c = this.book.center(stage);
      drawEmoji(ctx, '✨', c.x + c.r * 0.8, c.y - c.r * 0.8, stage.unit * (2.5 + Math.sin(now / 200) * 0.5));
    }
    if (!this.buttons.some((b) => b.hover)) {
      drawEmoji(ctx, '👋', stage.w / 2, stage.h * 0.56, stage.unit * 5, Math.sin(now / 200) * 0.3);
    }
    this.app.hands.draw(ctx, now);
  }
}
