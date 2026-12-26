// Credits: who made the music that comes with the game (CC BY asks for this).
import { label, tint } from '../ui.js';
import { TRACKS, MUSIC_CREDIT } from '../music.js';

export class Credits {
  constructor(app) { this.app = app; }

  enter() { this.app.stage.videoAlpha = 0.25; }

  update(dt, now) { this.app.prompt.set('', now); }

  draw(ctx, now) {
    const { stage } = this.app;
    tint(ctx, stage, 'rgba(40, 20, 90, 0.8)', 'rgba(10, 50, 80, 0.8)');
    label(ctx, stage, 'Thank you!', stage.w / 2, stage.h * 0.12, 8, '#ffd23f');
    const titles = [...new Set(Object.values(TRACKS).map((t) => t.title))];
    let y = stage.h * 0.25;
    label(ctx, stage, 'Music by Kevin MacLeod (incompetech.com)', stage.w / 2, y, 4.2, '#fff');
    y += stage.unit * 7;
    for (const t of titles) { label(ctx, stage, `"${t}"`, stage.w / 2, y, 3.2, '#4cc9f0'); y += stage.unit * 4.6; }
    y += stage.unit * 2;
    label(ctx, stage, MUSIC_CREDIT.license, stage.w / 2, y, 2.8, '#fff'); y += stage.unit * 4;
    label(ctx, stage, MUSIC_CREDIT.url, stage.w / 2, y, 2.6, '#ffd23f'); y += stage.unit * 4.5;
    label(ctx, stage, 'Pose tracking: Google MediaPipe (Apache 2.0)', stage.w / 2, y, 2.6, '#fff');
    y += stage.unit * 4;
    label(ctx, stage, 'Font: Fredoka (SIL Open Font License)', stage.w / 2, y, 2.6, '#fff');
    this.app.hands.draw(ctx, now);
  }
}
