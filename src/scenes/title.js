// The title screen: the logo in a forest clearing, with the fox saying hello and
// the raccoon trying to run off with the last letter. Drawn behind the Start button.

import { GAME_NAME, FONT, INK } from '../theme.js';
import { PARTY_COLORS, drawEmoji } from '../ui.js';
import { drawFox, drawRaccoon } from '../cast.js';

const TREES = [['🌲', 0.04, 0.62, 15], ['🌳', 0.15, 0.6, 12], ['🌲', 0.25, 0.58, 9], ['🌳', 0.76, 0.58, 9], ['🌲', 0.86, 0.6, 13], ['🌳', 0.97, 0.62, 15]];

export function drawTitle(ctx, stage, now) {
  const { w, h, unit } = stage;
  drawClearing(ctx, stage, now);

  // Each letter bobs on its own. The raccoon has hold of the last one.
  const words = GAME_NAME.split(' ');
  const size = Math.min(unit * 23, w * 0.13);
  const tug = Math.sin(now / 420) * 0.5 + 0.5;
  let n = 0, last = null;
  ctx.save();
  ctx.font = `600 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  words.forEach((word, row) => {
    const gap = size * 0.04;
    const widths = [...word].map((c) => ctx.measureText(c).width + gap);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = w / 2 - total / 2;
    [...word].forEach((c, i) => {
      const isLast = row === words.length - 1 && i === word.length - 1;
      const mid = x + widths[i] / 2, bend = (mid - w / 2) / total;
      const l = { c, color: PARTY_COLORS[n % PARTY_COLORS.length], rot: bend * 0.22,
        x: mid, y: h * 0.2 + row * size * 0.92 + bend * bend * size * 0.45 + Math.sin(now / 500 + n * 0.7) * unit * 0.6 };
      if (isLast) { l.x += unit * (4 + tug * 4); l.y += unit * 3; l.rot = 0.25 + tug * 0.12; last = l; }
      else drawLetter(ctx, l, size);
      x += widths[i]; n++;
    });
  });
  ctx.restore();

  const tall = unit * 42;
  drawFox(ctx, w * 0.17, h * 0.95, tall, { pose: 'wave', mood: 'happy', now });
  if (last) {
    // The raccoon leans back, hauling the letter off the end of the logo.
    drawRaccoon(ctx, last.x + unit * 19 + tug * unit * 2, last.y + unit * 21, unit * 30, { pose: 'sneak', mood: 'sly', now, lean: 0.1 + tug * 0.1 });
    ctx.save();
    ctx.font = `600 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    drawLetter(ctx, last, size); ctx.restore();
  }
}

function drawLetter(ctx, { c, x, y, rot, color }, size) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.strokeStyle = INK; ctx.lineWidth = size * 0.2;
  ctx.strokeText(c, 0, size * 0.07); ctx.strokeText(c, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillText(c, 0, -size * 0.02);
  ctx.fillStyle = color; ctx.fillText(c, 0, size * 0.015);
  ctx.restore();
}

function drawClearing(ctx, stage, now) {
  const { w, h, unit } = stage;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#3b2a8a'); sky.addColorStop(0.6, '#8a5cc7'); sky.addColorStop(1, '#ffb88a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255, 236, 170, 0.35)';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.6, h * 0.42, 0, Math.PI * 2); ctx.fill();
  for (const [color, y, wave, speed] of [['#4b7f6b', 0.56, 0.05, 7], ['#3f9a4e', 0.68, 0.03, 4]]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
    for (let i = 0; i <= 32; i++) ctx.lineTo((w * i) / 32, h * (y - wave * Math.sin((i / 32) * speed + 1)));
    ctx.lineTo(w, h); ctx.fill();
    if (y < 0.6) for (const [e, x, ty, r] of TREES) drawEmoji(ctx, e, x * w, ty * h, r * unit, Math.sin(now / 1500 + x * 9) * 0.02);
  }
  // Fireflies.
  for (let i = 0; i < 14; i++) {
    const x = ((i * 0.37 + Math.sin(now / 4000 + i) * 0.03) % 1) * w, y = h * (0.45 + ((i * 0.23) % 0.45) + Math.sin(now / 1300 + i * 2) * 0.02);
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(now / 500 + i * 1.7);
    ctx.fillStyle = '#fff2a8'; ctx.beginPath(); ctx.arc(x, y, unit * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
