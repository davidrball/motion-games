// Drawings for the Jungle game: the layers of trees, the vines (and things that only
// look like vines), the bouncy animals and the gorilla. No game rules in here; those are
// in vines.js, and the game itself is scenes/jungle.js.
//
// Everything is drawn in the jungle's own units (see vines.js), except that y goes DOWN
// here, as canvases do: a height of 5 is y = -5.

import { INK } from './theme.js';
import { TOP, vineX } from './vines.js';

const TAU = Math.PI * 2;
const mod = (v, n) => ((v % n) + n) % n;
function seeded(a) {
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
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
/** One long pointed leaf from (x, y), pointing along `a`. */
function leaf(g, x, y, long, a, fill, line = 0, wide = 0.26) {
  g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(long * 0.45, -long * wide * 1.6, long, 0); g.quadraticCurveTo(long * 0.45, long * wide * 1.6, 0, 0);
  g.fillStyle = fill; g.fill();
  if (line) { g.strokeStyle = INK; g.lineWidth = line; g.lineJoin = 'round'; g.stroke(); }
  g.restore();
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
const rgb = (c) => `rgb(${c.map(Math.round).join(',')})`;
/** What the light is like at vine `i`, blending from one to the next. */
export function lightAt(i, each = 5) {
  const at = Math.max(0, i) / each, n = Math.floor(at), k = Math.max(0, Math.min(1, (at - n - 0.6) / 0.4));
  const a = LIGHT[n % LIGHT.length], b = LIGHT[(n + 1) % LIGHT.length], mix = (p, q) => p.map((v, j) => v + (q[j] - v) * k);
  return { sky: [mix(a.sky[0], b.sky[0]), mix(a.sky[1], b.sky[1])], wash: mix(a.wash, b.wash), glow: a.glow + (b.glow - a.glow) * k };
}

// ---- the layers of trees ----------------------------------------------------------------
// Each is painted once on to a strip this wide, which then repeats for ever.
const WIDE = 28, HIGH = 17;
const wrap = (x, r, draw) => { for (const o of [-WIDE, 0, WIDE]) if (x + o + r > 0 && x + o - r < WIDE) draw(x + o); };

const LAYERS = {
  /** Misty trees a long way off, and a waterfall. */
  far(g, rnd) {
    const greens = ['#8ed6ad', '#7ccb9f', '#9be0b6'];
    for (let i = 0; i < 26; i++) { const x = rnd() * WIDE, r = 1.4 + rnd() * 1.8, y = -(5 + rnd() * 4.5), c = greens[i % 3]; wrap(x, r, (X) => { g.fillStyle = '#74bf98'; g.fillRect(X - 0.22, y, 0.44, -y); blob(g, X, y, r, r * 0.72, c); }); }
    g.fillStyle = '#74c39a'; g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= WIDE; x += 0.5) g.lineTo(x, -4.6 - Math.sin((x / WIDE) * TAU * 3) * 0.8 - Math.sin((x / WIDE) * TAU * 7) * 0.35); g.lineTo(WIDE, 0); g.fill();
    // The waterfall, down a grey cliff.
    shape(g, 'M8,0 L8.6,-7.6 Q10.8,-8.8 13.2,-7.8 L14,0 Z', '#93b3ad', 0); shape(g, 'M9.8,0 L9.9,-8.1 Q10.9,-8.5 11.9,-8.1 L12.2,0 Z', '#dff8ff', 0);
    g.strokeStyle = '#ffffff'; g.lineWidth = 0.1; for (const x of [10.3, 10.9, 11.5]) { g.beginPath(); g.moveTo(x, -8); g.lineTo(x + 0.05, -0.4); g.stroke(); }
    for (let i = 0; i < 8; i++) blob(g, 9.2 + i * 0.5, -1.4 - (i % 2) * 0.3, 0.6, 0.5, 'rgba(255,255,255,0.75)');
  },
  /** Big trunks with roots, ferns, and an old stone face. */
  mid(g, rnd) {
    for (const [x, w] of [[3, 0.8], [9.5, 1.15], [17, 0.7], [23.5, 1]]) wrap(x, 5, (X) => {
      g.save(); g.translate(X, 0);
      shape(g, `M${-w * 2.4},0 Q${-w},-1 ${-w * 0.8},-4 L${-w * 0.62},-12.6 L${w * 0.62},-12.6 L${w * 0.8},-4 Q${w},-1 ${w * 2.4},0 Z`, '#5a8f62', 0);
      shape(g, `M${w * 0.1},0 Q${w * 0.35},-4 ${w * 0.25},-12.6 L${w * 0.62},-12.6 L${w * 0.8},-4 Q${w},-1 ${w * 2.4},0 Z`, '#4b7f58', 0);
      g.strokeStyle = '#437350'; g.lineWidth = 0.07; g.lineCap = 'round'; for (let k = 0; k < 5; k++) { const y = -2.5 - k * 1.9; g.beginPath(); g.moveTo(-w * 0.4, y); g.quadraticCurveTo(0, y - 0.3, w * 0.2, y - 0.05); g.stroke(); }
      // A creeper wound round it.
      g.strokeStyle = '#6fbf5e'; g.lineWidth = 0.16; for (let k = 0; k < 5; k++) { const y = -1.8 - k * 2.6; g.beginPath(); g.moveTo(-w * 0.75, y); g.quadraticCurveTo(0, y - 0.2, w * 0.75, y - 1.1); g.stroke(); leaf(g, -w * 0.3, y - 0.15, 0.6, -1.9, '#7fd06c'); leaf(g, w * 0.4, y - 0.7, 0.6, -0.6, '#7fd06c'); }
      g.restore();
    });
    // A mossy stone head with a surprised face.
    g.save(); g.translate(13.2, 0); shape(g, 'M-1.7,0 L-1.6,-3.4 Q-1.5,-4.5 0,-4.6 Q1.5,-4.5 1.6,-3.4 L1.7,0 Z', '#8fa79a', 0.08);
    for (const k of [-1, 1]) { shape(g, `M${k * 0.25},-3 h${k * 0.85} v0.55 h${-k * 0.85} Z`, '#53695f', 0.06); } shape(g, 'M-0.25,-2.6 L0.25,-2.6 L0.42,-1.6 L-0.42,-1.6 Z', '#a5bbae', 0.06); blob(g, 0, -0.95, 0.5, 0.36, '#53695f', 0.06);
    for (let i = 0; i < 7; i++) blob(g, -1.4 + i * 0.47, -4.35 + Math.abs(i - 3) * 0.1, 0.42, 0.26, '#7cc665'); g.restore();
    for (let i = 0; i < 44; i++) { const x = rnd() * WIDE, long = 1 + rnd() * 1.6, c = ['#58a85a', '#6cba62', '#4c9a58'][i % 3]; wrap(x, 3, (X) => { for (let k = -2; k <= 2; k++) leaf(g, X, 0, long * (1 - Math.abs(k) * 0.12), -Math.PI / 2 + k * 0.5, c, 0, 0.14); }); }
  },
  /** The roof of leaves the vines hang from. Its underside is at TOP. */
  roof(g, rnd) {
    g.fillStyle = '#3c8f4c'; g.fillRect(0, -TOP - 3, WIDE, 2.7);
    const greens = ['#3c8f4c', '#4aa556', '#5cba5e', '#357f49'];
    for (let i = 0; i < 90; i++) { const x = rnd() * WIDE, top = i % 2, y = top ? -TOP - 3 - rnd() * 0.9 : -TOP - 0.2 + rnd() * 0.25, r = 0.7 + rnd() * 0.7; wrap(x, r, (X) => blob(g, X, y, r, r * 0.62, greens[i % 4])); }
    for (let i = 0; i < 60; i++) { const x = rnd() * WIDE, y = -TOP - 2.8 + rnd() * 2.6, a = rnd() * TAU, c = ['#6fcb68', '#2f7543', '#58b35c'][i % 3]; wrap(x, 1.2, (X) => leaf(g, X, y, 0.9, a, c)); }
    // A long branch along the middle, and flowers.
    for (let i = 0; i < 12; i++) { const x = rnd() * WIDE, y = -TOP - 0.3 - rnd() * 1.6, c = ['#ff5fa2', '#ffd23f', '#ff8a4c'][i % 3]; wrap(x, 0.5, (X) => { for (let k = 0; k < 5; k++) blob(g, X + Math.cos(k * 1.256) * 0.2, y + Math.sin(k * 1.256) * 0.2, 0.17, 0.17, c); blob(g, X, y, 0.13, 0.13, '#fff6c8'); }); }
    for (let i = 0; i < 34; i++) { const x = rnd() * WIDE; wrap(x, 1.2, (X) => leaf(g, X, -TOP + 0.1, 0.8 + rnd() * 0.5, Math.PI / 2 + (rnd() - 0.5) * 0.9, greens[i % 3])); }
  },
  /** Big dark leaves right at the front. */
  front(g, rnd) {
    for (let i = 0; i < 15; i++) { const x = (i + rnd() * 0.5) * (WIDE / 15), c = ['#1f5b3a', '#266940', '#1a4f35'][i % 3]; wrap(x, 3, (X) => { for (let k = -2; k <= 2; k++) leaf(g, X, 0.8, 1.7 - Math.abs(k) * 0.2, -Math.PI / 2 + k * 0.55, c, 0, 0.2); }); }
  },
};

/** The jungle's scenery, in strips that are painted when first needed (and again if the screen changes size). */
export class Scenery {
  constructor() { this.strips = {}; this.scale = 0; }

  strip(name, scale) {
    const want = Math.min(110, Math.ceil(scale));
    if (Math.abs(this.scale - want) > 1) { this.scale = want; this.strips = {}; }
    return (this.strips[name] ||= (() => {
      const c = document.createElement('canvas'); c.width = WIDE * want; c.height = (HIGH + 1) * want;
      const g = c.getContext('2d'); g.scale(want, want); g.translate(0, HIGH); LAYERS[name](g, seeded(name.length * 77 + 5));
      return c;
    })());
  }

  /** Lay a strip across the view. `near` is how much it moves with the camera: 0 far off, 1 where the fox is. */
  lay(ctx, name, cam, near, lift = near) {
    const img = this.strip(name, cam.scale), left = cam.x * near, y = cam.y - cam.y * lift;   // cam.y: how far up the bottom of the view is
    for (let x = Math.floor(left / WIDE) * WIDE; x < left + cam.w; x += WIDE) ctx.drawImage(img, x - left + cam.x, -HIGH - y, WIDE + 0.02, HIGH + 1);
  }

  /** Everything behind the vines. The context is already in jungle units. */
  behind(ctx, cam, light, now) {
    const { x, y, w, h } = cam, top = -y - h;
    const sky = ctx.createLinearGradient(0, top, 0, -y); sky.addColorStop(0, rgb(light.sky[1])); sky.addColorStop(0.75, rgb(light.sky[0]));
    ctx.fillStyle = sky; ctx.fillRect(x, top, w, h);
    // The sun, or at night the moon, with stars.
    const sx = x + w * 0.36, sy = top + h * 0.3;
    if (light.glow > 0.3) { ctx.fillStyle = `rgba(255,255,255,${light.glow * 0.8})`; for (let i = 0; i < 40; i++) { const r = 0.03 + (i % 3) * 0.015; ctx.beginPath(); ctx.arc(x + mod(i * 7.13, w), top + mod(i * 3.77, h * 0.7), r * (1 + 0.4 * Math.sin(now / 300 + i)), 0, TAU); ctx.fill(); } }
    blob(ctx, sx, sy, 1.9, 1.9, 'rgba(255,255,230,0.25)'); blob(ctx, sx, sy, 1.35, 1.35, light.glow > 0.5 ? '#fdf8dc' : '#fff3b0');
    this.lay(ctx, 'far', cam, 0.12, 0.35);
    ctx.fillStyle = rgb(light.sky[0]); ctx.globalAlpha = 0.22; ctx.fillRect(x, top, w, h); ctx.globalAlpha = 1;
    // Slanting sunbeams.
    if (light.glow < 0.5) { ctx.fillStyle = `rgba(255,250,200,${0.16 * (1 - light.glow * 2)})`; for (let i = 0; i < 4; i++) { const bx = x + mod(i * 7.5 - x * 0.2, w + 8) - 4, wide = 1 + (i % 2) * 0.8, s = Math.sin(now / 1900 + i) * 0.3; ctx.beginPath(); ctx.moveTo(bx + 3, top); ctx.lineTo(bx + 3 + wide, top); ctx.lineTo(bx + wide * 2 - 2 + s, -y); ctx.lineTo(bx - 2 + s, -y); ctx.fill(); } }
    this.lay(ctx, 'mid', cam, 0.42, 0.7);
    this.river(ctx, cam, now);
  }

  river(ctx, { x, y, w }, now) {
    const t = now / 1000, line = (h, amp, speed) => { ctx.beginPath(); ctx.moveTo(x, 3); for (let X = x; X <= x + w + 0.4; X += 0.4) ctx.lineTo(X, -h - Math.sin(X * 1.3 + t * speed) * amp); ctx.lineTo(x + w + 0.4, 3); ctx.fill(); };
    if (y > 2) return;
    ctx.fillStyle = '#37b3b8'; line(0.55, 0.07, 1.1); ctx.fillStyle = '#2a9bb0'; line(0.2, 0.08, -1.4);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
    for (let i = Math.floor(x / 2.3); i < (x + w) / 2.3; i++) { const X = i * 2.3 + Math.sin(t * 0.7 + i) * 0.3; ctx.beginPath(); ctx.moveTo(X, -0.05 - (i % 2) * 0.2); ctx.lineTo(X + 0.7, -0.05 - (i % 2) * 0.2); ctx.stroke(); }
    // Lily pads, and a crocodile who only watches.
    for (let i = Math.floor(x / 12) - 1; i <= (x + w) / 12; i++) {
      const X = i * 12 + 1.2, b = Math.sin(t * 1.2 + i) * 0.05;
      blob(ctx, X, -0.35 + b, 0.7, 0.18, '#5cc067', 0.06); blob(ctx, X + 1.3, -0.2 + b, 0.5, 0.14, '#4aa556', 0.06); blob(ctx, X + 0.1, -0.52 + b, 0.18, 0.14, '#ff9fc8', 0.05);
      if (i % 2) continue;
      const cx = i * 12 - 2.4 + Math.sin(t * 0.3 + i) * 0.8, up = 0.16 + Math.sin(t * 0.8 + i) * 0.12;
      ctx.save(); ctx.translate(cx, -0.35 - up); shape(ctx, 'M-0.6,0.5 L-0.5,0 Q0.3,-0.12 1.8,0.08 Q2.1,0.2 2,0.5 Z', '#6aa544', 0.07); for (const k of [-0.32, 0.12]) eye(ctx, k, -0.16, 0.2, { look: Math.sin(t * 0.5 + i), shut: mod(t + i, 4.3) < 0.15 }); blob(ctx, 1.72, 0.1, 0.05, 0.04, INK); ctx.restore();
    }
  }

  /** The roof of leaves, which hides where the vines are tied, and then the light over everything so far. */
  overhead(ctx, cam, light, now) {
    this.lay(ctx, 'roof', cam, 1);
    if (light.wash.some((v) => v < 253)) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = rgb(light.wash); ctx.fillRect(cam.x, -cam.y - cam.h, cam.w, cam.h); ctx.restore(); }
    if (light.glow > 0.05) for (let i = 0; i < 26; i++) {   // fireflies
      const X = cam.x + mod(i * 5.3 - cam.x * 0.8 + Math.sin(now / 1100 + i * 2) * 0.8, cam.w), Y = -1 - mod(i * 2.9, 9) + Math.sin(now / 800 + i) * 0.5, a = light.glow * Math.max(0, Math.sin(now / 420 + i * 1.9));
      blob(ctx, X, Y, 0.26, 0.26, `rgba(230,255,120,${a * 0.3})`); blob(ctx, X, Y, 0.09, 0.09, `rgba(250,255,190,${a})`);
    }
  }

  /** The water nearest us, over the bottoms of whoever is sitting in it. */
  shallows(ctx, { x, y, w }, light, now) {
    if (y > 1) return;
    const t = now / 1000, dim = (c) => rgb(c.map((v, i) => (v * light.wash[i]) / 255));
    for (const [c, h, amp, speed] of [[[70, 190, 200], 0.02, 0.06, 1.2], [[42, 155, 176], -0.12, 0.06, -1.1]]) { ctx.fillStyle = dim(c); ctx.beginPath(); ctx.moveTo(x, 3); for (let X = x; X <= x + w + 0.4; X += 0.4) ctx.lineTo(X, -h - Math.sin(X * 1.5 + t * speed) * amp); ctx.lineTo(x + w + 0.4, 3); ctx.fill(); }
  }

  front(ctx, cam) { if (cam.y < 1.5) { ctx.save(); ctx.translate(0, 0.75); this.lay(ctx, 'front', cam, 1.35, 1.35); ctx.restore(); } }
}

