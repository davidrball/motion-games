// Tiny synthesized sound effects (no audio files needed).
// The AudioContext is created on the first user click (browsers require it).

let ac = null, master = null, noiseBuf = null;

export function unlockAudio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0.6; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}

/** The shared AudioContext (null until the Start button unlocks audio). Used by music.js. */
export function audioContext() { return ac; }

function env(gainNode, t, attack, peak, decay) {
  gainNode.gain.setValueAtTime(0.0001, t);
  gainNode.gain.exponentialRampToValueAtTime(peak, t + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(freq, { type = 'sine', at = 0, dur = 0.15, vol = 0.3, slideTo = null } = {}) {
  if (!ac) return;
  const t = ac.currentTime + at;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  env(g, t, 0.01, vol, dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

function noise({ at = 0, dur = 0.2, vol = 0.3, from = 800, to = 3000, q = 1.5 } = {}) {
  if (!ac) return;
  const t = ac.currentTime + at;
  const src = ac.createBufferSource(); src.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain(); env(g, t, 0.01, vol, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}

const PENTATONIC = [523, 587, 659, 784, 880, 1047, 1175, 1319];

export const sfx = {
  /** Juicy slice: a swoosh plus a wet pop. `n` raises the pitch as the score climbs. */
  slice(n = 0) {
    noise({ dur: 0.18, vol: 0.35, from: 1500, to: 5000 });
    tone(320, { slideTo: 90, dur: 0.18, vol: 0.45 });
    tone(PENTATONIC[n % PENTATONIC.length], { type: 'triangle', at: 0.03, dur: 0.25, vol: 0.18 });
  },
  launch() { tone(180, { slideTo: 420, dur: 0.25, vol: 0.06, type: 'triangle' }); },
  cheer() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.08, dur: 0.3, vol: 0.2 })); },
  start() { [523, 659, 784].forEach((f, i) => tone(f, { type: 'square', at: i * 0.12, dur: 0.18, vol: 0.08 })); },
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone(f, { type: 'square', at: i * 0.14, dur: i === notes.length - 1 ? 0.7 : 0.16, vol: 0.09 }));
    noise({ at: 0.85, dur: 1.2, vol: 0.12, from: 2000, to: 6000, q: 0.5 });   // "applause"-ish shimmer
  },
  kick() { tone(150, { slideTo: 50, dur: 0.15, vol: 0.5 }); noise({ dur: 0.06, vol: 0.2, from: 600, to: 300 }); },
  save() {
    tone(220, { slideTo: 80, dur: 0.12, vol: 0.5 }); noise({ dur: 0.1, vol: 0.3, from: 2000, to: 500 });
    [659, 880, 1047, 1319].forEach((f, i) => tone(f, { type: 'triangle', at: 0.05 + i * 0.07, dur: 0.25, vol: 0.18 }));
  },
  goal() { [392, 349, 330].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.12, dur: 0.2, vol: 0.12 })); },
  pop(n = 0) {
    const f = PENTATONIC[n % PENTATONIC.length];
    tone(f * 0.5, { slideTo: f * 1.5, dur: 0.09, vol: 0.35 });
    noise({ dur: 0.05, vol: 0.12, from: 3000, to: 6000 });
  },
  jumpCue() { tone(400, { slideTo: 900, dur: 0.22, vol: 0.15, type: 'triangle' }); },
  duckCue() { tone(900, { slideTo: 350, dur: 0.22, vol: 0.15, type: 'triangle' }); },
  bonk() { tone(260, { slideTo: 140, dur: 0.18, vol: 0.25, type: 'square' }); },
  tick() { tone(1200, { dur: 0.05, vol: 0.08, type: 'square' }); },
  /** Bowling ball rumbling down the lane. */
  roll(dur = 1.5) { noise({ dur, vol: 0.18, from: 120, to: 220, q: 0.8 }); tone(70, { dur, vol: 0.2, type: 'triangle' }); },
  /** Pins clattering; more pins, more clatter. */
  pins(n = 1) {
    for (let i = 0; i < Math.min(8, 2 + n); i++) {
      tone(rand(900, 1700), { type: 'square', at: i * rand(0.02, 0.05), dur: 0.06, vol: 0.06 });
      noise({ at: i * 0.03, dur: 0.08, vol: 0.12, from: 2500, to: 1200, q: 3 });
    }
  },
  /** Soft "boing" for a balloon bop; pitch climbs with the streak. */
  boing(n = 0) { const f = PENTATONIC[n % PENTATONIC.length] / 2; tone(f, { slideTo: f * 1.6, dur: 0.16, vol: 0.3, type: 'sine' }); },
  /** A big hit; `level` 1 is strong, 2 is super. */
  smash(level = 2) {
    tone(190, { slideTo: 45, dur: 0.15 + level * 0.1, vol: 0.2 + level * 0.12 });
    noise({ dur: 0.1 + level * 0.12, vol: 0.12 + level * 0.1, from: 900, to: 4000, q: 0.7 });
  },
  freeze() { tone(1400, { slideTo: 2600, dur: 0.25, vol: 0.12, type: 'triangle' }); noise({ dur: 0.3, vol: 0.12, from: 6000, to: 9000, q: 2 }); },

  /** A soft singing bowl, for yoga: higher to breathe in, lower to breathe out. */
  bowl(f = 396, vol = 0.1) { [[1, 1, 3.2], [2.01, 0.35, 2.2], [3.02, 0.12, 1.4]].forEach(([m, v, dur]) => tone(f * m, { dur, vol: vol * v })); },

  /** A tennis ball coming off the strings. */
  pock(vol = 1) { tone(620, { slideTo: 330, dur: 0.09, vol: 0.4 * vol, type: 'triangle' }); noise({ dur: 0.05, vol: 0.3 * vol, from: 1800, to: 900 }); },

  // Golf
  whack() { tone(1500, { slideTo: 500, dur: 0.05, vol: 0.3, type: 'square' }); noise({ dur: 0.07, vol: 0.5, from: 3500, to: 1200 }); noise({ at: 0.05, dur: 0.35, vol: 0.18, from: 1200, to: 4500 }); },
  tock() { tone(900, { slideTo: 600, dur: 0.06, vol: 0.35, type: 'triangle' }); },
  slap() { noise({ dur: 0.12, vol: 0.6, from: 900, to: 300, q: 0.8 }); tone(240, { slideTo: 90, dur: 0.14, vol: 0.4 }); },
  /** The rubber chicken's squeak: up, then a long way down. */
  squawk() { tone(520, { slideTo: 1250, dur: 0.12, vol: 0.16, type: 'sawtooth' }); tone(1250, { at: 0.12, slideTo: 380, dur: 0.38, vol: 0.18, type: 'sawtooth' }); },
  sparkle() { [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.05, dur: 0.25, vol: 0.13 })); },
  splash() { noise({ dur: 0.5, vol: 0.5, from: 700, to: 2600, q: 0.6 }); tone(300, { at: 0.1, slideTo: 700, dur: 0.12, vol: 0.2 }); tone(420, { at: 0.28, slideTo: 900, dur: 0.1, vol: 0.14 }); },
  moo() { tone(150, { slideTo: 205, dur: 0.3, vol: 0.2, type: 'sawtooth' }); tone(205, { at: 0.3, slideTo: 120, dur: 0.6, vol: 0.2, type: 'sawtooth' }); },
  quack(n = 2) { for (let i = 0; i < n; i++) { tone(620, { at: i * 0.2, slideTo: 330, dur: 0.14, vol: 0.2, type: 'sawtooth' }); noise({ at: i * 0.2, dur: 0.1, vol: 0.12, from: 1500, to: 800, q: 3 }); } },
  roar() { raspberry({ from: 130, to: 60, flutter: 46, dur: 1, vol: 0.5 }); noise({ dur: 0.9, vol: 0.3, from: 500, to: 160, q: 0.7 }); },
  rumble(dur = 1.6) { noise({ dur, vol: 0.5, from: 70, to: 160, q: 0.6 }); tone(45, { dur, slideTo: 80, vol: 0.4, type: 'triangle' }); },
  warble() { for (let i = 0; i < 8; i++) tone(i % 2 ? 900 : 600, { at: i * 0.18, slideTo: i % 2 ? 600 : 900, dur: 0.18, vol: 0.12 }); },
  /** The ball rattling into the hole. */
  cup() { [0, 0.09, 0.16].forEach((at, i) => tone(700 - i * 110, { at, slideTo: 380, dur: 0.07, vol: 0.32, type: 'triangle' })); },

  // Scuba
  /** An arm pulling through the water; `force` 0..1 is how hard. */
  stroke(force = 0.5) { noise({ dur: 0.35, vol: 0.12 + force * 0.14, from: 350, to: 900, q: 0.8 }); },
  bubbles(n = 5) { for (let i = 0; i < n; i++) tone(rand(300, 560), { at: i * 0.07 + rand(0, 0.03), slideTo: rand(700, 1200), dur: 0.07, vol: 0.07 }); },
  /** Down the hatch. */
  gulp() { tone(520, { slideTo: 90, dur: 0.4, vol: 0.5 }); noise({ at: 0.05, dur: 0.35, vol: 0.3, from: 900, to: 200 }); tone(110, { at: 0.55, slideTo: 60, dur: 0.6, vol: 0.4, type: 'triangle' }); },

  // Jungle
  /** Swinging past; `force` 0..1 is how fast. */
  swish(force = 0.5) { noise({ dur: 0.45, vol: 0.05 + force * 0.13, from: 400, to: 900 + force * 900, q: 0.8 }); },
  monkey() { [0, 0.16, 0.32, 0.44, 0.56].forEach((at, i) => tone(i < 2 ? 420 : 620 + i * 60, { at, slideTo: i < 2 ? 520 : 980, dur: 0.12, vol: 0.14, type: 'triangle' })); },
  hiss() { noise({ dur: 0.8, vol: 0.3, from: 6500, to: 5200, q: 1.2 }); },

  // Hockey
  /** A skate cutting across the ice; `force` 0..1 is how hard the push was. */
  skate(force = 0.5) { noise({ dur: 0.2 + force * 0.12, vol: 0.12 + force * 0.16, from: 5200, to: 2200, q: 0.9 }); },
  /** The horn when there's a goal, and the crowd going wild. */
  horn() { for (const f of [233, 294, 349]) tone(f, { type: 'sawtooth', dur: 1.1, vol: 0.12 }); noise({ at: 0.1, dur: 2.2, vol: 0.22, from: 900, to: 1700, q: 0.4 }); },

  // Silly Dogs
  fire() { noise({ at: 0.2, dur: 1.7, vol: 0.5, from: 300, to: 900, q: 0.6 }); noise({ at: 0.2, dur: 1.4, vol: 0.25, from: 1800, to: 700, q: 0.7 }); },
  /** No two are quite alike. */
  fart() { raspberry({ from: rand(95, 150), to: rand(55, 85), flutter: rand(20, 34), dur: rand(0.5, 1), vol: 0.5 }); },
  burp() { raspberry({ from: 110, to: 170, flutter: 38, dur: 0.55, vol: 0.4 }); [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, { type: 'triangle', at: 0.5 + i * 0.1, dur: 0.3, vol: 0.12 })); },
  laser() { for (let i = 0; i < 6; i++) tone(1900, { type: 'sawtooth', at: i * 0.28, slideTo: 260, dur: 0.24, vol: 0.09 }); },
  woof() { for (const at of [0, 0.28]) { tone(420, { type: 'sawtooth', at, slideTo: 130, dur: 0.17, vol: 0.3 }); noise({ at, dur: 0.13, vol: 0.35, from: 1100, to: 400 }); } },
  cool() { [196, 233, 262, 294, 392].forEach((f, i) => tone(f, { type: 'sawtooth', at: i * 0.13, dur: i === 4 ? 0.6 : 0.12, vol: 0.09 })); },
};

/** A low buzz that flutters open and shut: farts and burps. */
function raspberry({ from, to, flutter, dur, vol }) {
  if (!ac) return;
  const t = ac.currentTime, end = t + dur;
  const o = ac.createOscillator(), wob = ac.createOscillator(), depth = ac.createGain(), gate = ac.createGain();
  const f = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, end);
  wob.type = 'square'; wob.frequency.setValueAtTime(flutter, t); wob.frequency.linearRampToValueAtTime(flutter * 0.55, end);
  gate.gain.value = 0.55; depth.gain.value = 0.45; wob.connect(depth).connect(gate.gain);
  f.type = 'lowpass'; f.frequency.value = 850; f.Q.value = 4;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
  g.gain.setValueAtTime(vol, end - 0.12); g.gain.exponentialRampToValueAtTime(0.0001, end);
  o.connect(f).connect(gate).connect(g).connect(master);
  o.start(t); wob.start(t); o.stop(end + 0.05); wob.stop(end + 0.05);
}

const rand = (a, b) => a + Math.random() * (b - a);

/** The shared audio output, for games that make their own sounds (null until Start is pressed). */
export function audioOut() { return ac ? { ac, master } : null; }
