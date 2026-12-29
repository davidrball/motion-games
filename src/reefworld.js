// The reef in 3D for Scuba: sand, coral, seaweed, fish, the shipwreck, treasure
// chests and the silly creatures, drawn with three.js. No game rules in here; those
// are in reef.js, and the game itself is scenes/scuba.js.

import { INK } from './theme.js';
import { drawRaccoon } from './cast.js';
import { sprite } from './ui.js';
import { World3D } from './world3d.js';
import { bedAt, floorAt, forward, SURFACE, REEF_R, WRECK, ROCKS, STOPS, JELLIES, WHALE_NOSE } from './reef.js';

const DEEP = '#0b6fa8', BRIGHT = '#2fb4d8', SKY = '#9adcff';
const BUBBLES = 160;
const FISH = 70;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;

/** Load three.js. Rejects if the browser can't do 3D. */
export async function createReefWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new ReefWorld(THREE);
}

class ReefWorld extends World3D {
  constructor(THREE) {
    super(THREE);
    const { scene } = this;
    this.sky = new THREE.Color(SKY); this.water = new THREE.Color(DEEP); this.bright = new THREE.Color(BRIGHT);
    scene.background = new THREE.Color(DEEP); scene.fog = new THREE.Fog(DEEP, 14, 92);
    scene.add(new THREE.HemisphereLight('#e8fbff', '#3f8fa8', 2.3));
    const sun = new THREE.DirectionalLight('#fff6d8', 1.7); sun.position.set(30, 90, 20); scene.add(sun);
    this.cameras = [0, 1].map(() => new THREE.PerspectiveCamera(62, 1, 0.3, 330));
    this.look = new THREE.Vector3(); this.d = new THREE.Object3D(); this.c = new THREE.Color();
    this.smooth = { flatShading: false };
    this.sand(); this.surface(); this.shafts(); this.coral(); this.kelp(); this.rocks(); this.wreck(); this.fish(); this.bigDuck();
    this.chests = new Map(); for (const s of STOPS) if (s.kind === 'chest') this.chests.set(s, this.chest(s));
    const at = (kind) => STOPS.find((s) => s.kind === kind);
    this.pug = this.pugFish(at('pug')); this.octo = this.octopus(at('octopus')); this.whale = this.bigWhale(at('whale'));
    this.jellies = JELLIES.map((j, i) => this.jelly(j, i));
    this.sub = this.submarine();
    this.bubbleMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#e6fbff', transparent: true, opacity: 0.6, depthWrite: false }), BUBBLES);
    this.bubbleMesh.frustumCulled = false; scene.add(this.bubbleMesh);
    this.coinMap = this.paint(128, 128, (g) => g.drawImage(sprite('🪙', 53), 0, 0, 128, 128));
    this.coins = new Map();
    // Under the water it's blue and hazy; pop out of the top and there's the sky.
    this.beforeView = (i) => {
      const y = this.cameras[i].position.y, up = y > SURFACE;
      scene.background.copy(up ? this.sky : this.c.copy(this.water).lerp(this.bright, Math.max(0, Math.min(1, y / SURFACE)) * 0.75));
      scene.fog.color.copy(scene.background); scene.fog.near = up ? 90 : 14; scene.fog.far = up ? 320 : 92;
    };
  }

  /** A smooth ball, squashed to shape. */
  ball(parent, r, m, x, y, z, sx = 1, sy = 1, sz = 1) {
    const o = this.mesh(new this.T.SphereGeometry(r, 20, 14), typeof m === 'string' ? this.mat(m, this.smooth) : m, x, y, z);
    o.scale.set(sx, sy, sz); parent.add(o); return o;
  }
  /** An eye that stands out from the face; `k` is which side it's on. */
  eye(parent, r, x, y, z, k) {
    this.ball(parent, r, new this.T.MeshBasicMaterial({ color: '#ffffff' }), x, y, z);
    this.ball(parent, r * 0.62, new this.T.MeshBasicMaterial({ color: '#17121c' }), x - k * r * 0.1, y, z + r * 0.55);
    this.ball(parent, r * 0.2, new this.T.MeshBasicMaterial({ color: '#ffffff' }), x + r * 0.15, y + r * 0.3, z + r * 1.1);
  }

