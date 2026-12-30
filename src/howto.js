// "How to play": while a game waits to start, the fox stands at the side acting
// out the move, with a few words in a speech bubble and one spoken sentence. It
// never holds anything up; the start button works straight away.
//
// To add one for a new game: give it a line in HOWTO, with a demo from DEMOS.

import { FONT, INK } from './theme.js';
import { say } from './speech.js';
import { drawFox, drawRaccoon } from './cast.js';
import { drawEmoji, roundRect } from './ui.js';
import { CLUBS, drawClub } from './clubs.js';
import { drawRacket } from './scenes/tennis.js';

export const HOWTO = {
  fruit: { text: ['Swipe the', 'fruit!'], say: 'Swipe the fruit with your hands!', demo: 'swipe' },
  goalie: { text: ['Block the', 'ball!'], say: 'Put your hands where the ball is going, and block it!', demo: 'block' },
  bubbles: { text: ['Pop them', 'all!'], say: 'Pop the bubbles! Use your hands, your head, even your feet!', demo: 'pop' },
  run: { text: ['Jump, duck', 'and lean!'], say: 'Be the fox! Jump, duck, and lean from side to side!', demo: 'run' },
  plane: { text: ['Arms out,', 'tilt to fly!'], say: 'Put your arms out like wings! Tilt them to fly the plane!', demo: 'fly' },
  scuba: { text: ['Swim with', 'your arms!'], say: "Let's go diving! Swim with your arms, and lean to turn! Arms up to go up!", demo: 'swim' },
  jungle: { text: ['Rock, then', 'arms up!'], say: "Let's swing on the vines! Rock from side to side. Then throw both arms up to let go!", demo: 'vine' },
  playground: { text: ['Climb, jump', 'and slide!'], say: "Let's go to the playground! Climb with your arms, jump, and slide! Do what the fox does!", demo: 'climb' },
  spell: { text: ['Carry the', 'letters!'], say: "Let's spell! Hold a letter and carry it to its place.", demo: 'carry', prop: '🔤' },
  numbers: { text: ['Carry the', 'answer!'], say: "Let's count! Hold the right number and carry it to the box.", demo: 'carry', prop: '🔢' },
  sounds: { text: ['Carry the', 'picture!'], say: "Let's find first sounds! Carry the right picture to the letter.", demo: 'carry', prop: '🐝' },
  bowling: { text: ['Swing your', 'arm up!'], say: 'Stand where you want to aim, then swing your arm up!', demo: 'bowl' },
  balloon: { text: ['Bop it', 'up!'], say: 'Bop the balloon and keep it in the air!', demo: 'bop' },
  golf: { text: ['Swing like', 'a golfer!'], say: 'Pick a course! Stand like a golfer, hands together, and swing!', demo: 'golf' },
  hockey: { text: ['Skate side to', 'side, shoot!'], say: 'Skate! Rock from side to side to go. Then swing your arm to shoot!', demo: 'skate' },
  tennis: { text: ['Swing at', 'the ball!'], say: 'Play tennis with the fox! When the ball bounces, swing your arm!', demo: 'tennis' },
  freeze: { text: ['Dance, then', 'freeze!'], say: 'Dance to the music! When it stops, freeze!', demo: 'freeze' },
};

const REST = [90, -60];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const left = ([x, y]) => [-x, y];
const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
const SIDE = [165, -120], HIGH = [140, -240], LOW = [120, -40];

