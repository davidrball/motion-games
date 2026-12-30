// The Jungle obstacle course in 3D: forest, gorge, cliff and river, the things in the
// way, and the fox seen from behind, drawn with three.js. No game rules in here; those
// are in course.js and vines.js, and the game itself is scenes/jungle.js.
//
// Every lap has the same scenery, so it's built once and copied; only the things in the
// way and the bananas are different each time. The fox and the animals are drawn flat by
// cast.js and jungleart.js, and stood up in the jungle.

import { World3D } from './world3d.js';
import { sprite } from './ui.js';
import { INK } from './theme.js';
import { drawRaccoon } from './cast.js';
import { BackFox, ChaseCamera } from './backfox.js';
import { drawAnimal, snakeHead, drawMonkey, lightAt } from './jungleart.js';
import { place, headingAt, groundAt, lapOf, onLap, vineIs, LAP, LAP_STEP, LANE, LEAP, GROUND, GORGE, VINES, VINE0, FAR_BANK, EDGE, TRUNK } from './course.js';
import { TOP, LONG, ASIDE, GAP, TALL, sideOf, vineU, bouncyKind } from './vines.js';

const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);
const DROPS = 140;

/** Load three.js. Rejects if the browser can't do 3D. */
export async function createJungleWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new JungleWorld(THREE);
}

