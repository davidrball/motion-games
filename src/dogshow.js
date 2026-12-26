// Silly Dogs: when a dog wanders into the picture, silly things happen to it.
// Drawn over whichever game is on. src/dogs.js finds the dogs; this file does
// the jokes: fire breath, farts, rainbow burps, laser eyes, mega woofs, shades.

import { DogSpotter } from './dogs.js';
import { sfx } from './audio.js';
import { rand, pick, label, drawEmoji, PARTY_COLORS } from './ui.js';

const FIRST_MS = [500, 1100];     // a dog that just showed up does something right away
const REST_MS = [2500, 5500];     // then rests this long between tricks
const forced = new URLSearchParams(location.search).get('dogtrick');   // ?dogtrick=fire: only that one, for testing

/**
 * Each trick: how long it lasts (seconds), its sound, and draw/emit code.
 * `d` is the dog in screen pixels (see place()), `t` is seconds since it began.
 */
const TRICKS = {
  fire: {
    secs: 2.2, sound: () => sfx.fire(),
    emit(show, d, t, dt) {
      if (t < 0.25 || t > 1.8) return;
      show.spray(dt * 95, () => {
        const a = d.aim + rand(-0.24, 0.24), v = d.s * rand(2.2, 3.6);
        return { kind: 'flame', x: d.mouth.x, y: d.mouth.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: d.s * rand(0.1, 0.17), grow: d.s * 0.45, life: rand(0.45, 0.8) };
      });
    },
  },
  fart: {
    secs: 2.4, sound: () => sfx.fart(),
    begin(show, d) { show.say(pick(['PFFFT!', 'TOOT!', 'BRRRAP!', 'POOT!']), d.rear.x - d.side * d.s * 0.6, d.top - d.s * 0.15, '#b7e34a'); },
    emit(show, d, t, dt) {
      if (t > 0.9) return;
      show.spray(dt * 34, () => ({ kind: 'gas', x: d.rear.x, y: d.rear.y, vx: -d.side * d.s * rand(0.5, 1.5), vy: -d.s * rand(0, 0.55),
        r: d.s * rand(0.12, 0.2), grow: d.s * 0.24, life: rand(1, 1.9), hue: rand(68, 105) }));
    },
    draw(ctx, show, d, t) {
      for (let i = 0; i < 3; i++) {   // stink flies
        const a = t * 5 + i * 2.1;
        drawEmoji(ctx, '🪰', d.rear.x - d.side * d.s * 0.8 + Math.cos(a) * d.s * 0.5, d.rear.y - d.s * 0.4 + Math.sin(a * 1.4) * d.s * 0.3, d.s * 0.09);
      }
    },
  },
  rainbow: {
    secs: 2.6, sound: () => sfx.burp(),
    draw(ctx, show, d, t) {
      // A rainbow pours out of the mouth and arcs down to the floor.
      const out = Math.min(1, t / 0.6), fade = Math.min(1, (2.6 - t) / 0.5), n = 26, band = d.s * 0.075;
      ctx.save(); ctx.globalAlpha = 0.9 * fade; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = band * 1.15;
      ['#ff4d4d', '#ff9f1c', '#ffd23f', '#5fd35f', '#4cc9f0', '#9b5de5'].forEach((color, i) => {
        ctx.strokeStyle = color; ctx.beginPath();
        for (let j = 0; j <= n * out; j++) {
          const k = j / n, wide = 0.35 + k * 0.9;
          const x = d.mouth.x + d.side * (k * d.s * 1.7 - (i - 2.5) * band * wide * k), y = d.mouth.y + (i - 2.5) * band * wide * (1 - k * 0.5) + k * k * d.s * 1.3 - Math.sin(k * Math.PI) * d.s * 0.25 + Math.sin(k * 9 - t * 12) * d.s * 0.03;
          j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      });
      ctx.restore();
    },
    emit(show, d, t, dt) {
      if (t < 0.5 || t > 2.1) return;
      show.spray(dt * 14, () => ({ kind: 'emoji', emoji: pick(['✨', '⭐', '💖']), x: d.mouth.x + d.side * d.s * 1.6, y: d.mouth.y + d.s * 1.2, vx: rand(-1, 1) * d.s, vy: -d.s * rand(0.6, 1.6), r: d.s * 0.11, grow: 0, life: rand(0.5, 1) }));
    },
  },
  laser: {
    secs: 1.9, sound: () => sfx.laser(),
    draw(ctx, show, d, t) {
      const on = Math.min(1, t / 0.15, (1.9 - t) / 0.2);
      const a = (d.side > 0 ? 0 : Math.PI) + d.side * Math.sin(t * 3.2) * 0.4, far = show.stage.w * 1.5;
      ctx.save(); ctx.lineCap = 'round'; ctx.globalCompositeOperation = 'lighter';
      for (const e of d.eyes) {
        for (const [width, color] of [[0.16, 'rgba(255,30,60,0.35)'], [0.08, 'rgba(255,60,80,0.8)'], [0.03, '#fff']]) {
          ctx.strokeStyle = color; ctx.lineWidth = d.s * width * on * (1 + Math.sin(t * 60) * 0.12);
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(a) * far, e.y + Math.sin(a) * far); ctx.stroke();
        }
      }
      ctx.restore();
    },
  },
  woof: {
    secs: 1.7, sound: () => sfx.woof(),
    begin(show, d) { show.say('WOOF!', d.x, d.top - d.s * 0.25, '#ffd23f', 1.6); },
    draw(ctx, show, d, t) {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const k = (t - i * 0.16) / 1.1;
        if (k <= 0 || k >= 1) continue;
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = PARTY_COLORS[i]; ctx.lineWidth = d.s * 0.09 * (1 - k * 0.5);
        ctx.beginPath(); ctx.arc(d.mouth.x, d.mouth.y, d.s * (0.2 + k * 2), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    },
  },
  shades: {
    secs: 3.4, sound: () => sfx.cool(),
    begin(show, d) { show.say(pick(['Cool dog!', 'So cool!']), d.x, d.top - d.s * 0.3, '#4cc9f0'); },
    draw(ctx, show, d, t) {
      // Sunglasses slide down from above and land on the eyes.
      const k = Math.min(1, t / 0.6), drop = (1 - k * k * (3 - 2 * k)) * d.s * 1.6;
      const e = { x: (d.eyes[0].x + d.eyes[1].x) / 2, y: (d.eyes[0].y + d.eyes[1].y) / 2 };
      ctx.save(); ctx.globalAlpha = Math.min(1, t * 5, (3.4 - t) * 3);
      drawEmoji(ctx, '🕶️', e.x, e.y - drop, d.face * 0.52);
      if (k === 1) for (let i = 0; i < 3; i++) drawEmoji(ctx, '✨', e.x + Math.cos(t * 2 + i * 2.1) * d.face * 0.8, e.y - d.face * 0.45 + Math.sin(t * 3 + i * 2.1) * d.face * 0.2, d.face * 0.11);
      ctx.restore();
    },
  },
};

export class DogShow {
  constructor(app) {
    this.app = app;
    this.spotter = new DogSpotter();
    this.acts = new Map();   // dog id -> { trick, startedAt, nextAt, bag }
    this.bits = []; this.words = [];
  }

  get stage() { return this.app.stage; }
  get on() { return this.wanted; }

  set(on) {
    this.wanted = on;
    localStorage.setItem('dogs', on ? '1' : '0');
    if (on) this.spotter.start(); else this.spotter.stop();
    this.clear();
  }

  clear() { this.acts.clear(); this.bits = []; this.words = []; }

  /** Short status for the menu button. */
  get status() { return !this.wanted ? 'off' : this.spotter.state === 'on' ? 'on' : this.spotter.state === 'failed' ? 'not working' : 'loading…'; }

  /** Games that hide the camera picture have no dog to decorate. */
  get visible() { return this.stage.videoAlpha >= 0.4 && this.app.sceneName !== 'setup'; }

  update(dt, now, video) {
    if (!this.wanted) return;
    if (!this.visible) { if (this.acts.size || this.bits.length) this.clear(); return; }
    this.spotter.update(video, dt, now);
    const dogs = this.spotter.dogs;
    for (const id of this.acts.keys()) if (!dogs.some((d) => d.id === id)) this.acts.delete(id);
    for (const dog of dogs) {
      let act = this.acts.get(dog.id);
      if (!act) this.acts.set(dog.id, act = { bag: [], nextAt: now + rand(...FIRST_MS), side: 1 });
      if (act.trick && now - act.startedAt > act.trick.secs * 1000) { act.trick = null; act.nextAt = now + rand(...REST_MS); }
      if (!act.trick && now >= act.nextAt) this.begin(act, dog, now);
      if (act.trick) {
        const t = (now - act.startedAt) / 1000;
        act.trick.emit?.(this, this.place(dog, act), t, dt);
        if (!act.snapped && t > 0.8) { act.snapped = true; this.app.photos.snap(now); }   // may end up as the end-of-round photo
      }
    }
    for (const p of this.bits) {
      const slow = Math.exp(-dt * (p.kind === 'gas' ? 1.6 : 0.8));
      p.vx *= slow; p.vy *= slow;
      if (p.kind === 'flame') p.vy -= p.grow * 2 * dt;   // hot air rises
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.grow * dt; p.age += dt;
    }
    this.bits = this.bits.filter((p) => p.age < p.life);
    for (const w of this.words) { w.age += dt; w.y -= this.stage.unit * 4 * dt; }
    this.words = this.words.filter((w) => w.age < 1.5);
  }

  begin(act, dog, now) {
    // Go through all the tricks in random order before repeating any.
    if (!act.bag.length) act.bag = Object.keys(TRICKS).sort(() => Math.random() - 0.5);
    act.trick = TRICKS[forced] || TRICKS[act.bag.pop()];
    act.startedAt = now; act.snapped = false; act.side = 1;
    // A dog facing us has no obvious direction: aim the joke at the middle of the screen, so it's all in view.
    const inward = dog.box.x + dog.box.w / 2 < 0.5 ? 1 : -1;
    act.side = act.trick === TRICKS.fart ? -inward : inward;
    act.trick.sound();
    act.trick.begin?.(this, this.place(dog, act));
  }

  /** Where the dog's parts are on screen. */
  place(dog, act) {
    const { stage } = this, { box, face } = dog;
    const a = stage.toScreen(box), b = stage.toScreen({ x: box.x + box.w, y: box.y + box.h }), f = stage.toScreen(face);
    const w = b.x - a.x, h = b.y - a.y, x = (a.x + b.x) / 2;
    const size = face.size * (stage.fit?.dw ?? stage.w);
    // Face well off to one side of the body: the dog is side-on. Otherwise it's
    // looking at us, so keep the side begin() picked.
    const lean = (f.x - x) / w, sideOn = Math.abs(lean) > 0.13;
    if (sideOn) act.side = Math.sign(lean);
    const side = act.side;
    return {
      x, top: a.y, side, face: size,
      s: Math.max(Math.min(w, h), stage.unit * 13),   // joke size: never too tiny to see from the couch
      mouth: { x: f.x + (sideOn ? side * size * 0.25 : 0), y: f.y + size * 0.22 },
      eyes: [-1, 1].map((i) => ({ x: f.x + (sideOn ? side * size * 0.08 : 0) + i * size * 0.19, y: f.y - size * 0.06 })),
      rear: sideOn ? { x: x - side * w * 0.47, y: a.y + h * 0.42 } : { x: x - side * w * 0.42, y: a.y + h * 0.78 },
      aim: side > 0 ? 0.12 : Math.PI - 0.12,   // fire goes sideways, a touch downwards
    };
  }

  /** Add about `n` particles (n can be a fraction per frame). */
  spray(n, make) {
    for (n += Math.random(); n >= 1 && this.bits.length < 260; n--) this.bits.push({ age: 0, ...make() });
  }

  say(text, x, y, color, big = 1) { this.words.push({ text, x, y, color, big, age: 0 }); }

  draw(ctx, now) {
    if (!this.wanted || !this.visible) return;
    const { stage } = this;
    if (this.app.settings.debug) this.drawBoxes(ctx);
    ctx.save();
    for (const p of this.bits) {
      const k = p.age / p.life;
      if (p.kind === 'emoji') { ctx.globalAlpha = 1 - k; drawEmoji(ctx, p.emoji, p.x, p.y, p.r); continue; }
      const flame = p.kind === 'flame';
      ctx.globalCompositeOperation = flame ? 'lighter' : 'source-over';
      ctx.globalAlpha = flame ? (1 - k) * 0.75 : Math.min(1, k * 8) * (1 - k) * 0.6;
      const img = flame ? puff(48 - k * 44, 60 - k * 12) : puff(p.hue, 42);
      ctx.drawImage(img, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    for (const dog of this.spotter.dogs) {
      const act = this.acts.get(dog.id);
      if (act?.trick) act.trick.draw?.(ctx, this, this.place(dog, act), Math.min(act.trick.secs, (now - act.startedAt) / 1000));
    }
    for (const w of this.words) {
      const pop = Math.min(1, w.age / 0.15), size = 7 * w.big * pop;
      if (size < 1) continue;
      ctx.save(); ctx.globalAlpha = Math.min(1, (1.5 - w.age) * 3);
      const half = stage.unit * size * w.text.length * 0.35;   // keep the word on screen
      label(ctx, stage, w.text, Math.max(half, Math.min(stage.w - half, w.x)), Math.max(stage.unit * size, w.y), size, w.color);
      ctx.restore();
    }
  }

  /** Info panel on (D): show what was found. */
  drawBoxes(ctx) {
    ctx.save(); ctx.lineWidth = this.stage.unit * 0.4;
    for (const { box, face } of this.spotter.dogs) {
      const a = this.stage.toScreen(box), b = this.stage.toScreen({ x: box.x + box.w, y: box.y + box.h }), f = this.stage.toScreen(face);
      ctx.strokeStyle = '#8ac926'; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(f.x, f.y, (face.size * (this.stage.fit?.dw ?? this.stage.w)) / 2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}

// Soft round blobs, drawn once per colour and reused.
const puffs = new Map();
function puff(hue, light) {
  hue = Math.round(hue / 6) * 6; light = Math.round(light / 6) * 6;
  const key = `${hue}/${light}`;
  if (!puffs.has(key)) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `hsla(${hue}, 95%, ${light}%, 1)`); grad.addColorStop(0.5, `hsla(${hue}, 95%, ${light}%, 0.6)`); grad.addColorStop(1, `hsla(${hue}, 95%, ${light}%, 0)`);
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    puffs.set(key, c);
  }
  return puffs.get(key);
}