// ---- vines, and things that look like vines ------------------------------------------------
/** Vine `i`, hanging at angle `th`. `held` is how far down he's holding on (0 for nobody); `next` makes it glow. */
export function drawVine(ctx, i, kind, th, { long = 5.6, held = false, now = 0, next = 0, laugh = 0 } = {}) {
  const x0 = vineX(i), y0 = -TOP, end = long + (kind === 'snake' ? 1.1 : 1.3), t = now / 1000;
  // Straight when someone's weight is on it, a bit bendy when not.
  const at = (d) => { const k = d / long, bend = held ? (d > long ? (d - long) * 0.12 : 0) : Math.sin(k * 3 + t * 1.3 + i) * 0.13 * k, a = th - (held && d > long ? th * 0.12 * (d - long) : 0); return [x0 + Math.sin(a) * d + bend * Math.cos(a), y0 + Math.cos(a) * d]; };
  const trace = () => { ctx.beginPath(); for (let d = -1; d <= end + 0.01; d += 0.35) ctx.lineTo(...at(Math.min(d, end))); };
  const line = (w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; trace(); ctx.stroke(); };
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  if (next) { line(0.95, `rgba(255,240,120,${0.3 * next})`); line(0.65, `rgba(255,250,190,${0.45 * next})`); }
  if (kind === 'vine') {
    line(0.4, INK); line(0.24, '#7cc94f'); ctx.setLineDash([0.3, 0.55]); line(0.08, '#b4ec7a'); ctx.setLineDash([]);
    for (let d = 1.2, k = 1; d < end; d += 0.95, k = -k) { const [x, y] = at(d); if (!held || Math.abs(d - long) > 0.5) leaf(ctx, x + k * 0.1, y, 0.62, (k > 0 ? 0.5 : Math.PI - 0.5) - th, k > 0 ? '#5cc067' : '#8fdc62', 0.06); }
  } else if (kind === 'tail') {   // that's no vine, it's the end of a monkey
    line(0.46, INK); line(0.3, '#b9774a'); const [x, y] = at(end);
    ctx.strokeStyle = INK; for (const [w, c] of [[0.46, INK], [0.3, '#b9774a']]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(x + 0.35, y, 0.35, Math.PI, Math.PI * 0.1, true); ctx.stroke(); }
    drawMonkey(ctx, x0 + 1.15, -TOP + 1.35, { now, laugh });
  } else {
    line(0.62, INK); line(0.44, '#ff9f1c'); ctx.setLineDash([0.28, 0.42]); line(0.44, '#ffe14d'); ctx.setLineDash([]);
    const [x, y] = at(end); snakeHead(ctx, x, y + 0.1, { now, laugh });
  }
  ctx.restore();
}

