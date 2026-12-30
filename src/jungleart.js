// Drawings of the Jungle's animals, which jungleworld.js stands up in its 3D jungle, and
// the colors of the light through the day. Sizes are in the jungle's own units (the fox
// is 3.25 tall), with y going down as canvases do.

import { INK } from './theme.js';

const TAU = Math.PI * 2;
const mod = (v, n) => ((v % n) + n) % n;
function blob(g, x, y, rx, ry, fill, line = 0, turn = 0) {
  g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, TAU);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.strokeStyle = INK; g.lineWidth = line; g.stroke(); }
}
function shape(g, d, fill, line = 0.09) {
  const p = new Path2D(d);
  if (fill) { g.fillStyle = fill; g.fill(p); }
  if (line) { g.strokeStyle = INK; g.lineWidth = line; g.lineJoin = g.lineCap = 'round'; g.stroke(p); }
}
function eye(g, x, y, r, { shut = false, look = 0 } = {}) {
  if (shut) { g.strokeStyle = INK; g.lineWidth = r * 0.4; g.lineCap = 'round'; g.beginPath(); g.arc(x, y + r * 0.4, r * 0.75, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); return; }
  blob(g, x, y, r, r * 1.08, '#fff', r * 0.24); blob(g, x + look * r * 0.35, y + r * 0.08, r * 0.52, r * 0.6, INK); blob(g, x + look * r * 0.35 + r * 0.18, y - r * 0.18, r * 0.18, r * 0.18, '#fff');
}

// ---- times of day --------------------------------------------------------------------
// The light changes as he gets further into the jungle.
const LIGHT = [
  { sky: [[255, 246, 196], [150, 226, 190]], wash: [255, 255, 255], glow: 0, name: 'morning' },
  { sky: [[255, 226, 140], [255, 160, 110]], wash: [255, 222, 176], glow: 0.1, name: 'sunset' },
  { sky: [[122, 92, 190], [38, 40, 104]], wash: [122, 124, 214], glow: 1, name: 'night' },
  { sky: [[255, 206, 214], [178, 168, 236]], wash: [240, 214, 240], glow: 0.2, name: 'dawn' },
];
/** What the light is like at vine `i`, blending from one to the next. */
export function lightAt(i, each = 5) {
  const at = Math.max(0, i) / each, n = Math.floor(at), k = Math.max(0, Math.min(1, (at - n - 0.6) / 0.4));
  const a = LIGHT[n % LIGHT.length], b = LIGHT[(n + 1) % LIGHT.length], mix = (p, q) => p.map((v, j) => v + (q[j] - v) * k);
  return { sky: [mix(a.sky[0], b.sky[0]), mix(a.sky[1], b.sky[1])], wash: mix(a.wash, b.wash), glow: a.glow + (b.glow - a.glow) * k };
}

// ---- vines that aren't vines ------------------------------------------------
/** Hanging at the bottom of its own tail end; about 1.2 across, and 1.7 tall. */
export function snakeHead(ctx, x, y, { now, laugh }) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(now / (laugh ? 60 : 500)) * (laugh ? 0.16 : 0.1));
  if (mod(now, 1500) < 420) { ctx.strokeStyle = INK; ctx.lineWidth = 0.2; const p = new Path2D('M0,0.5 V0.95 M0,0.95 L-0.16,1.16 M0,0.95 L0.16,1.16'); ctx.stroke(p); ctx.strokeStyle = '#ff5fa2'; ctx.lineWidth = 0.1; ctx.stroke(p); }
  shape(ctx, 'M-0.24,-0.35 C-0.8,-0.2 -0.75,0.4 -0.4,0.55 Q0,0.75 0.4,0.55 C0.75,0.4 0.8,-0.2 0.24,-0.35 Z', '#ffb52e'); shape(ctx, laugh ? 'M-0.3,0.3 Q0,0.72 0.3,0.3 Z' : 'M-0.28,0.36 Q0,0.55 0.28,0.36', laugh ? '#7a1f4a' : null, 0.07);
  for (const k of [-1, 1]) { eye(ctx, k * 0.3, -0.04, 0.2, { shut: !!laugh, look: Math.sin(now / 700) }); blob(ctx, k * 0.5, 0.28, 0.1, 0.07, '#ff8f8f'); }
  ctx.restore();
}

