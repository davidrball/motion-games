// What the 3D games (Fox Flight, Golf, Hockey and Scuba) share: the three.js renderer, small
// helpers for building things, and copying the picture onto the 2D stage.
// three.js itself is loaded by each game, only when it is first opened.

export class World3D {
  constructor(THREE) {
    this.T = THREE;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.quality = 1;    // games lower this if the computer is struggling
    this.scene = new THREE.Scene();
    this.root = null;    // new things go in here instead of the scene, if it's set
    this.spin = [];      // things that animate: (time) => void
    this.cameras = [];
    this.beforeView = null;   // (i) => void, called just before each player's view is drawn
  }

  // ---- helpers ----------------------------------------------------------------
  mat(color, more = {}) { return new this.T.MeshLambertMaterial({ color, flatShading: true, ...more }); }
  mesh(geo, material, x = 0, y = 0, z = 0) { const m = new this.T.Mesh(geo, material); m.position.set(x, y, z); return m; }
  paint(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'));
    const t = new this.T.CanvasTexture(c); t.colorSpace = this.T.SRGBColorSpace;
    return t;
  }
  billboard(map, w, h) {
    const s = new this.T.Sprite(new this.T.SpriteMaterial({ map, transparent: true, alphaTest: 0.05 }));
    s.scale.set(w, h, 1);
    return s;
  }
  /** One draw call for many copies. `place(i, dummy)` sets position, scale and turn; returns an optional color. */
  many(geo, material, n, place) {
    const { T } = this, m = new T.InstancedMesh(geo, material, n), d = new T.Object3D(), c = new T.Color();
    for (let i = 0; i < n; i++) {
      d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1);
      const color = place(i, d);
      d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      if (color) m.setColorAt(i, c.set(color));
    }
    m.computeBoundingSphere();
    (this.root || this.scene).add(m);
    return m;
  }

  /** Render `n` views side by side and copy them onto the 2D stage. */
  draw(ctx, stage, n, now) {
    const { renderer: r } = this, t = now / 1000;
    const scale = Math.min(1600 / stage.w, stage.canvas.width / stage.w) * this.quality;   // sharp enough for a TV, light enough for a laptop
    const w = Math.round(stage.w * scale), h = Math.round(stage.h * scale);
    if (this.w !== w || this.h !== h) { this.w = w; this.h = h; r.setSize(w, h, false); }
    for (const f of this.spin) f(t);
    r.setScissorTest(n > 1);
    for (let i = 0; i < n; i++) {
      const vw = w / n, cam = this.cameras[i];
      if (cam.aspect !== vw / h) { cam.aspect = vw / h; cam.updateProjectionMatrix(); }
      r.setViewport(i * vw, 0, vw, h); r.setScissor(i * vw, 0, vw, h);
      this.beforeView?.(i);
      r.render(this.scene, cam);
    }
    ctx.drawImage(r.domElement, 0, 0, stage.w, stage.h);
  }

  /** Where a point in the world is on the stage, in view `i` of `n`; `ahead` is false if it's behind the camera. */
  toStage(stage, i, n, x, y, z) {
    const v = new this.T.Vector3(x, y, z).applyMatrix4(this.cameras[i].matrixWorldInverse), ahead = v.z < 0;
    v.applyMatrix4(this.cameras[i].projectionMatrix);
    return { x: ((v.x + 1) / 2 + i) * (stage.w / n), y: ((1 - v.y) / 2) * stage.h, ahead };
  }
}