class JungleWorld extends World3D {
  constructor(THREE) {
    super(THREE);
    const { scene } = this;
    scene.background = new THREE.Color('#fff6c4'); scene.fog = new THREE.Fog('#fff6c4', 38, 135);
    this.sky = new THREE.HemisphereLight('#ffffff', '#5f8f5a', 2.4); scene.add(this.sky);
    this.sun = new THREE.DirectionalLight('#fff2cc', 1.7); this.sun.position.set(-30, 60, 25); scene.add(this.sun);
    this.cameras = [0, 1].map(() => new THREE.PerspectiveCamera(60, 1, 0.3, 260)); this.chase = this.cameras.map((c) => new ChaseCamera(c, place));
    this.d = new THREE.Object3D(); this.c = new THREE.Color();
    this.art(); this.master = this.scenery();
    this.laps = new Map();
    this.foxes = [0, 1].map((i) => ({ fox: new BackFox(this, i, TALL), jet: this.jet() }));
    this.disc = this.billboard(this.paint(128, 128, (g) => { const f = g.createRadialGradient(64, 64, 20, 64, 64, 64); f.addColorStop(0, '#fffbe0'); f.addColorStop(0.62, '#fffbe0'); f.addColorStop(0.68, 'rgba(255,250,210,0.35)'); f.addColorStop(1, 'rgba(255,250,210,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); }), 42, 42); this.disc.material.fog = false; this.disc.renderOrder = -5; this.disc.material.depthWrite = false; scene.add(this.disc);
    this.dropMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), DROPS); this.dropMesh.frustumCulled = false; scene.add(this.dropMesh);
    this.glow = this.billboard(this.paint(128, 128, (g) => { g.lineWidth = 13; g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 46, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fill(); }), 2, 2); this.glow.material.depthTest = false; this.glow.renderOrder = 5; scene.add(this.glow);
    this.beforeView = (i) => this.dress(i);
  }

  // ---- pictures ----------------------------------------------------------------------------
  art() {
    const { T } = this;
    /** A drawing `w` by `h` jungle units, with (0, 0) `up` from the bottom in the middle. */
    const pic = (w, h, up, draw, px = 90) => Object.assign(this.paint(w * px, h * px, (g) => { g.scale(px, px); g.translate(w / 2, h - up); g.lineCap = g.lineJoin = 'round'; draw(g); }), { size: [w, h, up] });
    this.pics = {
      banana: this.paint(128, 128, (g) => g.drawImage(sprite('🍌', 53), 0, 0, 128, 128)),
      snake: pic(2, 2.4, 1.6, (g) => snakeHead(g, 0, 0, { now: 100, laugh: 0 })), snakeLaugh: pic(2, 2.4, 1.6, (g) => snakeHead(g, 0, 0, { now: 100, laugh: 1 })),
      monkey: pic(3, 3.4, 1.2, (g) => drawMonkey(g, 0, 0, { now: 0, laugh: 0 })), monkeyLaugh: pic(3, 3.4, 1.2, (g) => drawMonkey(g, 0, 0, { now: 0, laugh: 1 })),
      coon: pic(4, 4, 0.2, (g) => drawRaccoon(g, 0, 0, 3.4, { pose: 'sneak', mood: 'sly', now: 0 })), coonKick: pic(4, 4, 0.2, (g) => drawRaccoon(g, 0, 0, 3.4, { pose: 'cheer', mood: 'laugh', now: 0 })),
    };
    for (const kind of ['hippo', 'elephant', 'toad', 'croc']) for (const on of [false, true]) this.pics[kind + (on ? 'On' : '')] = pic(5.4, on && kind === 'elephant' ? 7 : 3.4, 0.5, (g) => drawAnimal(g, kind, on));
    this.leafMap = this.paint(256, 256, (g) => { for (const [c, w] of [['#2f7d46', 34], ['#57b45a', 20]]) for (let k = -3; k <= 3; k++) { g.save(); g.translate(128, 250); g.rotate(k * 0.36); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-w, -120, 0, -235 + Math.abs(k) * 22); g.quadraticCurveTo(w, -120, 0, 0); g.fillStyle = c; g.fill(); g.restore(); } });
    const water = (base, light) => { const m = this.paint(256, 256, (g) => { g.fillStyle = base; g.fillRect(0, 0, 256, 256); g.strokeStyle = light; g.lineWidth = 6; g.lineCap = 'round'; g.globalAlpha = 0.6; for (let i = 0; i < 26; i++) { const x = (i * 97) % 256, y = (i * 53) % 256; for (const ox of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + ox, y); g.quadraticCurveTo(x + ox + 22, y - 10, x + ox + 44, y); g.stroke(); } } }); m.wrapS = m.wrapT = T.RepeatWrapping; return m; };
    this.river = water('#2fa8bd', '#c8f6ff'); this.fall = water('#bfeefa', '#ffffff'); this.fall.repeat.set(2, 3);
    this.spin.push((t) => { this.river.offset.set(Math.sin(t * 0.3) * 0.03, -t * 0.09); this.fall.offset.y = t * 0.8; });
    this.stripes = this.paint(256, 16, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff5fa2'; g.fillRect(i * 32, 0, 32, 16); } });
  }
  /** A flat animal, standing at (0, 0, 0) of `parent`. */
  stand(parent, map, scale = 1) {
    const [w, h, up] = map.size, s = this.billboard(map, w * scale, h * scale); s.center.set(0.5, up / h); parent.add(s); return s;
  }
  swap(s, map, stretch = 1) { const [w, h, up] = map.size, big = s.userData.big || 1; if (s.material.map !== map) { s.material.map = map; s.center.set(0.5, up / h); } s.scale.set(w * big * (2 - stretch), h * big * stretch, 1); }

  /** The water from the elephant's trunk: 1 tall, standing on its end. */
  jet() { const { T } = this, m = this.mesh(new T.CylinderGeometry(1.5, 0.6, 1, 12, 1, true).translate(0, 0.5, 0), new T.MeshBasicMaterial({ map: this.fall, transparent: true, opacity: 0.75, side: T.DoubleSide })); m.visible = false; this.scene.add(m); return m; }

  // ---- the scenery ----------------------------------------------------------------------------
  /** A strip of land from `s0` to `s1`, with points across at each of `xs`; `y(s, x)` is its height. */
  strip(group, s0, s1, xs, y, material, tile = 0) {
    const { T } = this, n = Math.max(1, Math.round((s1 - s0) / 3)), pos = [], uv = [], index = [], m = xs.length;
    for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n); for (const x of xs) { const p = this.spot(s, x); pos.push(p.x, y(s, x), p.z); uv.push(x / (tile || 1), s / (tile || 1)); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; index.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    group.add(new T.Mesh(g, material));
  }
  /** Where (s, x) is within one lap; unlike `place` it can reach the very end. */
  spot(s, x = 0) { return s >= LAP ? { x: LAP_STEP.x + Math.cos(headingAt(LAP)) * x, z: LAP_STEP.z + Math.sin(headingAt(LAP)) * x } : place(Math.max(0, s), x); }
  /** A rock wall across the course at `s`, facing whoever is coming. */
  wall(group, s, low, high) {
    const { T } = this, g = new T.PlaneGeometry(130, high - low, 44, Math.max(2, Math.round((high - low) / 3))), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < (high - low) / 2 - 0.1) p.setZ(i, rand(0, 1.4));
    g.computeVertexNormals();
    const m = this.mesh(g, this.mat('#a8875f')), at = this.spot(s); m.position.set(at.x, (low + high) / 2, at.z); m.rotation.y = -headingAt(Math.min(s, LAP)); group.add(m);
  }