  // ---- the sea ------------------------------------------------------------------------
  sand() {
    const { T } = this, size = REEF_R * 2, n = 90;
    const geo = new T.PlaneGeometry(size, size, n, n); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, colors = new Float32Array(p.count * 3), c = new T.Color(), uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, bedAt(x, z)); uv.setXY(i, x / 26, z / 26);
      const patch = Math.sin(x * 0.13) * Math.cos(z * 0.1);
      c.set(patch > 0.45 ? '#cfe08a' : patch < -0.5 ? '#f3cf92' : '#f6e2ae');
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.scene.add(new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    // Wobbly nets of sunlight sliding over the sand.
    const map = this.paint(256, 256, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.filter = 'blur(2px)';
      for (let i = 0; i < 22; i++) { const x = (i * 97) % 256, y = (i * 61) % 256, r = 22 + (i * 13) % 26; for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.7, i, 0, 7); g.stroke(); } }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    const light = new T.Mesh(geo, new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false }));
    light.position.y = 0.06; this.scene.add(light);
    this.spin.push((t) => { map.offset.set(Math.sin(t * 0.25) * 0.12 + t * 0.012, Math.cos(t * 0.2) * 0.12); light.material.opacity = 0.17 + Math.sin(t * 1.3) * 0.05; });
  }

  surface() {
    const { T } = this;
    const ripple = this.paint(256, 256, (g) => {
      g.fillStyle = '#7fe0f2'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.globalAlpha = 0.75; g.filter = 'blur(3px)';
      for (let i = 0; i < 16; i++) { const x = (i * 83) % 256, y = (i * 149) % 256, r = 24 + (i * 17) % 34; for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.55, i * 2, 0, 7); g.stroke(); } }
    });
    ripple.wrapS = ripple.wrapT = T.RepeatWrapping; ripple.repeat.set(22, 22);
    const plane = new T.PlaneGeometry(700, 700);
    const below = this.mesh(plane, new T.MeshBasicMaterial({ map: ripple, transparent: true, opacity: 0.85 }), 0, SURFACE, 0); below.rotation.x = Math.PI / 2;
    const above = this.mesh(plane, new T.MeshLambertMaterial({ map: ripple, color: '#4fc3ee' }), 0, SURFACE, 0); above.rotation.x = -Math.PI / 2;
    below.renderOrder = above.renderOrder = -1;   // before the sunbeams, or it hides them
    this.scene.add(below, above);
    this.spin.push((t) => { ripple.offset.set(t * 0.02, Math.sin(t * 0.3) * 0.1); });
    // A few puffy clouds, for anyone who gets that far up.
    const puffs = []; for (let i = 0; i < 12; i++) { const a = i * 0.55, r = rand(110, 200), y = SURFACE + rand(28, 60); for (let j = 0; j < 5; j++) puffs.push([Math.cos(a) * r + rand(-9, 9), y + rand(-2, 3), Math.sin(a) * r + rand(-9, 9), rand(5, 9)]); }
    this.many(new T.IcosahedronGeometry(1, 1), this.mat('#ffffff', { emissive: '#8fa9b8', emissiveIntensity: 0.5 }), puffs.length, (i, d) => { const [x, y, z, s] = puffs[i]; d.position.set(x, y, z); d.scale.set(s, s * 0.6, s); });
  }

  /** Sunbeams slanting down through the water. */
  shafts() {
    const { T } = this;
    const map = this.paint(64, 256, (g) => {
      for (let x = 0; x < 64; x++) { const side = Math.sin((x / 63) * Math.PI); const f = g.createLinearGradient(0, 0, 0, 256); f.addColorStop(0, `rgba(255,255,255,${0.85 * side})`); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(x, 0, 1, 256); }
    });
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, r = 10 + i * 4.6, m = new T.Mesh(new T.PlaneGeometry(rand(4, 8), 30), new T.MeshBasicMaterial({ map, color: '#d8fbff', transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
      m.position.set(Math.cos(a) * r, SURFACE - 14, Math.sin(a) * r); m.rotation.set(0, a, 0.25); this.scene.add(m);
      this.spin.push((t) => { m.material.opacity = 0.14 + Math.sin(t * 0.7 + i * 1.7) * 0.08; });
    }
  }

  // ---- things that grow -------------------------------------------------------------------
  /** Random spots on the sand, in clumps, away from the places with something to do. */
  spots(n, clump, clear = 6) {
    const out = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      const a = rand(0, 7), r = Math.sqrt(Math.random()) * 98, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.sin(x * 0.09 + clump) + Math.cos(z * 0.1 + clump * 2) < rand(-0.6, 1.1)) continue;
      if (STOPS.some((s) => Math.hypot(s.x - x, s.z - z) < clear) || floorAt(x, z) > bedAt(x, z) + 0.5) continue;
      out.push({ x, z, y: bedAt(x, z), s: rand(0.7, 1.5), turn: rand(0, 6) });
    }
    return out;
  }

  coral() {
    const { T } = this, paint = ['#ff5fa2', '#ff8a4c', '#ffd23f', '#b06cf0', '#ff6b81', '#4fe0c0'];
    const at = (o, d, lift = 0) => { d.position.set(o.x, o.y + lift * o.s, o.z); d.scale.setScalar(o.s); d.rotation.y = o.turn; };
    // Branching coral: five fingers from one foot.
    const fingers = []; for (const o of this.spots(75, 0)) { const color = paint[fingers.length % 5]; for (let i = 0; i < 6; i++) fingers.push({ ...o, i, color, lean: i ? 0.55 : 0, spin: o.turn + i * 1.26, long: rand(0.7, 1.2) }); }
    this.many(new T.CapsuleGeometry(0.28, 2.2, 3, 6).translate(0, 1.1, 0), this.mat('#fff', this.smooth), fingers.length, (i, d) => { const o = fingers[i]; at(o, d); d.rotation.set(o.lean * Math.cos(o.spin), 0, o.lean * Math.sin(o.spin)); d.scale.y *= o.long; return o.color; });
    // Brain coral, tube sponges and big fans.
    const domes = this.spots(70, 1); this.many(new T.IcosahedronGeometry(1.2, 1), this.mat('#fff'), domes.length, (i, d) => { at(domes[i], d, 0.2); d.scale.y *= 0.75; return paint[(i * 2 + 1) % 6]; });
    const tubes = []; for (const o of this.spots(40, 2)) for (let i = 0; i < 4; i++) tubes.push({ ...o, x: o.x + Math.cos(i * 1.7) * 0.7, z: o.z + Math.sin(i * 1.7) * 0.7, long: rand(0.7, 1.6), color: paint[(tubes.length >> 2) % 6] });
    this.many(new T.CylinderGeometry(0.5, 0.36, 2, 9, 1, true).translate(0, 1, 0), this.mat('#fff', { side: T.DoubleSide, flatShading: false }), tubes.length, (i, d) => { at(tubes[i], d); d.scale.y *= tubes[i].long; return tubes[i].color; });
    const fans = this.spots(45, 3); this.many(new T.CircleGeometry(1.7, 9, 0.35, Math.PI - 0.7), this.mat('#fff', { side: T.DoubleSide }), fans.length, (i, d) => { at(fans[i], d); return paint[(i * 5 + 3) % 6]; });
    // Starfish and pebbles on the sand.
    const stars = this.spots(50, 4, 3), star = new T.CylinderGeometry(0.8, 0.8, 0.25, 10); { const p = star.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.1 && Math.round(a / (Math.PI / 5)) % 2) { p.setX(i, p.getX(i) * 0.42); p.setZ(i, p.getZ(i) * 0.42); } } star.computeVertexNormals(); }
    this.many(star, this.mat('#fff'), stars.length, (i, d) => { at(stars[i], d, 0.12); return ['#ff8a4c', '#ff5fa2', '#ffd23f'][i % 3]; });
  }

  /** Tall seaweed that sways. */
  kelp() {
    const { T } = this, list = this.spots(110, 5, 9);
    const geo = new T.PlaneGeometry(0.9, 1, 1, 9).translate(0, 0.5, 0), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.75) + Math.sin(y * 15) * 0.22); }
    geo.computeVertexNormals();
    const tall = list.map(() => rand(5, 13)), m = this.many(geo, this.mat('#fff', { side: T.DoubleSide, flatShading: false }), list.length, (i, d) => { d.position.set(list[i].x, list[i].y, list[i].z); return ['#3fae5a', '#5cc04c', '#2f9150', '#8ac926'][i % 4]; });
    m.frustumCulled = false;
    this.spin.push((t) => {
      const { d } = this;
      list.forEach((o, i) => { d.position.set(o.x, o.y - 0.2, o.z); d.rotation.set(Math.sin(t * 0.8 + o.x * 0.2) * 0.16, o.turn, Math.sin(t * 0.9 + o.z * 0.2) * 0.16); d.scale.set(o.s, this.inTheWay(o.x, o.z, 6.5) ? 0 : tall[i], o.s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** Is this spot right in front of somebody's view? */
  inTheWay(x, z, r) { return this.cameras.some((c) => Math.hypot(c.position.x - x, c.position.z - z) < r); }

  rocks() {
    const { T } = this;
    for (const r of ROCKS) {
      const y = bedAt(r.x, r.z), g = new T.Group(); g.position.set(r.x, y, r.z); this.scene.add(g);
      for (const [x, z, s, h] of [[0, 0, 1, 1], [0.5, 0.35, 0.6, 0.6], [-0.55, 0.2, 0.55, 0.45], [0.1, -0.6, 0.6, 0.5]]) { const m = this.mesh(new T.DodecahedronGeometry(1, 1), this.mat('#7d6fa3'), x * r.r, h * r.h * 0.3, z * r.r); m.scale.set(r.r * s * 0.85, r.h * h * 0.66, r.r * s * 0.85); m.rotation.y = x * 9; g.add(m); }
      for (let i = 0; i < 9; i++) { const a = i * 0.7, m = this.mesh(new T.IcosahedronGeometry(rand(0.5, 1), 0), this.mat(['#ff5fa2', '#ffd23f', '#4fe0c0'][i % 3]), Math.cos(a) * r.r * 0.8, rand(0.1, 0.45) * r.h, Math.sin(a) * r.r * 0.8); g.add(m); }
    }
  }

  /** An old pirate ship, tipped over, flying the raccoon's flag. */
  wreck() {
    const { T } = this, g = new T.Group(); g.position.set(WRECK.x, bedAt(WRECK.x, WRECK.z) - 0.4, WRECK.z); g.rotation.set(0, WRECK.turn, 0.28); this.scene.add(g);
    const wood = this.mat('#8b5a3a', { side: T.DoubleSide }), dark = this.mat('#5f3b2a', { side: T.DoubleSide });
    const hull = new T.Mesh(new T.CylinderGeometry(3.6, 2.6, 15, 12, 5, true, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), wood); hull.position.y = 3.8; g.add(hull);
    for (const z of [-5, -1.5, 2, 5.5]) { const rib = new T.Mesh(new T.TorusGeometry(3.4 - z * -0.03, 0.22, 5, 14, Math.PI), dark); rib.rotation.z = Math.PI; rib.position.set(0, 3.8, z); g.add(rib); }
    g.add(this.mesh(new T.BoxGeometry(5.6, 0.3, 13), dark, 0, 3.4, 0), this.mesh(new T.BoxGeometry(5.6, 3, 3.6), wood, 0, 4.9, 5.4), this.mesh(new T.CylinderGeometry(0.28, 0.36, 12, 7), dark, 0, 9, -1.5), this.mesh(new T.BoxGeometry(7, 0.3, 0.3), dark, 0, 11.4, -1.5));
    for (const x of [-1.5, 1.5]) g.add(this.mesh(new T.CircleGeometry(0.6, 12), new T.MeshBasicMaterial({ color: '#ffe066' }), x, 5.1, 7.23));
    const flag = new T.Mesh(new T.PlaneGeometry(4.2, 3, 8, 1), new T.MeshLambertMaterial({ side: T.DoubleSide, map: this.paint(280, 200, (c) => { c.fillStyle = INK; c.fillRect(0, 0, 280, 200); c.drawImage(sprite('🦝', 66), 61, 20, 158, 158); }) })); flag.position.set(2.2, 13.4, -1.5); g.add(flag);
    const p = flag.geometry.attributes.position;
    this.spin.push((t) => { for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 1.6 - t * 2.4) * 0.35 * (p.getX(i) + 2.1) / 4); p.needsUpdate = true; });
  }

  /** A giant rubber duck, bobbing about on the top of the sea. */
  bigDuck() {
    const g = new this.T.Group(), y = '#ffd23f'; this.scene.add(g);
    this.ball(g, 7, y, 0, 1.5, 0, 1, 0.72, 1.25); this.ball(g, 4.2, y, 0, 8, 4.5); this.ball(g, 2, y, 0, 4, -8.5, 0.8, 1, 1);
    this.ball(g, 1.8, '#ff8a2b', 0, 7.4, 8.6, 1.3, 0.45, 1); for (const k of [-1, 1]) { this.eye(g, 0.8, k * 1.9, 9.2, 7.6, k); this.ball(g, 3.6, '#ffc21a', k * 5.8, 2.5, -0.5, 0.4, 0.7, 1.2); }
    this.spin.push((t) => { const a = t * 0.02 + 2.4; g.position.set(Math.cos(a) * 46, SURFACE + 0.6 + Math.sin(t) * 0.5, Math.sin(a) * 46); g.rotation.set(Math.sin(t * 0.9) * 0.06, -a, Math.sin(t * 0.7) * 0.08); });
  }

  /** Little fish going round in schools. */
  fish() {
    const { T } = this, schools = Array.from({ length: 5 }, (_, i) => ({ x: [-10, 30, -45, 45, 0][i], z: [22, -14, -10, 26, -44][i], r: rand(9, 15), y: rand(11, 20), dir: i % 2 ? 1 : -1, color: ['#ff9f1c', '#ffe14d', '#ff5fa2', '#8df0ff', '#c89bff'][i] }));
    const body = new T.SphereGeometry(0.55, 9, 7).scale(0.45, 0.75, 1.15), tail = new T.ConeGeometry(0.5, 0.8, 4).rotateX(Math.PI / 2).scale(0.25, 1, 1).translate(0, 0, -0.85);
    const all = Array.from({ length: FISH }, (_, i) => ({ s: schools[i % 5], a: rand(0, 0.9) + i * 0.02, dr: rand(-2, 2), dy: rand(-2, 2), at: rand(0, 6), big: rand(0.8, 1.5) }));
    const parts = [body, tail].map((geo) => { const m = new T.InstancedMesh(geo, this.mat('#fff', this.smooth), FISH); m.frustumCulled = false; all.forEach((f, i) => m.setColorAt(i, this.c.set(f.s.color))); this.scene.add(m); return m; });
    const eyes = new T.InstancedMesh(new T.SphereGeometry(0.13, 6, 5).translate(0, 0.12, 0.42).scale(2.2, 1, 1), new T.MeshBasicMaterial({ color: INK }), FISH); eyes.frustumCulled = false; this.scene.add(eyes);
    this.spin.push((t) => {
      const { d } = this;
      all.forEach((f, i) => {
        const a = f.a + t * 0.22 * f.s.dir, r = f.s.r + f.dr + Math.sin(t * 0.5 + f.at);
        const x = f.s.x + Math.cos(a) * r, z = f.s.z + Math.sin(a) * r;
        d.position.set(x, Math.max(floorAt(x, z) + 1.5, f.s.y + f.dy + Math.sin(t * 0.7 + f.at) * 0.6), z); d.rotation.set(0, -a + (f.s.dir > 0 ? 0 : Math.PI) + Math.sin(t * 9 + f.at) * 0.16, 0); d.scale.setScalar(f.big); d.updateMatrix();
        for (const m of parts) m.setMatrixAt(i, d.matrix); eyes.setMatrixAt(i, d.matrix);
      });
      for (const m of [...parts, eyes]) m.instanceMatrix.needsUpdate = true;
    });
  }

  // ---- treasure -------------------------------------------------------------------------------
  chest(s) {
    const { T } = this, g = new T.Group(); g.position.set(s.x, bedAt(s.x, s.z) - 0.1, s.z); g.scale.setScalar(1.35); this.scene.add(g);
    const wood = this.mat('#b0683a', { side: T.DoubleSide }), gold = this.mat('#ffd23f', { side: T.DoubleSide, emissive: '#ff9f1c', emissiveIntensity: 0.35 });
    const box = (p, w, h, d, m, x, y, z) => p.add(this.mesh(new T.BoxGeometry(w, h, d), m, x, y, z));
    box(g, 3, 1.4, 2, wood, 0, 0.7, 0); for (const x of [-1.1, 1.1]) box(g, 0.3, 1.46, 2.08, gold, x, 0.7, 0);
    const lid = g.lid = new T.Group(); lid.position.set(0, 1.4, -1); g.add(lid);
    lid.add(this.mesh(new T.CylinderGeometry(1, 1, 3, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), wood, 0, 0, 1)); for (const x of [-1.1, 1.1]) lid.add(this.mesh(new T.CylinderGeometry(1.05, 1.05, 0.3, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), gold, x, 0, 1));
    box(lid, 0.5, 0.6, 0.2, gold, 0, 0, 2.05);
    this.ball(g, 1, gold, 0, 1.2, 0, 1.3, 0.35, 0.85);
    const glow = g.glow = new T.Mesh(new T.CylinderGeometry(1.4, 2.6, 13, 18, 1, true), new T.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.25, side: T.DoubleSide, depthWrite: false, fog: false, blending: T.AdditiveBlending, map: this.fade ||= this.paint(4, 64, (c) => { const f = c.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#000'); f.addColorStop(1, '#fff'); c.fillStyle = f; c.fillRect(0, 0, 4, 64); }) })); glow.position.y = 7; g.add(glow);
    g.open = 0; return g;
  }

  // ---- creatures ---------------------------------------------------------------------------------
  /** Half pug, half pufferfish. */
  pugFish(s) {
    const { T } = this, g = new T.Group(); this.scene.add(g);
    const fawn = this.mat('#e6bd84', this.smooth), pale = this.mat('#f6dcb0', this.smooth), dark = this.mat('#3a2f3d', this.smooth), fin = this.mat('#ff9f5a', { side: T.DoubleSide });
    const body = g.body = new T.Group(); g.add(body);
    this.ball(body, 4, fawn, 0, 0, 0, 1.02, 0.95, 1.05); this.ball(body, 3.4, pale, 0, -1, 0.5, 1, 0.9, 1);
    const spikes = []; for (let i = 0; i < 60; i++) { const y = 1 - (i / 59) * 2, a = i * 2.4, r = Math.sqrt(1 - y * y), z = Math.sin(a) * r; if (z < 0.35) spikes.push([Math.cos(a) * r, y, z]); }
    const m = new T.InstancedMesh(new T.ConeGeometry(0.24, 1, 6).translate(0, 4.4, 0), fawn, spikes.length), up = new T.Vector3(0, 1, 0), v = new T.Vector3();
    spikes.forEach(([x, y, z], i) => { this.d.position.set(0, 0, 0); this.d.scale.setScalar(1); this.d.quaternion.setFromUnitVectors(up, v.set(x, y, z).normalize()); this.d.updateMatrix(); m.setMatrixAt(i, this.d.matrix); }); body.add(m);
    // The face: wrinkles, a squashed black nose, worried eyes and a big tongue.
    this.ball(body, 2, dark, 0, -0.6, 2.9, 1.25, 0.85, 0.8); this.ball(body, 0.5, '#17121c', 0, 0.25, 4.5, 1.4, 0.85, 0.7);
    for (const y of [2.1, 2.75]) { const w = new T.Mesh(new T.TorusGeometry(0.9, 0.16, 6, 14, Math.PI), dark); w.position.set(0, y - 0.4, 3.35 - (y - 2.1) * 0.5); w.rotation.x = -0.45; body.add(w); }
    for (const k of [-1, 1]) {
      this.ball(body, 1.15, dark, k * 1.95, 0.95, 2.9, 1, 1, 0.6); this.eye(body, 0.85, k * 2.05, 1.05, 3.2, k);
      const ear = this.ball(body, 1.35, dark, k * 3.1, 2.7, 0.9, 0.5, 1.1, 0.8); ear.rotation.z = k * 0.9;
    }
    g.mouth = this.ball(body, 0.7, '#7a1f4a', 0, -1.45, 4.25, 1, 0.3, 0.5); g.tongue = this.ball(body, 0.62, '#ff7a9c', 0, -2, 4.35, 0.9, 1.1, 0.4);
    g.fins = [-1, 1].map((k) => { const f = new T.Mesh(new T.CircleGeometry(2, 8, -0.8, 1.6), fin); f.position.set(k * 3.8, -0.4, 0); f.scale.x = k; g.add(f); return f; });
    g.tail = new T.Group(); g.tail.position.z = -3.9; g.add(g.tail); const tail = new T.Mesh(new T.CircleGeometry(3.2, 9, -0.75, 1.5), fin); tail.rotation.y = Math.PI / 2; g.tail.add(tail);
    const top = new T.Mesh(new T.CircleGeometry(2, 8, 0.3, 2.2), fin); top.rotation.y = Math.PI / 2; top.position.set(0, 3.2, -1); g.add(top);
    g.home = { x: s.x, y: bedAt(s.x, s.z) + s.y, z: s.z }; g.position.copy(g.home); return g;
  }

  /** A purple octopus in a top hat. */
  octopus(s) {
    const { T } = this, g = new T.Group(); g.position.set(s.x, bedAt(s.x, s.z), s.z); this.scene.add(g);
    const skin = g.skin = this.mat('#a05ce8', this.smooth), head = g.head = new T.Group(); head.position.y = 4.6; g.add(head);
    this.ball(head, 2.7, skin, 0, 0.7, 0, 1, 1.15, 1); for (const k of [-1, 1]) { this.eye(head, 0.8, k * 1.1, 0.9, 2.15, k); this.ball(head, 0.4, '#ff8fc0', k * 1.9, -0.4, 1.95, 1, 0.6, 0.5); }
    g.mouth = this.ball(head, 0.75, '#5a1f6a', 0, -0.75, 2.35, 1.1, 0.3, 0.4);
    const ink = this.mat(INK, this.smooth), hat = g.hat = new T.Group(); hat.position.set(0.5, 3.4, 0); hat.rotation.z = -0.2; head.add(hat);
    hat.add(this.mesh(new T.CylinderGeometry(2, 2, 0.25, 20), ink), this.mesh(new T.CylinderGeometry(1.35, 1.2, 2.1, 20), ink, 0, 1.1, 0), this.mesh(new T.CylinderGeometry(1.26, 1.24, 0.5, 20), this.mat('#ff5fa2', this.smooth), 0, 0.5, 0));
    const arms = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), skin, 8 * 9); arms.frustumCulled = false; g.add(arms); g.party = 0;
    this.spin.push((t) => {
      const { d } = this, wild = g.party;
      for (let a = 0; a < 8; a++) for (let i = 0; i < 9; i++) {
        const k = i / 8, ang = (a / 8) * Math.PI * 2 + 0.39 + Math.sin(t * (1.2 + wild * 5) + k * 3 + a) * (0.2 + wild * 0.25) * k;
        const r = 1.3 + k * 4.4, lift = Math.max(0, Math.sin(t * (1 + wild * 6) + a * 1.9)) * k * k * (1.6 + wild * 3.5);
        d.position.set(Math.cos(ang) * r, 3.4 * (1 - k) ** 1.6 + 0.35 + lift, Math.sin(ang) * r); d.rotation.set(0, 0, 0); d.scale.setScalar(1 - k * 0.68); d.updateMatrix(); arms.setMatrixAt(a * 9 + i, d.matrix);
      }
      arms.instanceMatrix.needsUpdate = true;
    });
    return g;
  }

  bigWhale(s) {
    const { T } = this, g = new T.Group(); g.position.set(s.x, bedAt(s.x, s.z) + s.y, s.z); this.scene.add(g);
    const blue = this.mat('#4c7fd6', { flatShading: false, side: T.DoubleSide }), belly = this.mat('#e8f4ff', { flatShading: false, side: T.DoubleSide }), pink = this.mat('#ff7a9c', { flatShading: false, side: T.DoubleSide });
    // Two half shells, so the mouth can really open: a blue top and a pale jaw hinged at the back.
    const half = (m, top) => { const o = new T.Mesh(new T.SphereGeometry(1, 28, 12, 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2), m); return o; };
    const upper = half(blue, true); upper.scale.set(6, 6.2, 11); g.add(upper);
    const roof = this.mesh(new T.CircleGeometry(0.97, 28).rotateX(Math.PI / 2), pink); roof.scale.set(6, 1, 11); g.add(roof);
    const jaw = g.jaw = new T.Group(); jaw.position.set(0, 0, -7); g.add(jaw);
    const lower = half(belly, false); lower.scale.set(5.9, 4.4, 10.9); lower.position.z = 7; jaw.add(lower);
    const floor = this.mesh(new T.CircleGeometry(0.97, 28).rotateX(-Math.PI / 2), pink, 0, 0, 7); floor.scale.set(5.8, 1, 10.7); jaw.add(floor); this.ball(jaw, 2.4, '#ff9db5', 0, 0.2, 12, 1, 0.4, 1.7);
    for (const k of [-1, 1]) {
      this.eye(g, 0.9, k * 4.9, 2.3, 5.2, k); const fin = this.ball(g, 3, blue, k * 6.6, -1.6, 0, 1, 0.16, 0.55); fin.rotation.z = -k * 0.45; (g.fins ||= []).push(fin);
    }
    const tail = g.tail = new T.Group(); tail.position.set(0, 1, -8.5); g.add(tail); this.ball(tail, 2.6, blue, 0, 0, -2.4, 0.85, 0.75, 2); for (const k of [-1, 1]) { const f = this.ball(tail, 2.6, blue, k * 2.4, 0.2, -8, 1.1, 0.16, 0.65); f.rotation.y = k * 0.5; }
    this.ball(g, 0.8, '#2f5aa8', 0, 6, 1, 1.2, 0.3, 1);
    g.open = 0; g.rotation.order = 'YXZ'; return g;
  }

  jelly({ x, z }, i) {
    const { T } = this, g = new T.Group(), color = ['#ff9fe0', '#a8f0ff', '#ffe08a', '#c8a8ff'][i % 4]; this.scene.add(g);
    const skin = new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45, transparent: true, opacity: 0.82, side: T.DoubleSide });
    const cap = g.cap = new T.Mesh(new T.SphereGeometry(2.8, 20, 10, 0, 7, 0, Math.PI / 2), skin); g.add(cap);
    for (const k of [-1, 1]) this.eye(g, 0.45, k * 0.9, 1.1, 2.3, k);
    g.legs = Array.from({ length: 6 }, (_, j) => { const m = this.mesh(new T.CylinderGeometry(0.16, 0.05, 5, 5).translate(0, -2.5, 0), skin, Math.cos(j * 1.05) * 1.7, 0, Math.sin(j * 1.05) * 1.7); g.add(m); return m; });
    g.home = { x, z, y: bedAt(x, z) + 8 }; g.boing = 0;
    return g;
  }

  /** The raccoon's home-made submarine. */
  submarine() {
    const { T } = this, g = new T.Group(); g.visible = false; g.rotation.order = 'YXZ'; this.scene.add(g);
    const tin = this.mat('#ff5fa2', this.smooth), trim = this.mat('#ffd23f', this.smooth);
    const hull = this.mesh(new T.CapsuleGeometry(1.5, 3, 6, 16).rotateX(Math.PI / 2), tin); g.add(hull);
    for (const z of [-1.4, 1.4]) { const r = new T.Mesh(new T.TorusGeometry(1.52, 0.13, 6, 24), trim); r.position.z = z; g.add(r); }
    // Sticking plasters over the leaks.
    for (const [x, y, z, a] of [[1.35, 0.5, 0.3, 0.6], [-1.3, 0.3, 0.9, -0.5], [0.9, 1.1, 1.9, 0.2]]) { const p = this.mesh(new T.BoxGeometry(0.2, 0.45, 1.3), this.mat('#f6dcb0'), x, y, z); p.rotation.set(a, 0, 0); g.add(p); }
    for (const k of [-1, 1]) for (const z of [-0.6, 0.6]) { const p = new T.Mesh(new T.CircleGeometry(0.42, 14), new T.MeshBasicMaterial({ color: '#bdf3ff', side: T.DoubleSide })); p.position.set(k * 1.53, 0, z); p.rotation.y = Math.PI / 2; g.add(p); }
    const coon = g.coon = this.billboard(null, 3.1, 3.1); g.moods = Object.fromEntries(['laugh', 'wow'].map((mood) => [mood, this.paint(384, 384, (c) => drawRaccoon(c, 192, 372, 325, { pose: 'cheer', mood, now: 0, tail: false, legs: false }))])); coon.material.map = g.moods.laugh; coon.position.set(0, 2.2, 0.1); g.add(coon);
    const dome = this.mesh(new T.SphereGeometry(1.75, 18, 12), new T.MeshBasicMaterial({ color: '#d8fbff', transparent: true, opacity: 0.25, depthWrite: false }), 0, 2.2, 0.1); g.add(dome);
    g.prop = new T.Group(); g.prop.position.z = 3.3; for (const r of [0, Math.PI / 2]) { const b = this.mesh(new T.BoxGeometry(2.4, 0.4, 0.1), trim); b.rotation.z = r; g.prop.add(b); } g.add(g.prop);
    return g;
  }

  // ---- moving things about, once a frame --------------------------------------------------------------
  /** `state` is what the game knows about each stop: { openedAt, at } with times in ms. `divers` is where everyone is. */
  setReef(state, divers, now, dt) {
    const t = now / 1000, ease = (k) => 1 - Math.exp(-dt * k);
    const nearest = (p) => divers.map((f) => ({ f, d: Math.hypot(f.x - p.x, f.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    const face = (g, p, k) => { if (!p) return; const want = Math.atan2(p.x - g.position.x, p.z - g.position.z), off = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)); g.rotation.y += Math.max(-k * dt, Math.min(k * dt, off)); };
    for (const [s, g] of this.chests) {
      const open = state[s.id].busy, near = nearest(s);
      g.open += ((open ? 1 : 0) - g.open) * ease(open ? 9 : 2);
      g.lid.rotation.x = -g.open * 1.9; g.rotation.z = open ? 0 : Math.max(0, Math.sin(t * 3 + s.id)) * Math.sin(t * 34) * 0.04;
      g.glow.visible = !open; g.glow.material.opacity = near && near.d < 7 ? 0.08 : 0.24 + Math.sin(t * 2 + s.id) * 0.06;
      if (near) face(g, near.f, 0.7);
    }
    const s = (kind) => state[STOPS.find((o) => o.kind === kind).id];
    { // The pug-fish holds its breath as someone comes, then lets it all out.
      const g = this.pug, o = s('pug'), since = o.at ? (now - o.at) / 1000 : 99, near = nearest(g.home), puff = o.busy ? 0 : Math.max(0, Math.min(1, (24 - (near?.d ?? 99)) / 14));
      g.puff = (g.puff || 0) + (puff - (g.puff || 0)) * ease(since < 1 ? 5 : 3); const sq = since < 1.6 ? Math.sin(since * 26) * 0.16 * (1.6 - since) : 0;
      g.body.scale.set(0.82 + g.puff * 0.42 + sq, 0.82 + g.puff * 0.42 - sq, 0.82 + g.puff * 0.3); g.mouth.scale.y = since < 1 ? 2 : 0.3; g.tongue.position.y = -2 - Math.abs(Math.sin(t * 3)) * 0.15 - (since < 1.2 ? 0.8 : 0);
      g.position.set(g.home.x, g.home.y + Math.sin(t * 0.9) * 0.6, g.home.z); g.fins.forEach((f, i) => { f.rotation.y = Math.sin(t * 7) * 0.5 * (i ? 1 : -1); }); g.tail.rotation.y = Math.sin(t * 4) * 0.4; face(g, near?.f, 1.6);
    }
    { const g = this.octo, o = s('octopus'), since = o.at ? (now - o.at) / 1000 : 99, on = since < 4, near = nearest(g.position); g.party += ((on ? 1 : 0) - g.party) * ease(4);
      g.skin.color.set('#a05ce8'); if (on) g.skin.color.setHSL((t * 0.7) % 1, 0.8, 0.62);
      g.head.rotation.z = Math.sin(t * (1 + g.party * 11)) * (0.06 + g.party * 0.12); g.head.position.y = 4.6 + Math.sin(t * 1.3) * 0.2; g.hat.position.y = 3.4 + (on ? Math.abs(Math.sin(since * 6)) * 1.6 : 0); g.mouth.scale.y = on ? 0.9 : 0.3; face(g, near?.f, 1.2); }
    { const g = this.whale, o = s('whale'), since = o.at ? (now - o.at) / 1000 : 99, near = nearest(g.position), hungry = !o.busy && near && near.d < 32;
      g.open += ((hungry ? 1 : 0) - g.open) * ease(since < 0.5 ? 16 : 2.2); g.jaw.rotation.x = g.open * 0.5 + (since > 0.3 && since < 1.6 ? Math.abs(Math.sin(since * 11)) * 0.12 : 0);
      const lift = Math.sin(t * 0.6) * 0.5; g.position.y = bedAt(g.position.x, g.position.z) + 11 + lift; g.tail.rotation.x = Math.sin(t * 1.4) * 0.22; g.fins.forEach((f, i) => { f.rotation.z = (i ? -1 : 1) * (0.45 + Math.sin(t * 1.4) * 0.25); });
      const push = since > 1.5 && since < 2.2 ? Math.sin((since - 1.5) * 4.5) * 0.12 : 0; g.scale.set(1 + push, 1 - push, 1 + push); if (!o.busy) face(g, near?.f, 0.55); }
    this.jellies.forEach((g, i) => { const beat = Math.sin(t * 2.2 + i * 2); g.boing = Math.max(0, g.boing - dt); const b = Math.sin(g.boing * 22) * g.boing * 0.4; g.position.set(g.home.x, g.home.y + Math.sin(t * 0.8 + i) * 0.8, g.home.z); g.cap.scale.set(1 + beat * 0.07 + b, 1 - beat * 0.12 - b, 1 + beat * 0.07 + b); g.legs.forEach((m, j) => { m.rotation.set(Math.sin(t * 1.8 + j) * 0.22, 0, Math.cos(t * 1.6 + j * 2) * 0.22); }); const near = nearest(g.home); face(g, near?.f, 1); });
  }
  /** Where the whale's mouth is right now. */
  mouth() { const g = this.whale, y = g.rotation.y; return { x: g.position.x + Math.sin(y) * WHALE_NOSE, y: g.position.y - 1.6, z: g.position.z + Math.cos(y) * WHALE_NOSE }; }

  setSub(r, now) {
    const g = this.sub; g.visible = !!r; if (!r) return;
    const wob = r.away || r.t > 8 ? 0.22 : 0.06;
    g.position.set(r.x, r.y, r.z); g.rotation.set(Math.sin(now / 210) * wob * 0.6, -r.heading + (r.away ? r.t * 7 : 0), Math.sin(now / 170) * wob); g.prop.rotation.z = now / 60;
    g.coon.material.map = g.moods[r.away || r.t > 8 ? 'wow' : 'laugh'];
  }

  /** `list` of { x, y, z, size }, newest last. */
  setBubbles(list) {
    const { d, bubbleMesh: m } = this, show = list.slice(-BUBBLES); d.rotation.set(0, 0, 0);
    for (let i = 0; i < BUBBLES; i++) { const o = show[i]; if (o) d.position.set(o.x, o.y, o.z); d.scale.setScalar(o && !this.inTheWay(o.x, o.z, 4) ? o.size : 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
    m.instanceMatrix.needsUpdate = true;
  }

  /** Keep the coins matching the game's list. `next` is the ones to swim to first: they're bigger. */
  syncCoins(list, now, next) {
    const live = new Set(list);
    for (const [o, m] of this.coins) if (!live.has(o)) { this.scene.remove(m); m.material.dispose(); this.coins.delete(o); }
    for (const o of list) {
      let m = this.coins.get(o);
      if (!m) { m = this.billboard(this.coinMap, 1, 1); this.scene.add(m); this.coins.set(o, m); }
      m.position.set(o.x, o.y + Math.sin(now / 420 + o.x) * 0.2, o.z);
      const s = Math.min(1, (now - o.born) / 300) * (next.has(o) ? 2.7 + Math.sin(now / 130) * 0.25 : 1.9);
      m.scale.set(s * Math.max(0.25, Math.abs(Math.cos(now / 520 + o.z))), s, 1);
      m.visible = this.cameras.every((c) => c.position.distanceTo(m.position) > 5);
    }
  }

  /** Put camera `i` behind diver `f`. `k` is how quickly it catches up (1 = at once). */
  follow(i, f, k) {
    const cam = this.cameras[i], v = forward(f.heading), dist = f.flung ? 13 : 9.6;
    const want = { x: f.x - v.x * dist, y: f.y + 3.9 - f.vy * 0.16, z: f.z - v.z * dist };
    want.y = Math.max(want.y, floorAt(want.x, want.z) + 1.4);
    if (!f.flung) want.y = Math.min(want.y, SURFACE - 0.6);   // stay under the water with him
    for (const a of ['x', 'y', 'z']) cam.position[a] = lerp(cam.position[a], want[a], k);
    cam.lookAt(this.look.set(f.x + v.x * 9, f.y + (f.flung ? 0.6 : 2.5) + f.vy * 0.3, f.z + v.z * 9)); cam.rotateZ(-f.bank * 0.12);
    const fov = 60 + Math.max(0, f.speed - 6) * 1.6;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * 0.1; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
