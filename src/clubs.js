// The golf clubs, sensible and silly: what each does to the ball, and how it looks.
//
// Each is drawn hanging down from the hands at (0, 0), one unit long, so it can
// be swung by turning the canvas. `bend` (-1..1) is how much a floppy one trails
// behind. The menu pictures (icons.js) use the same drawings.

import { INK } from './theme.js';

/**
 * far: carries this much further. up: launch angle in degrees. bouncy: bounces higher.
 * slippy: rolls further. magic: drifts towards silly things. sound: a sfx name. trail: bits left behind in the air.
 */
export const CLUBS = [
  { id: 'driver', name: 'Golf club', color: '#4cc9f0', sound: 'whack', trail: ['#ffffff'], say: 'Golf club!' },
  { id: 'chicken', name: 'Rubber chicken', color: '#ffd23f', bouncy: 1.7, sound: 'squawk', trail: ['#ffd23f', '#fffdf6', '#ff5d2e'], floppy: 1, say: 'Rubber chicken! Bawk!' },
  { id: 'fish', name: 'Floppy fish', color: '#4c9bf0', slippy: 1.8, sound: 'slap', trail: ['#8fd6ff', '#ffffff'], floppy: 0.8, say: 'Floppy fish! Splat!' },
  { id: 'noodle', name: 'Pool noodle', color: '#8ac926', up: 58, sound: 'boing', trail: ['#8ac926', '#d7ff9e'], floppy: 1.2, say: 'Pool noodle! Boing!' },
  { id: 'wand', name: 'Magic wand', color: '#9b5de5', far: 1.1, magic: true, sound: 'sparkle', trail: ['#ff4d6d', '#ff9f1c', '#ffe14d', '#6fdc5a', '#3fc1f5', '#b06cf0'], say: 'Magic wand! Abracadabra!' },
];
export const PUTTER = { id: 'putter', name: 'Putter', color: '#ff9f1c', sound: 'tock', trail: ['#ffffff'] };

/** Fill and outline a path. Line widths are in the club's own units. */
function solid(g, d, fill, line = 0.035) {
  const p = new Path2D(d);
  g.fillStyle = fill; g.fill(p);
  g.strokeStyle = INK; g.lineWidth = line; g.stroke(p);
}
function stroke(g, d, color, width) {
  const p = new Path2D(d);
  g.strokeStyle = INK; g.lineWidth = width + 0.06; g.stroke(p);
  g.strokeStyle = color; g.lineWidth = width; g.stroke(p);
}
const dot = (g, x, y, r, color) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = color; g.fill(); };
/** Turn the rest of the drawing a bit more, from height y down: this is what makes things floppy. */
const flop = (g, y, a) => { g.translate(0, y); g.rotate(a); g.translate(0, -y); };