function snakeHead(ctx, x, y, { now, laugh }) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(now / (laugh ? 60 : 500)) * (laugh ? 0.16 : 0.1));
  if (mod(now, 1500) < 420) { ctx.strokeStyle = INK; ctx.lineWidth = 0.2; const p = new Path2D('M0,0.5 V0.95 M0,0.95 L-0.16,1.16 M0,0.95 L0.16,1.16'); ctx.stroke(p); ctx.strokeStyle = '#ff5fa2'; ctx.lineWidth = 0.1; ctx.stroke(p); }
  shape(ctx, 'M-0.24,-0.35 C-0.8,-0.2 -0.75,0.4 -0.4,0.55 Q0,0.75 0.4,0.55 C0.75,0.4 0.8,-0.2 0.24,-0.35 Z', '#ffb52e'); shape(ctx, laugh ? 'M-0.3,0.3 Q0,0.72 0.3,0.3 Z' : 'M-0.28,0.36 Q0,0.55 0.28,0.36', laugh ? '#7a1f4a' : null, 0.07);
  for (const k of [-1, 1]) { eye(ctx, k * 0.3, -0.04, 0.2, { shut: !!laugh, look: Math.sin(now / 700) }); blob(ctx, k * 0.5, 0.28, 0.1, 0.07, '#ff8f8f'); }
  ctx.restore();
}

