// The cast: a helpful fox (Dad) and a rascal of a raccoon (Mom), drawn as vector shapes so
// they stay sharp on a TV and can be posed and animated from code.
//
//   drawFox(ctx, x, y, height, { pose, mood, now, ... })       facing us
//   drawFoxBack(ctx, x, y, height, { run, colors, now })       seen from behind (Fox Run, Fox Flight)
//   drawRaccoon(ctx, x, y, height, { pose, mood, now, ... })
//   drawFoxHead / drawRaccoonHead(ctx, x, y, radius)           for icons
//
// (x, y) is the point between the feet. Inside, each character is about 345
// units tall with y going up as negative numbers.

import { INK } from './theme.js';

const TALL = 345;
const W = '#fff4e3';
const FOX = { fur: '#ff8a2b', dark: '#5a2b3c', scarf: '#1fd0bd', scarfDark: '#12b5a6' };
export const FOX_COLORS = [FOX, { fur: '#4c9bf0', dark: '#23407c', scarf: '#ffd23f', scarfDark: '#e0ae10' }];
const FUR = '#a29dbd', MASK = '#4a3f68', PALE = '#fbf5fc', BOW = '#ff5fa2';

const paths = new Map();
const path = (d) => { let p = paths.get(d); if (!p) paths.set(d, p = new Path2D(d)); return p; };

/** Fill a shape and give it the ink outline (line = 0 for none). */
function shape(ctx, d, fill, line = 6) {
  const p = typeof d === 'string' ? path(d) : d;
  if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
  if (line) { ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke(p); }
}
function oval(ctx, x, y, rx, ry, fill, line = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (line) { ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke(); }
}
function bothSides(ctx, draw) {
  for (const k of [-1, 1]) { ctx.save(); ctx.scale(k, 1); draw(k); ctx.restore(); }
}

function arm(ctx, side, [hx, hy], fur, paw) {
  const sx = side * 40, sy = -102;
  const trace = () => { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + hx) / 2 + side * 12, (sy + hy) / 2 + 12, hx, hy); };
  ctx.strokeStyle = INK; ctx.lineWidth = 31; trace(); ctx.stroke();
  ctx.strokeStyle = fur; ctx.lineWidth = 20; trace(); ctx.stroke();
  oval(ctx, hx, hy, 14, 14, paw, 5);
}

/** Where the paws are for each pose. A pose can also be the two positions themselves: [[x, y], [x, y]]. */
function arms(pose, now) {
  if (Array.isArray(pose)) return pose;
  const wag = Math.sin(now / 130);
  switch (pose) {
    case 'wave': return [[-90, -60], [150 + wag * 10, -208 + Math.abs(wag) * 6]];
    case 'cheer': return [[-148 - wag * 6, -222 + wag * 14], [148 + wag * 6, -222 + wag * 14]];
    case 'point': return [[-90, -60], [140 + wag * 6, -112]];
    case 'sneak': return [[-78, -128 + wag * 4], [78, -128 - wag * 4]];
    case 'giggle': return [[-60, -112 + wag * 6], [60, -112 - wag * 6]];
    case 'dangle': return [[-9, -350], [9, -362]];   // hanging on to a string overhead
    default: return [[-90, -60], [90, -60]];
  }
}

// ---- faces ------------------------------------------------------------------

const MOUTHS = {
  smile: (ctx, y) => shape(ctx, `M-22,${y} Q-11,${y + 13} 0,${y} Q11,${y + 13} 22,${y}`, null),
  happy: (ctx, y) => {
    shape(ctx, `M-24,${y} Q0,${y + 6} 24,${y} Q20,${y + 31} 0,${y + 31} Q-20,${y + 31} -24,${y}Z`, '#7a1f4a');
    shape(ctx, `M-13,${y + 22} Q0,${y + 12} 13,${y + 22} Q8,${y + 28} 0,${y + 28} Q-8,${y + 28} -13,${y + 22}Z`, '#ff7a9c', 0);
  },
  wow: (ctx, y) => oval(ctx, 0, y + 12, 11, 13, '#7a1f4a', 6),
  smirk: (ctx, y) => {
    shape(ctx, `M-18,${y + 6} Q6,${y + 17} 28,${y - 5} M28,${y - 5} q5,-1 6,-6`, null);
  },
  oops: (ctx, y) => shape(ctx, `M-24,${y + 12} q8,-12 16,0 t16,0 t16,0`, null),
};
const FOX_FACE = { smile: ['smile', 'open'], happy: ['happy', 'open'], joy: ['happy', 'shut'], wow: ['wow', 'wide'], oops: ['oops', 'open'] };
const COON_FACE = { sly: ['smirk', 'sly'], laugh: ['happy', 'shut'], wow: ['wow', 'wide'] };

