// Our own drawings for the menu icons and the two characters. ui.js uses these in
// place of the matching emoji everywhere (buttons, stickers, word pictures), so
// they look the same on every computer. Each draws inside a circle of radius 1.

import { FONT, INK } from './theme.js';
import { drawFoxHead, drawRaccoonHead, star } from './cast.js';
import { CLUB_ICONS } from './clubs.js';

const WHITE = '#fffdf6';
const LINE = 0.13;

function solid(g, d, fill = WHITE) {
  const p = new Path2D(d);
  g.strokeStyle = INK; g.lineWidth = LINE; g.stroke(p);
  g.fillStyle = fill; g.fill(p);
}
/** A thick white line with an ink edge. */
function rod(g, d, width = 0.2, color = WHITE) {
  const p = new Path2D(d);
  g.strokeStyle = INK; g.lineWidth = width + LINE; g.stroke(p);
  g.strokeStyle = color; g.lineWidth = width; g.stroke(p);
}
function person(g, x, s, fill = WHITE) {
  g.save(); g.translate(x, 0); g.scale(s, s);
  solid(g, 'M-0.55,0.75 C-0.55,0 0.55,0 0.55,0.75 Z', fill);
  solid(g, 'M0.33,-0.38 A0.33,0.33 0 1 1 -0.33,-0.38 A0.33,0.33 0 1 1 0.33,-0.38 Z', fill);
  g.restore();
}
/** A toy block with a letter or number on it. */
function block(text, color) {
  return (g) => {
    const size = 1.35;
    g.rotate(-0.08);
    solid(g, 'M-0.55,-0.78 H0.55 Q0.78,-0.78 0.78,-0.55 V0.55 Q0.78,0.78 0.55,0.78 H-0.55 Q-0.78,0.78 -0.78,0.55 V-0.55 Q-0.78,-0.78 -0.55,-0.78 Z', color);
    g.font = `600 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeStyle = INK; g.lineWidth = LINE * 1.8; g.strokeText(text, 0, 0.06);
    g.fillStyle = WHITE; g.fillText(text, 0, 0.06);
  };
}
const arrow = 'M-0.75,0 L0.05,-0.65 L0.05,-0.27 L0.7,-0.27 L0.7,0.27 L0.05,0.27 L0.05,0.65 Z';
function note(g) {
  rod(g, 'M-0.3,0.5 L-0.3,-0.55 L0.5,-0.72 L0.5,0.32', 0.17);
  solid(g, 'M-0.26,0.5 A0.26,0.2 0 1 1 -0.78,0.5 A0.26,0.2 0 1 1 -0.26,0.5 Z');
  solid(g, 'M0.54,0.32 A0.26,0.2 0 1 1 0.02,0.32 A0.26,0.2 0 1 1 0.54,0.32 Z');
}

export const ICONS = {
  ...CLUB_ICONS,
  '🦊': (g) => drawFoxHead(g, 0, 0, 0.95),
  '🦝': (g) => drawRaccoonHead(g, 0, 0, 0.95),
  '🏠': (g) => { solid(g, 'M0,-0.75 L0.82,-0.05 L0.58,-0.05 L0.58,0.68 L-0.58,0.68 L-0.58,-0.05 L-0.82,-0.05 Z'); solid(g, 'M-0.17,0.68 L-0.17,0.2 L0.17,0.2 L0.17,0.68 Z', '#ffd23f'); },
  '⬅️': (g) => solid(g, arrow),
  '➡️': (g) => { g.scale(-1, 1); solid(g, arrow); },
  '⬆️': (g) => { g.rotate(Math.PI / 2); solid(g, arrow); },
  '⬇️': (g) => { g.rotate(-Math.PI / 2); solid(g, arrow); },
  '👤': (g) => person(g, 0, 1),
  '👥': (g) => { person(g, 0.36, 0.8, '#4cc9f0'); person(g, -0.32, 0.9); },
  '🎵': note,
  '🔇': (g) => { note(g); rod(g, 'M-0.75,-0.7 L0.75,0.75', 0.16, '#ff5fa2'); },
  '📜': (g) => { solid(g, 'M-0.5,-0.7 L0.5,-0.7 L0.5,0.7 L-0.5,0.7 Z'); g.strokeStyle = INK; g.lineWidth = 0.1; g.stroke(new Path2D('M-0.28,-0.35 H0.28 M-0.28,0 H0.28 M-0.28,0.35 H0.1')); },
  '📒': (g) => { solid(g, 'M-0.6,-0.72 L0.6,-0.72 L0.6,0.72 L-0.6,0.72 Z'); solid(g, 'M-0.6,-0.72 L-0.34,-0.72 L-0.34,0.72 L-0.6,0.72 Z', '#ff5fa2'); star(g, 0.13, 0.02, 0.4, '#ffd23f', 0.08); },
  '📚': (g) => {
    solid(g, 'M-0.72,0.3 H0.72 V0.68 H-0.72 Z', '#ff5fa2');
    solid(g, 'M-0.6,-0.1 H0.64 V0.28 H-0.6 Z', '#4cc9f0');
    solid(g, 'M-0.05,-0.18 C-0.3,-0.36 -0.6,-0.34 -0.8,-0.26 L-0.8,-0.8 C-0.6,-0.88 -0.3,-0.86 0,-0.7 C0.3,-0.86 0.6,-0.88 0.8,-0.8 L0.8,-0.26 C0.6,-0.34 0.3,-0.36 0.05,-0.18 Z');
    g.strokeStyle = INK; g.lineWidth = 0.08; g.stroke(new Path2D('M0,-0.68 V-0.2'));
  },
  '🎉': (g) => {
    solid(g, 'M-0.78,0.78 L-0.36,-0.32 C-0.1,-0.2 0.2,0.1 0.32,0.36 Z', '#ffd23f');
    rod(g, 'M-0.02,-0.3 C0.05,-0.5 -0.1,-0.6 0,-0.8', 0.1, '#4cc9f0'); rod(g, 'M0.32,0 C0.5,-0.1 0.62,0.06 0.82,-0.04', 0.1, '#8ac926');
    star(g, 0.46, -0.48, 0.3, WHITE, 0.08);
    for (const [x, y, c] of [[-0.4, -0.65, '#ff9f1c'], [0.72, 0.38, WHITE], [0.2, -0.28, '#9b5de5']]) { g.beginPath(); g.arc(x, y, 0.1, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.05; g.stroke(); }
  },
  '🏆': (g) => {
    rod(g, 'M-0.4,-0.5 C-0.95,-0.6 -0.85,0.1 -0.3,0.05 M0.4,-0.5 C0.95,-0.6 0.85,0.1 0.3,0.05', 0.12, '#ffd23f');
    solid(g, 'M-0.12,0.1 H0.12 V0.5 H-0.12 Z', '#ffb52e'); solid(g, 'M-0.4,0.48 H0.4 V0.74 H-0.4 Z', WHITE);
    solid(g, 'M-0.48,-0.75 H0.48 C0.48,-0.1 0.3,0.2 0,0.24 C-0.3,0.2 -0.48,-0.1 -0.48,-0.75 Z', '#ffd23f');
    star(g, 0, -0.35, 0.24, WHITE, 0.06);
  },
  '✈️': (g) => {
    g.rotate(-0.12);
    rod(g, 'M0.86,-0.42 L0.86,0.42', 0.1, '#ffd23f');
    solid(g, 'M-0.86,-0.55 L-0.58,-0.55 L-0.3,-0.12 L-0.8,-0.02 Z', '#ff5fa2');
    solid(g, 'M-0.85,-0.08 C-0.4,-0.36 0.5,-0.42 0.74,-0.2 Q0.86,0 0.74,0.2 C0.4,0.42 -0.5,0.34 -0.85,-0.08 Z');
    solid(g, 'M0.02,-0.3 C0.06,-0.6 0.42,-0.6 0.46,-0.3 Z', '#4cc9f0');
    solid(g, 'M-0.2,0.02 L0.36,0.02 L0.02,0.6 L-0.34,0.6 Z', '#ff5fa2');
  },
  '🤿': (g) => {
    rod(g, 'M0.72,0.5 C0.9,0.4 0.84,0 0.84,-0.8', 0.16, '#ff9f1c');
    solid(g, 'M-0.72,-0.45 H0.45 Q0.68,-0.45 0.68,-0.2 V0.1 Q0.68,0.5 0.25,0.5 Q0.05,0.5 -0.13,0.24 Q-0.32,0.5 -0.52,0.5 Q-0.92,0.5 -0.92,0.1 V-0.2 Q-0.92,-0.45 -0.72,-0.45 Z', '#ff5fa2');
    solid(g, 'M-0.62,-0.24 H0.36 Q0.48,-0.24 0.48,-0.1 V0.06 Q0.48,0.3 0.26,0.3 Q0.12,0.3 -0.13,0 Q-0.38,0.3 -0.5,0.3 Q-0.72,0.3 -0.72,0.06 V-0.1 Q-0.72,-0.24 -0.62,-0.24 Z', '#8fe3ff');
    rod(g, 'M-0.54,-0.1 L-0.42,-0.1', 0.07);
  },
  '🛝': (g) => {
    rod(g, 'M-0.72,-0.62 V0.78 M-0.34,-0.62 V0.78', 0.13, '#ff5fa2'); rod(g, 'M-0.72,-0.28 H-0.34 M-0.72,0.08 H-0.34 M-0.72,0.44 H-0.34', 0.1, '#4cc9f0');
    solid(g, 'M-0.42,-0.62 C0,-0.6 0.02,0.42 0.5,0.46 L0.88,0.46 L0.88,0.74 L0.42,0.74 C-0.22,0.7 -0.2,-0.2 -0.46,-0.3 Z', '#ffd23f');
    rod(g, 'M-0.38,-0.68 C0.12,-0.62 0.12,0.32 0.52,0.36 L0.86,0.36', 0.1, '#ff9f1c');
  },
  '🪙': (g) => {
    g.lineWidth = LINE; g.strokeStyle = INK; g.beginPath(); g.arc(0, 0, 0.85, 0, 7); g.fillStyle = '#ffc21a'; g.fill(); g.stroke();
    g.beginPath(); g.arc(0, 0, 0.62, 0, 7); g.fillStyle = '#ffe14d'; g.fill(); star(g, 0, 0.02, 0.46, '#ff9f1c');
  },
  '🔤': block('A', '#ff5fa2'),
  '🔢': block('1', '#9b5de5'),
};