/** A monkey peeping down out of the leaves, upside down. */
function drawMonkey(ctx, x, y, { now, laugh }) {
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
/** `hit` is seconds since he landed on it (or null). Their tops are 2.1 above the river. */
export function drawBouncy(ctx, kind, x, { now = 0, hit = null } = {}) {
  const on = hit !== null && hit < 1.6, squash = on ? 1 - Math.sin(Math.min(1, hit * 1.1) * Math.PI * 3.5) * 0.42 * Math.max(0, 1 - hit * 0.8) : 1 + Math.sin(now / 600 + x) * 0.02;
  ctx.save(); ctx.translate(x, 0); ctx.scale(1 + (1 - squash) * 0.45, squash);
  ({ hippo, elephant, toad })[kind](ctx, now, on, hit);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(x, -0.18, 2.5 + Math.sin(now / 500) * 0.12, 0.16, 0, 0, TAU); ctx.fill();
}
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

/** A huge gorilla, rising out of the river, thumping his chest. (0, 0) is the middle of his chest's bottom edge. */
export function drawGorilla(ctx, x, y, size, { beat = 0, now = 0 } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size, size);
  const fur = '#5b5470', skin = '#a99fb8', roar = beat > 0.15;
  shape(ctx, 'M-2.3,0.4 C-2.7,-1.9 -1.6,-2.9 0,-2.9 C1.6,-2.9 2.7,-1.9 2.3,0.4 Z', fur, 0.1);
  shape(ctx, 'M-1.15,-1.75 Q-0.6,-2.15 0,-1.8 Q0.6,-2.15 1.15,-1.75 Q1.35,-0.7 0,-0.55 Q-1.35,-0.7 -1.15,-1.75 Z', skin, 0.08); shape(ctx, 'M0,-1.75 V-0.65', null, 0.07);
  shape(ctx, 'M-1.05,-3.1 C-1.25,-4.4 -0.7,-5.05 0,-5.05 C0.7,-5.05 1.25,-4.4 1.05,-3.1 C0.8,-2.35 -0.8,-2.35 -1.05,-3.1 Z', fur, 0.1);
  for (const k of [-1, 1]) blob(ctx, k * 1.12, -3.75, 0.2, 0.27, skin, 0.08);
  shape(ctx, 'M-0.78,-3.95 Q-0.4,-4.3 0,-4.02 Q0.4,-4.3 0.78,-3.95 Q0.85,-3.5 0.7,-3.2 Q0.8,-2.6 0,-2.55 Q-0.8,-2.6 -0.7,-3.2 Q-0.85,-3.5 -0.78,-3.95 Z', skin, 0.08);
  for (const k of [-1, 1]) { eye(ctx, k * 0.33, -3.75, 0.19); shape(ctx, `M${k * 0.1},-3.92 L${k * 0.62},-4.06`, null, 0.13); blob(ctx, k * 0.12, -3.33, 0.08, 0.06, INK); }
  if (roar) shape(ctx, 'M-0.45,-3.1 Q0,-3.2 0.45,-3.1 Q0.45,-2.65 0,-2.64 Q-0.45,-2.65 -0.45,-3.1 Z', '#7a1f4a', 0.07); else shape(ctx, 'M-0.38,-2.95 Q0,-2.78 0.38,-2.95', null, 0.08);
  for (const k of [-1, 1]) {   // big arms, thumping in turn
    const hit = Math.max(0, Math.sin(now / 75) * k) * beat, hx = k * (0.75 + 0.9 * (1 - hit)), hy = -1.35 - 0.25 * hit;
    for (const [w, c] of [[0.98, INK], [0.78, '#6a6382']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(k * 1.95, -2.15); ctx.quadraticCurveTo(k * 3.1, -0.9, hx, hy); ctx.stroke(); }
    blob(ctx, hx, hy, 0.5, 0.46, skin, 0.09); ctx.strokeStyle = INK; ctx.lineWidth = 0.06; for (const o of [-0.18, 0, 0.18]) { ctx.beginPath(); ctx.moveTo(hx + o, hy - 0.18); ctx.lineTo(hx + o, hy + 0.12); ctx.stroke(); }
  }
  ctx.restore();
}
