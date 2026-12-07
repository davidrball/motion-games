// Full-screen canvas that shows the mirrored camera like a mirror and maps
// normalised pose coordinates onto the screen. Every game draws on top of it.

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    addEventListener('resize', () => this.resize());
    this.videoAlpha = 1;   // games can dim the camera feed behind their art
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth; this.h = innerHeight;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Compute the "cover" crop so the video fills the screen without stretching. */
  _fit(video) {
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
    const scale = Math.max(this.w / vw, this.h / vh);
    const dw = vw * scale, dh = vh * scale;
    this.fit = { dw, dh, ox: (this.w - dw) / 2, oy: (this.h - dh) / 2 };
    return this.fit;
  }

  /** Draw the camera frame mirrored, filling the screen. */
  drawVideo(video) {
    const { ctx } = this;
    const { dw, dh, ox, oy } = this._fit(video);
    ctx.save();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.w, this.h);
    if (video.readyState >= 2) {
      ctx.globalAlpha = this.videoAlpha;
      ctx.translate(this.w, 0); ctx.scale(-1, 1);
      ctx.drawImage(video, this.w - ox - dw, oy, dw, dh);
    }
    ctx.restore();
  }

  /** Normalised (already-mirrored) pose point -> screen pixels. */
  toScreen(p) {
    const f = this.fit || { dw: this.w, dh: this.h, ox: 0, oy: 0 };
    return { x: f.ox + p.x * f.dw, y: f.oy + p.y * f.dh };
  }

  /** Scale relative to screen size, so art looks the same on a laptop or a TV. */
  get unit() { return Math.min(this.w, this.h) / 100; }
}