const blinking = (now, offset) => (now + offset) % 3700 < 130;

function foxHead(ctx, mood, now, c = FOX) {
  let [mouth, eyes] = FOX_FACE[mood] || FOX_FACE.smile;
  if (eyes === 'open' && blinking(now, 0)) eyes = 'shut';
  bothSides(ctx, () => {
    shape(ctx, 'M28,-268 C45,-300 66,-330 84,-346 C100,-315 106,-270 98,-232Z', c.fur);
    shape(ctx, 'M56,-272 C64,-294 74,-310 82,-319 C89,-296 90,-272 86,-252Z', c.dark, 0);
  });
  shape(ctx, 'M0,-288 C58,-288 98,-258 106,-206 Q112,-190 128,-178 C100,-140 50,-118 0,-118 C-50,-118 -100,-140 -128,-178 Q-112,-190 -106,-206 C-98,-258 -58,-288 0,-288Z', c.fur);
  shape(ctx, 'M-122,-178 C-90,-200 -60,-196 -44,-182 C-28,-170 -14,-186 0,-204 C14,-186 28,-170 44,-182 C60,-196 90,-200 122,-178 C96,-143 48,-121 0,-121 C-48,-121 -96,-143 -122,-178Z', W, 0);
  bothSides(ctx, () => { ctx.globalAlpha *= 0.75; oval(ctx, 78, -168, 15, 9, '#ff9d9d'); });
  for (const x of [-44, 44]) {
    if (eyes === 'shut') { shape(ctx, `M${x - 15},-207 Q${x},-229 ${x + 15},-207`, null, 8); continue; }
    const big = eyes === 'wide' ? 1.2 : 1;
    oval(ctx, x, -212, 14 * big, 18 * big, INK);
    oval(ctx, x + 5, -219, 6, 6, '#fff'); oval(ctx, x - 4, -205, 3, 3, '#fff');
  }
  shape(ctx, 'M-15,-181 Q0,-190 15,-181 Q10,-165 0,-164 Q-10,-165 -15,-181Z', INK, 0);
  MOUTHS[mouth](ctx, -157);
}

