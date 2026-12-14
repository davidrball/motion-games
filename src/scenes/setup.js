// "Step into the box": a quick setup before the games.
//
// The player stands in an outlined box on the camera picture and holds still
// for a moment. That tells the game:
//  - who the player is (tracking locks onto them and ignores anyone walking
//    past, see lock.js),
//  - that their whole body, head to feet, is in the picture,
//  - where they stand and how big they look standing still, which the reach
//    zone and Fox Run use as their starting point instead of guessing.
// With two players there are two boxes, one each.

import { LM } from '../pose.js';
import { sfx } from '../audio.js';
import { say } from '../speech.js';
import { label, roundRect, drawEmoji, confetti, updateParticles, drawParticles } from '../ui.js';
import { PLAYER_COLORS } from '../hands.js';

const HOLD_SECONDS = 1.5;    // how long to stand still in the box
const STILL = 0.35;          // allowed sway over half a second, in body sizes
// Boxes in (mirrored) camera coordinates, so they line up with the picture.
const BOXES = {
  1: [{ x0: 0.33, x1: 0.67 }],
  2: [{ x0: 0.1, x1: 0.46 }, { x0: 0.54, x1: 0.9 }],
};
const BOX_TOP = 0.04, BOX_BOTTOM = 0.97;

export class SetupScene {
  constructor(app) {
    this.app = app;
    this.next = 'menu';
  }

  get stage() { return this.app.stage; }

  enter() {
    this.stage.videoAlpha = 1;
    this.boxes = BOXES[this.app.settings.players].map((b) => ({ ...b, progress: 0, cand: null, msg: '', hist: [] }));
    this.done = null; this.particles = [];
    say(this.boxes.length === 2 ? 'Stand in a box each, and hold still!' : 'Stand in the box, and hold still!');
  }

  onKey(k) {
    if (k === 'n') { this.app.setupSkipped = true; this.app.setScene(this.next, { skipSetup: true }); }   // grown-ups: skip
  }

  /** What's wrong with this person's position, or '' if they're good. */
  check(pts, box) {
    const vis = (i, edge = 0.02) => pts[i].visibility > 0.5 && pts[i].y > edge && pts[i].y < 1 - edge && pts[i].x > 0 && pts[i].x < 1;
    const sw = Math.abs(pts[LM.LEFT_SHOULDER].x - pts[LM.RIGHT_SHOULDER].x);
    if (sw > 0.3) return 'Take a big step back!';
    if (!vis(LM.NOSE)) return 'Step back so I can see your head!';
    if (!vis(LM.LEFT_ANKLE) || !vis(LM.RIGHT_ANKLE)) return 'Step back so I can see your feet!';
    const height = Math.max(pts[LM.LEFT_ANKLE].y, pts[LM.RIGHT_ANKLE].y) - pts[LM.NOSE].y;
    if (height < 0.3) return 'Come a bit closer!';
    const cx = (pts[LM.LEFT_SHOULDER].x + pts[LM.RIGHT_SHOULDER].x) / 2;
    const mid = (box.x0 + box.x1) / 2;
    if (Math.abs(cx - mid) > (box.x1 - box.x0) * 0.32) return cx < mid ? 'Step this way ➡️' : '⬅️ Step this way';
    return '';
  }

