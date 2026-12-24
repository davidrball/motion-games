// Turns each player's hand points into on-screen "blades": a short trail per
// hand plus the movement since last frame, which games use for hit tests.
// Player 1's hands are pink and yellow; player 2's are blue and green.

import { SwingMeter, swingForce } from './swing.js';

export const PLAYER_COLORS = [
  { left: '#ff5fa2', right: '#ffd23f' },
  { left: '#4cc9f0', right: '#8ac926' },
];
export const HAND_COLORS = PLAYER_COLORS[0];
const TRAIL_MS = 180;
const STALE_MS = 120;   // segments older than this aren't treated as a swipe
const HOLD_MS = 250;    // how long a briefly-lost hand stays on screen

// Reach zone: how far a comfortable reach is, in "body sizes" from the shoulders.
// A reach this far maps to the edge of the screen, so nobody has to lunge.
const REACH_SIDE = 2.2;
const REACH_UP = 2.2;
const REACH_DOWN = 2.0;
const EDGE_MARGIN = 0.04;   // fraction of the screen kept free at the edges
const MAX_GAIN = 1.6;       // a gentle boost: for the far edges you still step that way

export class Hands {
  constructor(stage) {
    this.stage = stage;
    this.hands = new Map();   // "player:side" -> hand state
    this.bodies = new Map();  // player -> smoothed body size, for the reach zone
    this.lastTime = null;
    this.reach = true;        // body-relative reach zone on/off (B key)
    this.mouse = null;        // set by the app: a pressed mouse counts as one more hand
    this.calibFor = () => null;   // set by the app: a player's measurements from the setup box
  }

  /**
   * Body size in screen pixels: shoulder width, or 0.8x torso length if that's
   * bigger (it stays steadier when someone turns sideways).
   */
  bodySize(pose) {
    const stage = this.stage, P = pose.points;
    const ls = stage.toScreen(P[11]), rs = stage.toScreen(P[12]);
    let size = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (P[23].visibility > 0.5 && P[24].visibility > 0.5) {
      const hy = (stage.toScreen(P[23]).y + stage.toScreen(P[24]).y) / 2;
      size = Math.max(size, (hy - (ls.y + rs.y) / 2) * 0.8);
    }
    return size;
  }

  /**
   * Map a hand to the screen. Without the reach zone this is just where the hand
   * is in the (mirrored) camera picture. With it, hand movement away from the
   * shoulders is stretched so a comfortable reach lands at the screen edge.
   * (The "physical interaction zone" idea from Kinect-era games.) The stretch is
   * worked out separately for each direction, so a player standing off to one
   * side can still reach both edges.
   */
  _toScreen(pose, h, learn = true) {
    const stage = this.stage;
    const raw = stage.toScreen(h);
    if (!this.reach) return raw;
    const P = pose.points;
    const ls = stage.toScreen(P[11]), rs = stage.toScreen(P[12]);
    const sx = (ls.x + rs.x) / 2, sy = (ls.y + rs.y) / 2;
    // Body size, smoothed so the stretch doesn't wobble. If the player stood in
    // the setup box we already know their size standing still, so start from
    // that and only follow it slowly (reaching, ducking and turning make the
    // live measurement jump about); it still adjusts if they step closer.
    let size = this.bodySize(pose);
    const calib = this.calibFor(pose);
    let prev = this.bodies.get(pose.id);
    if (!prev && calib?.handSize) prev = calib.handSize;
    size = prev ? (learn ? prev + (size - prev) * (calib ? 0.03 : 0.1) : prev) : size;
    if (learn) this.bodies.set(pose.id, size);
    if (size < 5) return raw;

    // Near the body the cursor stays right on the hand; only the part of the
    // reach beyond `inner` is stretched, so that `reach` lands on `edge`.
    const stretch = (d, edge, reach) => {
      const inner = 0.9 * size, sign = Math.sign(d), a = Math.abs(d);
      if (a <= inner || edge <= reach) return d;
      const g = Math.min(MAX_GAIN, (edge - inner) / Math.max(1, reach - inner));
      return sign * (inner + (a - inner) * g);
    };
    const mx = stage.w * EDGE_MARGIN, my = stage.h * EDGE_MARGIN;
    const dx = raw.x - sx, dy = raw.y - sy;
    const edgeX = dx >= 0 ? stage.w - mx - sx : sx - mx;
    const edgeY = dy < 0 ? sy - my : stage.h - my - sy;
    // Reaching further than "comfortable" just pins the hand to the edge.
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    return {
      x: clamp(sx + stretch(dx, edgeX, REACH_SIDE * size), mx, stage.w - mx),
      y: clamp(sy + stretch(dy, edgeY, (dy < 0 ? REACH_UP : REACH_DOWN) * size), my, stage.h - my),
    };
  }