/** A monkey peeping down out of the leaves, upside down. */
export function drawMonkey(ctx, x, y, { now, laugh }) {
  ctx.save(); ctx.translate(x, y + Math.sin(now / 400) * 0.06); ctx.rotate(Math.PI + Math.sin(now / (laugh ? 70 : 600)) * 0.12);
  shape(ctx, 'M-0.6,0.5 L-0.5,2 L0.5,2 L0.6,0.5 Z', '#b9774a');
  for (const k of [-1, 1]) { blob(ctx, k * 0.88, -0.05, 0.34, 0.36, '#b9774a', 0.09); blob(ctx, k * 0.88, -0.05, 0.18, 0.2, '#ffd9b0'); }
  blob(ctx, 0, 0, 0.9, 0.82, '#b9774a', 0.09); blob(ctx, -0.28, -0.12, 0.36, 0.38, '#ffd9b0'); blob(ctx, 0.28, -0.12, 0.36, 0.38, '#ffd9b0'); blob(ctx, 0, 0.32, 0.58, 0.4, '#ffd9b0');
  for (const k of [-1, 1]) eye(ctx, k * 0.28, -0.12, 0.2, { shut: !!laugh, look: -0.6 });
  blob(ctx, -0.07, 0.17, 0.035, 0.03, INK); blob(ctx, 0.07, 0.17, 0.035, 0.03, INK);
  if (laugh) shape(ctx, 'M-0.3,0.32 Q0,0.36 0.3,0.32 Q0.22,0.64 0,0.64 Q-0.22,0.64 -0.3,0.32 Z', '#7a1f4a', 0.06); else shape(ctx, 'M-0.25,0.38 Q0,0.55 0.25,0.38', null, 0.07);
  ctx.restore();
}

