// Turns the pose's hand points into on-screen "blades": a short trail per
// hand plus the movement since last frame, which games use for hit tests.

export const HAND_COLORS = { left: '#ff5fa2', right: '#ffd23f' };
const TRAIL_MS = 180;
const STALE_MS = 120;   // segments older than this aren't treated as a swipe
const HOLD_MS = 250;    // how long a briefly-lost hand stays on screen

export class Hands {
  constructor(stage) {
    this.stage = stage;
    this.sides = {
      left: { trail: [], prev: null, pos: null, lastSeen: null, speed: 0 },
      right: { trail: [], prev: null, pos: null, lastSeen: null, speed: 0 },
    };
  }

  update(pose, now) {
    // The camera runs slower than the screen; only advance when there's a new pose.
    if (pose && pose.time === this.lastPoseTime) {
      // No new camera frame: just let held hands expire.
      for (const s of Object.values(this.sides)) if (s.pos && now - s.pos.t > HOLD_MS) { s.pos = s.prev = null; }
      return;
    }
    this.lastPoseTime = pose?.time;
    for (const side of ['left', 'right']) {
      const s = this.sides[side];
      const h = pose?.hands[side];
      s.prev = s.pos;
      if (h && h.visibility > 0.4) {
        const p = this.stage.toScreen(h);
        s.pos = { ...p, t: now };
        s.trail.push(s.pos);
      } else if (s.lastSeen && now - s.lastSeen.t < HOLD_MS) {
        s.pos = s.lastSeen;   // brief dropout: keep the hand where it was for a moment
      } else {
        s.pos = null;
      }
      if (h && h.visibility > 0.4) s.lastSeen = s.pos;
      while (s.trail.length && now - s.trail[0].t > TRAIL_MS) s.trail.shift();
      if (s.prev && s.pos) {
        const dt = Math.max(1, s.pos.t - s.prev.t) / 1000;
        s.speed = Math.hypot(s.pos.x - s.prev.x, s.pos.y - s.prev.y) / dt / this.stage.unit;   // units per second
      } else s.speed = 0;
    }
  }

  /** Line segments each hand covered since the last frame (a dot if it didn't move). */
  segments() {
    const out = [];
    for (const side of ['left', 'right']) {
      const s = this.sides[side];
      if (!s.pos) continue;
      const a = s.prev && s.pos.t - s.prev.t < STALE_MS ? s.prev : s.pos;
      out.push({ side, a, b: s.pos, speed: s.speed });
    }
    return out;
  }

  draw(ctx, now, { radius = 4 } = {}) {
    const u = this.stage.unit;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const side of ['left', 'right']) {
      const { trail, pos } = this.sides[side];
      ctx.strokeStyle = HAND_COLORS[side];
      for (let i = 1; i < trail.length; i++) {
        const k = i / trail.length;
        ctx.globalAlpha = k * 0.8;
        ctx.lineWidth = u * radius * k;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (pos && now - pos.t < HOLD_MS) {
        ctx.shadowColor = HAND_COLORS[side]; ctx.shadowBlur = u * 4;
        ctx.fillStyle = HAND_COLORS[side];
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