  scenery() {
    const { T } = this, g = new T.Group(); this.root = g;
    const bump = (s, x) => (Math.abs(x) < 6 ? 0 : Math.sin(s * 0.4 + x) * 0.25 + Math.max(0, Math.abs(x) - 9) * 0.07), wide = [-62, -40, -24, -14, -8, -5.2, 0, 5.2, 8, 14, 24, 40, 62];
    const grass = this.mat('#6cbf57'), dirt = this.mat('#e2b878'), dark = this.mat('#c99a5c');
    for (const [a, b] of [[0, LEAP], [FAR_BANK, EDGE]]) {
      this.strip(g, a, b, wide, (s, x) => GROUND + bump(s, x), grass);
      this.strip(g, a, b, [-4.7, 0, 4.7], () => GROUND + 0.03, dirt); for (const k of [-1, 1]) this.strip(g, a, b, k < 0 ? [-5, -4.4] : [4.4, 5], () => GROUND + 0.05, dark);
    }
    // Bars of darker earth across the path, so it's plain how fast he's going.
    const bars = []; for (let s = 3; s < EDGE - 1; s += 4.2) if (s < LEAP - 1 || s > FAR_BANK + 1) bars.push(s);
    this.many(new T.BoxGeometry(8.6, 0.02, 0.7), dark, bars.length, (i, d) => { const p = this.spot(bars[i]); d.position.set(p.x, GROUND + 0.05, p.z); d.rotation.y = -headingAt(bars[i]); });
    const wet = new T.MeshLambertMaterial({ map: this.river });
    this.strip(g, LEAP, FAR_BANK, [-62, -20, 0, 20, 62], () => GORGE, wet, 9); this.wall(g, FAR_BANK, GORGE - 0.5, GROUND);
    this.strip(g, EDGE, LAP, [-15, -5, 5, 15], () => 0, wet, 9);
    this.strip(g, EDGE, LAP, [-62, -40, -22, -14, -11], (s, x) => bank(x, s), grass); this.strip(g, EDGE, LAP, [11, 14, 22, 40, 62], (s, x) => bank(x, s), grass);
    this.wall(g, LAP, -1, GROUND);
    const at = this.spot(LAP - 1.8), fall = this.mesh(new T.PlaneGeometry(10, 21), new T.MeshBasicMaterial({ map: this.fall }), at.x, 10, at.z); fall.rotation.y = -headingAt(LAP); g.add(fall);
    this.many(new T.IcosahedronGeometry(1, 1), this.mat('#ffffff', { emissive: '#9fc8d0', emissiveIntensity: 0.5 }), 12, (i, d) => { const p = this.spot(LAP - 2.6 - (i % 3) * 0.5, -5.5 + i); d.position.set(p.x, 0.1, p.z); d.scale.setScalar(rand(0.8, 1.5)); });
    this.trees(g); this.tied(g);
    this.root = null;
    return g;
  }

