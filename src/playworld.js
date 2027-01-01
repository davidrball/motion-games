// The playground in 3D, drawn with three.js. No game rules in here; where everything is
// comes from playcourse.js, and the game itself is scenes/playground.js.
//
// The course is built twice, one after the other, so the next lap is always there in the
// distance. When the fox finishes a lap he and his camera are moved back a whole one.

import { INK } from './theme.js';
import { drawRaccoon } from './cast.js';
import { sprite, PARTY_COLORS } from './ui.js';
import { World3D } from './world3d.js';
import { BackFox } from './backfox.js';
import { SEGS, LAP, LAP_Z, STARS, RUNG, BAR, TOWER, HANG, BEAM, PAD, PAD_GAP, PIPE, segOf, segAt, wrap, pathAt, headingAt, placeAt, foxAt } from './playcourse.js';

const SKY = '#8fdcff', FAR = 190;
const BITS = 150, STARS_SHOWN = 26, BALLS = 330;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Where the camera goes for each part of the course: how far behind and above him, how
// far ahead it looks, and how high.
const SHOTS = {
  run: { back: 9.5, up: 4, ahead: 9, look: 2 },
  tunnel: { back: 6, up: 1.5, ahead: 8, look: 1.2 },
  ladder: { back: 10, up: 1.2, ahead: 0, look: 3.4 },
  deck: { back: 9, up: 4.2, ahead: 9, look: 0.6 },
  slide: { back: 7.5, up: 4.6, ahead: 11, look: 1 },
  pit: { back: 10, up: 5, ahead: 6, look: 1.6 },
  bars: { back: 9.5, up: 0.4, ahead: 5, look: 2.2 },
  tramps: { back: 12, up: 4, ahead: 5, look: 2.6 },
  beam: { back: 8.5, up: 3.4, ahead: 8, look: 1.4 },
};

/** Load three.js. Rejects if the browser can't do 3D. */
export async function createPlayWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new PlayWorld(THREE);
}

