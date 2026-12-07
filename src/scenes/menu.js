// Picture menu: hold a hand over a big button to pick a game.
import { coach } from '../coach.js';
import { HoldButton, label, tint, drawEmoji } from '../ui.js';

export class Menu {
  constructor(app) {
    this.app = app;
    this.buttons = [
      new HoldButton({ emoji: '🍉', text: 'Fruit', x: 0.3, y: 0.52, r: 13, color: '#ff5fa2', onSelect: () => app.setScene('fruit') }),
      new HoldButton({ emoji: '⚽', text: 'Goalie', x: 0.7, y: 0.52, r: 13, color: '#4cc9f0', onSelect: () => app.setScene('goalie') }),
    ];
  }

  enter() {
    this.app.stage.videoAlpha = 0.6;
    this.buttons.forEach((b) => b.reset());
  }

  update(dt, now, pose) {
    this.app.prompt.set(coach(pose), now);
    for (const b of this.buttons) b.update(dt, this.app.hands, this.app.stage);
  }

  draw(ctx, now) {
    const { stage } = this.app;
    tint(ctx, stage, 'rgba(90, 40, 170, 0.45)', 'rgba(20, 90, 140, 0.35)');
    label(ctx, stage, 'Pick a game!', stage.w / 2, stage.h * 0.14, 11, '#ffd23f');
    label(ctx, stage, 'Hold your hand on a picture', stage.w / 2, stage.h * 0.14 + stage.unit * 10, 4.5, '#fff');
    for (const b of this.buttons) b.draw(ctx, stage, now);
    // A little waving hand hint when nobody is pointing at anything yet.
    if (!this.buttons.some((b) => b.hover)) {
      const wob = Math.sin(now / 200) * 0.3;
      drawEmoji(ctx, '👋', stage.w / 2, stage.h * 0.52, stage.unit * 5, wob);
    }
    this.app.hands.draw(ctx, now);
  }
}