function raccoonHead(ctx, mood, now) {
  let [mouth, eyes] = COON_FACE[mood] || COON_FACE.sly;
  if (eyes === 'sly' && blinking(now, 1500)) eyes = 'shut';
  bothSides(ctx, () => {
    shape(ctx, 'M48,-262 C52,-306 92,-316 104,-288 C112,-266 104,-240 90,-226Z', FUR);
    shape(ctx, 'M66,-262 C70,-288 90,-290 95,-275 C98,-262 92,-248 84,-242Z', MASK, 0);
  });
  shape(ctx, 'M0,-280 C64,-280 104,-248 110,-200 Q120,-190 128,-182 Q122,-168 110,-168 Q112,-154 92,-148 C66,-124 36,-118 0,-118 C-36,-118 -66,-124 -92,-148 Q-112,-154 -110,-168 Q-122,-168 -128,-182 Q-120,-190 -110,-200 C-104,-248 -64,-280 0,-280Z', FUR);
  shape(ctx, 'M-104,-192 C-92,-246 -40,-252 -10,-224 L0,-190 L10,-224 C40,-252 92,-246 104,-192 L86,-158 C40,-126 -40,-126 -86,-158Z', PALE, 0);
  shape(ctx, 'M-13,-206 C-32,-236 -80,-238 -98,-190 C-94,-164 -56,-160 -34,-172 Q-14,-182 -13,-206Z M13,-206 C32,-236 80,-238 98,-190 C94,-164 56,-160 34,-172 Q14,-182 13,-206Z', MASK, 0);
  shape(ctx, 'M-7,-277 L7,-277 Q5,-245 0,-228 Q-5,-245 -7,-277Z', MASK, 0);
  bothSides(ctx, () => { ctx.globalAlpha *= 0.7; oval(ctx, 74, -154, 14, 8, '#ff8fb8'); });
  const look = eyes === 'sly' ? 8 + Math.sin(now / 900) * 3 : 0;
  for (const k of [-1, 1]) {
    ctx.save(); ctx.translate(k * 48, -199);
    // Long lashes at the outer corner of each eye.
    ctx.save(); ctx.scale(k, 1); ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); for (const [a, b, c, d] of [[12, -17, 24, -34], [18, -11, 36, -23], [21, -3, 42, -9]]) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
    ctx.stroke(); ctx.restore();
    if (eyes === 'shut') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-15, 5); ctx.quadraticCurveTo(0, -17, 15, 5); ctx.stroke(); ctx.restore(); continue; }
    oval(ctx, 0, 0, 22, eyes === 'wide' ? 26 : 23, '#fff');
    oval(ctx, look, eyes === 'sly' ? 3 : 0, 13, 15, INK); oval(ctx, look + 4, -3, 5, 5, '#fff'); oval(ctx, look - 4, 7, 2.5, 2.5, '#fff');
    if (eyes === 'sly') shape(ctx, k > 0 ? 'M-24,-8 Q-20,-26 0,-26 Q20,-26 24,-12Z' : 'M-24,-12 Q-20,-26 0,-26 Q20,-26 24,-8Z', MASK, 0);
    ctx.restore();
  }
  shape(ctx, 'M-16,-176 Q0,-187 16,-176 Q11,-160 0,-159 Q-11,-160 -16,-176Z', INK, 0);
  MOUTHS[mouth](ctx, -151);
  // A big bow by one ear.
  ctx.save(); ctx.translate(-66, -274); ctx.rotate(-0.4);
  bothSides(ctx, () => shape(ctx, 'M4,0 C16,-30 48,-34 50,-16 C53,-4 53,6 50,17 C46,34 16,28 4,0Z', BOW));
  oval(ctx, 0, 0, 11, 12, '#ff8fc0', 6);
  ctx.restore();
}

// ---- whole characters ---------------------------------------------------------

function begin(ctx, x, y, height, { flip = false, lean = 0, squash = 1 }) {
  const s = height / TALL;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.translate(x, y); ctx.rotate(lean);
  ctx.scale(s * (flip ? -1 : 1) * (1 + (1 - squash) * 0.5), s * squash);
}

const FOX_TAIL = 'M30,-45 C95,-15 150,-45 158,-105 C163,-145 146,-172 128,-186 C128,-155 100,-138 84,-112 C70,-90 55,-75 30,-70Z';

export function drawFox(ctx, x, y, height, { pose = 'stand', mood = 'smile', now = 0, tilt = 0, colors = FOX, ...place } = {}) {
  const [left, right] = arms(pose, now);
  const breathe = Math.sin(now / 420);
  begin(ctx, x, y, height, place);
  ctx.save(); ctx.translate(30, -55); ctx.rotate(Math.sin(now / 260) * 0.1); ctx.translate(-30, 55);
  shape(ctx, FOX_TAIL, colors.fur);
  shape(ctx, 'M157,-112 C160,-146 146,-172 128,-186 C128,-162 113,-147 100,-131 L119,-133 L128,-116 L142,-126Z', W);
  ctx.restore();
  for (const fx of [-30, 30]) oval(ctx, fx, -9, 27, 14, colors.dark, 6);
  shape(ctx, 'M-40,-125 C-64,-80 -62,-20 -30,-15 L30,-15 C62,-20 64,-80 40,-125Z', colors.fur);
  shape(ctx, 'M-20,-112 C-40,-75 -36,-26 0,-24 C36,-26 40,-75 20,-112Z', W, 0);
  ctx.translate(0, breathe * 1.5);
  arm(ctx, -1, left, colors.fur, colors.dark); arm(ctx, 1, right, colors.fur, colors.dark);
  shape(ctx, 'M30,-112 l30,42 l-24,4 l-18,-40Z', colors.scarfDark);
  shape(ctx, 'M-50,-128 Q0,-92 50,-128 L46,-104 Q0,-72 -46,-104Z', colors.scarf);
  ctx.translate(0, -130 + breathe * 2); ctx.rotate(tilt + Math.sin(now / 700) * 0.03); ctx.translate(0, 130);
  foxHead(ctx, mood, now, colors);
  ctx.restore();
}