// ---- bouncy animals --------------------------------------------------------------------------
/** Standing on (0, 0), about 5 wide and 2.1 tall; `on` is while he's bouncing off it. */
export function drawAnimal(ctx, kind, on = false) { ({ hippo, elephant, toad, croc })[kind](ctx, 1700, on, 1.3); }
/** Having a float on his back, belly up. */
function hippo(g, now, on) {
  const wag = Math.sin(now / 300) * 0.1;
  for (const k of [0.95, 1.75]) { g.save(); g.translate(k, -1.35); g.rotate(0.25 + wag * (k > 1 ? 1 : -1)); shape(g, 'M-0.28,0.5 L-0.26,-0.42 Q0,-0.62 0.26,-0.42 L0.28,0.5 Z', '#9a86c9'); for (const e of [-0.15, 0, 0.15]) blob(g, e, -0.42, 0.07, 0.08, '#ffe9f2'); g.restore(); }
  blob(g, 0.35, -0.75, 2.05, 1.35, '#a994d8', 0.1); blob(g, 0.3, -1.05, 1.5, 0.98, '#e4c9ee'); shape(g, 'M0.22,-1.42 L0.38,-1.28 M0.38,-1.42 L0.22,-1.28', null, 0.07);
  for (const k of [-1, 1]) blob(g, -1.75 + k * 0.42, -1.72, 0.2, 0.24, '#a994d8', 0.08);
  blob(g, -1.7, -1.05, 0.82, 0.76, '#a994d8', 0.1); blob(g, -1.9, -0.72, 0.86, 0.52, '#c1aee8', 0.09);
  for (const k of [-1, 1]) { eye(g, -1.7 + k * 0.3, -1.34, 0.2, { shut: !on && mod(now, 3100) < 1700 }); blob(g, -1.9 + k * 0.28, -0.92, 0.08, 0.06, INK); }
  if (on) shape(g, 'M-2.35,-0.66 Q-1.9,-0.52 -1.45,-0.66 Q-1.55,-0.28 -1.9,-0.28 Q-2.25,-0.28 -2.35,-0.66 Z', '#7a1f4a', 0.07); else shape(g, 'M-2.25,-0.58 Q-1.9,-0.38 -1.5,-0.58', null, 0.07);
}
/** Up to her chin in the river, trunk in the air: the bounce is a jet of water. */
function elephant(g, now, on, hit) {
  if (on) { const up = Math.min(1, hit * 5) * (hit > 0.7 ? Math.max(0, 1 - (hit - 0.7) * 2) : 1) * 3.6; g.fillStyle = 'rgba(190,240,255,0.9)'; g.beginPath(); g.moveTo(-0.22, -1.9); g.quadraticCurveTo(-0.3, -1.9 - up * 0.7, -0.75, -1.9 - up); g.quadraticCurveTo(0, -2.4 - up, 0.75, -1.9 - up); g.quadraticCurveTo(0.3, -1.9 - up * 0.7, 0.22, -1.9); g.fill(); for (let i = 0; i < 9; i++) blob(g, Math.sin(i * 2.3) * 1.3, -1.7 - up + mod(now / 260 + i * 0.4, 1.6), 0.12, 0.17, '#dff8ff'); }
  for (const k of [-1, 1]) { const f = Math.sin(now / (on ? 90 : 420)) * 0.12; g.save(); g.scale(k, 1); g.translate(0.7, -0.75); g.rotate(f); shape(g, 'M0,-0.55 C0.7,-1.15 1.75,-0.7 1.65,0.1 C1.55,0.75 0.7,0.75 0,0.45 Z', '#8fb4d8', 0.1); shape(g, 'M0.25,-0.35 C0.75,-0.75 1.4,-0.45 1.32,0.08 C1.2,0.48 0.7,0.45 0.25,0.25 Z', '#ffc0d4', 0); g.restore(); }
  blob(g, 0, -0.65, 1.05, 0.98, '#9cc2e6', 0.1);
  shape(g, 'M-0.3,-0.45 C-0.42,-1.1 -0.34,-1.6 -0.36,-1.98 Q0,-2.16 0.36,-1.98 C0.34,-1.6 0.42,-1.1 0.3,-0.45 Z', '#aed0f0', 0.09); blob(g, 0, -2, 0.33, 0.12, '#ff9fb8', 0.07);
  g.strokeStyle = '#7fa6cc'; g.lineWidth = 0.06; for (const y of [-0.9, -1.2, -1.5]) { g.beginPath(); g.moveTo(-0.26, y); g.quadraticCurveTo(0, y + 0.1, 0.26, y); g.stroke(); }
  for (const k of [-1, 1]) { eye(g, k * 0.62, -0.88, 0.2, { shut: on || mod(now, 2900) < 140 }); blob(g, k * 0.72, -0.5, 0.17, 0.1, '#ffa9c0'); }
}
function toad(g, now, on) {
  for (const k of [-1, 1]) { blob(g, k * 1.75, -0.5, 0.72, 0.62, '#62b83f', 0.1); blob(g, k * 0.88, -1.72, 0.44, 0.42, '#7fd14f', 0.1); }
  shape(g, 'M-2,0.1 C-2.2,-1.1 -1.2,-1.75 0,-1.75 C1.2,-1.75 2.2,-1.1 2,0.1 Z', '#7fd14f', 0.1); shape(g, 'M-1.35,0.1 C-1.3,-0.5 -0.7,-0.72 0,-0.72 C0.7,-0.72 1.3,-0.5 1.35,0.1 Z', '#e6f7b0', 0);
  for (const [x, y, r] of [[-1.45, -0.95, 0.16], [1.35, -1.1, 0.2], [1.65, -0.7, 0.12], [-0.1, -1.5, 0.14]]) blob(g, x, y, r, r * 0.8, '#5aa83a');
  for (const k of [-1, 1]) { eye(g, k * 0.88, -1.76, 0.29, { shut: on, look: Math.sin(now / 900) }); blob(g, k * 1.35, -0.72, 0.22, 0.13, '#ff9fb8'); }
  if (on) { shape(g, 'M-1.1,-1 Q0,-0.85 1.1,-1 Q0.9,-0.25 0,-0.25 Q-0.9,-0.25 -1.1,-1 Z', '#7a1f4a', 0.08); shape(g, 'M-0.4,-0.55 Q0,-0.75 0.4,-0.55 Q0.5,0.25 0,0.3 Q-0.5,0.25 -0.4,-0.55 Z', '#ff7a9c', 0.07); } else shape(g, 'M-1.2,-1.02 Q0,-0.55 1.2,-1.02', null, 0.09);
}


/** Coming straight at you: a lot of teeth, but only pretending. */
function croc(g, now, on) {
  for (const k of [-1, 1]) { blob(g, k * 0.72, -1.32, 0.42, 0.4, '#6fae48', 0.1); eye(g, k * 0.72, -1.36, 0.28, { look: -k * 0.4 }); }
  shape(g, 'M-1.7,0.3 C-1.75,-0.75 -1.05,-1.15 0,-1.15 C1.05,-1.15 1.75,-0.75 1.7,0.3 Z', '#7fc155', 0.1);
  shape(g, 'M-1.45,0.3 Q-1.4,-0.4 0,-0.42 Q1.4,-0.4 1.45,0.3 Z', on ? '#7a1f4a' : '#a63a5c', 0.08);
  for (let i = -3; i <= 3; i++) shape(g, `M${i * 0.36 - 0.15},${-0.4 + Math.abs(i) * 0.055} l0.15,0.34 l0.15,-0.34 Z`, '#fff', 0.05);
  for (const k of [-1, 1]) blob(g, k * 0.3, -0.85, 0.11, 0.08, INK);
}