  update(dt, now) {
    const { tracker } = this.app;
    updateParticles(this.particles, dt, this.stage.h * 0.8);
    if (this.done) {
      if (now - this.done > 1300) this.app.setScene(this.next, { skipSetup: true });
      return;
    }
    // Who is standing in each box? (Anyone the camera sees, not just current players.)
    const taken = new Set();
    for (const box of this.boxes) {
      let best = null, bestD = Infinity;
      for (const c of tracker.candidates) {
        if (taken.has(c)) continue;
        const cx = (c.points[LM.LEFT_SHOULDER].x + c.points[LM.RIGHT_SHOULDER].x) / 2;
        if (cx < box.x0 - 0.05 || cx > box.x1 + 0.05) continue;
        const d = Math.abs(cx - (box.x0 + box.x1) / 2);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (best) taken.add(best);
      box.cand = best;
      box.msg = best ? this.check(best.points, box) : 'Stand in the box!';
      // Holding still? Look at how far their shoulders wandered over the last
      // half second, in body sizes (single frames are too jittery to judge).
      let still = false;
      if (best) {
        const { cx, cy, size } = best.det;
        box.hist = (box.hist || []).filter((h) => now - h.t < 500);
        box.hist.push({ t: now, cx, cy });
        const spread = Math.max(...box.hist.map((h) => Math.hypot(h.cx - cx, h.cy - cy)));
        still = spread / size < STILL;
      } else box.hist = [];
      if (!box.msg && !still) box.msg = 'Hold still…';
      if (!box.msg) box.progress = Math.min(1, box.progress + dt / HOLD_SECONDS);
      else if (box.msg !== 'Hold still…') box.progress = Math.max(0, box.progress - dt * 1.5);
    }
    const first = this.boxes.find((b) => b.msg && b.msg !== 'Hold still…');
    this.app.prompt.set(first ? first.msg : '', now);
    if (this.boxes.every((b) => b.progress >= 1)) this.finish(now);
  }

  finish(now) {
    const { tracker, hands } = this.app;
    this.boxes.forEach((box, i) => {
      const p = box.cand.points;
      const avg = (a, b, k = 'y') => (p[a][k] + p[b][k]) / 2;
      const calib = {
        cx: avg(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, 'x'),
        shoulderY: avg(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER),
        hipY: avg(LM.LEFT_HIP, LM.RIGHT_HIP),
        shoulderWidth: Math.abs(p[LM.LEFT_SHOULDER].x - p[LM.RIGHT_SHOULDER].x),
        height: Math.max(p[LM.LEFT_ANKLE].y, p[LM.RIGHT_ANKLE].y) - p[LM.NOSE].y,
        handSize: hands.bodySize({ points: p }),   // screen pixels, for the reach zone
        at: Date.now(),
      };
      tracker.lockOn(i, box.cand, calib);
    });
    hands.bodies.clear();   // the reach zone starts again from the new sizes
    this.app.setupSkipped = false;
    this.done = now;
    this.app.prompt.hide();
    sfx.cheer();
    confetti(this.particles, this.stage, 80);
    say(this.boxes.length === 2 ? 'Got you both! Let’s play!' : 'Got you! Let’s play!');
  }

  draw(ctx, now) {
    const { stage } = this.app;
    const u = stage.unit;
    // Darken everything outside the boxes a little so they stand out.
    ctx.save();
    ctx.fillStyle = 'rgba(20, 10, 60, 0.45)';
    ctx.beginPath(); ctx.rect(0, 0, stage.w, stage.h);
    const rects = this.boxes.map((b) => {
      const a = stage.toScreen({ x: b.x0, y: BOX_TOP }), c = stage.toScreen({ x: b.x1, y: BOX_BOTTOM });
      return { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y };
    });
    for (const r of rects) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x, r.y + r.h); ctx.lineTo(r.x + r.w, r.y + r.h); ctx.lineTo(r.x + r.w, r.y); ctx.closePath(); }
    ctx.fill('evenodd');
    ctx.restore();

    this.boxes.forEach((box, i) => {
      const r = rects[i];
      const ok = !box.msg || box.msg === 'Hold still…';
      const color = this.done ? '#8ac926' : ok ? '#ffd23f' : '#ffffff';
      ctx.save();
      ctx.lineWidth = u * 1.2;
      ctx.strokeStyle = color;
      ctx.setLineDash(this.done ? [] : [u * 4, u * 2.5]);
      ctx.lineDashOffset = -now / 40;
      roundRect(ctx, r.x, r.y, r.w, r.h, u * 3); ctx.stroke();
      // Progress: a bar filling up along the bottom of the box.
      if (box.progress > 0) {
        ctx.setLineDash([]);
        ctx.fillStyle = '#8ac926';
        roundRect(ctx, r.x + u, r.y + r.h - u * 3, (r.w - u * 2) * box.progress, u * 2, u);
        ctx.fill();
      }
      ctx.restore();
      if (!box.cand && !this.done) {
        drawEmoji(ctx, '👣', r.x + r.w / 2, r.y + r.h * 0.85 + Math.sin(now / 300) * u, u * 5);
      }
      if (this.boxes.length > 1) label(ctx, stage, `${i + 1}`, r.x + u * 5, r.y + u * 6, 6, PLAYER_COLORS[i].left);
      // Skeleton outline of whoever is in the box, in their player colour.
      if (box.cand) this.drawBody(ctx, box.cand.points, this.done ? '#8ac926' : PLAYER_COLORS[i].right);
    });

    const title = this.done ? (this.boxes.length > 1 ? 'Got you both!' : 'Got you!')
      : this.boxes.length > 1 ? 'Stand in a box each!' : 'Stand in the box!';
    label(ctx, stage, title, stage.w / 2, stage.h * 0.08, this.done ? 11 : 8, this.done ? '#8ac926' : '#ffd23f');
    label(ctx, stage, 'Grown-ups: N skips this', stage.w - u * 2, stage.h - u * 3, 2.6, 'rgba(255,255,255,0.7)', 'right');
    drawParticles(ctx, this.particles);
  }

  drawBody(ctx, pts, color) {
    const { stage } = this.app;
    const u = stage.unit;
    const lines = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineWidth = u * 1.6; ctx.strokeStyle = color; ctx.globalAlpha = 0.85;
    for (const [a, b] of lines) {
      if (pts[a].visibility < 0.4 || pts[b].visibility < 0.4) continue;
      const p = stage.toScreen(pts[a]), q = stage.toScreen(pts[b]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    ctx.restore();
  }
}
