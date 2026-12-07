// Turns each player's hand points into on-screen "blades": a short trail per
// hand plus the movement since last frame, which games use for hit tests.
// Player 1's hands are pink and yellow; player 2's are blue and green.

export const PLAYER_COLORS = [
  { left: '#ff5fa2', right: '#ffd23f' },
  { left: '#4cc9f0', right: '#8ac926' },
];
export const HAND_COLORS = PLAYER_COLORS[0];
const TRAIL_MS = 180;
const STALE_MS = 120;   // segments older than this aren't treated as a swipe
const HOLD_MS = 250;    // how long a briefly-lost hand stays on screen

export class Hands {
  constructor(stage) {
    this.stage = stage;
    this.hands = new Map();   // "player:side" -> hand state
    this.lastTime = null;
  }

  _hand(player, side) {
    const key = `${player}:${side}`;
    if (!this.hands.has(key)) this.hands.set(key, { player, side, trail: [], prev: null, pos: null, lastSeen: null, speed: 0 });
    return this.hands.get(key);
  }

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
        this._step(s, pose.hands[side], now);
      }
    }
    for (const s of this.hands.values()) if (!seen.has(s)) this._step(s, null, now);
  }

  _step(s, h, now) {
    s.prev = s.pos;
    const ok = h && h.visibility > 0.4;
    if (ok) {
      s.pos = { ...this.stage.toScreen(h), t: now };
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

  /** Line segments each hand covered since the last frame (a dot if it didn't move). */
  segments() {
    const out = [];
    for (const s of this.hands.values()) {
      if (!s.pos) continue;
      const a = s.prev && s.pos.t - s.prev.t < STALE_MS ? s.prev : s.pos;
      out.push({ player: s.player, side: s.side, a, b: s.pos, speed: s.speed });
    }
    return out;
  }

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