  trees() {
    const { T } = this, trees = [], ferns = [], flowers = [];
    const spot = () => { const s = rand(1, LAP - 3), onTop = s < LEAP - 2 || (s > FAR_BANK + 2 && s < EDGE - 2); return s > LEAP - 2 && s < FAR_BANK + 2 ? null : { s, onTop }; };
    const y = (o, x) => (o.onTop ? GROUND + Math.max(0, Math.abs(x) - 9) * 0.07 : bank(x, o.s));
    while (trees.length < 120) { const o = spot(); if (!o || (o.s > EDGE - 2 && o.s < EDGE + 8)) continue; const x = (o.onTop ? 8.5 + Math.random() ** 1.6 * 40 : 15 + Math.random() ** 1.5 * 38) * (Math.random() < 0.5 ? -1 : 1), p = this.spot(o.s, x); trees.push({ ...p, y: y(o, x) - 0.3, h: rand(8, 15), r: rand(2.6, 4.4), turn: rand(0, 6) }); }
    while (ferns.length < 330) { const o = spot(); if (!o) continue; const x = (o.onTop ? 5.8 + Math.random() ** 2 * 24 : 12.2 + Math.random() ** 2 * 22) * (Math.random() < 0.5 ? -1 : 1), p = this.spot(o.s, x); (ferns.length % 6 ? ferns : flowers).push({ ...p, y: y(o, x), h: rand(1.3, 3), turn: rand(-0.5, 0.5) }); if (!(ferns.length % 6)) ferns.push({ ...p, y: y(o, x), h: rand(1, 2), turn: 0.4 }); }
    this.many(new T.CylinderGeometry(0.42, 0.85, 1, 7).translate(0, 0.5, 0), this.mat('#8a6243'), trees.length, (i, d) => { const o = trees[i]; d.position.set(o.x, o.y, o.z); d.scale.set(1, o.h, 1); return ['#8a6243', '#75543c', '#9a7250'][i % 3]; });
    const puffs = trees.flatMap((o, i) => [[0, 0, 0, 1], [0.7, -0.35, 0.3, 0.72], [-0.65, -0.3, -0.35, 0.75], [0.1, 0.45, -0.2, 0.7]].map(([x, yy, z, k]) => ({ x: o.x + x * o.r, y: o.y + o.h + yy * o.r, z: o.z + z * o.r, r: o.r * k, c: ['#3f9a4e', '#58b356', '#2f8250', '#7cc65a'][(i + Math.round(k * 9)) % 4] })));
    this.many(new T.IcosahedronGeometry(1, 1), this.mat('#fff'), puffs.length, (i, d) => { const o = puffs[i]; d.position.set(o.x, o.y, o.z); d.scale.set(o.r, o.r * 0.68, o.r); return o.c; });
    this.many(new T.PlaneGeometry(1.5, 1).translate(0, 0.5, 0), this.mat('#fff', { map: this.leafMap, alphaTest: 0.5, side: T.DoubleSide }), ferns.length, (i, d) => { const o = ferns[i]; d.position.set(o.x, o.y - 0.1, o.z); d.rotation.y = o.turn; d.scale.setScalar(o.h); return ['#ffffff', '#d8ffc0', '#c0f0c8'][i % 3]; });
    this.many(new T.IcosahedronGeometry(0.34, 0), this.mat('#fff'), flowers.length, (i, d) => { const o = flowers[i]; d.position.set(o.x, o.y + 0.9, o.z); return ['#ff5fa2', '#ffd23f', '#ff8a4c', '#c89bff'][i % 4]; });
  }

