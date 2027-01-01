// Yoga: a voice-led Sun Salutation A, for one player.
//
// The voice calls each pose and breath, because nobody can watch the TV from a
// downward dog. The screen shows a figure doing it, a sun that swells and sinks
// with the breath, and the whole flow along the bottom. The flow keeps its own
// time: if the camera loses the player, nothing stops. Being in the pose makes
// the sun glow, and now and then there's one quiet cue (see src/sunflow.js).
//
// The player is side-on to the TV. Two players come later: each would need their
// own half of the picture, because tracking two people lying down together is poor.
//
// Address options: ?breath=5 (seconds for half a breath), ?rounds=3, ?dog=5 (breaths
// in downward dog).

import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { registerStickers } from '../stickers.js';
import { HoldButton, label, roundRect } from '../ui.js';
import { drawMiniCamera } from './bodycheck.js';
import { SUN_A, POSES, CueCoach, features, stepSeconds, breathAt, mixShape, joints } from '../sunflow.js';

registerStickers('yoga', { emoji: '🧘', name: 'Yoga', stickers: [
  { id: 'yoga-play', emoji: '🧘', rounds: 1, hint: 'Finish a practice' },
  { id: 'yoga-3', emoji: '🌅', rounds: 3, hint: 'Practise 3 times' },
  { id: 'yoga-10', emoji: '🌳', rounds: 10, hint: 'Practise 10 times' },
  { id: 'yoga-rounds', emoji: '☀️', total: 50, gold: true, hint: '50 sun salutations in all' },
] });

const params = new URLSearchParams(location.search);
const number = (key, fallback, lo, hi) => { const n = Number(params.get(key)); return n ? Math.max(lo, Math.min(hi, n)) : fallback; };
const ROUNDS = Math.round(number('rounds', 3, 1, 20));
const HALF = number('breath', 4.5, 2, 12);      // seconds for half a breath
const DOG = Math.round(number('dog', 0, 1, 20));
const FIRST_ROUND = 1.35;    // the first round is slower, with fuller instructions
const HOLD_HALF = 0.9;       // breaths in a held pose are a little quicker: there's nothing to move
const INTRO_S = 16, MOVE_S = 2.2;
const SEEN_MS = 400;
const VOICE = { rate: 0.82, pitch: 1 };

export class YogaGame {
  constructor(app) {
    this.app = app;
    this.flow = { ...SUN_A, steps: SUN_A.steps.map((s) => (s.hold && DOG ? { ...s, hold: DOG } : s)) };
    this.startBtn = new HoldButton({ emoji: '☀️', text: 'Hold to begin', x: 0.5, y: 0.52, r: 11, color: '#ffb35c', onSelect: () => this.begin() });
  }

  get stage() { return this.app.stage; }
  get step() { return this.flow.steps[this.stepN]; }
  /** Half a breath in this step, in seconds. */
  get half() { return HALF * (this.round === 0 ? FIRST_ROUND : 1) * (this.step.hold ? HOLD_HALF : 1); }

  enter() {
    this.stage.videoAlpha = 0;   // it has its own calm background
    if (this.app.tracker) this.app.tracker.floorPoses = true;
    this.reset('ready');
    say(`${this.flow.name}. Put your mat side-on to the TV. Hold your hand on the sun to begin.`, VOICE);
  }

  exit() {
    if (this.app.tracker) this.app.tracker.floorPoses = false;
    window.speechSynthesis?.cancel();
    this.app.prompt.hide();
  }

  reset(state) {
    this.state = state;   // 'ready' | 'intro' | 'flow' | 'done'
    this.t = 0; this.round = 0; this.stepN = 0; this.halfN = 0;
    this.shape = this.from = POSES.mountain.shape;
    this.to = POSES.mountain.shape;
    this.glow = 0; this.flip = false; this.facing = 0; this.cue = null; this.inPose = false;
    this.coach = new CueCoach();
    this.log = [];        // how much of each step the camera agreed with, for the D panel and the console
    this.startBtn.reset();
  }

