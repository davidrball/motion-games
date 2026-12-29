// The golf holes in 3D, drawn with three.js: the land, trees, flag, ball and the
// silly things. No game rules in here; the shape of the holes and how the ball
// moves are in golfcourse.js, and the game itself is scenes/golf.js.

import { INK } from './theme.js';
import { drawRaccoon } from './cast.js';
import { sprite } from './ui.js';
import { World3D } from './world3d.js';
import { groundAt, floorAt, surfaceAt, treesOf, cupOf, isPutt, carry, WATER_Y } from './golfcourse.js';

const VIEW = 330;
const TRAIL = 70, DOTS = 16;
const MARGIN = 85;       // land drawn around the hole

const THEMES = {
  woods: { sky: '#9adcff', haze: '#c9eeff', fairway: ['#8ed65c', '#7ecb4e'], rough: '#55a845', green: ['#a9ea78', '#9be06b'], sand: '#f6e3a4', water: '#3fb8ea', light: '#7fb069' },
  candy: { sky: '#ffd0ec', haze: '#ffe6f5', fairway: ['#ffb3dc', '#ffa3d3'], rough: '#c58ff0', green: ['#b8f5d8', '#a4eecb'], sand: '#fff3c4', water: '#8a5230', light: '#ffb0dd' },
  desert: { sky: '#ffcf8a', haze: '#ffe5b8', fairway: ['#a8d46a', '#99c95b'], rough: '#e8b86a', green: ['#b9e87c', '#abdf6d'], sand: '#fff0c0', water: '#3fb8ea', light: '#e0a860' },
  city: { sky: '#a8dcff', haze: '#dbeeff', fairway: ['#8ed65c', '#7ecb4e'], rough: '#9aa3b5', green: ['#a9ea78', '#9be06b'], sand: '#f6e3a4', water: '#3fa8e0', light: '#8f9bb0' },
  dusk: { sky: '#ff9a76', haze: '#ffc09a', fairway: ['#7cc25a', '#6db54d'], rough: '#8a7fa6', green: ['#a9ea78', '#9be06b'], sand: '#f6e3a4', water: '#6b7be0', light: '#a86f9c' },
  moon: { sky: '#17113a', haze: '#2a2158', fairway: ['#a79be0', '#9a8dd6'], rough: '#6f6794', green: ['#8ff0d0', '#7ee6c4'], sand: '#d9d4ea', water: '#6fdc5a', light: '#8a7cc8' },
};

const rand = (a, b) => a + Math.random() * (b - a);

/** Load three.js. Rejects if the browser can't do 3D. */
export async function createGolfWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new GolfWorld(THREE);
}