  /** The big trees over the gorge, with a branch out to where each vine is tied. */
  tied() {
    const { T } = this, list = Array.from({ length: VINES }, (_, i) => ({ s: VINE0 + vineU(i), k: sideOf(i) })), top = GORGE + TOP;
    this.many(new T.CylinderGeometry(0.8, 1.5, TOP + 6, 8), this.mat('#8a6243'), VINES, (i, d) => { const p = this.spot(list[i].s, list[i].k * 10.5); d.position.set(p.x, GORGE + TOP / 2 + 2, p.z); });
    this.many(new T.CylinderGeometry(0.3, 0.6, 10, 6).rotateZ(Math.PI / 2), this.mat('#75543c'), VINES, (i, d) => { const o = list[i], p = this.spot(o.s, o.k * 5.7); d.position.set(p.x, top + 0.35, p.z); d.rotation.y = -headingAt(o.s) + (o.k > 0 ? 0 : Math.PI); });
    const puffs = list.flatMap((o) => [[10.5, 6, 4.6], [7.5, 4.6, 3], [13, 3.4, 3.6], [3.2, 2.4, 1.7], [1, 2.6, 1.5]].map(([x, y, r]) => ({ p: this.spot(o.s + rand(-1, 1), o.k * x), y: top + y, r })));
    this.many(new T.IcosahedronGeometry(1, 1), this.mat('#fff'), puffs.length, (i, d) => { const o = puffs[i]; d.position.set(o.p.x, o.y, o.p.z); d.scale.set(o.r, o.r * 0.6, o.r); return ['#3f9a4e', '#58b356', '#2f8250', '#7cc65a'][i % 4]; });
  }

  // ---- one lap's worth of things ---------------------------------------------------------------
  /** Put `o` in `group` at (s, x, y), turned to face along the course. */
  put(group, s, x, y) { const g = new this.T.Group(), p = place(s, x); g.position.set(p.x, y, p.z); g.rotation.order = 'YXZ'; g.rotation.y = -headingAt(onLap(s)); group.add(g); return g; }

  addLap(n, { obstacles, bananas }) {
    const { T } = this, at = n * LAP, land = this.master.clone(), things = new T.Group(); land.position.set(LAP_STEP.x * n, 0, LAP_STEP.z * n);
    this.scene.add(land, things);
    const lap = { n, land, things, vines: [], animals: [], bananas: [], obstacles: [] };
    for (let i = 0; i < VINES; i++) {
      const kind = vineIs(n, i), g = this.put(things, at + VINE0 + vineU(i), sideOf(i) * ASIDE, GORGE + TOP), long = LONG + (kind === 'snake' ? 0.6 : 1.2), v = { g, kind };
      const color = { vine: '#7cc94f', snake: '#ff9f1c', tail: '#b9774a' }[kind], r = { vine: 0.13, snake: 0.24, tail: 0.17 }[kind];
      g.add(this.mesh(new T.CylinderGeometry(r * 0.9, r, long, 7), this.mat(color, { flatShading: false }), 0, -long / 2, 0));
      if (kind === 'vine') for (let j = 1; j < 7; j++) { const leaf = this.mesh(new T.ConeGeometry(0.26, 0.8, 4).scale(1, 1, 0.25), this.mat(j % 2 ? '#5cc067' : '#8fdc62'), (j % 2 ? 1 : -1) * 0.36, -j * 0.9, 0); leaf.rotation.z = j % 2 ? -2 : 2; g.add(leaf); }
      if (kind === 'snake') { for (let j = 0; j < 8; j++) g.add(this.mesh(new T.CylinderGeometry(0.26, 0.26, 0.22, 8), this.mat('#ffe14d'), 0, -0.5 - j * 0.7, 0)); v.face = this.stand(g, this.pics.snake, 0.9); v.face.userData.big = 0.9; v.face.position.y = -long - 0.1; }
      if (kind === 'tail') { v.face = this.stand(this.put(things, at + VINE0 + vineU(i) - 0.5, sideOf(i) * (ASIDE + 1.6), GORGE + TOP - 1), this.pics.monkey); }
      lap.vines.push(v);
      if (i < VINES - 1) { const s = this.stand(this.put(things, at + VINE0 + vineU(i) + GAP * 0.9, 0, GORGE), this.pics[bouncyKind(n * VINES + i)]); s.userData.kind = bouncyKind(n * VINES + i); lap.animals.push(s); }
    }
    lap.elephant = this.stand(this.put(things, at + TRUNK + 0.6, 0, 0), this.pics.elephant, 1.7); lap.elephant.userData.big = 1.7;
    lap.coon = this.stand(this.put(things, at + EDGE - 0.6, 3.4, GROUND), this.pics.coon);
    for (const b of bananas) { const m = this.billboard(this.pics.banana, 1.5, 1.5), p = place(b.s, b.x); m.position.set(p.x, b.y, p.z); things.add(m); lap.bananas.push({ b, m }); }
    for (const o of obstacles) lap.obstacles.push({ o, g: this.obstacle(things, o) });
    this.laps.set(n, lap);
  }
  dropLap(n) {
    const lap = this.laps.get(n); if (!lap) return;
    this.scene.remove(lap.land, lap.things); this.laps.delete(n);
    lap.land.traverse((m) => m.isInstancedMesh && m.dispose());   // the copies share everything but this
    lap.things.traverse((m) => { if (m.isMesh) m.geometry.dispose(); m.material?.dispose(); });
  }