  onKey(k) {
    if (k === 'r') this.begin();
    if (k === 'n') {   // grown-ups: skip ahead
      if (this.state === 'intro') this.startStep(0, 0);
      else if (this.state === 'flow') this.nextStep();
    }
  }

  begin() {
    this.reset('intro');
    this.app.setupSkipped = false;
    sfx.bowl(396);
    say(`${this.flow.intro} Take a slow breath in. And a slow breath out.`, VOICE);
  }

  startStep(round, n) {
    this.state = 'flow';
    this.round = round; this.stepN = n; this.t = 0; this.halfN = 0;
    this.from = this.shape; this.to = POSES[this.step.pose].shape;
    this.cue = null;
    this.coach.start(this.step.pose, round);
    this.entry = { round: round + 1, pose: this.step.pose, time: 0, seen: 0, matched: 0 };
    this.log.push(this.entry);
    sfx.bowl(this.step.breath === 'in' ? 396 : 297);
    const first = n === 0 && round > 0 ? (round === ROUNDS - 1 ? 'Last round. ' : 'Again. ') : '';
    say(first + this.step.say[round === 0 ? 0 : 1], VOICE);
  }

  nextStep() {
    if (this.stepN + 1 < this.flow.steps.length) return this.startStep(this.round, this.stepN + 1);
    if (this.round + 1 < ROUNDS) return this.startStep(this.round + 1, 0);
    this.finish();
  }

  finish() {
    this.state = 'done'; this.t = 0;
    this.from = this.shape; this.to = POSES.mountain.shape;
    sfx.bowl(396); sfx.bowl(297, 0.08);
    say('Stand still for a moment, and feel your breath. Well done.', VOICE);
    console.info('[yoga] how often the camera agreed with each pose', this.log.map((e) => ({ ...e, seen: pct(e.seen, e.time), matched: pct(e.matched, e.time) })));
    this.app.stickers?.roundOver('yoga', { score: ROUNDS });
  }

  update(dt, now) {
    this.t += dt;
    this.look(now);
    if (this.state === 'ready' || (this.state === 'done' && this.t > 7)) this.startBtn.update(dt, this.app.hands, this.stage);
    this.app.prompt.set(this.state === 'ready' && !this.f ? 'Step back until the camera sees all of you' : '', now);

    if (this.state === 'intro' && this.t > INTRO_S) this.startStep(0, 0);
    else if (this.state === 'flow') this.updateFlow(dt);
    this.shape = mixShape(this.from, this.to, ease(this.t / MOVE_S));
    this.glow += ((this.inPose ? 1 : 0) - this.glow) * Math.min(1, dt * 3);
  }

  /** What the camera sees of the player right now. */
  look(now) {
    const pose = this.app.poses.reduce((a, p) => (!a || p.id < a.id ? p : a), null);   // player 1
    const v = this.app.tracker?.video;
    this.f = pose && now - pose.time < SEEN_MS ? features(pose.points, v?.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9) : null;
    this.inPose = !!this.f && this.state === 'flow' && POSES[this.step.pose].match(this.f);
    if (this.f) this.facing += (this.f.facing - this.facing) * 0.03;
    // The figure faces the same way as the player, but only turns round while it's standing up.
    if (Math.abs(this.facing) > 0.5 && (this.state !== 'flow' || this.stepN === 0)) this.flip = this.facing < 0;
  }

  updateFlow(dt) {
    const e = this.entry, half = this.half;
    if (this.t > MOVE_S) { e.time += dt; if (this.f) e.seen += dt; if (this.inPose) e.matched += dt; }
    const breath = breathAt(this.step, this.t, half);
    if (this.step.hold && breath.half !== this.halfN) this.callBreath(breath);
    const cue = this.coach.update(dt, this.f, { half, quiet: !window.speechSynthesis?.speaking });
    if (cue) { this.cue = cue; say(cue.say, { ...VOICE, interrupt: false }); }
    if (this.t >= stepSeconds(this.step, half)) this.nextStep();
  }

