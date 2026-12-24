// "Body check": camera + skeleton + glowing hands. Good for setting up the room.
import { BONES } from '../pose.js';
import { coach } from '../coach.js';

export class BodyCheck {
  constructor(app) { this.app = app; }
  enter() { this.app.stage.videoAlpha = 1; }
  update(dt, now, pose) { this.app.prompt.set(coach(pose, { needFullBody: true }), now); }
  draw(ctx, now, pose) {
    if (this.app.settings.skeleton) for (const p of this.app.poses) drawSkeleton(ctx, this.app.stage, p);
    this.app.hands.draw(ctx, now);
  }
}

export function drawSkeleton(ctx, stage, pose, { color = 'rgba(120, 220, 255, 0.85)', width = 1.4 } = {}) {
  const p = pose.points.map((pt) => ({ ...stage.toScreen(pt), v: pt.visibility }));
  const u = stage.unit;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = u * width;
  ctx.strokeStyle = color;
  for (const [a, b] of BONES) {
    if (p[a].v < 0.4 || p[b].v < 0.4) continue;
    ctx.beginPath(); ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (let i = 11; i < 33; i++) {
    if (p[i].v < 0.4) continue;
    ctx.beginPath(); ctx.arc(p[i].x, p[i].y, u * width * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  if (p[0].v > 0.4) {
    const r = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y) * 0.38;
    ctx.beginPath(); ctx.arc(p[0].x, p[0].y, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** Small mirror picture of the camera in the top-right corner, with skeletons, for games that draw their own world. */
export function drawMiniCamera(ctx, app) {
  const v = app.tracker?.video;
  if (!v || v.readyState < 2) return;
  const { w, unit } = app.stage;
  const pw = w * 0.2, ph = (pw * v.videoHeight) / v.videoWidth;
  const x = w - pw - unit * 2, y = unit * 2;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 4, y - 4, pw + 8, ph + 8);
  ctx.translate(x + pw, y); ctx.scale(-1, 1);
  ctx.drawImage(v, 0, 0, pw, ph);
  ctx.restore();
  // Skeletons, mapped into the little picture.
  const mini = { unit: unit * 0.3, toScreen: (p) => ({ x: x + p.x * pw, y: y + p.y * ph }) };
  for (const p of app.poses) drawSkeleton(ctx, mini, p, { width: 2 });
}