/** The fox running away from us. `run` swings -1..1 with each stride (0 = standing); `paws` puts his paws somewhere else. */
export function drawFoxBack(ctx, x, y, height, { run = 0, now = 0, colors = FOX, tail = true, paws = null, ...place } = {}) {
  begin(ctx, x, y, height, place);
  oval(ctx, -30, -9 - Math.max(0, run) * 26, 27, 14, colors.dark, 6);
  oval(ctx, 30, -9 - Math.max(0, -run) * 26, 27, 14, colors.dark, 6);
  const [left, right] = paws || [[-78, -66 - run * 22], [78, -66 + run * 22]];
  arm(ctx, -1, left, colors.fur, colors.dark); arm(ctx, 1, right, colors.fur, colors.dark);
  shape(ctx, 'M-40,-125 C-64,-80 -62,-20 -30,-15 L30,-15 C62,-20 64,-80 40,-125Z', colors.fur);
  // Head from behind: ears, no face, pale cheek tips.
  bothSides(ctx, () => {
    shape(ctx, 'M28,-268 C45,-300 66,-330 84,-346 C100,-315 106,-270 98,-232Z', colors.fur);
    shape(ctx, 'M73,-332 C78,-338 81,-342 84,-346 C92,-330 96,-316 99,-302 Q86,-298 78,-306 Q68,-306 58,-312Z', colors.dark);
  });
  shape(ctx, 'M0,-288 C58,-288 98,-258 106,-206 Q112,-190 128,-178 C100,-140 50,-118 0,-118 C-50,-118 -100,-140 -128,-178 Q-112,-190 -106,-206 C-98,-258 -58,-288 0,-288Z', colors.fur);
  bothSides(ctx, () => shape(ctx, 'M125,-178 Q112,-186 104,-196 Q100,-178 84,-172 L92,-162 L78,-152 L84,-143 Q108,-156 125,-178Z', W, 0));
  // Scarf, with its end blowing back.
  const flap = Math.sin(now / 90) * 8;
  shape(ctx, 'M-54,-132 Q0,-98 54,-132 L50,-104 Q0,-74 -50,-104Z', colors.scarf);
  ctx.save(); ctx.translate(36, -108); ctx.rotate(-0.5 + flap * 0.02);
  shape(ctx, 'M-8,-6 L52,2 L46,26 L-10,14Z', colors.scarfDark); ctx.restore();
  if (!tail) { ctx.restore(); return; }
  // The big tail swings in front of everything, because we're behind the fox.
  ctx.save(); ctx.translate(0, -44); ctx.rotate(Math.sin(now / 150) * 0.28);
  shape(ctx, 'M-10,4 C-52,-14 -58,-70 -34,-112 C-22,-134 -4,-146 10,-160 C44,-124 56,-70 38,-24 C30,-4 8,10 -10,4Z', colors.fur);
  shape(ctx, 'M10,-160 C30,-139 43,-112 46,-86 L30,-98 L18,-82 L4,-100 L-14,-86 L-34,-112 C-22,-134 -4,-146 10,-160Z', W);
  ctx.restore();
  ctx.restore();
}