  _hand(player, side) {
    const key = `${player}:${side}`;
    if (!this.hands.has(key)) this.hands.set(key, { player, side, trail: [], prev: null, pos: null, lastSeen: null, speed: 0, swing: new SwingMeter() });
    return this.hands.get(key);
  }

  /**
   * Where a point (in normalised camera coordinates, e.g. a spot near the player's
   * body) shows up in "reach zone" screen space, i.e. where that player's hand
   * cursor would be if their hand were there. Games use this to place targets.
   */
  mapPoint(pose, p) { return this._toScreen(pose, p, false); }

  /** `poses` is the list of tracked players (each with .id and .hands). */
  update(poses, now) {
    // The camera runs slower than the screen; only advance when there's a new frame.
    const time = poses.reduce((m, p) => Math.max(m, p.time), 0) || null;
    if (time && time === this.lastTime) {
      for (const s of this.hands.values()) if (s.pos && now - s.pos.t > HOLD_MS) { s.pos = s.prev = null; }
      return;
    }
    this.lastTime = time;
    const seen = new Set();
    for (const pose of poses) {
      for (const side of ['left', 'right']) {
        const s = this._hand(pose.id, side);
        seen.add(s);
        this._step(s, pose, pose.hands[side], now);
      }
    }
    for (const s of this.hands.values()) if (!seen.has(s)) this._step(s, null, null, now);
  }

  _step(s, pose, h, now) {
    s.prev = s.pos;
    const ok = h && h.visibility > 0.4;
    if (ok) {
      s.pos = { ...this._toScreen(pose, h), t: now };
      s.raw = this.stage.toScreen(h);   // where the hand really is in the camera picture
      s.swing.add(s.raw.x, s.raw.y, (this.reach && this.bodies.get(pose.id)) || this.bodySize(pose), now, !!h.estimated);
      s.trail.push(s.pos);
      s.lastSeen = s.pos;
    } else if (s.lastSeen && now - s.lastSeen.t < HOLD_MS) {
      s.pos = s.lastSeen;   // brief dropout: keep the hand where it was for a moment
    } else {
      s.pos = null;
    }
    while (s.trail.length && now - s.trail[0].t > TRAIL_MS) s.trail.shift();
    if (s.prev && s.pos) {
      const dt = Math.max(1, s.pos.t - s.prev.t) / 1000;
      s.speed = Math.hypot(s.pos.x - s.prev.x, s.pos.y - s.prev.y) / dt / this.stage.unit;   // units per second
    } else s.speed = 0;
  }

  /** Line segments each hand covered since the last frame (a dot if it didn't move), plus the mouse while it's pressed. */
  segments() {
    const out = this.handSegments();
    if (this.mouse?.segment) out.push(this.mouse.segment);
    return out;
  }

  /** Real hands only. */
  handSegments() {
    const out = [];
    for (const s of this.hands.values()) {
      if (!s.pos) continue;
      const a = s.prev && s.pos.t - s.prev.t < STALE_MS ? s.prev : s.pos;
      out.push({ player: s.player, side: s.side, a, b: s.pos, raw: s.raw, speed: s.speed, force: swingForce(s.swing.peak(performance.now())) });
    }
    return out;
  }

  /** How hard a hand is swinging right now, 0..1 (see swing.js). Pass a segment to ask about the hand that made it. */
  force({ player, side }) {
    if (side === 'mouse') return this.mouse?.segment?.force || 0;
    const s = this.hands.get(`${player}:${side}`);
    return s ? swingForce(s.swing.peak(performance.now())) : 0;
  }

  /** The fastest swing in the last two seconds, for the info panel. */
  topSwing(now) { return Math.max(0, ...[...this.hands.values()].map((s) => s.swing.peak(now, 2000))); }

  draw(ctx, now, { radius = 4 } = {}) {
    const u = this.stage.unit;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const { player, side, trail, pos } of this.hands.values()) {
      const color = (PLAYER_COLORS[player] || PLAYER_COLORS[0])[side];
      ctx.strokeStyle = color;
      for (let i = 1; i < trail.length; i++) {
        const k = i / trail.length;
        ctx.globalAlpha = k * 0.8;
        ctx.lineWidth = u * radius * k;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (pos && now - pos.t < HOLD_MS) {
        ctx.shadowColor = color; ctx.shadowBlur = u * 4;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(pos.x, pos.y, u * radius, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }
}

/** Shortest distance from point (px,py) to segment a-b. */
export function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - a.x) * dx + (py - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}