  obstacle(group, o) {
    const { T } = this, wood = this.mat('#9a6a43'), pale = this.mat('#f0cf98');
    const g = this.put(group, o.s, o.kind === 'ring' ? o.x : 0, o.kind === 'crocs' || o.kind === 'ring' ? 0 : GROUND);
    const bar = (r, long, y) => { const m = this.mesh(new T.CylinderGeometry(r, r, long, 10).rotateZ(Math.PI / 2), wood, 0, y, 0); g.add(m); return m; };
    if (o.kind === 'log') { bar(0.62, 9.6, 0.6); for (const k of [-1, 1]) g.add(this.mesh(new T.CylinderGeometry(0.5, 0.5, 0.06, 10).rotateZ(Math.PI / 2), pale, k * 4.82, 0.6, 0)); for (const x of [-3, 0.5, 2.8]) g.add(this.mesh(new T.IcosahedronGeometry(0.45, 0), this.mat('#7cc65a'), x, 1.15, 0)); }
    if (o.kind === 'branch') {
      bar(0.42, 11.4, 2.95); for (const k of [-1, 1]) g.add(this.mesh(new T.CylinderGeometry(0.45, 0.7, 5, 7), wood, k * 5.7, 2.4, 0));
      const leaves = this.mat('#ffffff', { map: this.leafMap, alphaTest: 0.5, side: T.DoubleSide });
      for (let i = 0; i < 9; i++) { const m = this.mesh(new T.PlaneGeometry(1.7, 1.3).translate(0, 0.65, 0), leaves, -4.6 + i * 1.15, 3.1, 0.1 * (i % 2)); m.rotation.z = Math.PI + (i % 3 - 1) * 0.2; g.add(m); }
    }
    if (o.kind === 'mushrooms') for (const k of [-1, 0, 1]) if (k !== o.free) {
      const m = new T.Group(); m.position.x = k * LANE; g.add(m); const soft = { flatShading: false };
      m.add(this.mesh(new T.CylinderGeometry(0.5, 0.65, 1.3, 12), this.mat('#fff1d8', soft), 0, 0.65, 0), this.mesh(new T.SphereGeometry(1.35, 18, 10, 0, 7, 0, Math.PI / 2).scale(1, 0.95, 1), this.mat('#ff4d5e', { ...soft, side: T.DoubleSide }), 0, 1.15, 0));
      for (const [x, y, z] of [[0, 2.15, 0.75], [0.75, 1.85, 0.7], [-0.75, 1.8, 0.75], [0.3, 2.4, 0.1]]) m.add(this.mesh(new T.SphereGeometry(0.24, 8, 6), this.mat('#ffffff', soft), x, y, z));
      for (const e of [-0.2, 0.2]) m.add(this.mesh(new T.SphereGeometry(0.09, 8, 6), new T.MeshBasicMaterial({ color: INK }), e, 0.8, 0.58));
    }
    if (o.kind === 'crocs') for (const k of [-1, 0, 1]) if (k !== o.free) { const s = this.stand(g, this.pics.croc, 0.8); s.position.x = k * LANE; s.userData.big = 0.8; (g.userData.crocs ||= []).push(s); }
    if (o.kind === 'ring') { const m = this.mesh(new T.TorusGeometry(2, 0.42, 10, 28), new T.MeshLambertMaterial({ map: this.stripes }), 0, 0.9, 0); g.add(m); g.userData.ring = m; }
    return g;
  }