class PlayWorld extends World3D {
  constructor(THREE) {
    super(THREE);
    const { scene } = this;
    scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 70, FAR);
    scene.add(new THREE.HemisphereLight('#ffffff', '#9fd08a', 2.4));
    const sun = new THREE.DirectionalLight('#fff3cf', 1.7); sun.position.set(-30, 60, 40); scene.add(sun);
    this.cameras = [0, 1].map(() => new THREE.PerspectiveCamera(60, 1, 0.3, 260));
    this.d = new THREE.Object3D(); this.c = new THREE.Color(); this.paints = new Map();
    this.foxes = [0, 1].map((i) => new BackFox(this, i, 3.25));
    this.views = [null, null];
    this.tiles = this.tileMap();
    this.ground();
    for (const lap of [0, 1]) {
      const g = this.root = new THREE.Group(); g.position.z = -lap * LAP_Z; scene.add(g);
      this.paths(); this.hurdles(); this.tunnel(); this.tower(); this.slide(); this.pit(lap); this.bars(); this.trampolines(); this.beam(); this.arch(); this.park(lap);
    }
    this.root = null;
    this.starsAndBits(); this.sledge();
    this.beforeView = (i) => this.dress(i);
  }

  /** A paint pot: the same color is only mixed once. */
  p(color, more = '') {
    const key = color + more;
    if (!this.paints.has(key)) this.paints.set(key, this.mat(color, { flatShading: false, ...(more === 'both' ? { side: this.T.DoubleSide } : {}), ...(more === 'glow' ? { emissive: color, emissiveIntensity: 0.35 } : {}) }));
    return this.paints.get(key);
  }
  put(geo, color, x, y, z, more) { const m = this.mesh(geo, typeof color === 'string' ? this.p(color, more) : color, x, y, z); this.root.add(m); return m; }
  box(w, h, d, color, x, y, z) { return this.put(new this.T.BoxGeometry(w, h, d), color, x, y, z); }
  /** A round bar between two points. */
  rod(a, b, r, color) {
    const { T } = this, from = new T.Vector3(...a), to = new T.Vector3(...b), m = this.put(new T.CylinderGeometry(r, r, from.distanceTo(to), 9), color, 0, 0, 0);
    m.position.copy(from).add(to).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.sub(from).normalize());
    return m;
  }
  /** An emoji (or one of our own icons) standing in the world, with y at its feet. */
  sign(emoji, size, x, y, z) {
    this.pictures ||= new Map();
    if (!this.pictures.has(emoji)) this.pictures.set(emoji, this.paint(128, 128, (g) => g.drawImage(sprite(emoji, 53), 0, 0, 128, 128)));
    const s = this.billboard(this.pictures.get(emoji), size, size); s.center.set(0.5, 0.08); s.position.set(x, y, z); this.root.add(s); return s;
  }

  // ---- underfoot --------------------------------------------------------------------------
  ground() {
    const { T } = this, long = LAP_Z * 2 + 120;
    const grass = this.paint(256, 256, (g) => {
      g.fillStyle = '#7fd35f'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#8bdc69'; g.fillRect(0, 0, 256, 128);
      g.fillStyle = 'rgba(70, 160, 60, 0.35)'; for (let i = 0; i < 70; i++) g.fillRect((i * 97) % 256, (i * 53) % 256, 3, 8);
    });
    grass.wrapS = grass.wrapT = T.RepeatWrapping; grass.repeat.set(18, long / 24); grass.anisotropy = 8;
    this.scene.add(this.mesh(new T.PlaneGeometry(420, long).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ map: grass }), 0, -0.05, 40 - long / 2));
    // Puffy clouds, and hills far away. They come along with the camera, so they never get any nearer.
    const far = this.far = new T.Group(); this.scene.add(far);
    const white = new T.MeshBasicMaterial({ color: '#ffffff', fog: false }), hill = new T.MeshBasicMaterial({ color: '#a9e3a0', fog: false });
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const m = this.mesh(new T.IcosahedronGeometry(1, 2), white, (i - 4) * 48 + j * 8 + rand(-3, 3), 58 + (i * 37) % 40 + (j % 2) * 3, -200); m.scale.set(8 + (j % 3) * 2, 5, 3); far.add(m); }
    for (let i = 0; i < 9; i++) { const m = this.mesh(new T.SphereGeometry(1, 24, 12), hill, (i - 4) * 46, -8, -225); m.scale.set(40, 26 + (i * 7) % 12, 10); far.add(m); }
  }

  /** Squashy foam tiles in bright colors. */
  tileMap() {
    const { T } = this, colors = ['#ff8fb8', '#ffd766', '#7fd8f5', '#b6e36a', '#c79bf2', '#ffb265'], S = 64;
    const map = this.paint(S * 4, S * 16, (g) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 4; x++) { g.fillStyle = colors[(x * 2 + y * 5 + (x * y) % 3) % 6]; g.fillRect(x * S, y * S, S, S); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 4; g.strokeRect(x * S, y * S, S, S); }
    });
    map.wrapT = T.RepeatWrapping; map.anisotropy = 8;
    return map;
  }
  carpet(z, len, y = 0) {
    const { T } = this, geo = new T.PlaneGeometry(8.4, len).rotateX(-Math.PI / 2), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / 33.6);
    this.tileMat ||= new T.MeshLambertMaterial({ map: this.tiles });
    this.put(geo, this.tileMat, 0, y + 0.02, z - len / 2);
  }
  paths() {
    for (const g of SEGS) if (['run', 'tunnel', 'tramps'].includes(g.kind)) this.carpet(g.z0, g.dz);
  }
  pool(g, color, edge) {
    const { T } = this;
    this.put(new T.PlaneGeometry(13, g.dz - 1.5).rotateX(-Math.PI / 2), edge, 0, 0.0, g.z0 - g.dz / 2);
    this.put(new T.PlaneGeometry(12, g.dz - 2.5).rotateX(-Math.PI / 2), color, 0, 0.04, g.z0 - g.dz / 2, 'glow');
  }

  hurdles() {
    const { T } = this;
    for (const g of SEGS) for (const h of g.hurdles) for (let i = 0; i < 7; i++)
      this.put(new T.CylinderGeometry(0.6, 0.6, 1.2, 16).rotateZ(Math.PI / 2), i % 2 ? '#fffdf6' : '#ff5fa2', (i - 3) * 1.2, 0.6, g.z0 - h);
  }

  // ---- a tunnel that's a caterpillar --------------------------------------------------------
  tunnel() {
    const { T } = this, g = segOf('tunnel'), r = 2.5, y = 0.6, n = 9, gap = g.dz / n;
    for (let i = 0; i < n; i++) {
      const color = ['#8ac926', '#ffd23f', '#4cc9f0'][i % 3], z = g.z0 - (i + 0.5) * gap;
      this.put(new T.CylinderGeometry(r, r, gap, 26, 1, true).rotateX(Math.PI / 2), color, 0, y, z, 'both');
      this.put(new T.TorusGeometry(r + 0.05, 0.5, 9, 26), color, 0, y, z);
      if (i) for (const k of [-1, 1]) this.put(new T.SphereGeometry(0.5, 10, 8), INK, k * (r + 0.7), 0.3, z);
    }
    // His face, round the way in.
    const z = g.z0 + 0.1;
    this.put(new T.TorusGeometry(r + 0.35, 0.75, 12, 30), '#ff5fa2', 0, y, z);
    for (const k of [-1, 1]) {
      this.put(new T.SphereGeometry(0.95, 18, 12), '#ffffff', k * 1.25, y + r + 1.35, z + 0.2); this.put(new T.SphereGeometry(0.5, 12, 10), INK, k * 1.12, y + r + 1.35, z + 0.85);
      this.put(new T.SphereGeometry(0.18, 8, 6), '#ffffff', k * 1.12 + 0.18, y + r + 1.6, z + 1.28);
      this.rod([k * 1.6, y + r + 1.9, z], [k * 2.4, y + r + 3.9, z], 0.13, INK); this.put(new T.SphereGeometry(0.42, 12, 10), '#ffd23f', k * 2.4, y + r + 4, z);
      this.put(new T.SphereGeometry(0.55, 12, 8), '#ff9fc8', k * 3, y + 1.6, z + 0.5);
    }
  }

  // ---- the tower, its ladder, and the slide ---------------------------------------------------
  tower() {
    const { T } = this, l = segOf('ladder'), deck = segOf('deck'), z = l.z0 - 0.75, back = z - deck.dz - 0.3, mid = (z + back) / 2, W = 5;
    for (const x of [-W, W]) for (const zz of [z, back]) this.put(new T.CylinderGeometry(0.42, 0.42, TOWER + 9, 12), '#ff9f1c', x, (TOWER + 9) / 2, zz);
    // Panels in different colors, with round windows and somebody looking out.
    const who = ['🐸', '🐷', '🐼', '🐵', '🐰', '🐨'];
    for (let i = 0; i < 3; i++) {
      const y = 2.4 + i * 4.5, h = 4.3;
      this.box(W * 2 - 0.8, h, 0.3, ['#4cc9f0', '#8ac926', '#b06cf0'][i], 0, y, z - 0.2);
      for (const k of [-1, 1]) {
        this.box(0.3, h, deck.dz - 0.4, ['#8ac926', '#ff5fa2', '#4cc9f0'][i], k * W, y, mid);
        this.put(new T.CircleGeometry(1.15, 24), '#2a2158', k * 3.3, y, z - 0.03); const ring = this.put(new T.TorusGeometry(1.15, 0.18, 8, 24), '#fffdf6', k * 3.3, y, z);
        ring.renderOrder = 1; this.sign(who[i * 2 + (k > 0)], 1.9, k * 3.3, y - 0.8, z + 0.12);
      }
    }
    this.box(W * 2, 0.5, deck.dz + 0.6, '#ffb347', 0, TOWER - 0.28, mid);
    for (const k of [-1, 1]) { this.rod([k * W, TOWER + 2.4, z], [k * W, TOWER + 2.4, back], 0.2, '#ff5fa2'); for (let i = 1; i < 6; i++) this.rod([k * W, TOWER, z - i], [k * W, TOWER + 2.4, z - i], 0.12, '#fffdf6'); this.rod([k * W, TOWER + 2.4, z], [k * 2.2, TOWER + 2.4, z], 0.2, '#ff5fa2'); this.rod([k * 2.2, TOWER, z], [k * 2.2, TOWER + 2.4, z], 0.2, '#ff5fa2'); }
    const roof = this.put(new T.ConeGeometry(8.6, 5.5, 4, 1).rotateY(Math.PI / 4), this.striped ||= this.mat('#ff5fa2'), 0, TOWER + 11.4, mid); roof.scale.z = 0.85;
    this.rod([0, TOWER + 13, mid], [0, TOWER + 18, mid], 0.14, '#fffdf6');
    const flag = this.put(new T.PlaneGeometry(3, 1.8), '#ffd23f', 1.6, TOWER + 17, mid, 'both'); this.spin.push((t) => { flag.rotation.y = Math.sin(t * 2) * 0.35; });
    // The ladder. Rungs every RUNG, so a reach is a rung.
    for (const x of [-1.7, 1.7]) this.rod([x, 0, z + 0.35], [x, TOWER + 2.6, z + 0.35], 0.22, '#ffd23f');
    for (let y = RUNG / 2; y < TOWER; y += RUNG) this.rod([-1.7, y, z + 0.35], [1.7, y, z + 0.35], 0.17, Math.round(y / RUNG) % 2 ? '#ff5fa2' : '#fffdf6');
    this.carpet(l.z0 + 0.1, 0.9);
  }

  slide() {
    const { T } = this, g = segOf('slide'), n = 150, m = 14, wide = 1.25, pos = [], col = [], idx = [], c = new T.Color(), rims = [[], []];
    for (let i = 0; i <= n; i++) {
      const s = g.s0 + Math.min(g.len - 0.01, (i / n) * g.len), p = pathAt(s), h = headingAt(clamp(s, g.s0 + 0.8, g.s0 + g.len - 0.8));
      c.set(Math.floor(i / 5) % 2 ? '#ffd23f' : '#ffa62b');
      for (let j = 0; j <= m; j++) {
        const a = (j / m * 2 - 1) * wide, side = Math.sin(a) * (PIPE + 0.12), y = p.y + PIPE - Math.cos(a) * (PIPE + 0.12), v = [p.x + Math.cos(h) * side, y, p.z + Math.sin(h) * side];
        pos.push(...v); col.push(c.r, c.g, c.b); if (!j || j === m) rims[j ? 1 : 0].push(new T.Vector3(...v));
        if (i < n && j < m) { const o = i * (m + 1) + j; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
      }
      if (i && i % 14 === 0 && i < n - 4) for (const k of [-1, 1]) this.rod([p.x + k * 1.6, 0, p.z], [p.x + k * 1.2, p.y - 0.15, p.z], 0.24, '#4cc9f0');
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    this.put(geo, this.slideMat ||= new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: '#ff9f1c', emissiveIntensity: 0.16 }), 0, 0, 0);
    for (const r of rims) {
      this.put(new T.TubeGeometry(new T.CatmullRomCurve3(r), 200, 0.3, 7), '#ff5fa2', 0, 0, 0);
      for (const e of [r[0], r.at(-1)]) this.put(new T.SphereGeometry(0.42, 12, 9), '#ff5fa2', e.x, e.y, e.z);
    }
  }

  // ---- the ball pit ----------------------------------------------------------------------------
  pit(lap) {
    const { T } = this, g = segOf('pit'), z1 = g.z0 - 0.8, z2 = g.z0 - g.dz + 1.6, W = 6.4, long = z1 - z2, mid = (z1 + z2) / 2;
    for (const k of [-1, 1]) this.box(1, 2, long + 1, k > 0 ? '#4cc9f0' : '#8ac926', k * (W + 0.5), 1, mid);
    for (const z of [z1 + 0.5, z2 - 0.5]) this.box(W * 2 + 2, z > mid ? 2 : 1.7, 1, '#ff5fa2', 0, z > mid ? 1 : 0.85, z);
    this.put(new T.PlaneGeometry(W * 2, long).rotateX(-Math.PI / 2), '#7a55c9', 0, 0.9, mid);
    const spots = Array.from({ length: BALLS }, (_, i) => { const across = 14, row = Math.floor(i / across), rows = Math.ceil(BALLS / across); return { x: ((i % across + 0.5) / across * 2 - 1) * (W - 0.4) + rand(-0.3, 0.3), z: z1 - 0.5 - (row + 0.5) / rows * (long - 1) + rand(-0.2, 0.2), y: 1.05 + rand(0, 0.45) }; });
    const m = this.many(new T.SphereGeometry(0.56, 12, 9), this.p('#ffffff'), BALLS, (i, d) => { d.position.set(spots[i].x, spots[i].y, spots[i].z); return PARTY_COLORS[(i * 7 + (i >> 3)) % 6]; });
    if (!lap) this.pool1 = { m, spots, calm: true };
  }
  /** Balls get pushed up out of the way by whoever is wading about in them. */
  stirPit(foxes) {
    const { m, spots } = this.pool1, { d } = this, g = segOf('pit'), here = foxes.filter((f) => segAt(f.s) === g || (segAt(f.s).kind === 'run' && wrap(f.s) - g.s0 - g.len < 1 && wrap(f.s) > g.s0));
    if (!here.length && this.pool1.calm) return;
    this.pool1.calm = !here.length;
    const at = here.map((f) => ({ ...foxAt(f), big: clamp(f.speed / 14, 0.3, 1.2) }));
    d.rotation.set(0, 0, 0); d.scale.setScalar(1);
    spots.forEach((o, i) => { let y = o.y; for (const a of at) { const r = Math.hypot(o.x - a.x, o.z - a.z); y += Math.exp(-((r - 1.9) ** 2) / 1.6) * 1.5 * a.big; } d.position.set(o.x, y, o.z); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
    m.instanceMatrix.needsUpdate = true;
  }

  // ---- monkey bars, over a lake of custard -------------------------------------------------------
  bars() {
    const g = segOf('bars'), top = HANG + 3.02, W = 2.7, end = g.z0 - g.dz, last = Math.round(g.len / BAR);
    this.pool(g, '#ffd84d', '#f0a83a');
    for (const k of [-1, 1]) { this.rod([k * W, top, g.z0 - BAR + 0.6], [k * W, top, end + BAR - 0.6], 0.22, '#4cc9f0'); for (const z of [g.z0 - BAR + 0.6, end + BAR - 0.6, g.z0 - g.dz / 2]) this.rod([k * (W + 0.7), 0, z], [k * W, top, z], 0.24, '#4cc9f0'); }
    for (let i = 1; i < last; i++) this.rod([-W, top, g.z0 - i * BAR], [W, top, g.z0 - i * BAR], 0.16, i % 2 ? '#ff5fa2' : '#8ac926');
    // Things that have fallen in.
    ['🦆', '🐸', '🧦', '🦆', '🐷'].forEach((e, i) => { const s = this.sign(e, 1.9, (i % 2 ? 1 : -1) * (3.9 + (i % 3) * 0.6), 0, g.z0 - 4 - i * 5); this.spin.push((t) => { s.position.y = -0.25 + Math.sin(t * 1.7 + i) * 0.16; s.material.rotation = Math.sin(t * 1.2 + i * 2) * 0.12; }); });
  }

  trampolines() {
    const { T } = this, g = segOf('tramps');
    for (let i = 0; i < 4; i++) {
      const z = g.z0 - PAD_GAP * (i + 0.5), color = ['#ff5fa2', '#ffd23f', '#4cc9f0', '#b06cf0'][i];
      this.put(new T.CylinderGeometry(2.6, 2.6, 0.12, 30), '#372b66', 0, PAD - 0.06, z); this.put(new T.TorusGeometry(2.75, 0.34, 10, 32).rotateX(Math.PI / 2), color, 0, PAD, z);
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; this.rod([Math.cos(a) * 2.75, 0, z + Math.sin(a) * 2.75], [Math.cos(a) * 2.75, PAD, z + Math.sin(a) * 2.75], 0.13, '#fffdf6'); }
      const s = this.put(new T.CircleGeometry(1.1, 5).rotateX(-Math.PI / 2), color, 0, PAD + 0.02, z); s.rotation.y = Math.PI / 10;
    }
  }

  // ---- the balance beam, over a pond of crocodiles ---------------------------------------------------
  beam() {
    const g = segOf('beam'), n = 32;
    this.pool(g, '#4fc3ee', '#e9d08a');
    for (let i = 0; i < n; i++) {
      const s = g.s0 + (i + 0.5) / n * g.len, a = pathAt(s - g.len / n / 2 + 0.01), b = pathAt(s + g.len / n / 2 - 0.01), m = this.box(1.5, 0.5, Math.hypot(b.z - a.z, b.y - a.y) + 0.06, i % 2 ? '#fffdf6' : '#ff5fa2', 0, (a.y + b.y) / 2 - 0.27, (a.z + b.z) / 2);
      m.rotation.x = Math.atan2(b.y - a.y, a.z - b.z);
      if (i > 4 && i < n - 4 && i % 6 === 0) this.box(0.9, BEAM, 0.7, '#ff9f1c', 0, BEAM / 2 - 0.3, a.z);
    }
    for (let i = 0; i < 4; i++) { const k = i % 2 ? 1 : -1, s = this.sign('🐊', 3.2, k * 4, 0, g.z0 - 7 - i * 6); this.spin.push((t) => { s.position.x = k * 4.2 + Math.sin(t * 0.7 + i) * 0.8; s.position.y = -0.7 + Math.max(0, Math.sin(t * 1.1 + i * 2)) * 0.8; }); }
  }

  /** The finish of one lap, and the start of the next. */
  arch() {
    const { T } = this, z = -LAP_Z + 5;
    this.archMap ||= this.paint(1024, 192, (g) => {
      g.fillStyle = '#ff5fa2'; g.fillRect(0, 0, 1024, 192);
      for (let i = 0; i < 32; i++) for (const y of [0, 160]) { g.fillStyle = (i + (y ? 1 : 0)) % 2 ? INK : '#fffdf6'; g.fillRect(i * 32, y, 32, 32); }
      g.font = '700 110px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = INK; g.strokeText('HOORAY!', 512, 100); g.fillStyle = '#ffd23f'; g.fillText('HOORAY!', 512, 100);
    });
    for (const k of [-1, 1]) { this.put(new T.CylinderGeometry(0.5, 0.5, 9.5, 14), '#ffd23f', k * 6, 4.75, z); this.put(new T.SphereGeometry(0.9, 14, 10), '#4cc9f0', k * 6, 10, z); }
    this.put(new T.PlaneGeometry(12, 2.25), this.archMat ||= new T.MeshBasicMaterial({ map: this.archMap, side: T.DoubleSide }), 0, 8, z);
  }

  // ---- the rest of the park ------------------------------------------------------------------------------
  park(lap) {
    const { T } = this, side = (i) => (i % 2 ? 1 : -1), trees = Array.from({ length: 46 }, (_, i) => ({ x: side(i) * rand(24, 62), z: -rand(0, LAP_Z), s: rand(0.8, 1.6) }));
    this.many(new T.CylinderGeometry(0.5, 0.7, 5, 7), this.p('#a8703f'), trees.length, (i, d) => { const o = trees[i]; d.position.set(o.x, 2.5 * o.s, o.z); d.scale.setScalar(o.s); });
    this.many(new T.IcosahedronGeometry(3.2, 1), this.mat('#fff'), trees.length, (i, d) => { const o = trees[i]; d.position.set(o.x, 7 * o.s, o.z); d.scale.set(o.s, o.s * 1.1, o.s); return ['#4fb84a', '#6cc94f', '#3fa564', '#ff9fc8'][i % 4]; });
    this.many(new T.SphereGeometry(0.24, 8, 6), this.p('#ffffff'), 130, (i, d) => { d.position.set(side(i) * rand(7, 30), 0.12, -rand(0, LAP_Z)); d.scale.set(1, 0.6, 1); return PARTY_COLORS[i % 6]; });
    // Bunting along both sides of the running parts.
    const flags = []; for (const g of SEGS) if (g.kind === 'run') for (const k of [-1, 1]) for (let d = 0; d <= g.dz; d += 1.3) flags.push([k * 5.6, 2.6 - Math.sin((d % 9) / 9 * Math.PI) * 0.8, g.z0 - d]);
    this.many(new T.ConeGeometry(0.42, 0.95, 3).rotateX(Math.PI), this.mat('#fff', { emissive: '#ffffff', emissiveIntensity: 0.1 }), flags.length, (i, d) => { d.position.set(...flags[i]); d.scale.x = 0.3; return PARTY_COLORS[i % 6]; });
    // Animals having a go on everything else.
    const zoo = ['🐻', '🐮', '🐔', '🐧', '🐷', '🐸', '🐵', '🐼', '🐰', '🦆']; let n = lap * 3; const next = () => zoo[n++ % zoo.length];
    const at = [18, 66, 118, 176, 214, 262, LAP_Z - 14];
    at.forEach((zz, i) => { const x = side(i) * (i === 2 || i === 1 ? 19 : 15), z = -zz; [this.swings, this.seesaw, this.roundabout][i % 3].call(this, x, z, next); });
    for (let i = 0; i < 22; i++) { const s = this.sign(next(), 2.4, side(i) * rand(8, 11), 0, -(i + 0.5) / 22 * LAP_Z); if (Math.abs(s.position.z + 105) < 48) s.position.x = side(i) * rand(15, 18); const a = rand(0, 6); this.spin.push((t) => { s.position.y = Math.abs(Math.sin(t * 3 + a)) * 0.7; }); }
  }
  swings(x, z, next) {
    for (const k of [-4.5, 4.5]) for (const f of [-1.6, 1.6]) this.rod([x + f, 0, z + k], [x, 7, z + k], 0.2, '#ff5fa2');
    this.rod([x, 7, z - 4.8], [x, 7, z + 4.8], 0.22, '#ffd23f');
    for (const k of [-2, 2]) {
      const g = new this.T.Group(); g.position.set(x, 7, z + k); const was = this.root; was.add(g); this.root = g;
      for (const e of [-0.8, 0.8]) this.rod([0, 0, e], [0, -5, e], 0.06, '#fffdf6'); this.box(1, 0.2, 2, '#4cc9f0', 0, -5, 0); this.sign(next(), 2.5, 0, -5, 0); this.root = was;
      this.spin.push((t) => { g.rotation.z = Math.sin(t * 2.1 + k) * 0.7; });
    }
  }
  seesaw(x, z, next) {
    this.put(new this.T.ConeGeometry(1.1, 1.8, 14), '#ffd23f', x, 0.9, z);
    const g = new this.T.Group(); g.position.set(x, 1.8, z); const was = this.root; was.add(g); this.root = g;
    this.box(9, 0.35, 1.1, '#8ac926', 0, 0, 0); const who = [-3.8, 3.8].map((k) => this.sign(next(), 2.6, k, 0.2, 0)); this.root = was;
    this.spin.push((t) => { const a = Math.sin(t * 1.8 + x); g.rotation.z = a * 0.34; who.forEach((s, i) => { s.position.y = 0.2 + Math.max(0, (i ? a : -a) - 0.7) * 2; }); });
  }
  roundabout(x, z, next) {
    const g = new this.T.Group(); g.position.set(x, 0.5, z); const was = this.root; was.add(g); this.root = g;
    this.put(new this.T.CylinderGeometry(3.6, 3.6, 0.5, 24), '#b06cf0', 0, 0, 0); this.put(new this.T.CylinderGeometry(0.2, 0.2, 2.6, 8), '#fffdf6', 0, 1.4, 0); this.put(new this.T.TorusGeometry(1.6, 0.16, 8, 20).rotateX(Math.PI / 2), '#ffd23f', 0, 2.4, 0);
    for (let i = 0; i < 4; i++) this.sign(next(), 2.3, Math.cos(i * 1.57) * 2.6, 0.2, Math.sin(i * 1.57) * 2.6); this.root = was;
    this.spin.push((t) => { g.rotation.y = t * 1.6; });
  }

  // ---- stars, bits in the air, and the raccoon ------------------------------------------------------------------
  starsAndBits() {
    const { T, scene } = this, map = this.paint(128, 128, (g) => { g.shadowColor = '#fff6c8'; g.shadowBlur = 8; g.drawImage(sprite('⭐', 48), 6, 6, 116, 116); });
    this.stars = Array.from({ length: STARS_SHOWN }, () => { const s = this.billboard(map, 1.5, 1.5); scene.add(s); return s; });
    this.bits = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshBasicMaterial({ fog: false }), BITS);
    this.bits.frustumCulled = false; for (let i = 0; i < BITS; i++) this.bits.setColorAt(i, this.c.set('#fff')); scene.add(this.bits);
  }
  /** Balls, sparks and splashes: `list` of { x, y, z, age, life, size, color }, newest last. */
  setBits(list) {
    const { d, c, bits: m } = this, show = list.slice(-BITS); d.rotation.set(0, 0, 0);
    for (let i = 0; i < BITS; i++) { const o = show[i]; if (o) { d.position.set(o.x, o.y, o.z); m.setColorAt(i, c.set(o.color)); } d.scale.setScalar(o ? o.size * Math.min(1, (o.life - o.age) * 3) : 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
  sledge() {
    const g = this.sled = new this.T.Group(); g.visible = false; this.scene.add(g); this.root = g;
    this.put(new this.T.CylinderGeometry(1.25, 1, 0.3, 20), '#ff3b5c', 0, 0.3, 0); this.root = null;
    const maps = this.sledMaps = Object.fromEntries(['laugh', 'wow'].map((mood) => [mood, this.paint(384, 384, (c) => drawRaccoon(c, 192, 376, 330, { pose: 'cheer', mood, now: 0, legs: false }))]));
    this.coon = this.billboard(maps.laugh, 3.4, 3.4); this.coon.center.set(0.5, 0.02); this.coon.position.y = 0.35; g.add(this.coon);
  }

  // ---- once a frame ------------------------------------------------------------------------------------------------
  /** `list`, one for each player: { f (from newRunner()), look (for BackFox), up (extra height), sled }. */
  setPlay(list, now, dt) {
    this.now = now; this.list = list;
    list.forEach((o, i) => this.follow(i, o.f, dt));
    this.stirPit(list.map((o) => o.f));
  }

  /** Just before a view is drawn: put out that player's own stars, and whoever else is in sight. */
  dress(i) {
    const { list, now } = this, { f, sled } = list[i], cam = this.cameras[i], t = now / 1000;
    this.far.position.set(cam.position.x, 0, cam.position.z);
    list.forEach((o, j) => {
      const p = foxAt(o.f), seg = segAt(o.f.s), gap = (o.f.lap - f.lap) * LAP + o.f.s - f.s, away = ((gap % LAP) + LAP) % LAP;
      if (j !== i && !(away > 5 && away < 90)) return this.foxes[j].hide();   // the other fox, only when he's up ahead
      const z = p.z - (away && o.f.s < f.s ? LAP_Z : 0) + (seg.kind === 'ladder' ? 0.55 : 0);
      const floor = seg.kind === 'ladder' || seg.kind === 'pit' || seg.kind === 'bars' ? null : seg.kind === 'tramps' ? PAD : pathAt(o.f.s).y;
      this.foxes[j].set({ x: p.x, y: p.y + (o.up || 0), z, ground: floor }, o.look, now);
    });
    let n = 0;
    for (let lap = 0; lap < 2 && n < STARS_SHOWN; lap++) for (const o of STARS) {
      if (n >= STARS_SHOWN || (lap ? o.s + LAP : o.s) < f.s - 1 || (lap ? o.s + LAP : o.s) > f.s + 95 || (!lap && f.got.has(o.id))) continue;
      const s = this.stars[n++], p = placeAt(o.s, o.lane, o.up), near = clamp(1.7 - Math.abs((lap ? o.s + LAP : o.s) - f.s) / 30, 1, 1.35);
      s.visible = true; s.position.set(p.x, p.y + Math.sin(t * 3 + o.id) * 0.12, p.z - lap * LAP_Z + (segAt(o.s).kind === 'ladder' ? 0.4 : 0)); s.material.rotation = Math.sin(t * 2.4 + o.id) * 0.25; s.scale.setScalar(1.5 * near);
    }
    for (; n < STARS_SHOWN; n++) this.stars[n].visible = false;
    this.sled.visible = !!sled;
    if (sled) {
      const p = placeAt(sled.s, sled.lane, sled.up || 0); this.sled.position.set(p.x, p.y, p.z); this.sled.rotation.set(0, -p.heading, -sled.lane * 0.6);
      this.coon.material.map = this.sledMaps[sled.over ? 'wow' : 'laugh']; this.coon.material.rotation = sled.over ? sled.over * 9 : Math.sin(t * 9) * 0.1 - sled.lane * 0.35;
    }
  }

  /** Chase fox `i` with his camera. */
  follow(i, f, dt) {
    const cam = this.cameras[i], seg = segAt(f.s), shot = SHOTS[seg.kind], p = foxAt(f), base = pathAt(f.s), v = this.views[i];
    // Along the slide the camera comes round behind him.
    const h = seg.kind === 'slide' ? headingAt(f.s - 2) : 0, d = seg.dz ? pathAt(f.s + shot.ahead) : base;
    const ground = seg.kind === 'tramps' ? PAD + Math.max(0, f.hop - PAD) * 0.55 : base.y + (seg.kind === 'run' ? f.hop * 0.25 : f.hop * 0.4);
    const ahead = seg.kind === 'slide' ? d : { x: 0, y: seg.kind === 'deck' ? TOWER : base.y, z: p.z - shot.ahead };
    const side = p.x - base.x, onSlide = seg.kind === 'slide';
    const want = { x: base.x + side * (onSlide ? 0.8 : 0.55) - Math.sin(h) * shot.back, y: ground + shot.up, z: p.z + Math.cos(h) * shot.back, lx: onSlide ? (ahead.x + p.x) / 2 : side * 0.35, ly: (seg.kind === 'slide' ? ahead.y : ground) + shot.look, lz: ahead.z };
    if (seg.kind === 'slide' || seg.kind === 'pit') want.y = Math.max(want.y, pathAt(Math.max(segOf('slide').s0, f.s - shot.back)).y + 3);
    if (!v || v.fresh) this.views[i] = { ...want, lap: f.lap };
    else {
      if (v.lap !== f.lap) { const back = (f.lap - v.lap) * LAP_Z; v.z += back; v.lz += back; v.lap = f.lap; }
      const k = (q) => 1 - Math.exp(-dt * q);
      for (const [a, q] of [['x', onSlide ? 11 : 5], ['y', 5], ['z', 9], ['lx', onSlide ? 8 : 4], ['ly', 5], ['lz', 6]]) v[a] += (want[a] - v[a]) * k(q);
    }
    const at = this.views[i], tun = segOf('tunnel');
    // Keep inside the caterpillar.
    if (at.z < tun.z0 + 1 && at.z > tun.z0 - tun.dz - 0.5) { at.y = Math.min(at.y, 2); at.x = clamp(at.x, -0.6, 0.6); }
    cam.position.set(at.x, at.y, at.z); cam.lookAt(at.lx, at.ly, at.lz);
    const fov = 58 + clamp(f.speed - 10, 0, 14) * 1.1; if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * k01(dt); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
  /** Jump straight there next time, instead of gliding. */
  cut() { this.views = [null, null]; }
}
const k01 = (dt) => 1 - Math.exp(-dt * 3);