// Each demo takes seconds since the screen opened and returns how the fox stands
// ({ pose: [left paw, right paw], y, squash, lean, mood, still }) and any props, as
// [emoji, x, y, size]. Everything is in the fox's own units (he's 345 tall, y goes up as minus).
const DEMOS = {
  swipe(t) {
    const c = t % 1.6, k = smooth((c - 0.4) / 0.3), cut = c > 0.55;
    const gap = cut ? (c - 0.55) * 130 : 0, alpha = cut ? Math.max(0, 1 - (c - 0.55) / 0.7) : 1;
    return { pose: [left(REST), mix([120, -260], [190, -90], k)], mood: cut ? 'joy' : 'happy',
      props: cut ? [['🍎', 195 - gap, -185 + gap * 0.5, 34, alpha, -1], ['🍎', 195 + gap, -185 + gap * 0.5, 34, alpha, 1]] : [['🍎', 195, -185 - Math.sin(c * 6) * 8, 34]] };
  },
  block(t) {
    const spots = [SIDE, HIGH, LOW], i = Math.floor(t / 1.3) % 3, side = Math.floor(t / 1.3) % 2 ? -1 : 1;
    const c = (t % 1.3) / 1.3, k = smooth(c / 0.35), s = spots[i], ball = Math.min(1, c / 0.55), out = Math.max(0, c - 0.55);
    const paw = mix(REST, s, k), size = 14 + 24 * ball;
    const props = [['⚽', side * (s[0] + 40 + out * 160), s[1] - 10 - (1 - ball) * 120 - out * 160, size, 1 - out * 2]];
    return { pose: side > 0 ? [left(REST), paw] : [left(paw), REST], mood: out ? 'joy' : 'wow', props };
  },
  pop(t) {
    const c = t % 1.4, side = Math.floor(t / 1.4) % 2 ? -1 : 1, k = smooth(c / 0.5), popped = c > 0.5;
    const paw = mix(REST, HIGH, k * (1 - smooth((c - 1) / 0.4)));
    return { pose: side > 0 ? [left(REST), paw] : [left(paw), REST], mood: popped ? 'joy' : 'happy',
      props: popped ? [['✨', side * 165, -275, 30 + (c - 0.5) * 40, Math.max(0, 1.3 - c)]] : [['🫧', side * 165, -275 + (0.5 - c) * 60, 34]] };
  },
  run(t) {
    const c = t % 5.2;
    if (c < 1.3) { const j = Math.sin(Math.min(1, c / 0.8) * Math.PI); return { pose: 'cheer', y: -j * 90, mood: 'joy', props: [['⬆️', 165, -200, 34]] }; }
    if (c < 2.6) { const d = Math.sin(Math.min(1, (c - 1.3) / 1.1) * Math.PI); return { pose: 'stand', squash: 1 - d * 0.4, mood: 'wow', props: [['⬇️', 165, -200, 34]] }; }
    const l = Math.sin(((c - 2.6) / 2.6) * Math.PI * 2);
    return { pose: 'stand', lean: l * 0.3, mood: 'happy', props: [[l < 0 ? '⬅️' : '➡️', l < 0 ? -175 : 175, -200, 34]] };
  },
  fly(t) {
    const c = t % 6, tilt = c < 4 ? Math.sin((c / 4) * Math.PI * 2) : 0, lift = c < 4 ? 0 : Math.sin(((c - 4) / 2) * Math.PI);
    const paw = [160, -122 - lift * 90];
    const arrow = c >= 4 ? ['⬆️', 0, -400, 34] : [tilt < 0 ? '⬅️' : '➡️', tilt < 0 ? -190 : 190, -240, 34, Math.min(1, Math.abs(tilt) * 2)];
    return { pose: [left(paw), paw], lean: tilt * 0.4, y: -lift * 25, mood: 'joy', props: [arrow] };
  },
  swim(t) {
    // Two breaststrokes, a lean each way, then arms up.
    const c = t % 7.2, s = c * Math.PI * 2 / 1.2, going = c < 4.8, out = going ? 0.5 - Math.cos(s) / 2 : 0, lean = c > 2.4 && going ? Math.sin(((c - 2.4) / 2.4) * Math.PI * 2) : 0;
    const up = going ? 0 : Math.sin(((c - 4.8) / 2.4) * Math.PI), paw = going ? [30 + out * 130, -150 - Math.sin(s) * 45] : mix([60, -130], [70, -300], smooth(up * 1.6));
    const arrow = !going ? [['⬆️', 175, -290, 34, up * 2]] : lean ? [[lean < 0 ? '⬅️' : '➡️', lean < 0 ? -190 : 190, -240, 34, Math.min(1, Math.abs(lean) * 2)]] : [];
    return { pose: [left(paw), paw], lean: lean * 0.3, y: -up * 30, mood: 'joy', props: [...arrow, ['🫧', 110, -300 - ((t * 60) % 90), 13, 1 - ((t * 60) % 90) / 90]] };
  },
  vine(t) {
    // Three rocks, each a bit bigger, then both arms up and away.
    const c = t % 4.6, going = c < 3.2, s = going ? Math.sin(c * Math.PI * 2 / 1.6) * (0.5 + c * 0.16) : 0, up = smooth((c - 3.2) / 0.2) * (1 - smooth((c - 4.2) / 0.4));
    const paw = mix([88 + s * 20, -75], [105, -300], up), hop = c > 3.3 ? Math.sin(Math.min(1, (c - 3.3) / 0.8) * Math.PI) * 70 : 0;
    return { pose: [going ? [-88 + s * 20, -75] : left(paw), paw], lean: s * 0.28, y: -hop, mood: up ? 'joy' : 'happy',
      props: up ? [['⬆️', -165, -330, 32, up], ['⬆️', 165, -330, 32, up]] : [[s < 0 ? '⬅️' : '➡️', s < 0 ? -185 : 185, -230, 32, Math.min(1, Math.abs(s) * 2)]] };
  },
  climb(t) {
    // Up the ladder, one paw and then the other, a jump, and then arms out along the beam.
    const c = t % 6.4;
    if (c < 3.2) { const s = 0.5 - Math.cos(c * Math.PI * 2 / 1.6) / 2, up = [60, -300], low = [75, -150]; return { pose: [left(mix(low, up, 1 - s)), mix(low, up, s)], y: -c * 9, mood: 'happy', props: [['⬆️', s > 0.5 ? 165 : -165, -330, 32]] }; }
    if (c < 4.4) { const j = Math.sin(Math.min(1, (c - 3.2) / 0.9) * Math.PI); return { pose: 'cheer', y: -j * 95, mood: 'joy', props: [['⬆️', -165, -330, 32], ['⬆️', 165, -330, 32]] }; }
    const wob = Math.sin(c * 4), paw = [165, -125]; return { pose: [left(paw), paw], lean: wob * 0.1, mood: 'wow', props: [['⬅️', -215, -190, 28], ['➡️', 215, -190, 28]] };
  },
  carry(t, prop) {
    const c = t % 2.8, k = smooth((c - 0.5) / 1.2), placed = c > 1.8;
    const paw = mix([165, -60], [130, -250], k), back = smooth((c - 2) / 0.5);
    return { pose: [left(REST), mix(paw, REST, back)], mood: placed ? 'joy' : 'happy',
      props: [[prop, paw[0] + 18, paw[1] - 22, 34], ...(placed ? [['✨', 185, -310, 22, Math.max(0, 2.8 - c)]] : [])] };
  },
  bowl(t) {
    const c = t % 2, k = smooth((c - 0.6) / 0.25), roll = Math.max(0, c - 0.8);
    return { pose: [left(REST), mix([110, -20], [150, -250], k)], mood: roll ? 'joy' : 'happy',
      props: [['🎳', 190, -70 - roll * 170, 40 - roll * 24, 1 - roll * 0.8]] };
  },
  bop(t) {
    const c = (t % 1.5) / 1.5, up = Math.sin(c * Math.PI), hit = Math.max(0, 1 - Math.min(c, 1 - c) * 6);
    return { pose: [left(REST), mix([120, -130], [140, -225], hit)], mood: 'joy', props: [['🎈', 150, -275 - up * 90, 42]] };
  },
  golf(t) {
    // Both paws on the club: back, a pause, and through.
    const c = t % 2.4, back = smooth(c / 0.8), through = smooth((c - 1.05) / 0.22), a = (-0.45 - 1.9 * back) + through * 4.4, gone = Math.max(0, c - 1.15);
    const paw = [-Math.sin(a) * 105, -110 + Math.cos(a) * 80];
    return { pose: [[paw[0] - 10, paw[1]], [paw[0] + 10, paw[1]]], mood: gone ? 'joy' : 'happy', club: [paw[0], paw[1], a],
      props: [['⚪', 125 + gone * 330, -12 - gone * 420, 11, 1 - gone * 1.6]] };
  },
  skate(t) {
    // Three rocking strides, then a big swing.
    const c = t % 4.2, going = c < 2.8, s = going ? Math.sin(c * Math.PI * 2 / 1.4) : 0, k = smooth((c - 3.1) / 0.2), gone = Math.max(0, c - 3.2);
    const paw = going ? [75 + s * 25, -85] : mix([150, -230], [-40, -70], k);
    return { pose: [going ? [-75 + s * 25, -85] : left(REST), paw], lean: s * 0.24, squash: going ? 1 - Math.abs(s) * 0.12 : 1, mood: gone ? 'joy' : 'happy',
      props: [['🏒', paw[0] + 14, paw[1] + 8, 48, 1], ...(going ? [[s < 0 ? '⬅️' : '➡️', s < 0 ? -185 : 185, -230, 32, Math.min(1, Math.abs(s) * 2)]] : [['⚫', 60 + gone * 300, -14 - gone * 380, 13, 1 - gone * 1.4]])] };
  },
  tennis(t) {
    const c = t % 1.8, k = smooth((c - 0.6) / 0.22), back = smooth((c - 1.2) / 0.5), gone = Math.max(0, c - 0.72);
    const paw = mix([150, -70], [70, -190], k * (1 - back));
    const ball = gone ? [185 - gone * 60, -150 - gone * 260, 30 - gone * 16, 1 - gone * 1.4] : [185 + (0.72 - c) * 90, -150 + Math.abs(Math.sin((0.72 - c) * 4.4)) * 90 - (0.72 - c) * 40, 30, 1];
    return { pose: [left(REST), paw], mood: gone ? 'joy' : 'happy', racket: [paw[0], paw[1], -1.4 - 2.1 * k * (1 - back)], props: [['🟡', ...ball]] };
  },
  freeze(t) {
    const c = t % 4.4, still = c > 2.4;
    const hop = still ? 0.5 : c;
    return { pose: 'cheer', y: -Math.abs(Math.sin(hop * 5)) * 26, lean: Math.sin(hop * 2.6) * 0.16, mood: still ? 'wow' : 'joy', still,
      props: still ? [['❄️', 170, -290, 34]] : [['🎵', 170 + Math.sin(t * 5) * 14, -290, 28]] };
  },
};

