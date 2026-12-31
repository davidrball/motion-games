// The fox seen from behind in a 3D world, and the camera that chases him: shared by the
// games where you run into the screen. The fox is drawn flat by cast.js and stood up in
// the world, so he goes behind things, and under water, by himself.

import { drawFoxBack, FOX_COLORS } from './cast.js';

const lerp = (a, b, k) => a + (b - a) * k;
const CANVAS = 512, ART = 460, FULL = 345;   // his picture in pixels, how much of cast.js's units it covers, and how tall he is in those

export class BackFox {
  /** `world` is a World3D, `tall` how tall he is in it. */
  constructor(world, i = 0, tall = 3.25) {
    const { T } = world, c = document.createElement('canvas'), size = (ART / FULL) * tall;
    c.width = c.height = CANVAS; this.g = c.getContext('2d'); this.tall = tall; this.colors = FOX_COLORS[i];
    this.map = new T.CanvasTexture(c); Object.assign(this.map, { colorSpace: T.SRGBColorSpace, generateMipmaps: false, minFilter: T.LinearFilter });
    this.sprite = world.billboard(this.map, size, size);
    this.shadow = world.mesh(new T.CircleGeometry(tall * 0.34, 20).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#1f3b2a', transparent: true, opacity: 0.3, depthWrite: false }));
    world.scene.add(this.sprite, this.shadow); this.hide();
  }
  hide() { this.sprite.visible = this.shadow.visible = false; }

  /**
   * `at`: { x, y, z, ground }, with y at his feet; his shadow is drawn at height `ground`, or not if that's null.
   * `look`, all optional: `paws` [[x, y], [x, y]], left then right, from between his feet with y going up as
   * negative numbers and him 345 tall (his shoulders are at about [-40, -102] and [40, -102]);
   * `run` -1..1 which foot is lifted (a sine wave makes him run); `squash` under 1 for ducking;
   * `lean` and `turn` in radians, `turn` spinning him round his middle.
   */
  set({ x, y, z, ground = null }, { paws = null, run = 0, squash = 1, lean = 0, turn = 0 } = {}, now = 0) {
    const { g, sprite: s, shadow, tall } = this, k = CANVAS / ART;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CANVAS, CANVAS); g.setTransform(k, 0, 0, k, CANVAS / 2, CANVAS / 2);
    drawFoxBack(g, 0, FULL / 2, FULL, { now, colors: this.colors, run, paws, squash, lean });
    this.map.needsUpdate = true;
    s.visible = true; s.position.set(x, y + tall / 2, z); s.material.rotation = -turn;
    shadow.visible = ground !== null;
    if (shadow.visible) { shadow.position.set(x, ground + 0.09, z); shadow.scale.setScalar(Math.max(0.4, 1 - ((y - ground) / tall) * 0.4)); }
  }
}

/** Glides along a course behind somebody. `place(s, x)` says where on the course is in the world: { x, z }. */
export class ChaseCamera {
  constructor(camera, place) { this.camera = camera; this.place = place; this.at = null; }

  /**
   * Head for `s`, `x` and height `y`, looking at `ls`, `lx` and height `ly`; `quick` is how closely it follows.
   * `floor(s)` is the lowest it may be there. Jumps straight there the first time, or if it's a long way.
   */
  follow({ s, x, y, ls, lx = 0, ly, quick = 7 }, dt, floor = null) {
    const to = { s, x, y, ls, lx, ly };
    if (!this.at || Math.abs(this.at.s - s) > 60) this.at = { ...to };
    const e = this.at, k = (q) => 1 - Math.exp(-dt * q), along = k(quick), up = k(5), side = k(4);
    e.s = lerp(e.s, s, along); e.ls = lerp(e.ls, ls, along); e.y = lerp(e.y, y, up); e.ly = lerp(e.ly, ly, up); e.x = lerp(e.x, x, side); e.lx = lerp(e.lx, lx, side);
    if (floor) e.y = Math.max(e.y, floor(e.s));
    const a = this.place(e.s, e.x), b = this.place(e.ls, e.lx);
    this.camera.position.set(a.x, e.y, a.z); this.camera.lookAt(b.x, e.ly, b.z); this.camera.updateMatrixWorld();
  }
  reset() { this.at = null; }
}