  /** In a held pose the voice keeps the breath going, and says when it's the last one. */
  callBreath({ breath, n, half }) {
    this.halfN = half;
    sfx.bowl(breath === 'in' ? 396 : 297, 0.06);
    const last = n === this.step.hold;
    const words = breath === 'in' ? (last ? 'Last breath. In.' : n === 1 ? 'Breathe in.' : 'In.') : n === 1 ? 'Breathe out.' : 'Out.';
    // Don't cut off the pose's own instructions or a cue.
    if (!window.speechSynthesis?.speaking) say(words, { ...VOICE, interrupt: false });
  }

  // ------------------------------------------------------------------ draw
  draw(ctx, now) {
    const { stage } = this, { w, h, unit } = stage;
    const flowing = this.state === 'flow';
    const b = flowing ? breathAt(this.step, this.t, this.half) : { breath: Math.floor(this.t / 4) % 2 ? 'out' : 'in', k: (this.t / 4) % 1, n: 1 };
    const air = b.breath === 'in' ? ease(b.k) : 1 - ease(b.k);   // 0 empty, 1 full
    this.drawDawn(ctx, air);
    const size = h * 0.5, floor = h * 0.775;
    if (this.state !== 'ready') this.drawFigure(ctx, this.shape, w / 2, floor, size, { mat: true });

    if (this.state === 'ready') {
      label(ctx, stage, this.flow.name, w / 2, h * 0.14, 8, '#fff');
      label(ctx, stage, 'Mat side-on to the TV, whole body in the picture', w / 2, h * 0.25, 4, '#fff3dc');
      if (this.app.settings.players === 2) label(ctx, stage, 'One person at a time for now', w / 2, h * 0.32, 3.4, '#fff3dc');
      this.startBtn.draw(ctx, stage, now);
      this.app.hands.draw(ctx, now, { radius: 3 });
    } else if (this.state === 'intro') {
      label(ctx, stage, 'Stand at the front of your mat', w / 2, h * 0.14, 7, '#fff');
    } else if (flowing) {
      label(ctx, stage, POSES[this.step.pose].name, w / 2, h * 0.11, 9, '#fff');
      const count = this.step.hold && b.n ? `  ${b.n} of ${this.step.hold}` : '';
      label(ctx, stage, (b.breath === 'in' ? 'Breathe in' : 'Breathe out') + count, w / 2, h * 0.21, 5.2, b.breath === 'in' ? '#ffe9a8' : '#cfe6ff');
      if (this.cue) label(ctx, stage, this.cue.say, w / 2, h * 0.29, 4.2, '#fff');
      label(ctx, stage, `Round ${this.round + 1} of ${ROUNDS}`, w - unit * 3, h * 0.44, 3.4, '#fff', 'right');
      this.drawStrip(ctx);
    } else {
      label(ctx, stage, 'Well done', w / 2, h * 0.14, 9, '#fff');
      if (this.t > 7) {
        label(ctx, stage, `${ROUNDS} sun salutation${ROUNDS === 1 ? '' : 's'}`, w / 2, h * 0.24, 4.6, '#fff3dc');
        this.startBtn.text = 'Hold to go again'; this.startBtn.x = 0.8;
        this.startBtn.draw(ctx, stage, now);
        this.app.hands.draw(ctx, now, { radius: 3 });
      }
    }
    if (this.state !== 'done') { this.startBtn.text = 'Hold to begin'; this.startBtn.x = 0.5; }
    drawMiniCamera(ctx, this.app);
    if (this.app.settings.debug) this.drawNumbers(ctx);
  }

  /** Dawn sky, hills and a sun that rises with each breath in. It glows when the player is in the pose. */
  drawDawn(ctx, air) {
    const { w, h, unit } = this.stage;
    ctx.save();
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#3b3f78'); sky.addColorStop(0.45, '#b9698a'); sky.addColorStop(0.75, '#f5a973'); sky.addColorStop(1, '#f7c793');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const x = w / 2, y = h * (0.56 - 0.1 * air), r = unit * (21 + 6 * air);
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * (1.7 + this.glow * 0.7));
    halo.addColorStop(0, `rgba(255, 236, 176, ${0.45 + 0.45 * this.glow})`); halo.addColorStop(1, 'rgba(255, 236, 176, 0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffdf9a'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    for (const [base, tall, color, at] of [[0.7, 0.07, '#8d5f86', 0.4], [0.75, 0.05, '#6b4b78', 2.1]]) {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
      for (let i = 0; i <= 40; i++) ctx.lineTo((w * i) / 40, h * (base - tall * Math.sin(at + i * 0.17) * Math.cos(i * 0.06 + at)));
      ctx.lineTo(w, h); ctx.fill();
    }
    ctx.fillStyle = '#4b3a63'; ctx.fillRect(0, h * 0.775, w, h);
    ctx.restore();
  }