  // ---- the fox ----------------------------------------------------------------------------------
  /** Draw fox `i`. `look`: { paws, run, squash, lean, turn }, see BackFox. */
  setFox(i, f, look, now) {
    const { fox, jet } = this.foxes[i]; jet.visible = false; if (!f) { fox.hide(); return; }
    const p = place(f.s, f.x), land = groundAt(f.s);
    fox.set({ x: p.x, y: f.y, z: p.z, ground: land === GROUND && f.y >= GROUND ? GROUND : null }, look, now);
    if (f.mode === 'blast' && f.fl.t < 1.5) { const a = place(lapOf(f.fl.from) * LAP + TRUNK + 0.6), low = 3.2, high = Math.max(low + 0.5, f.fl.t < 1 ? f.y : lerp(f.y, low, (f.fl.t - 1) * 2)); jet.visible = true; jet.position.set(a.x, low, a.z); jet.scale.set(1, high - low, 1); jet.rotation.set(Math.atan2(p.z - a.z, high - low), 0, -Math.atan2(p.x - a.x, high - low)); }
  }

  /** Put camera `i` behind fox `f`. */
  follow(i, f, dt) {
    const { mode } = f, to = { s: f.s - 8.2, x: f.x * 0.55, y: GROUND + 4.4, ls: f.s + 8, lx: f.x * 0.35, ly: GROUND + 1.1, quick: 7 };
    if (mode === 'edge') Object.assign(to, { y: GROUND + 5, ly: GROUND - 1.5 });
    if (mode === 'leap' || mode === 'vine') Object.assign(to, { x: 0, y: GORGE + 7.6, ly: GORGE + 4.6, quick: 3.6 });
    if (mode === 'dive') Object.assign(to, { s: f.s - 6.8, y: f.y + 6, ls: f.s + 5, ly: f.y - 1.5 });
    if (mode === 'swim') Object.assign(to, { s: f.s - 7.6, y: 4.3, ly: 0.4 });
    if (mode === 'blast') Object.assign(to, { s: f.s - 9.5, y: f.y + 1, ls: f.s + 4, ly: f.y + 1.6 });
    // Never inside a cliff: just before one counts as being up on it.
    this.chase[i].follow(to, dt, (s) => (onLap(s) > LAP - 3 || (onLap(s) > FAR_BANK - 3 && onLap(s) < FAR_BANK) ? GROUND + 2 : groundAt(s) + 1.6));
  }

