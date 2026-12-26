// The 3D island for Fox Flight: land, sea, trees, clouds, thermals, storms and
// the planes, drawn with three.js. No game rules in here; those are in
// scenes/plane.js. three.js is only loaded when the game is first opened.
//
// Units are roughly metres. x is east, y is up, z is south; a heading of 0 looks
// north (-z) and grows to the right.

import { INK } from './theme.js';
import { FOX_COLORS, drawFoxBack, drawRaccoon } from './cast.js';
import { sprite } from './ui.js';
import { groundAt, forward, THERMALS, STORMS, LAND_R, CLOUD_Y } from './island.js';

export const PLANE_COLORS = [{ body: '#ff5fa2', dark: '#d63a7f', trim: '#ffd23f' }, { body: '#8ac926', dark: '#5f9612', trim: '#4cc9f0' }, { body: '#9b5de5', dark: '#6f3bb5', trim: '#ff9fc8' }];
const SKY = '#9adcff';
const RIBBON = 90;         // most points in the rainbow
const VIEW = 230;          // how far you can see before the haze

const rand = (a, b) => a + Math.random() * (b - a);

/** Load three.js and build the island. Rejects if the browser can't do 3D. */
export async function createWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new FlightWorld(THREE);
}

class FlightWorld {
  constructor(THREE) {
    this.T = THREE;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.quality = 1;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 70, VIEW);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#7fb069', 2.1));
    const sun = new THREE.DirectionalLight('#fff3d0', 1.9); sun.position.set(60, 90, 40); this.scene.add(sun);
    this.spin = [];      // things that animate: (time) => void
    this.cameras = [0, 1].map(() => new THREE.PerspectiveCamera(62, 1, 0.3, VIEW + 60));
    this.land(); this.trees(); this.clouds(); this.landmarks();
    for (const t of THERMALS) this.thermal(t);
    for (const s of STORMS) this.storm(s);
    this.planes = [0, 1, 2].map((i) => this.plane(i));   // the third is the raccoon's
    this.ribbon = this.rainbow();
    this.streamers = [0, 1].map(() => [this.rainbow(), this.rainbow()]);   // off each plane's wingtips at top speed
    this.chute = this.billboard(this.paint(256, 420, (g) => drawChute(g)), 3.4, 5.6); this.chute.visible = false; this.scene.add(this.chute);
    this.items = new Map();   // game item -> mesh
    this.shapes();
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
    this.scene.add(m);
    return m;
  }

  // ---- scenery ------------------------------------------------------------------
  land() {
    const { T } = this, size = LAND_R * 2 + 40, n = 110;
    const geo = new T.PlaneGeometry(size, size, n, n); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, colors = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = groundAt(x, z);
      p.setY(i, y);
      const patch = Math.sin(x * 0.11) * Math.cos(z * 0.09);
      c.set(y < 1 ? '#f2dc9b' : y > 25 ? '#ffffff' : y > 16 ? '#a59a8c' : patch > 0.35 ? '#8fd45f' : patch < -0.35 ? '#5fb04a' : '#76c552');
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.scene.add(new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    const sea = this.mesh(new T.CircleGeometry(VIEW * 2, 40), new T.MeshLambertMaterial({ color: '#3fb8ea' }), 0, 0, 0);
    sea.rotation.x = -Math.PI / 2; this.scene.add(sea);
  }

  trees() {
    const { T } = this, spots = [];
    for (let tries = 0; spots.length < 900 && tries < 9000; tries++) {
      const x = rand(-LAND_R, LAND_R), z = rand(-LAND_R, LAND_R), y = groundAt(x, z);
      // Woods grow in clumps, away from the beach and the rocks.
      if (y < 1.8 || y > 15 || Math.sin(x * 0.07 + 1) + Math.cos(z * 0.08) < rand(-1.1, 0.9)) continue;
      spots.push({ x, y, z, s: rand(0.8, 1.7), pine: Math.sin(x * 0.05) * Math.sin(z * 0.06) > rand(-0.4, 0.4), turn: rand(0, 6) });
    }
    const pines = spots.filter((s) => s.pine), round = spots.filter((s) => !s.pine);
    const at = (list, lift) => (i, d) => { const s = list[i]; d.position.set(s.x, s.y + lift * s.s, s.z); d.scale.setScalar(s.s); d.rotation.y = s.turn; };
    this.many(new T.CylinderGeometry(0.18, 0.26, 1.4, 5), this.mat('#8b5a2b'), spots.length, at(spots, 0.6));
    const shade = (list, lift, tones) => (i, d) => { at(list, lift)(i, d); return tones[i % tones.length]; };
    const pine = ['#2f9150', '#3aa35a', '#27804a'], leaf = ['#5cc04c', '#7ed04f', '#4bae45', '#ffb347', '#ff9fc8'];
    this.many(new T.ConeGeometry(1.25, 2.2, 6), this.mat('#fff'), pines.length, shade(pines, 2.1, pine));
    this.many(new T.ConeGeometry(0.9, 1.8, 6), this.mat('#fff'), pines.length, shade(pines, 3.3, pine));
    this.many(new T.IcosahedronGeometry(1.35, 0), this.mat('#fff'), round.length, (i, d) => { at(round, 2.3)(i, d); return leaf[i % 11 === 0 ? 3 : i % 13 === 0 ? 4 : i % 3]; });
  }

  /** Puffs for one cloud, as [x, y, z, size]. */
  puffs(x, y, z, size) {
    const out = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 7; out.push([x + Math.cos(a) * size * (i ? 0.75 : 0), y + rand(-0.1, 0.25) * size, z + Math.sin(a) * size * 0.6 * (i ? 1 : 0), size * rand(0.45, 0.75)]); }
    return out;
  }
  cloudMesh(list, color, more) {
    return this.many(new this.T.IcosahedronGeometry(1, 1), this.mat(color, more), list.length, (i, d) => { const [x, y, z, s] = list[i]; d.position.set(x, y, z); d.scale.set(s, s * 0.6, s); });
  }
  clouds() {
    const list = [];
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 7), r = rand(20, 210);
      list.push(...this.puffs(Math.cos(a) * r, rand(48, 70), Math.sin(a) * r, rand(4, 9)));
    }
    this.cloudMesh(list, '#ffffff', { emissive: '#8fa9b8', emissiveIntensity: 0.5 });
  }

  landmarks() {
    const { T } = this, dress = (g, x, z, lift = 0) => { g.position.set(x, groundAt(x, z) + lift, z); this.scene.add(g); return g; };
    // A windmill on a hill.
    const mill = dress(new T.Group(), 34, 52);
    mill.add(this.mesh(new T.CylinderGeometry(1.6, 2.4, 8, 8), this.mat('#fff6e6'), 0, 4, 0), this.mesh(new T.ConeGeometry(2.2, 2.4, 8), this.mat('#e2574c'), 0, 9, 0));
    const sails = new T.Group(); sails.position.set(0, 7.6, 2.3); mill.add(sails);
    for (let i = 0; i < 4; i++) { const s = new T.Group(); s.rotation.z = (i * Math.PI) / 2; s.add(this.mesh(new T.BoxGeometry(1.1, 5, 0.15), this.mat('#ffd23f'), 0, 2.9, 0)); sails.add(s); }
    this.spin.push((t) => { sails.rotation.z = t * 0.9; });
    // Little houses by the beach.
    for (const [x, z, c] of [[8, 84, '#ff5fa2'], [15, 80, '#4cc9f0'], [21, 87, '#ffd23f'], [2, 78, '#9b5de5']]) {
      const g = dress(new T.Group(), x, z); g.rotation.y = x;
      const roof = this.mesh(new T.ConeGeometry(2.9, 2, 4), this.mat(c), 0, 3.6, 0); roof.rotation.y = Math.PI / 4;
      g.add(this.mesh(new T.BoxGeometry(3.6, 3.4, 3.6), this.mat('#fffaf0'), 0, 1.2, 0), roof);
    }
    // Hot-air balloons that bob about.
    [[-30, 26, 10, '#ff9f1c'], [55, 34, 20, '#9b5de5'], [-20, 30, -80, '#ff5fa2'], [90, 24, 60, '#8ac926']].forEach(([x, y, z, c], i) => {
      const g = new T.Group(); g.position.set(x, y, z); this.scene.add(g);
      const bag = this.mesh(new T.SphereGeometry(3.6, 10, 8), this.mat(c)); bag.scale.y = 1.15;
      const band = this.mesh(new T.CylinderGeometry(3.66, 3.66, 1.1, 10), this.mat('#fffdf6'));
      g.add(bag, band, this.mesh(new T.BoxGeometry(1.4, 1.1, 1.4), this.mat('#8b5a2b'), 0, -6, 0));
      this.spin.push((t) => { g.position.y = y + Math.sin(t * 0.5 + i * 2) * 1.6; });
    });
    // A sailing boat going round the island.
    const boat = new T.Group(); this.scene.add(boat);
    const sail = this.mesh(new T.ConeGeometry(1.8, 5, 3), this.mat('#fffdf6'), 0, 4, 0); sail.scale.z = 0.2;
    boat.add(this.mesh(new T.BoxGeometry(2, 1.1, 5), this.mat('#e2574c'), 0, 0.5, 0), sail);
    this.spin.push((t) => { const a = t * 0.03; boat.position.set(Math.cos(a) * (LAND_R + 12), 0, Math.sin(a) * (LAND_R + 12)); boat.rotation.y = -a; });
  }

  /** A tall tube of streaks that slide up or down. */
  tube(r, h, color, dir, { opacity, streaks, width }) {
    const { T } = this;
    const map = this.paint(256, 256, (g) => {
      for (let i = 0; i < streaks; i++) {
        const x = rand(0, 256), y = rand(0, 256), len = rand(40, 130), w = rand(0.6, 1) * width;
        for (const oy of [0, -256]) {   // wraps top to bottom
          const f = g.createLinearGradient(0, y + oy, 0, y + oy + len);
          f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.5, 'rgba(255,255,255,0.9)'); f.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = f; g.fillRect(x, y + oy, w, len);
        }
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping; map.repeat.set(2, h / 26);
    const m = new T.Mesh(new T.CylinderGeometry(r, r, h, 20, 1, true), new T.MeshBasicMaterial({ map, color, transparent: true, opacity, side: T.DoubleSide, depthWrite: false }));
    this.spin.push((t) => { map.offset.y = -dir * t * 0.55 % 1; });
    return m;
  }

  thermal({ x, z, r }) {
    const { T } = this, base = Math.max(0, groundAt(x, z)), h = CLOUD_Y - base;
    for (const [k, opacity] of [[1, 0.6], [0.6, 0.45]]) {
      const t = this.tube(r * k, h, '#fff0a0', 1, { opacity, streaks: 26, width: 7 }); t.position.set(x, base + h / 2, z); this.scene.add(t);
    }
    // A sunny glow on the ground, rising rings, and birds riding the warm air.
    const glow = this.mesh(new T.CircleGeometry(r, 24), new T.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.4, depthWrite: false }), x, base + 1.5, z);
    glow.rotation.x = -Math.PI / 2; this.scene.add(glow);
    const hoops = [0, 1, 2, 3].map(() => { const m = new T.Mesh(new T.TorusGeometry(r * 0.92, 0.16, 5, 28), new T.MeshBasicMaterial({ color: '#fff6c8', transparent: true, depthWrite: false })); m.rotation.x = Math.PI / 2; this.scene.add(m); return m; });
    this.spin.push((t) => hoops.forEach((m, i) => { const k = (t * 0.16 + i / 4) % 1; m.position.set(x, base + k * h, z); m.material.opacity = Math.sin(k * Math.PI) * 0.8; }));
    const wing = new T.BufferGeometry(); wing.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, -0.35, 0, 0, 0.35, 1.5, 0, 0.1]), 3)); wing.computeVertexNormals();
    const feather = new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide });
    for (let i = 0; i < 3; i++) {
      const bird = new T.Group(), a = new T.Mesh(wing, feather), b = new T.Mesh(wing, feather); b.scale.x = -1; bird.add(a, b); this.scene.add(bird);
      this.spin.push((t) => {
        const ang = t * 0.7 + i * 2.1, y = base + 10 + ((t * 1.5 + i * 11) % Math.max(8, h - 12));
        bird.position.set(x + Math.cos(ang) * r * 0.6, y, z + Math.sin(ang) * r * 0.6); bird.rotation.y = -ang;
        a.rotation.z = Math.sin(t * 7 + i) * 0.5; b.rotation.z = -a.rotation.z;
      });
    }
  }

  storm({ x, z, r }) {
    const base = Math.max(0, groundAt(x, z)), top = 40, h = top - base;
    const list = []; for (let i = 0; i < 4; i++) { const a = i * 1.6; list.push(...this.puffs(x + Math.cos(a) * r * 0.45, top + 1, z + Math.sin(a) * r * 0.45, r * 0.62)); }
    this.cloudMesh(list, '#66708c', { emissive: '#2c3350', emissiveIntensity: 0.6 });
    for (const [k, opacity] of [[0.95, 0.55], [0.55, 0.5]]) {
      const t = this.tube(r * k, h, '#4f86d8', -2.6, { opacity, streaks: 60, width: 2.4 }); t.position.set(x, base + h / 2, z); this.scene.add(t);
    }
  }

  // ---- planes -----------------------------------------------------------------------
  plane(i) {
    const { T } = this, c = PLANE_COLORS[i], g = new T.Group(); g.rotation.order = 'YXZ';
    const body = this.mesh(new T.CapsuleGeometry(0.62, 2, 4, 10), this.mat(c.body)); body.rotation.x = Math.PI / 2;
    const box = (w, h, d, color, x, y, z) => this.mesh(new T.BoxGeometry(w, h, d), this.mat(color), x, y, z);
    g.add(body, box(6.4, 0.16, 1.3, c.body, 0, 0.1, -0.35), box(2.5, 0.12, 0.75, c.trim, 0, 0.12, 1.55), box(0.12, 0.85, 0.75, c.trim, 0, 0.55, 1.6));
    for (const k of [-1, 1]) g.add(box(0.5, 0.18, 1.32, c.trim, k * 2.5, 0.1, -0.35));
    const prop = new T.Group(); prop.position.z = -1.75; prop.add(box(2.5, 0.16, 0.06, '#5a4a80', 0, 0, 0), this.mesh(new T.ConeGeometry(0.25, 0.5, 8).rotateX(-Math.PI / 2), this.mat(c.trim)));
    const blur = new T.Mesh(new T.CircleGeometry(1.25, 20), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, side: T.DoubleSide, depthWrite: false })); prop.add(blur); g.add(prop);
    // The pilot and his passenger are our own drawings, standing up inside the plane.
    const card = (map, w, h) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.05, side: T.DoubleSide }));
    const fox = i === 2 ? card(this.paint(512, 512, (x) => { x.beginPath(); x.rect(0, 0, 512, 440); x.clip(); drawRaccoon(x, 256, 560, 500, { pose: 'cheer', mood: 'laugh', now: 0, tail: false }); }), 2.8, 2.8)
      : card(this.paint(512, 512, (x) => { x.beginPath(); x.rect(0, 0, 512, 440); x.clip(); drawFoxBack(x, 256, 560, 500, { colors: FOX_COLORS[i], tail: false, now: 200 }); }), 2.5, 2.5);
    fox.position.set(0, 1.2, 0.15); g.add(fox);
    const coon = card(null, 2.7, 2.7); coon.material.dispose();
    const moods = ['laugh', 'wow'].map((mood) => new T.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, side: T.DoubleSide, map: this.paint(512, 512, (x) => drawRaccoon(x, 256, 500, 430, { pose: 'cheer', mood, now: 0 })) }));
    coon.material = moods[0]; coon.visible = false; g.add(coon);
    const shadow = new T.Mesh(new T.CircleGeometry(1.9, 18).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.35, depthWrite: false }));
    this.scene.add(g, shadow);
    return { g, prop, fox, coon, moods, shadow };
  }

  /** A ribbon that can hold up to RIBBON points of the raccoon's trail. */
  rainbow() {
    const { T } = this, geo = new T.BufferGeometry(), index = [], uv = new Float32Array(RIBBON * 4);
    for (let i = 0; i < RIBBON; i++) { uv.set([0, 0.5, 1, 0.5], i * 4); if (i) { const a = i * 2 - 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(RIBBON * 6), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(RIBBON * 8).fill(1), 4));   // the 4th number fades it out
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setIndex(index);
    const map = this.paint(224, 4, (g) => ['#ff4d6d', '#ff9f1c', '#ffe14d', '#6fdc5a', '#3fc1f5', '#5b7cfa', '#b06cf0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 4); }));
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map, vertexColors: true, transparent: true, side: T.DoubleSide, depthWrite: false, fog: false }));
    m.frustumCulled = false; m.visible = false; this.scene.add(m);
    return m;
  }
  /** Lay `ribbon` along `trail`: points { x, y, z, rx, rz, age } (rx, rz: which way is sideways), oldest first. */
  setRainbow(ribbon, trail, life, half) {
    const { geometry: g } = ribbon, p = g.attributes.position, c = g.attributes.color;
    const list = trail.slice(-RIBBON);
    ribbon.visible = list.length > 1;
    list.forEach((o, i) => {
      p.setXYZ(i * 2, o.x - o.rx * half, o.y, o.z - o.rz * half); p.setXYZ(i * 2 + 1, o.x + o.rx * half, o.y, o.z + o.rz * half);
      const a = 0.85 * Math.min(1, (life - o.age) / (life * 0.3), 0.2 + o.age * 4); c.setW(i * 2, a); c.setW(i * 2 + 1, a);
    });
    p.needsUpdate = c.needsUpdate = true;
    g.setDrawRange(0, Math.max(0, list.length - 1) * 6);
  }

  // ---- rings and stars --------------------------------------------------------------
  shapes() {
    const { T } = this;
    this.ringGeo = new T.TorusGeometry(3.6, 0.42, 8, 30);
    this.starTex = this.paint(128, 128, (g) => g.drawImage(sprite('⭐', 53), 0, 0, 128, 128));
  }
  /** Keep the meshes matching the game's list of things to collect. */
  syncItems(list, now) {
    const { T } = this, live = new Set(list);
    for (const [o, m] of this.items) if (!live.has(o)) { this.scene.remove(m); m.material.dispose(); this.items.delete(o); }
    for (const o of list) {
      let m = this.items.get(o);
      if (!m) {
        m = o.kind === 'ring' ? new T.Mesh(this.ringGeo, new T.MeshLambertMaterial({ color: '#ffd23f', emissive: '#ff9f1c', emissiveIntensity: 0.45, transparent: true }))
          : this.billboard(this.starTex, 2.6, 2.6);
        m.position.set(o.x, o.y, o.z); this.scene.add(m); this.items.set(o, m);
      }
      // Not right in front of the lens.
      m.visible = o.kind === 'ring' || this.cameras.every((c) => c.position.distanceTo(m.position) > 6);
      const grow = Math.min(1, (now - o.born) / 400);
      if (o.kind === 'ring') {
        m.rotation.y = -o.heading;
        m.scale.setScalar(grow * (o.next ? 1 + Math.sin(now / 130) * 0.05 : 1));
        m.material.emissiveIntensity = o.next ? 0.75 : 0.35; m.material.opacity = o.next ? 1 : 0.8;
      } else { const s = 2.6 * grow * (1 + Math.sin(now / 200 + o.x) * 0.08); m.scale.set(s, s, 1); m.material.rotation = Math.sin(now / 300 + o.z) * 0.2; }
    }
  }

  // ---- drawing -----------------------------------------------------------------------
  /** Put camera `i` behind flier `f`. `k` is how quickly it catches up (1 = at once). */
  follow(i, f, k) {
    const cam = this.cameras[i], v = forward(f.heading);
    const dist = 9.2, want = { x: f.x - v.x * dist, y: f.y + 3.4 - f.vy * 0.12, z: f.z - v.z * dist };
    want.y = Math.max(want.y, groundAt(want.x, want.z) + 1.6, 1.6);
    for (const a of ['x', 'y', 'z']) cam.position[a] += (want[a] - cam.position[a]) * k;
    const look = this.look ||= new this.T.Vector3();
    cam.up.set(0, 1, 0);
    cam.lookAt(look.set(f.x + v.x * 9, f.y + 1.2 + f.vy * 0.25, f.z + v.z * 9));
    cam.rotateZ(-f.bank * 0.16);
    // Everything rushes by when a rainbow speeds the plane up.
    const fov = 62 + (9 + 12 * f.charge) * f.boost;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  /** Move plane `i`'s model. `visit` is the raccoon on its wing, if she's there. */
  pose(i, f, now, visit) {
    const p = this.planes[i], wob = f.soggy > 0 ? Math.sin(now / 45) * 0.12 * Math.min(1, f.soggy) : 0;
    p.g.visible = p.shadow.visible = !!f;
    p.g.position.set(f.x, f.y + Math.sin(now / 400 + i) * 0.08, f.z);
    p.g.rotation.set(f.loop || Math.max(-0.5, Math.min(0.6, f.vy * 0.055)), -f.heading, -(f.bank * 0.75 + wob + (visit && visit.t > 0.7 ? visit.side * 0.2 : 0)));
    p.prop.rotation.z = now / 22;
    p.fox.rotation.z = Math.sin(now / 350) * 0.04;
    const gy = Math.max(0, groundAt(f.x, f.z));
    p.shadow.position.set(f.x, gy + 0.6, f.z); p.shadow.scale.setScalar(Math.max(0.35, 1 - (f.y - gy) / 70));
    p.coon.visible = !!visit;
    if (visit) {
      const land = 1 - Math.min(1, visit.t / 0.7);
      p.coon.material = p.moods[visit.wiggle.total > 0.8 ? 1 : 0];
      p.coon.position.set(visit.side * (2.3 + land * 7), 1.45 + land * land * 9 + Math.abs(Math.sin(now / 140)) * 0.18, -0.2);
      p.coon.rotation.z = Math.sin(now / 160) * 0.14;
    }
  }

  hidePlane(i) { const p = this.planes[i]; p.g.visible = p.shadow.visible = false; }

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

/** The raccoon under her pink parachute, for a tall picture. */
function drawChute(g) {
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 3;
  for (const x of [18, 85, 171, 238]) { g.beginPath(); g.moveTo(x, 125); g.lineTo(128, 214); g.stroke(); }
  g.lineWidth = 6;
  const dome = (rx, fill) => { g.beginPath(); g.ellipse(128, 125, rx, 112, 0, Math.PI, 0); g.closePath(); g.fillStyle = fill; g.fill(); };
  dome(112, '#ff5fa2'); dome(42, '#ffffff');
  g.beginPath(); g.ellipse(128, 125, 112, 112, 0, Math.PI, 0); g.closePath(); g.stroke();
  drawRaccoon(g, 128, 412, 195, { pose: 'dangle', mood: 'laugh', now: 0 });
}
