// Background music: little chiptune loops made on the fly with Web Audio, so
// there are no music files to download and nothing to license.
//
// Each song is a short recipe (tempo, key, chords, drum and bass style). The
// melody is "composed" once from the song's seed: chord notes on the strong
// beats, small steps in between, and an AABA-ish shape that ends on home.
// The same seed always gives the same tune, so each game keeps its own song.
//
// Using it from a game:
//   import { music } from '../music.js';
//   music.play('dance');   // start a song from the top (no-op if it's already playing)
//   music.pause();         // freeze right away (freeze dance)
//   music.resume();        // carry on from the same beat
//   music.stop();
// A scene can also set `this.music = 'dance'` (or null for silence) and the app
// starts that song when the scene opens. See SCENE_SONGS for the defaults.
//
// Music ducks down while the game is talking (speech synthesis), and the
// volume (off / quiet / normal / loud) is remembered between visits.

import { audioContext } from './audio.js';

const LEVELS = [
  { name: 'off', gain: 0 },
  { name: 'quiet', gain: 0.35 },
  { name: 'normal', gain: 0.7 },
  { name: 'loud', gain: 1.1 },
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

// Chords are scale degrees counted from 0 (0 = I, 3 = IV, 4 = V, 5 = vi).
// `vol` is the song's own loudness so the calm learning songs sit lower.
export const SONGS = {
  menu:    { bpm: 104, key: 60, scale: MAJOR, chords: [0, 5, 3, 4], seed: 11, lead: 'square',   drums: 'bounce', bass: 'bounce', pad: 'stab', vol: 0.9 },
  play:    { bpm: 122, key: 62, scale: MAJOR, chords: [0, 3, 4, 3], seed: 5,  lead: 'square',   drums: 'drive',  bass: 'drive',  pad: 'stab', vol: 0.9 },
  fruit:   { bpm: 128, key: 65, scale: MAJOR, chords: [0, 4, 5, 3], seed: 23, lead: 'square',   drums: 'drive',  bass: 'drive',  pad: 'stab', vol: 1.0 },
  goalie:  { bpm: 118, key: 67, scale: MAJOR, chords: [0, 3, 0, 4], seed: 42, lead: 'triangle', drums: 'stomp',  bass: 'bounce', pad: 'stab', vol: 0.9 },
  bubbles: { bpm: 92,  key: 65, scale: MAJOR, chords: [0, 2, 3, 4], seed: 7,  lead: 'sine',     drums: 'soft',   bass: 'soft',   pad: 'arp',  vol: 0.75, calm: true },
  run:     { bpm: 138, key: 57, scale: MINOR, chords: [0, 5, 2, 6], seed: 19, lead: 'square',   drums: 'gallop', bass: 'drive',  pad: 'stab', vol: 1.2 },
  dance:   { bpm: 120, key: 60, scale: MAJOR, chords: [0, 5, 1, 4], seed: 31, lead: 'square',   drums: 'dance',  bass: 'octave', pad: 'stab', vol: 0.8 },
  learn:   { bpm: 84,  key: 60, scale: MAJOR, chords: [0, 3, 0, 4], seed: 3,  lead: 'sine',     drums: 'none',   bass: 'soft',   pad: 'arp',  vol: 0.55, calm: true },
};

/** Which song each screen plays when it opens. Games not listed get 'play'. */
export const SCENE_SONGS = {
  menu: 'menu', fruit: 'fruit', goalie: 'goalie', bubbles: 'bubbles', run: 'run',
  spell: 'learn', numbers: 'learn', sounds: 'learn', freeze: 'dance', check: null,
};

const DRUMS = {   // k = kick, s = snare, h = hi-hat, one character per 16th note
  bounce: { k: 'x.......x.......', s: '....x.......x...', h: '..x...x...x...x.' },
  drive:  { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  stomp:  { k: 'x.x.....x.x.....', s: '....x.......x...', h: '..x...x...x...x.' },
  gallop: { k: 'x..x..x.x..x..x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  dance:  { k: 'x...x...x...x...', s: '....x.......x..x', h: '..x...x...x...x.' },
  soft:   { k: 'x...............', s: '................', h: '....x.......x...' },
  none:   { k: '................', s: '................', h: '................' },
};

// Melody rhythms: which 16th notes of a bar get a new note.
const BUSY_RHYTHMS = [[0, 4, 8, 12], [0, 4, 6, 8, 12], [0, 2, 4, 8, 10, 12], [0, 3, 6, 8, 12], [0, 4, 8, 10, 12, 14], [0, 6, 8, 12]];
const CALM_RHYTHMS = [[0, 8], [0, 4, 8], [0, 6, 8, 12], [0, 8, 12]];

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function seeded(seed) {   // mulberry32: tiny repeatable random numbers
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turns a recipe into 8 bars of notes: { melody: [[{step, deg, len}]], chords: [deg per bar] }. */
function compose(song) {
  const rng = seeded(song.seed);
  const pickR = (arr) => arr[Math.floor(rng() * arr.length)];
  const rhythms = song.calm ? CALM_RHYTHMS : BUSY_RHYTHMS;
  const LO = 0, HI = 11;   // melody range in scale steps above the key's upper octave
  let prev = 4;

  function bar(chord, { ending = false } = {}) {
    const rhythm = ending ? [0, 4, 8] : pickR(rhythms);
    const notes = [];
    rhythm.forEach((step, i) => {
      const next = rhythm[i + 1] ?? 16;
      let deg;
      if (ending && i === rhythm.length - 1) deg = prev >= 4 ? 7 : 0;          // land on home
      else if (step % 8 === 0) {                                              // strong beat: a chord note near the last one
        const options = [];
        for (let o = -7; o <= 14; o += 7) for (const c of [0, 2, 4]) { const d = chord + c + o; if (d >= LO && d <= HI) options.push(d); }
        options.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev));
        deg = options[Math.floor(rng() * Math.min(2, options.length))];
      } else {
        deg = Math.max(LO, Math.min(HI, prev + pickR([-2, -1, -1, 1, 1, 2])));
      }
      const len = ending && i === rhythm.length - 1 ? 8 : (next - step) * (rng() < 0.3 ? 0.5 : 0.9);
      notes.push({ step, deg, len });
      prev = deg;
    });
    return notes;
  }

  const c = song.chords;
  const a = [bar(c[0]), bar(c[1]), bar(c[2]), bar(c[3])];
  const end = [bar(c[2]), bar(c[3], { ending: true })];
  return { melody: [a[0], a[1], a[2], a[3], a[0], a[1], end[0], end[1]], chords: [...c, ...c] };
}

// ---------------------------------------------------------------------------

class Music {
  constructor() {
    const saved = Number(localStorage.getItem('musicLevel'));
    this.level = Number.isInteger(saved) && saved >= 0 && saved < LEVELS.length && localStorage.getItem('musicLevel') !== null ? saved : 2;
    this.song = null; this.songName = null; this.score = null;
    this.isPlaying = false; this.isPaused = false;
    this.step = 0; this.nextTime = 0; this.timer = null;
    this.out = null; this.duck = null; this.bus = null; this.noise = null;
    this.ducked = false;
  }

  get levelName() { return LEVELS[this.level].name; }

  /** off -> quiet -> normal -> loud -> off. Returns the new level's name. */
  cycleLevel() { this.setLevel((this.level + 1) % LEVELS.length); return this.levelName; }

  setLevel(n) {
    this.level = n;
    localStorage.setItem('musicLevel', String(n));
    if (this.out) this.out.gain.setTargetAtTime(LEVELS[n].gain, this.out.context.currentTime, 0.05);
  }

  /** Start a song from the top. Playing the song that is already on does nothing. */
  play(name) {
    if (!name || !SONGS[name]) return this.stop();
    if (name === this.songName && this.isPlaying) return;
    this.stop();
    this.songName = name; this.song = SONGS[name]; this.score = compose(this.song);
    this.step = 0;
    this.start();
  }

  pause() {
    if (!this.isPlaying) return;
    this.halt();
    this.isPaused = true;
  }

  resume() {
    if (!this.isPaused || !this.song) return;
    this.start();
  }

  stop() {
    this.halt();
    this.isPaused = false;
    this.songName = null; this.song = null;
  }

  // -- internals -------------------------------------------------------------

  setup() {
    const ac = audioContext();
    if (!ac) return null;
    if (!this.out) {
      this.out = ac.createGain(); this.out.gain.value = LEVELS[this.level].gain; this.out.connect(ac.destination);
      this.duck = ac.createGain(); this.duck.connect(this.out);
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ac;
  }

  start() {
    const ac = this.setup();
    if (!ac) { this.isPlaying = false; this.isPaused = true; return; }   // audio not unlocked yet: resume() later
    // A fresh bus per run, so a pause can cut off notes that were already scheduled.
    this.bus = ac.createGain(); this.bus.gain.value = this.song.vol; this.bus.connect(this.duck);
    this.nextTime = ac.currentTime + 0.06;
    this.isPlaying = true; this.isPaused = false;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  halt() {
    clearInterval(this.timer); this.timer = null;
    this.isPlaying = false;
    const bus = this.bus; this.bus = null;
    if (bus) {
      const t = bus.context.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(0, t + 0.04);
      setTimeout(() => bus.disconnect(), 120);
    }
  }

  tick() {
    const ac = audioContext();
    if (!ac || !this.bus) return;
    // Duck under the talking games' voice so words stay clear.
    const talking = 'speechSynthesis' in window && speechSynthesis.speaking;
    if (talking !== this.ducked) {
      this.ducked = talking;
      this.duck.gain.setTargetAtTime(talking ? 0.3 : 1, ac.currentTime, talking ? 0.05 : 0.4);
    }
    const sixteenth = 60 / this.song.bpm / 4;
    if (this.nextTime < ac.currentTime - 0.2) this.nextTime = ac.currentTime + 0.02;   // tab was asleep: don't burst
    // Schedule ~0.4 s ahead so a slow camera frame on the main thread can't make the music stutter.
    while (this.nextTime < ac.currentTime + 0.4) {
      if (this.level > 0) this.playStep(this.step, this.nextTime, sixteenth);
      this.nextTime += sixteenth;
      this.step = (this.step + 1) % (16 * 8);
    }
  }

  playStep(i, t, sixteenth) {
    const { song, score } = this;
    const barN = Math.floor(i / 16), s = i % 16;
    const chord = score.chords[barN];
    const scale = song.scale;
    const note = (deg, octave) => song.key + 12 * (octave + Math.floor(deg / 7)) + scale[((deg % 7) + 7) % 7];

    // Melody (one octave above the key).
    for (const n of score.melody[barN]) {
      if (n.step === s) this.voice(midiHz(note(n.deg, 1)), t, n.len * sixteenth, song.lead, song.lead === 'square' ? 0.05 : 0.12);
    }

    // Chords.
    const triad = [0, 2, 4].map((c) => note(chord + c, 0));
    if (song.pad === 'stab' && (s === 4 || s === 12)) triad.forEach((m) => this.voice(midiHz(m), t, sixteenth * 1.5, 'triangle', 0.035));
    if (song.pad === 'arp' && s % 2 === 0) {
      const arp = [triad[0], triad[1], triad[2], triad[1], triad[0] + 12, triad[2], triad[1], triad[2]];
      this.voice(midiHz(arp[(s / 2) % arp.length]), t, sixteenth * 1.8, 'triangle', 0.04);
    }

    // Bass (two octaves below the melody).
    const root = note(chord, -1), fifth = note(chord + 4, -1);
    const bass = {
      bounce: { 0: root, 4: fifth, 8: root, 12: fifth },
      drive: { 0: root, 2: root, 4: root + 12, 6: root, 8: root, 10: root, 12: root + 12, 14: fifth },
      octave: { 0: root, 2: root + 12, 4: root, 6: root + 12, 8: root, 10: root + 12, 12: root, 14: root + 12 },
      soft: { 0: root, 8: fifth },
    }[song.bass]?.[s];
    if (bass !== undefined) this.voice(midiHz(bass), t, sixteenth * (song.bass === 'soft' ? 7 : 1.6), 'triangle', 0.16);

    // Drums.
    const d = DRUMS[song.drums];
    const soft = song.drums === 'soft' ? 0.4 : 1;
    if (d.k[s] === 'x') this.kick(t, 0.3 * soft);
    if (d.s[s] === 'x') this.hiss(t, 0.12, 0.09, 1800, 1);
    if (d.h[s] === 'x') this.hiss(t, 0.03, 0.035 * soft, 8000, 0.7);
  }

  voice(freq, t, dur, type, vol) {
    const ac = this.bus.context;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    const end = t + Math.max(0.05, dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, Math.max(t + 0.013, end - 0.04));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    if (type === 'square') {   // soften the buzz a little for little ears
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
      o.connect(f).connect(g);
    } else o.connect(g);
    g.connect(this.bus);
    o.start(t); o.stop(end + 0.02);
  }

  kick(t, vol) {
    const ac = this.bus.context;
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.17);
  }

  hiss(t, dur, vol, freq, q) {
    const ac = this.bus.context;
    const src = ac.createBufferSource(); src.buffer = this.noise;
    const f = ac.createBiquadFilter(); f.type = freq > 5000 ? 'highpass' : 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
}

export const music = new Music();