  /** What each player sees differently: the light, the vines, and which bananas are left. `views` is set by the game. */
  dress(i) {
    const v = this.views[i], { f, now, seen } = v, light = lightAt(f.s / LAP, 1), cam = this.cameras[i], t = now / 1000;
    this.c.setRGB(...light.sky[0].map((n) => n / 255), this.T.SRGBColorSpace);
    this.scene.background.copy(this.c); this.scene.fog.color.copy(this.c);
    this.c.setRGB(...light.wash.map((n) => n / 255), this.T.SRGBColorSpace); this.sky.color.copy(this.c); this.sun.color.copy(this.c); this.sun.intensity = 1.8 - light.glow * 0.4; this.sky.intensity = 2.4 + light.glow * 1.8;
    const h = headingAt(onLap(f.s)) - 0.35; this.disc.position.set(cam.position.x + Math.sin(h) * 200, cam.position.y + 52, cam.position.z - Math.cos(h) * 200);
    for (const lap of this.laps.values()) {
      lap.vines.forEach((o, j) => { o.g.rotation.x = v.vineAngle(lap.n, j); const m = Math.sin(t * 1.4 + j) * 0.03; o.g.rotation.z = m; if (o.face) { const laugh = seen.laughs.get(lap.n * VINES + j); this.swap(o.face, this.pics[(o.kind === 'snake' ? 'snake' : 'monkey') + (laugh && now - laugh < 2500 ? 'Laugh' : '')]); } });
      lap.animals.forEach((s, j) => { const hit = seen.hits.get(lap.n * VINES + j), since = hit ? (now - hit) / 1000 : 9; this.swap(s, this.pics[s.userData.kind + (since < 1.2 ? 'On' : '')], since < 1 ? 1 - Math.sin(since * 11) * 0.4 * (1 - since) : 1 + Math.sin(t * 2 + j) * 0.02); });
      const blown = f.mode === 'blast' && lapOf(f.fl.from) === lap.n; this.swap(lap.elephant, this.pics.elephant, blown && f.fl.t < 0.8 ? 1 + Math.sin(f.fl.t * 20) * 0.12 : 1 + Math.sin(t * 2.2) * 0.03);
      const kicked = seen.kick.get(lap.n), k = kicked ? (now - kicked) / 1000 : 9; lap.coon.material.map = k < 2.5 ? this.pics.coonKick : this.pics.coon; lap.coon.position.set(k < 2.5 ? -Math.sin(Math.min(1, k * 4) * Math.PI) * 2 : 0, Math.abs(Math.sin(t * (k < 2.5 ? 9 : 3))) * 0.25, 0);
      for (const { b, m } of lap.bananas) { m.visible = !b.got[i] && b.s > f.s - 4 && b.s < f.s + 75; m.position.y = b.y + Math.sin(t * 2.6 + b.s) * 0.13; m.material.rotation = Math.sin(t * 2.2 + b.s) * 0.25; }
      for (const { o, g } of lap.obstacles) { g.visible = o.s < f.s + 90 && o.s > this.chase[i].at.s + 2.5; if (g.userData.ring) g.userData.ring.rotation.z = t * 0.5; g.userData.crocs?.forEach((s, j) => { const near = Math.max(0, 1 - Math.abs(o.s - f.s - 6) / 9); this.swap(s, this.pics[near > 0.3 ? 'crocOn' : 'croc'], 1 + Math.sin(t * (3 + near * 9) + j) * (0.03 + near * 0.07)); }); }
    }
    // Side by side in two views, each sees only their own fox when the two are close.
    this.foxes.forEach(({ fox }, j) => { const o = this.views[j]; if (o) fox.sprite.visible = j === i || Math.abs(o.f.s - f.s) > 6; });
    this.glow.visible = !!v.target; if (v.target) { const p = place(v.target.s, v.target.x); this.glow.position.set(p.x, v.target.y, p.z); this.glow.material.color.set(v.target.color); this.glow.scale.setScalar(1.7 + Math.sin(t * 11) * 0.35); }
  }

  /** `list` of { x, y, z, size }: splashes and leaves. */
  setDrops(list) {
    const { d, dropMesh: m } = this; d.rotation.set(0, 0, 0);
    for (let i = 0; i < DROPS; i++) { const o = list[i]; if (o) d.position.set(o.x, o.y, o.z); d.scale.setScalar(o ? o.size : 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); if (o) m.setColorAt(i, this.c.set(o.color)); }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

/** The height of the river's banks. */
const bank = (x, s) => { const a = Math.abs(x); return a <= 11 ? -0.8 : 0.5 + (a - 12) * 0.16 + Math.sin(s * 0.3 + x) * 0.25; };