const ART = {
  driver(g) {
    stroke(g, 'M0,0 L0,0.86', '#dfe6ee', 0.045);
    stroke(g, 'M0,-0.06 L0,0.24', '#3b3357', 0.08);
    solid(g, 'M-0.06,0.8 C0.02,0.76 0.3,0.78 0.32,0.92 C0.32,1.02 0.02,1.04 -0.08,1 Z', '#ff5fa2');
    stroke(g, 'M0.06,0.88 L0.2,0.9', '#ffffff', 0.01);
  },
  putter(g) {
    stroke(g, 'M0,0 L0,0.92', '#dfe6ee', 0.045);
    stroke(g, 'M0,-0.06 L0,0.24', '#3b3357', 0.08);
    solid(g, 'M-0.12,0.88 L0.26,0.88 L0.26,1 L-0.12,1 Z', '#ffd23f');
  },
  chicken(g, bend) {
    // Held by the feet, head hanging down.
    const y = '#ffd23f', o = '#ff8a2b';
    stroke(g, 'M-0.05,-0.08 L-0.05,0.26 M0.05,-0.08 L0.05,0.26', o, 0.035);
    flop(g, 0.2, bend * 0.3);
    solid(g, 'M-0.06,0.2 C-0.22,0.28 -0.2,0.56 -0.06,0.62 L0.06,0.62 C0.2,0.56 0.22,0.28 0.06,0.2 Z', y);
    solid(g, 'M0.1,0.3 C0.27,0.32 0.27,0.5 0.18,0.56 C0.14,0.5 0.1,0.42 0.1,0.3 Z', '#ffe27a');
    flop(g, 0.58, bend * 0.5);
    stroke(g, 'M0,0.58 L0,0.84', y, 0.08);
    flop(g, 0.8, bend * 0.4);
    solid(g, 'M-0.02,0.97 C0.06,1.1 -0.08,1.1 -0.06,1 C-0.14,1.08 -0.18,0.98 -0.1,0.95 Z', '#e8364f');
    solid(g, 'M0.1,0.88 A0.1,0.1 0 1 1 -0.1,0.88 A0.1,0.1 0 1 1 0.1,0.88 Z', y);
    solid(g, 'M0.08,0.82 L0.26,0.86 L0.09,0.94 Z', o);
    dot(g, 0.03, 0.89, 0.035, '#fff'); dot(g, 0.04, 0.89, 0.018, INK);
  },
  fish(g, bend) {
    solid(g, 'M0,0.16 C-0.16,0.06 -0.2,-0.06 -0.16,-0.12 C-0.06,-0.1 0.06,-0.1 0.16,-0.12 C0.2,-0.06 0.16,0.06 0,0.16 Z', '#2f7fd6');
    flop(g, 0.12, bend * 0.4);
    solid(g, 'M0,0.1 C-0.24,0.3 -0.26,0.72 0,1 C0.26,0.72 0.24,0.3 0,0.1 Z', '#4c9bf0');
    solid(g, 'M0,0.26 C0.14,0.4 0.16,0.66 0.03,0.86 C0,0.6 0,0.44 0,0.26 Z', '#d8efff', 0);
    solid(g, 'M-0.17,0.42 L-0.33,0.4 L-0.19,0.62 Z', '#2f7fd6');
    stroke(g, 'M-0.13,0.68 Q0,0.62 0.13,0.68', '#2f7fd6', 0.012);
    dot(g, -0.07, 0.8, 0.05, '#fff'); dot(g, -0.065, 0.81, 0.025, INK);
  },
  noodle(g, bend) {
    const c = bend * 0.45;
    stroke(g, `M0,-0.1 Q0,0.5 ${-c},1`, '#8ac926', 0.15);
    g.strokeStyle = '#c9f27a'; g.lineWidth = 0.03; g.stroke(new Path2D(`M-0.03,-0.06 Q-0.03,0.5 ${-c - 0.03},0.96`));
    dot(g, -c, 1, 0.035, INK);
  },
  wand(g) {
    stroke(g, 'M0,-0.08 L0,0.76', '#7b4dff', 0.07);
    stroke(g, 'M0,-0.08 L0,0.08', '#ffffff', 0.07);
    let d = '';
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.1 : 0.22; d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(3)},${(0.82 + Math.sin(a) * r).toFixed(3)} `; }
    solid(g, `${d}Z`, '#ffd23f');
  },
};

/** Draw a club hanging from (x, y), `length` long, turned by `angle` (0 points down, growing towards the left). */
export function drawClub(ctx, club, x, y, length, angle = 0, bend = 0) {
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(length, length);
  ART[club.id](ctx, club.floppy ? bend * club.floppy : 0);
  ctx.restore();
}

/** Pictures for buttons and stickers, by name: 'club:chicken' and so on. See icons.js. */
export const CLUB_ICONS = Object.fromEntries([...CLUBS, PUTTER].map((c) => [`club:${c.id}`, (g) => { g.save(); g.rotate(-0.7); g.translate(0, -0.92); g.scale(1.85, 1.85); ART[c.id](g, 0.25 * (c.floppy ? 1 : 0)); g.restore(); }]));