/** `legs: false` for when the raccoon is sitting in or behind something; `splat` = juice color on the head. */
export function drawRaccoon(ctx, x, y, height, { pose = 'stand', mood = 'sly', now = 0, tilt = 0, legs = true, tail = true, splat = null, ...place } = {}) {
  const [left, right] = arms(pose, now + 400);
  const breathe = Math.sin(now / 380);
  const shake = mood === 'laugh' ? Math.abs(Math.sin(now / 90)) * 6 : 0;
  begin(ctx, x, y, height, place);
  if (tail) {
    ctx.save(); ctx.translate(32, -50); ctx.rotate(Math.sin(now / 340) * 0.09); ctx.translate(-32, 54);
    const d = 'M32,-40 C90,-10 146,-32 150,-88 C153,-124 134,-150 112,-150 C92,-148 92,-128 100,-112 C106,-92 76,-72 32,-72Z';
    shape(ctx, d, FUR, 0);
    ctx.save(); ctx.clip(path(d));
    shape(ctx, 'M74,-84 L88,-14 L120,-22 L100,-94Z M98,-103 L160,-107 L156,-72 L104,-92Z M80,-160 L150,-160 L142,-130 L94,-120Z', MASK, 0);
    ctx.restore();
    shape(ctx, d, null); ctx.restore();
  }
  if (legs) for (const fx of [-32, 32]) oval(ctx, fx, -9, 27, 14, MASK, 6);
  shape(ctx, 'M-46,-120 C-74,-75 -70,-20 -32,-15 L32,-15 C70,-20 74,-75 46,-120Z', FUR);
  shape(ctx, 'M-24,-112 C-46,-75 -40,-26 0,-24 C40,-26 46,-75 24,-112Z', PALE, 0);
  ctx.translate(0, breathe * 1.5 - shake);
  arm(ctx, -1, left, FUR, MASK); arm(ctx, 1, right, FUR, MASK);
  shape(ctx, 'M-52,-126 Q0,-92 52,-126 L16,-94 L0,-66 L-16,-94Z', BOW);
  ctx.translate(0, -130 + breathe * 2); ctx.rotate(tilt + Math.sin(now / 620) * 0.04); ctx.translate(0, 130);
  raccoonHead(ctx, mood, now);
  if (splat) shape(ctx, 'M-60,-268 q20,-46 62,-36 q50,-10 62,30 q-6,20 -20,6 q-8,34 -20,2 q-14,14 -26,-2 q-12,40 -24,0 q-22,22 -34,0Z', splat);
  ctx.restore();
}

/** One of the raccoon's paws on its own, for drawing on top of something she's holding. */
export function drawPaw(ctx, x, y, r) { oval(ctx, x, y, r, r, MASK, r * 0.4); }

export function star(ctx, x, y, r, fill, line = 0) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.5 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (line) { ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke(); }
}

function headOnly(draw, middle) {
  return (ctx, x, y, radius) => {
    const s = radius / 130;
    ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
    ctx.translate(x, y); ctx.scale(s, s); ctx.translate(0, middle);
    draw(ctx);
    ctx.restore();
  };
}
export const drawFoxHead = headOnly((ctx) => foxHead(ctx, 'happy', 1000), 230);
export const drawRaccoonHead = headOnly((ctx) => raccoonHead(ctx, 'sly', 0), 212);

/** A strip of grass along the bottom of the screen for the characters to stand on. */
export function drawGrass(ctx, stage, height = 7) {
  const { w, h, unit } = stage;
  const top = h - unit * height;
  ctx.save();
  ctx.fillStyle = '#3f9a4e';
  ctx.beginPath(); ctx.moveTo(0, h);
  for (let i = 0; i <= 24; i++) ctx.lineTo((w * i) / 24, top + Math.sin(i * 0.9) * unit * 1.1);
  ctx.lineTo(w, h); ctx.fill();
  ctx.fillStyle = '#5cc067';
  for (let x = unit * 2, i = 0; x < w; x += unit * 7, i++) {
    const y = top + unit * (2.6 + (i % 3));
    ctx.beginPath(); ctx.moveTo(x - unit, y); ctx.lineTo(x - unit * 0.7, y - unit * 1.8); ctx.lineTo(x, y - unit * 0.6);
    ctx.lineTo(x + unit * 0.5, y - unit * 2.3); ctx.lineTo(x + unit, y); ctx.fill();
  }
  ctx.restore();
}