class GolfWorld extends World3D {
  constructor(THREE) {
    super(THREE);
    const { scene } = this;
    scene.background = new THREE.Color(); scene.fog = new THREE.Fog('#fff', 110, VIEW);
    this.sky = new THREE.HemisphereLight('#ffffff', '#7fb069', 2.2); scene.add(this.sky);
    const sun = new THREE.DirectionalLight('#fff3d0', 1.8); sun.position.set(50, 90, 40); scene.add(sun);
    this.cameras = [new THREE.PerspectiveCamera(58, 1, 0.3, VIEW + 80)];
    this.look = new THREE.Vector3();
    // The balls, one per player, each with a shadow. They're drawn bigger when far away.
    this.balls = ['#ffffff', '#4cc9f0'].map((color) => {
      const m = this.mesh(new THREE.SphereGeometry(0.42, 14, 10), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35, fog: false }));
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.4, depthWrite: false }));
      scene.add(m, shadow);
      return { m, shadow };
    });
    // Bits left behind by the ball, and the dotted line showing where it's aimed.
    const speck = (n, color, opacity) => { const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false, depthWrite: false }), n); m.frustumCulled = false; scene.add(m); return m; };
    this.trail = speck(TRAIL, '#fff', 0.85); this.dots = speck(DOTS, '#fff36b', 0.9);
    for (let i = 0; i < TRAIL; i++) this.trail.setColorAt(i, new THREE.Color('#fff'));
    this.target = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff36b', transparent: true, opacity: 0.85, depthWrite: false, depthTest: false }));
    scene.add(this.target);
    this.d = new THREE.Object3D(); this.c = new THREE.Color();
    // The raccoon, for when she steals a ball.
    this.coonMaps = ['sneak', 'cheer'].map((pose, i) => this.paint(384, 384, (g) => drawRaccoon(g, 192, 372, 330, { pose, mood: i ? 'laugh' : 'sly', now: 0 })));
    this.coon = this.billboard(this.coonMaps[0], 6, 6); this.coon.center.set(0.5, 0.05); this.coon.visible = false; scene.add(this.coon);
  }

  emoji(e, size) { return this.billboard((this.emojiMaps ||= {})[e] ||= this.paint(256, 256, (g) => g.drawImage(sprite(e, 106), 0, 0, 256, 256)), size, size); }

  /** Build a hole, clearing away the last one. */
  build(hole) {
    const { T, scene } = this;
    if (this.hole === hole) return;
    if (this.root) {
      scene.remove(this.root);
      const shared = new Set(Object.values(this.emojiMaps || {}));
      this.root.traverse((o) => {
        o.geometry?.dispose?.(); o.dispose?.();
        for (const m of [o.material].flat()) if (m) { if (m.map && !shared.has(m.map)) m.map.dispose(); m.dispose(); }
      });
    }
    this.hole = hole; this.spin = []; this.kicks = new Map();
    this.root = new T.Group(); scene.add(this.root);
    const c = this.theme = THEMES[hole.theme];
    scene.background.set(c.sky); scene.fog.color.set(c.haze); this.sky.groundColor.set(c.light);
    this.land(); this.trees(); this.sights(); this.flag();
    for (const t of hole.things) this[t.kind](t);
  }

  /** A silly thing has been hit: make it jump. */
  kick(thing, ball) { this.kicks.set(thing, performance.now() / 1000); thing.zap = ball && { x: ball.x, y: ball.y, z: ball.z }; }
  /** Seconds since it was last hit. */
  since(thing, t) { return t - (this.kicks.get(thing) ?? -99); }
  at(x, z, lift = 0) { const g = new this.T.Group(); g.position.set(x, floorAt(this.hole, x, z) + lift, z); this.root.add(g); return g; }

  // ---- the hole --------------------------------------------------------------------
  land() {
    const { T, hole, theme } = this, far = cupOf(hole).z;
    const x0 = -MARGIN, z0 = far - 70, wide = MARGIN * 2, long = 40 - z0;
    const nx = 68, nz = Math.round(long / 2.5);
    const geo = new T.PlaneGeometry(wide, long, nx, nz); geo.rotateX(-Math.PI / 2); geo.translate(x0 + wide / 2, 0, z0 + long / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt(hole, p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    // The grass is painted from the same rules the ball follows, so what you see is what it bounces on.
    const S = 4, w = wide * S, h = Math.round(long * S);
    const map = this.paint(w, h, (g) => {
      const img = g.createImageData(w, h), rgb = {}, cup = cupOf(hole);
      const col = (hex) => (rgb[hex] ||= [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = x0 + i / S, z = z0 + j / S, kind = surfaceAt(hole, x, z);
        const stripe = Math.floor(z / 7) & 1, check = (Math.floor(x / 3) + Math.floor(z / 3)) & 1;
        let a = kind === 'fairway' ? col(theme.fairway[stripe]) : kind === 'green' ? col(theme.green[check]) : kind === 'tee' ? col(theme.green[0]) : kind === 'sand' ? col(theme.sand) : kind === 'water' ? col(theme.water) : col(theme.rough);
        let k = 0.96 + ((i * 7919 + j * 104729) % 97) / 97 * 0.07;
        if (kind === 'rough') k += Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.07;
        const d = Math.hypot(x - cup.x, z - cup.z);
        if (kind === 'green' && d > 11.5) k *= 0.9;
        const o = (j * w + i) * 4; img.data[o] = a[0] * k; img.data[o + 1] = a[1] * k; img.data[o + 2] = a[2] * k; img.data[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    });
    map.anisotropy = 8;
    this.root.add(new T.Mesh(geo, new T.MeshLambertMaterial({ map })));
    // The rest of the world, and hills in the distance.
    const flat = this.mesh(new T.CircleGeometry(VIEW * 1.6, 40).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: theme.rough }), 0, -3.2, far / 2); this.root.add(flat);
    this.many(new T.IcosahedronGeometry(1, 1), this.mat(theme.rough), 34, (i, d) => {
      const a = (i / 34) * Math.PI * 2, r = 150 + (i % 5) * 16; d.position.set(Math.cos(a) * r, -6, far / 2 + Math.sin(a) * (r + Math.abs(far) * 0.35)); d.scale.set(rand(26, 44), rand(14, 34), rand(26, 44));
    });
    for (const [x, z, rx, rz] of hole.water) {
      const m = this.mesh(new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: theme.water, emissive: theme.water, emissiveIntensity: 0.25, transparent: true, opacity: 0.92 }), x, WATER_Y, z); m.scale.set(rx * 1.12, 1, rz * 1.12); this.root.add(m);
      for (let i = 0; i < 3; i++) {
        const r = new T.Mesh(new T.RingGeometry(0.95, 1, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false })); r.position.set(x, WATER_Y + 0.06, z); this.root.add(r);
        this.spin.push((t) => { const k = (t * 0.15 + i / 3) % 1; r.scale.set(rx * k * 0.95, 1, rz * k * 0.95); r.material.opacity = 0.35 * (1 - k); });
      }
    }
  }

  trees() {
    const { T, hole } = this, list = treesOf(hole), y = list.map(([x, z]) => groundAt(hole, x, z));
    const put = (pts, lift, tones, stretch = 1) => (i, d) => { const k = pts[i], [x, z, s] = list[k]; d.position.set(x, y[k] + lift * s, z); d.scale.set(s, s * stretch, s); d.rotation.y = k; return tones?.[k % tones.length]; };
    const all = list.map((_, i) => i), some = all.filter((i) => list[i][3] < 0.45), rest = all.filter((i) => list[i][3] >= 0.45);
    if (hole.theme === 'woods') {
      this.many(new T.CylinderGeometry(0.22, 0.32, 1.8, 5), this.mat('#8b5a2b'), all.length, put(all, 0.8));
      const pine = ['#2f9150', '#3aa35a', '#27804a'], leaf = ['#5cc04c', '#7ed04f', '#4bae45', '#5cc04c', '#ffb347'];
      this.many(new T.ConeGeometry(1.5, 2.8, 6), this.mat('#fff'), some.length, put(some, 2.6, pine));
      this.many(new T.ConeGeometry(1.1, 2.2, 6), this.mat('#fff'), some.length, put(some, 4.1, pine));
      this.many(new T.IcosahedronGeometry(1.65, 0), this.mat('#fff'), rest.length, put(rest, 2.9, leaf));
    } else if (hole.theme === 'candy') {
      this.many(new T.CylinderGeometry(0.14, 0.14, 3.4, 6), this.mat('#fff'), all.length, put(all, 1.6));
      const c = ['#ff5fa2', '#4cc9f0', '#ffd23f', '#8ac926', '#ff9f1c'];
      const swirl = this.paint(128, 128, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 9; g.beginPath(); for (let a = 0; a < 20; a += 0.2) g.lineTo(64 + Math.cos(a) * a * 3.2, 64 + Math.sin(a) * a * 3.2); g.stroke(); });
      const disc = new T.CylinderGeometry(1.6, 1.6, 0.5, 20).rotateX(Math.PI / 2);
      this.many(disc, new T.MeshLambertMaterial({ map: swirl }), some.length, (i, d) => { const col = put(some, 4.4, c)(i, d); d.rotation.y = 0; return col; });
      this.many(new T.SphereGeometry(1.4, 10, 8), this.mat('#fff', { flatShading: false }), rest.length, put(rest, 3.6, c));
    } else if (hole.theme === 'city' || hole.theme === 'dusk') {
      // Toy tower blocks, with lit windows.
      const lit = this.paint(64, 128, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 128); for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i * 7 + j * 5) % 6 ? '#3f5b8a' : '#ffe14d'; g.fillRect(5 + i * 15, 6 + j * 15.5, 9, 9); } });
      const tones = ['#ffd9c2', '#cfe3ff', '#ffe9a8', '#e4d2ff', '#c9f2d8', '#ffc9d8'];
      this.many(new T.BoxGeometry(3, 5, 3), new T.MeshLambertMaterial({ map: lit }), all.length, (i, d) => { const [x, z, s, k] = list[i]; d.position.set(x, y[i] + (2.2 + k) * s, z); d.scale.set(s, s * (0.9 + k * 0.6), s); d.rotation.y = (i % 3) * 0.15; return tones[i % 6]; });
      this.many(new T.BoxGeometry(3.3, 0.5, 3.3), this.mat('#5a6480'), all.length, (i, d) => { const [x, z, s, k] = list[i]; d.position.set(x, y[i] + (2.2 + k + 2.5 * (0.9 + k * 0.6)) * s, z); d.scale.setScalar(s); d.rotation.y = (i % 3) * 0.15; });
    } else if (hole.theme === 'desert') {
      const g = ['#4f9f52', '#5fae5c'];
      this.many(new T.CapsuleGeometry(0.5, 3.2, 3, 8), this.mat('#fff'), some.length, put(some, 1.9, g));
      for (const k of [-1, 1]) {
        this.many(new T.CapsuleGeometry(0.26, 0.9, 3, 6).rotateZ(Math.PI / 2).translate(k * 0.8, 0, 0), this.mat('#fff'), some.length, put(some, 1.9 + k * 0.4, g));
        this.many(new T.CapsuleGeometry(0.26, 0.9, 3, 6).translate(k * 1.4, 0.6, 0), this.mat('#fff'), some.length, put(some, 1.9 + k * 0.4, g));
      }
      this.many(new T.IcosahedronGeometry(1.3, 0), this.mat('#fff'), rest.length, put(rest, 0.4, ['#c98a4b', '#d79a58', '#b97b40'], 0.8));
    } else {
      this.many(new T.ConeGeometry(0.8, 4.4, 5), this.mat('#fff', { emissive: '#4a2f8f', emissiveIntensity: 0.7 }), some.length, put(some, 1.8, ['#c58ff0', '#7ee6f4', '#ff9fd8']));
      this.many(new T.IcosahedronGeometry(1.4, 0), this.mat('#fff'), rest.length, put(rest, 0.3, ['#8b84ad', '#a09ac0', '#7a739c'], 0.75));
    }
  }

  /** Things to look at in the distance. */
  sights() {
    const { T, hole, theme } = this, far = cupOf(hole).z;
    if (hole.theme === 'moon') {
      const n = 500, p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = rand(0, 7), e = rand(0.03, 1.3), r = 300; p.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, far / 2 + Math.sin(a) * Math.cos(e) * r], i * 3); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
      this.root.add(new T.Points(g, new T.PointsMaterial({ color: '#fff', size: 2.4, sizeAttenuation: false, fog: false })));
      const earth = this.emoji('🌍', 60); earth.material.fog = false; earth.position.set(-75, 85, far - 60); this.root.add(earth);
      return;
    }
    const puffs = [];
    for (let i = 0; i < 16; i++) { const x = rand(-170, 170), y = rand(48, 80), z = rand(far - 110, 30), s = rand(5, 10); for (let k = 0; k < 5; k++) puffs.push([x + (k - 2) * s * 0.7, y + rand(-1, 1.5), z + rand(-2, 2), s * (k % 4 ? 0.8 : 0.5)]); }
    this.many(new T.IcosahedronGeometry(1, 1), this.mat('#fff', { emissive: theme.sky, emissiveIntensity: 0.45, fog: false }), puffs.length, (i, d) => { const [x, y, z, s] = puffs[i]; d.position.set(x, y, z); d.scale.set(s, s * 0.6, s); });
    if (hole.theme !== 'woods') return;
    // A windmill up on the hill.
    const [mx, mz] = [cupOf(hole).x + 46, far + 22], mill = this.at(mx, mz);
    mill.add(this.mesh(new T.CylinderGeometry(2.2, 3.2, 12, 8), this.mat('#fff6e6'), 0, 6, 0), this.mesh(new T.ConeGeometry(3, 3.4, 8), this.mat('#e2574c'), 0, 13.4, 0));
    const sails = new T.Group(); sails.position.set(0, 11.4, 3.2); mill.add(sails); mill.rotation.y = -0.5;
    for (let i = 0; i < 4; i++) { const s = new T.Group(); s.rotation.z = (i * Math.PI) / 2; s.add(this.mesh(new T.BoxGeometry(1.6, 7, 0.2), this.mat('#ffd23f'), 0, 4.2, 0)); sails.add(s); }
    this.spin.push((t) => { sails.rotation.z = t * 0.9; });
  }

  flag() {
    const { T, hole } = this, c = cupOf(hole), g = this.at(c.x, c.z);
    const disc = (r, color, y) => { const m = this.mesh(new T.CircleGeometry(r, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color }), 0, y, 0); g.add(m); };
    disc(1.15, '#ffffff', 0.05); disc(0.95, INK, 0.08);
    this.pole = new T.Group(); g.add(this.pole);
    this.pole.add(this.mesh(new T.CylinderGeometry(0.12, 0.12, 9, 6), this.mat('#fffdf6'), 0, 4.5, 0));
    const geo = new T.PlaneGeometry(4, 2.3, 8, 1); geo.translate(2, 0, 0);
    const cloth = this.mesh(geo, new T.MeshBasicMaterial({ color: '#ff3b5c', side: T.DoubleSide, fog: false }), 0.1, 7.8, 0); this.pole.add(cloth);
    const p = geo.attributes.position, xs = Float32Array.from({ length: p.count }, (_, i) => p.getX(i));
    this.spin.push((t) => { for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 6 - xs[i] * 1.4) * 0.12 * xs[i]); p.needsUpdate = true; });
  }

  // ---- silly things -------------------------------------------------------------------
  hopper(t, e, size) {
    const g = this.at(t.x, t.z), m = this.emoji(e, size); m.center.set(0.5, 0.08); g.add(m);
    const shadow = this.mesh(new this.T.CircleGeometry(size * 0.35, 18).rotateX(-Math.PI / 2), new this.T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.08, 0); g.add(shadow);
    this.spin.push((s) => {
      const k = this.since(t, s), up = k < 1.2 ? Math.sin((k / 1.2) * Math.PI) : 0;
      m.position.y = up * 9 + Math.abs(Math.sin(s * 1.3 + t.x)) * 0.2; m.material.rotation = k < 1.2 ? k / 1.2 * Math.PI * 2 : Math.sin(s * 1.1 + t.z) * 0.05;
    });
  }
  cow(t) { this.hopper(t, '🐄', 6.5); }
  cupcake(t) { this.hopper(t, '🧁', 6.5); }

  ring(t) {
    const { T } = this, g = new T.Group(); g.position.set(t.x, t.y, t.z); this.root.add(g);
    const smooth = { flatShading: false };
    g.add(this.mesh(new T.TorusGeometry(t.r + 1.6, 2, 14, 40), this.mat('#e0a35c', smooth)));
    const icing = this.mesh(new T.TorusGeometry(t.r + 1.6, 2.06, 14, 40), this.mat('#ff7ac0', smooth), 0, 0, 0.45); icing.scale.z = 0.9; g.add(icing);
    const n = 70, colors = ['#fff', '#ffd23f', '#4cc9f0', '#8ac926', '#9b5de5'], sprinkles = new T.InstancedMesh(new T.BoxGeometry(0.75, 0.24, 0.24), this.mat('#fff'), n), d = new T.Object3D(), c = new T.Color();
    for (let i = 0; i < n; i++) { const a = i * 2.4, r = t.r + 1.6 + Math.sin(i * 5) * 1.2; d.position.set(Math.cos(a) * r, Math.sin(a) * r, 2.25 - Math.abs(Math.sin(i * 5)) * 0.35); d.rotation.set(0, 0, i * 1.7); d.updateMatrix(); sprinkles.setMatrixAt(i, d.matrix); sprinkles.setColorAt(i, c.set(colors[i % 5])); }
    g.add(sprinkles);
    this.spin.push((s) => { const k = this.since(t, s); g.rotation.y = Math.sin(s * 0.7) * 0.12 + (k < 1.4 ? (k / 1.4) * Math.PI * 2 : 0); g.position.y = t.y + Math.sin(s) * 0.4; });
  }

  duck(t) {
    const { T } = this, g = this.at(t.x, t.z), y = '#ffd23f', s = { flatShading: false };
    const ball = (r, color, x, yy, z, sy = 1) => { const m = this.mesh(new T.SphereGeometry(r, 18, 14), this.mat(color, s), x, yy, z); m.scale.y = sy; g.add(m); return m; };
    ball(5.6, y, 0, 2, 0, 0.72).scale.z = 1.2; ball(3.3, y, 0, 7.4, 3); ball(2, y, 0, 4, -6.4, 0.8);
    for (const k of [-1, 1]) { ball(0.62, '#ffffff', k * 1.5, 8.4, 5.5); ball(0.36, INK, k * 1.55, 8.45, 6); ball(2.4, '#f5bf22', k * 4.9, 2.6, -0.8, 0.7).scale.x = 0.4; }
    const beak = [0.3, -0.3].map((dy) => { const m = this.mesh(new T.ConeGeometry(1.2, 2.6, 10).rotateX(Math.PI / 2), this.mat('#ff8a2b', s), 0, 7 + dy, 7); m.scale.y = 0.35; g.add(m); return m; });
    this.spin.push((time) => {
      const k = this.since(t, time), talk = k < 1.6 ? Math.abs(Math.sin(k * 14)) : 0;
      beak[0].rotation.x = -talk * 0.45; beak[1].rotation.x = talk * 0.45;
      g.position.y = WATER_Y + Math.sin(time * 1.3) * 0.3; g.rotation.set(0, Math.sin(time * 0.4) * 0.3, Math.sin(time) * 0.05 + (k < 1.6 ? Math.sin(k * 16) * 0.14 : 0));
    });
  }

  volcano(t) {
    const { T, hole } = this, top = groundAt(hole, t.x + 3, t.z);
    // Rock over the grass, and glowing lava in the middle.
    const geo = new T.RingGeometry(2.6, t.r + 0.8, 22, 9).rotateX(-Math.PI / 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, groundAt(hole, t.x + p.getX(i), t.z + p.getZ(i)) + 1.1 - Math.max(0, Math.hypot(p.getX(i), p.getZ(i)) - t.r + 1) * 1.2);
    geo.computeVertexNormals();
    const rock = this.mesh(geo, this.mat('#7a5340', { side: T.DoubleSide }), t.x, 0, t.z); this.root.add(rock);
    const lava = this.mesh(new T.CircleGeometry(3.1, 20).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ff7a1a' }), t.x, top + 0.4, t.z); this.root.add(lava);
    this.many(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial({ color: '#ff9f1c' }), 9, (i, d) => { const a = i * 0.7 + (i % 2) * 0.2, k = 0.12 + ((i * 0.37) % 1) * 0.45, r = 3 + (t.r - 3) * k; const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r; d.position.set(x, groundAt(hole, x, z) + 1.1, z); d.scale.set(0.5, 1.5, 0.5); });
    const smoke = Array.from({ length: 7 }, () => { const m = this.mesh(new T.IcosahedronGeometry(1, 1), this.mat('#fff', { transparent: true })); this.root.add(m); return m; });
    this.spin.push((s) => {
      const k = this.since(t, s), angry = k < 1.9, hot = angry || k < 3;
      lava.material.color.setHSL(0.06 + Math.sin(s * (hot ? 20 : 3)) * 0.025, 1, 0.55);
      rock.position.x = t.x + (angry ? Math.sin(s * 60) * 0.18 : 0);
      smoke.forEach((m, i) => { const q = (s * (hot ? 0.9 : 0.22) + i / 7) % 1; m.position.set(t.x + Math.sin(i * 2 + s) * q * 2.5, top + q * (hot ? 22 : 12), t.z); m.scale.setScalar(0.6 + q * 2.6); m.material.opacity = 0.75 * (1 - q); m.material.color.set(hot ? '#ffb35c' : '#ffffff'); });
    });
  }

  dino(t) {
    const g = this.at(t.x, t.z), m = this.emoji('🦖', 19); m.center.set(0.5, 0.08); g.add(m);
    this.spin.push((s) => {
      const k = this.since(t, s), chew = k < 1.9;
      const sq = chew ? Math.sin(k * 15) * 0.09 : Math.sin(s * 1.6) * 0.02;
      m.scale.set(19 * (1 - sq), 19 * (1 + sq), 1); m.material.rotation = chew ? 0 : Math.sin(s * 0.8) * 0.05; m.position.y = k > 1.9 && k < 2.6 ? Math.sin(((k - 1.9) / 0.7) * Math.PI) * 3 : 0;
    });
  }

  /** A giant pug, standing up like a movie monster. Zaps the ball, and shows off in between. */
  pug(t) {
    const { T, hole } = this, g = this.at(t.x, t.z, surfaceAt(hole, t.x, t.z) === 'water' ? -5 : 0), s = { flatShading: false };
    const fawn = this.mat('#e6bd84', s), pale = this.mat('#f6dcb0', s), dark = this.mat('#3a2f3d', s), spike = this.mat('#9b5de5', { emissive: '#4cc9f0', emissiveIntensity: 0 });
    const round = (parent, r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = this.mesh(new T.SphereGeometry(r, 18, 14), m, x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o; };
    const body = new T.Group(); g.add(body);
    round(body, 7.2, fawn, 0, 12, 0, 1, 1.25, 0.92); round(body, 5.6, pale, 0, 11.4, 2.6, 0.95, 1.25, 0.85);
    const legs = [-1, 1].map((k) => { const l = new T.Group(); l.position.x = k * 4.2; g.add(l); round(l, 3.6, fawn, 0, 4, 0, 1, 1.25, 1); round(l, 2.7, dark, 0, 1.2, 1.8, 1.1, 0.5, 1.4); return l; });
    const arms = [-1, 1].map((k) => { const a = new T.Group(); a.position.set(k * 6.4, 16, 1.5); body.add(a); round(a, 1.9, fawn, 0, -1.6, 1.6, 0.9, 1.5, 1); round(a, 1.6, dark, 0, -3.6, 3, 1, 0.8, 1); return a; });
    // A curly tail, and glowing plates down the back.
    const curl = this.mesh(new T.TorusGeometry(2.4, 1.1, 8, 20, 5), fawn, 0, 9, -7.4); curl.rotation.y = Math.PI / 2; body.add(curl);
    [[21, -5, 1.5], [17.5, -6.6, 2], [13.6, -7, 2.1]].forEach(([y, z, r]) => { const c = this.mesh(new T.ConeGeometry(r, r * 2.7, 4), spike, 0, y, z - r * 0.7); c.rotation.x = -1.1; c.scale.x = 0.4; body.add(c); });
    const head = new T.Group(); head.position.set(0, 24, 1.5); body.add(head);
    round(head, 7.3, fawn, 0, 2, 0, 1.08, 0.94, 0.95);
    round(head, 4, dark, 0, -0.4, 5.2, 1.15, 0.85, 0.8);
    const jaw = round(head, 2.9, dark, 0, -2.8, 4.8, 1.1, 0.6, 0.85), tongue = round(head, 1.3, this.mat('#ff7a9c', s), 0, -3.2, 7, 0.8, 0.4, 1.3);
    round(head, 1, this.mat('#17121c', s), 0, 1.6, 8.3, 1.3, 0.8, 0.7);
    for (const [y, r] of [[5.6, 2.6], [6.9, 1.9]]) { const w = this.mesh(new T.TorusGeometry(r, 0.28, 6, 14, Math.PI), this.mat('#b98a55', s), 0, y - 1, 6.1 - (y - 5.6) * 0.8); w.rotation.x = -0.45; w.scale.y = 0.45; head.add(w); }
    const eyes = [-1, 1].map((k) => {
      round(head, 2.15, dark, k * 3.7, 2.7, 5.3, 1, 1, 0.6);
      const e = round(head, 1.75, new T.MeshBasicMaterial({ color: '#17121c' }), k * 3.8, 2.8, 5.9); round(head, 0.55, new T.MeshBasicMaterial({ color: '#fff' }), k * 3.8 + 0.5, 3.6, 7.35);
      const ear = round(head, 2.7, dark, k * 6.9, 5.4, 0.6, 0.45, 1.15, 0.85); ear.rotation.z = k * 0.5;
      return e;
    });
    // Laser beams, one per eye, and the puffs that make up the fire.
    const beams = eyes.map(() => { const b = new T.Group(); for (const [r, c, o] of [[0.75, '#ff2b4a', 0.55], [0.3, '#ffffff', 1]]) b.add(new T.Mesh(new T.CylinderGeometry(r, r, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false }))); this.root.add(b); return b; });
    const N = 60, fire = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, fog: false }), N), d = new T.Object3D(), c = new T.Color();
    fire.frustumCulled = false; this.root.add(fire); for (let i = 0; i < N; i++) fire.setColorAt(i, c.set('#fff'));
    const from = new T.Vector3(), to = new T.Vector3(), tones = ['#fff6b0', '#ffd23f', '#ff9f1c', '#ff5d2e', '#d6304a'];
    const phase = t.x > 0 && t.foe === undefined ? 3 : 0;
    this.spin.push((time) => {
      const k = this.since(t, time), zap = k < 1.7 && t.zap, show = (time + phase) % 7;
      const firing = zap ? k > 0.35 : show < 1.6;
      // What to look at: the ball, the other pug, or the sky over the fairway.
      const foe = hole.things[t.foe];
      if (zap) to.set(t.zap.x, t.zap.y, t.zap.z);
      else if (foe) to.set((t.x + foe.x) / 2, 26 + Math.sin(time * 5) * 1.5, t.z);
      else to.set(t.x * 0.1, 44, t.z + 26);
      const turn = Math.atan2(to.x - t.x, to.z - t.z), idle = firing || zap ? 0 : Math.sin(time * 0.5 + phase) * 0.35;
      g.rotation.y += Math.atan2(Math.sin(turn + idle - g.rotation.y), Math.cos(turn + idle - g.rotation.y)) * 0.12;
      const step = time * 3.4 + phase, still = firing || zap ? 0.15 : 1;
      legs.forEach((l, i) => { l.position.y = Math.max(0, Math.sin(step + i * Math.PI)) * 2.4 * still; });
      body.rotation.z = Math.cos(step) * 0.07 * still; body.position.y = Math.abs(Math.cos(step)) * 0.6 * still;
      arms.forEach((a, i) => { a.rotation.x = -0.3 + Math.sin(step + i * 3) * 0.3 - (firing ? 0.7 : 0); });
      curl.rotation.x = Math.sin(time * 9) * 0.3;
      const flat = Math.hypot(to.x - t.x, to.z - t.z), pitch = firing || zap ? -Math.atan2(to.y - (g.position.y + 25), flat) : Math.sin(time * 1.1) * 0.08;
      head.rotation.x += (Math.max(-0.8, Math.min(0.7, pitch)) - head.rotation.x) * 0.15;
      const burn = firing && t.mode === 'fire', beam = firing && t.mode === 'laser', flick = 1 + Math.sin(time * 50) * 0.2;
      jaw.position.y = burn ? -5 : -2.8; tongue.visible = !burn;
      spike.emissiveIntensity = firing ? 1.4 + Math.sin(time * 30) * 0.4 : zap ? k * 3 : 0.15;
      g.updateMatrixWorld(true);
      eyes.forEach((e, i) => {
        e.material.color.set(beam || (zap && t.mode === 'laser') ? '#ff2b4a' : '#17121c');
        beams[i].visible = beam;
        if (!beam) return;
        e.getWorldPosition(from); beams[i].position.copy(from); beams[i].lookAt(to); beams[i].scale.set(flick, flick, from.distanceTo(to));
      });
      fire.visible = burn;
      if (burn) {
        head.localToWorld(from.set(0, -2.5, 8)); const far = from.distanceTo(to);
        for (let i = 0; i < N; i++) {
          const q = (time * 1.7 + i / N) % 1, wide = q * far * 0.09;
          d.position.lerpVectors(from, to, q * 1.08).add({ x: Math.sin(i * 12.9) * wide, y: Math.cos(i * 7.3) * wide + q * q * 2, z: Math.sin(i * 4.1) * wide });
          d.scale.setScalar(0.6 + q * 2.6 * (1 - q * 0.35)); d.updateMatrix(); fire.setMatrixAt(i, d.matrix); fire.setColorAt(i, c.set(tones[Math.min(4, Math.floor(q * 4 + (i % 3) * 0.5))]));
        }
        fire.instanceMatrix.needsUpdate = fire.instanceColor.needsUpdate = true;
      }
    });
  }

  ufo(t) {
    const { T } = this, g = new T.Group(); this.root.add(g);
    const saucer = this.mesh(new T.SphereGeometry(6.5, 24, 12), this.mat('#b9c2dd', { flatShading: false })); saucer.scale.y = 0.28;
    const dome = this.mesh(new T.SphereGeometry(3, 18, 12), new T.MeshLambertMaterial({ color: '#7ee6f4', transparent: true, opacity: 0.6 }), 0, 1.5, 0);
    const pilot = this.emoji('👽', 3.4); pilot.position.set(0, 2.3, 0); g.add(pilot, saucer, dome);
    const lights = Array.from({ length: 10 }, (_, i) => { const m = this.mesh(new T.SphereGeometry(0.5, 8, 6), new T.MeshBasicMaterial({ color: '#ffe14d' }), Math.cos(i * 0.628) * 6, -0.3, Math.sin(i * 0.628) * 6); g.add(m); return m; });
    const y0 = groundAt(this.hole, t.x, t.z), tall = t.y;
    const beam = this.mesh(new T.CylinderGeometry(3, t.r * 0.72, tall, 24, 1, true), new T.MeshBasicMaterial({ color: '#9dffb0', transparent: true, side: T.DoubleSide, depthWrite: false }), t.x, y0 + tall / 2, t.z); this.root.add(beam);
    this.spin.push((s) => {
      const k = this.since(t, s), busy = k < 1.9;
      g.position.set(t.x + Math.sin(s * 0.9) * 1.2, y0 + tall + Math.sin(s * 1.7) * 0.7, t.z); g.rotation.z = Math.sin(s * 1.1) * 0.08;
      lights.forEach((m, i) => m.material.color.set((Math.floor(s * (busy ? 14 : 4)) + i) % 3 ? '#ffe14d' : '#ff5fa2'));
      beam.material.opacity = busy ? 0.5 + Math.sin(s * 30) * 0.1 : 0.2 + Math.sin(s * 2) * 0.05;
    });
  }

  // ---- things that change every frame ----------------------------------------------------
  /** Put ball `i` where it is; `null` hides it. */
  setBall(i, b) {
    const { m, shadow } = this.balls[i];
    m.visible = shadow.visible = !!b && b.state !== 'holed' && !(b.state === 'caught' && !['ufo', 'pug'].includes(b.by?.kind));
    if (!m.visible) return;
    const lift = b.state === 'caught' && b.by.kind === 'ufo' ? Math.min(1, b.t / 1.5) * (b.by.y - 3) : 0;   // up the beam
    const cam = this.cameras[0].position, big = Math.max(1, Math.hypot(cam.x - b.x, cam.y - b.y, cam.z - b.z) / 26);
    m.position.set(b.x, b.y + 0.42 * big + lift, b.z); m.scale.setScalar(big);
    shadow.position.set(b.x, floorAt(this.hole, b.x, b.z) + 0.12, b.z); shadow.scale.setScalar(big * 1.1);
  }

  /** `list` of { x, y, z, age, color }, newest last. */
  setTrail(list, life) {
    const { d, c, trail: m } = this, show = list.slice(-TRAIL), cam = this.cameras[0].position;
    show.forEach((o, i) => {
      d.position.set(o.x, o.y + 0.4, o.z); d.rotation.set(o.age * 5, i, 0);
      const far = cam.distanceTo(d.position);
      d.scale.setScalar(far < 9 ? 0 : 0.3 * o.size * (1 - o.age / life) * Math.max(1, far / 24)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, c.set(o.color));
    });
    m.count = show.length; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  }

  /** The dotted line: where a middling shot from ball `b` towards `heading` would go. */
  setAim(b, heading, club, now) {
    const { d, dots, target: ring, hole } = this;
    dots.visible = ring.visible = !!b;
    if (!b) return;
    const putt = isPutt(hole, b), c = cupOf(hole), r = putt ? Math.hypot(c.x - b.x, c.z - b.z) - 1 : carry(hole, b, 0.5, club);
    const up = Math.tan(((club.up || 42) * Math.PI) / 180), run = (now / 900) % 1, sx = Math.sin(heading), sz = -Math.cos(heading);
    for (let i = 0; i < DOTS; i++) {
      const k = (i + run) / DOTS, x = b.x + sx * r * k, z = b.z + sz * r * k;
      d.position.set(x, putt ? groundAt(hole, x, z) + 0.25 : r * k * up * (1 - k) * 0.22 + 0.4 + b.y, z); d.rotation.set(0, 0, 0);
      d.scale.setScalar((putt ? 0.16 : 0.2 + r * k * 0.0075) * Math.min(1, k * 8)); d.updateMatrix(); dots.setMatrixAt(i, d.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
    const x = b.x + sx * r, z = b.z + sz * r;
    ring.visible = !putt; ring.position.set(x, floorAt(hole, x, z) + 0.3, z); ring.scale.setScalar((1 + Math.sin(now / 200) * 0.12) * Math.max(1, r / 45));
  }

  /** The raccoon, at { x, z, cheer, spin, y } or null. */
  setRaccoon(r, now) {
    this.coon.visible = !!r;
    if (!r) return;
    this.coon.material.map = this.coonMaps[r.cheer ? 1 : 0];
    this.coon.position.set(r.x, floorAt(this.hole, r.x, r.z) + (r.y ?? Math.abs(Math.sin(now / 90)) * 0.9), r.z);
    this.coon.material.rotation = r.spin ?? Math.sin(now / 90) * 0.14;
  }

  /** Ease the camera to `pos`, looking at `look`; k = 1 cuts straight there. */
  aimCamera(pos, look, k) {
    const cam = this.cameras[0], y = Math.max(pos.y, floorAt(this.hole, pos.x, pos.z) + 1.5);
    cam.position.x += (pos.x - cam.position.x) * k; cam.position.y += (y - cam.position.y) * k; cam.position.z += (pos.z - cam.position.z) * k;
    this.look.x += (look.x - this.look.x) * k; this.look.y += (look.y - this.look.y) * k; this.look.z += (look.z - this.look.z) * k;
    cam.lookAt(this.look); cam.updateMatrixWorld();
  }
}