  /** The figure, drawn as one dark shape. `size` is a body height in pixels; the mat's middle is at x. */
  drawFigure(ctx, shape, x, floor, size, { mat = false, color = '#2a2145', flip = this.flip } = {}) {
    const j = joints(shape), xs = Object.values(j).map((p) => p[0]);
    ctx.save();
    ctx.translate(x, floor); ctx.scale(flip ? -size : size, -size); ctx.translate(-(mat ? 1.02 : (Math.min(...xs) + Math.max(...xs)) / 2), 0);
    if (mat) { ctx.fillStyle = '#4fa3a5'; ctx.fillRect(0.45, -0.035, 1.1, 0.035); }
    ctx.strokeStyle = ctx.fillStyle = color; ctx.lineCap = ctx.lineJoin = 'round';
    const line = (width, ...pts) => { ctx.lineWidth = width; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke(); };
    line(0.085, j.hip, j.knee); line(0.065, j.knee, j.ankle); line(0.045, j.ankle, j.toe);
    line(0.115, j.hip, j.shoulder);
    line(0.05, j.shoulder, j.head);
    ctx.beginPath(); ctx.arc(...j.head, 0.066, 0, Math.PI * 2); ctx.fill();
    // The arm is a shade lighter, so it shows in front of the body.
    if (mat) ctx.strokeStyle = '#43376a';
    line(0.05, j.shoulder, j.elbow, j.hand);
    ctx.restore();
  }

  /** The whole flow along the bottom, with the current pose picked out. */
  drawStrip(ctx) {
    const { w, h, unit } = this.stage, steps = this.flow.steps;
    const gap = Math.min(w * 0.94 / steps.length, unit * 15), x0 = w / 2 - (gap * (steps.length - 1)) / 2;
    const y = h * 0.965, size = gap * 0.62;
    steps.forEach((s, i) => {
      const x = x0 + i * gap, on = i === this.stepN;
      ctx.save();
      ctx.fillStyle = on ? '#ffdf9a' : 'rgba(255, 255, 255, 0.14)';
      roundRect(ctx, x - gap * 0.46, y - size * 1.32, gap * 0.92, size * 1.5, unit * 1.5); ctx.fill();
      ctx.globalAlpha = on ? 1 : i < this.stepN ? 0.35 : 0.85;
      this.drawFigure(ctx, POSES[s.pose].shape, x, y, size, { color: on ? '#2a2145' : '#fff' });
      ctx.restore();
    });
  }

  /** D panel: what the camera makes of the player, for tuning the poses. */
  drawNumbers(ctx) {
    const { w, h } = this.stage, f = this.f;
    const lines = f ? ['torso', 'leg', 'arm', 'hip', 'sag', 'handsBelow', 'handsToFeet'].map((k) => `${k} ${f[k].toFixed(k === 'sag' || k.startsWith('hands') ? 2 : 0)}`) : ['body not seen'];
    lines.push(`looks like: ${f ? Object.keys(POSES).filter((k) => POSES[k].match(f)).join(', ') || 'nothing yet' : '-'}`);
    for (const e of this.log.slice(-5)) lines.push(`${e.pose}: seen ${pct(e.seen, e.time)}, matched ${pct(e.matched, e.time)}`);
    lines.forEach((t, i) => label(ctx, this.stage, t, w * 0.02, h * (0.34 + i * 0.035), 2.6, '#fff', 'left'));
  }
}

const ease = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
const pct = (a, b) => (b > 0 ? `${Math.round((100 * a) / b)}%` : '-');