const showing = (app) => HOWTO[app.sceneName] && app.scene.state === 'ready' ? HOWTO[app.sceneName] : null;

/** Say the instructions once, when the screen has opened. Waits for anything already being said. */
export function sayHowTo(app) {
  const how = showing(app);
  if (how) say(how.say, { interrupt: false });
}

/** Drawn by main.js over any game that's waiting to start. `since` is when the screen was shown. */
export function drawHowTo(ctx, app, now, since) {
  const how = showing(app);
  if (!how) return;
  const { stage } = app, { w, h, unit } = stage;
  const t = Math.max(0, now - since) / 1000, enter = smooth(t / 0.5);
  const d = DEMOS[how.demo](t, how.prop);
  const tall = unit * 38, s = tall / 345;
  const x = w * 0.17 - (1 - enter) * w * 0.35, y = h * 0.97;

  drawFox(ctx, x, y + (d.y || 0) * s, tall, { pose: d.pose, mood: d.mood, lean: d.lean || 0, squash: d.squash || 1, now: d.still ? 700 : now });
  if (d.club) drawClub(ctx, CLUBS[Math.floor(t / 2.4) % CLUBS.length], x + d.club[0] * s, y + d.club[1] * s, tall * 0.36, d.club[2]);
  if (d.racket) drawRacket(ctx, x + d.racket[0] * s, y + d.racket[1] * s, tall * 0.42, d.racket[2], '#ff5fa2');
  for (const [emoji, px, py, size, alpha = 1, half = 0] of d.props) {
    if (alpha <= 0) continue;
    ctx.save(); ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(x + px * s, y + py * s);
    if (half) { ctx.beginPath(); ctx.rect(half < 0 ? -size * s * 2 : 0, -size * s * 2, size * s * 2, size * s * 4); ctx.clip(); }
    drawEmoji(ctx, emoji, 0, 0, size * s, half * 0.3);
    ctx.restore();
  }

  // What to do, in a speech bubble over his head.
  const pop = smooth((t - 0.35) / 0.3);
  if (pop > 0) {
    const bw = unit * 37, bh = unit * 15.5, bx = unit * 3 + bw / 2, by = h * 0.385;
    ctx.save(); ctx.translate(bx, by); ctx.scale(pop, pop);
    ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = INK; ctx.lineWidth = unit * 0.9; ctx.lineJoin = 'round';
    roundRect(ctx, -bw / 2, -bh / 2, bw, bh, unit * 4); ctx.fill(); ctx.stroke();
    // The pointer covers the bubble's edge where they join.
    ctx.beginPath(); ctx.moveTo(-unit * 1, bh / 2 - unit * 0.5); ctx.lineTo(unit * 5, bh / 2 + unit * 4); ctx.lineTo(unit * 5.5, bh / 2 - unit * 0.5);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(-unit * 1, bh / 2 - unit * 1.4, unit * 6.6, unit * 1.2);
    ctx.font = `600 ${Math.round(unit * 6)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = INK; ctx.fillText(how.text[0], 0, -unit * 3); ctx.fillText(how.text[1], 0, unit * 3.6);
    ctx.restore();
  }

  // The raccoon peeks up on the other side, already plotting.
  const peek = smooth((t - 1.2) / 0.5) * (0.75 + 0.25 * Math.sin(now / 900));
  drawRaccoon(ctx, w * 0.86, h + unit * (29 - 22 * peek), unit * 28, { pose: 'sneak', mood: 'sly', now, tail: false });
}
