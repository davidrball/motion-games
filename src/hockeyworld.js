// The hockey rink in 3D, drawn with three.js: the ice, the crowd, the goal and
// the silly goalies. No game rules in here; those are in hockeyrink.js, and the
// game itself is scenes/hockey.js.

import { INK } from './theme.js';
import { drawFoxHead, drawRaccoon } from './cast.js';
import { sprite, PARTY_COLORS } from './ui.js';
import { World3D } from './world3d.js';
import { GOAL_Z, HALF_W, NET } from './hockeyrink.js';

const BACK_Z = GOAL_Z - 14, FRONT_Z = 18, MID_Z = (BACK_Z + FRONT_Z) / 2, LONG = FRONT_Z - BACK_Z;
const BITS = 90;
const rand = (a, b) => a + Math.random() * (b - a);

/** Load three.js. Rejects if the browser can't do 3D. */
export async function createHockeyWorld() {
  const THREE = await import('../vendor/three/three.module.js');
  return new HockeyWorld(THREE);
}

class HockeyWorld extends World3D {
  constructor(THREE) {
    super(THREE);
    const { scene } = this;
    scene.background = new THREE.Color('#2a2158'); scene.fog = new THREE.Fog('#3a3074', 90, 230);
    scene.add(new THREE.HemisphereLight('#ffffff', '#a8c8ff', 2.5));
    const lamp = new THREE.DirectionalLight('#fff6dd', 1.5); lamp.position.set(20, 60, 30); scene.add(lamp);
    this.cameras = [new THREE.PerspectiveCamera(58, 1, 0.3, 320)];
    this.look = new THREE.Vector3(); this.party = 0;
    this.d = new THREE.Object3D(); this.c = new THREE.Color();
    this.ice(); this.boards(); this.crowd(); this.goal(); this.keepers(); this.puckAndBits();
    this.items = new Map();
  }

  // ---- the rink ----------------------------------------------------------------------
  ice() {
    const { T } = this, S = 14, w = HALF_W * 2 * S, h = Math.round(LONG * S);
    const map = this.paint(w, h, (g) => {
      const y = (z) => (z - BACK_Z) * S, x = (v) => (v + HALF_W) * S;
      g.fillStyle = '#cfe6f6'; g.fillRect(0, 0, w, h);
      // Swirly skate marks.
      g.strokeStyle = 'rgba(120, 170, 220, 0.22)'; g.lineWidth = 2;
      for (let i = 0; i < 260; i++) { g.beginPath(); const a = rand(0, 7); g.arc(rand(0, w), rand(0, h), rand(40, 260), a, a + rand(0.3, 1.1)); g.stroke(); }
      const line = (z, color, wide) => { g.fillStyle = color; g.fillRect(0, y(z) - (wide * S) / 2, w, wide * S); };
      const ring = (cx, z, r, color) => { g.strokeStyle = color; g.lineWidth = 0.35 * S; g.beginPath(); g.arc(x(cx), y(z), r * S, 0, 7); g.stroke(); g.fillStyle = color; g.beginPath(); g.arc(x(cx), y(z), 0.6 * S, 0, 7); g.fill(); };
      for (const z of [0, -52, GOAL_Z + 20]) for (const k of [-1, 1]) ring(k * 8, z, 4.6, '#ff6b81');
      ring(0, -32, 6.5, '#4c8bf0');
      line(-32, '#ff5a72', 0.8); line(-14, '#4c8bf0', 1); line(-52, '#4c8bf0', 1); line(-80, '#4c8bf0', 1); line(GOAL_Z, '#ff5a72', 0.35);
      // The goalie's patch of ice.
      g.fillStyle = 'rgba(76, 201, 240, 0.45)'; g.strokeStyle = '#ff5a72'; g.lineWidth = 0.3 * S;
      g.beginPath(); g.arc(x(0), y(GOAL_Z), 7 * S, 0, Math.PI); g.closePath(); g.fill(); g.stroke();
      // Something to skate over in the middle.
      g.save(); g.translate(x(0), y(-66)); drawFoxHead(g, 0, 0, 4.6 * S); g.restore();
    });
    map.anisotropy = 8;
    const m = this.mesh(new T.PlaneGeometry(HALF_W * 2, LONG).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ map, emissive: '#9fc8ea', emissiveIntensity: 0.12 }), 0, 0, MID_Z);
    this.scene.add(m, this.mesh(new T.PlaneGeometry(400, 500).rotateX(-Math.PI / 2), this.mat('#3a3074'), 0, -0.3, MID_Z));
  }

  boards() {
    const { T, scene } = this;
    // Boards with silly adverts, a yellow strip at the bottom, and a rail on top.
    const ads = ['🍌', '🧀', '🐧', '🥕', '🧦', '🍩', '🦆', '🌮'];
    const advert = (n, off) => this.paint(1024, 128, (g) => {
      g.fillStyle = '#fffdf6'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#ffd23f'; g.fillRect(0, 108, 1024, 20);
      for (let i = 0; i < n; i++) { const w = 1024 / n; g.fillStyle = PARTY_COLORS[(i + off) % PARTY_COLORS.length]; g.fillRect(i * w + 8, 10, w - 16, 90); g.drawImage(sprite(ads[(i * 3 + off) % ads.length], 36), (i + 0.5) * w - 43, 12, 86, 86); }
    });
    const side = advert(8, 0); side.wrapS = T.RepeatWrapping; side.repeat.x = 3;
    const wall = (w, map, x, z, turn) => { const m = this.mesh(new T.PlaneGeometry(w, 3), new T.MeshLambertMaterial({ map, side: T.DoubleSide }), x, 1.5, z); m.rotation.y = turn; scene.add(m); const r = this.mesh(new T.BoxGeometry(w, 0.35, 0.5), this.mat('#ff5fa2'), x, 3.1, z); r.rotation.y = turn; scene.add(r); };
    wall(LONG, side, -HALF_W, MID_Z, Math.PI / 2); wall(LONG, side, HALF_W, MID_Z, -Math.PI / 2);
    wall(HALF_W * 2, advert(5, 3), 0, BACK_Z, 0);
    // Flags strung over the ice.
    const flag = new T.ConeGeometry(0.9, 1.8, 3).rotateX(Math.PI), n = 9;
    [-20, -50, -80, -108].forEach((z, j) => this.many(flag, this.mat('#fff', { emissive: '#ffffff', emissiveIntensity: 0.12 }), n, (i, d) => {
      const k = i / (n - 1) * 2 - 1; d.position.set(k * 17, 15 - (1 - k * k) * 3, z); d.scale.z = 0.25; return PARTY_COLORS[(i + j) % PARTY_COLORS.length];
    }));
  }

  /** Round little fans in rows. They bounce, more when there's a goal. */
  crowd() {
    const { T, scene } = this, seats = [];
    const row = (x, z, y, turn) => seats.push({ x, z, y, turn, s: rand(0.85, 1.2), at: rand(0, 6), color: PARTY_COLORS[Math.floor(rand(0, 6))] });
    for (let r = 0; r < 4; r++) {
      for (let z = BACK_Z; z < FRONT_Z; z += 3) for (const k of [-1, 1]) row(k * (HALF_W + 3 + r * 3), z + rand(-0.5, 0.5), 2.8 + r * 1.9, -k * Math.PI / 2);
      for (let x = -HALF_W; x <= HALF_W; x += 3) row(x + rand(-0.5, 0.5), BACK_Z - 3 - r * 3, 2.8 + r * 1.9, 0);
    }
    for (let r = 0; r < 4; r++) {
      const y = 1.6 + r * 1.9, m = this.mat(r % 2 ? '#4a3f9a' : '#54489f');
      for (const k of [-1, 1]) scene.add(this.mesh(new T.BoxGeometry(3, y * 2, LONG + 20), m, k * (HALF_W + 3 + r * 3), 0, MID_Z - 6));
      scene.add(this.mesh(new T.BoxGeometry(HALF_W * 2 + 3, y * 2, 3), m, 0, 0, BACK_Z - 3 - r * 3));
    }
    const body = new T.InstancedMesh(new T.SphereGeometry(1, 9, 7), this.mat('#fff', { flatShading: false }), seats.length);
    const eyes = new T.InstancedMesh(new T.SphereGeometry(0.17, 6, 5), new T.MeshBasicMaterial({ color: INK }), seats.length * 2);
    seats.forEach((o, i) => body.setColorAt(i, this.c.set(o.color)));
    body.frustumCulled = eyes.frustumCulled = false; scene.add(body, eyes);
    this.spin.push((t) => {
      const { d } = this, wild = this.party;
      seats.forEach((o, i) => {
        const hop = Math.abs(Math.sin(t * (2 + wild * 6) + o.at)) * (0.18 + wild * 1.5);
        d.rotation.set(0, 0, 0); d.position.set(o.x, o.y + hop, o.z); d.scale.set(o.s, o.s * (1.1 + hop * 0.12), o.s); d.updateMatrix(); body.setMatrixAt(i, d.matrix);
        for (const k of [0, 1]) {
          const a = o.turn + (k ? 0.32 : -0.32); d.position.set(o.x + Math.sin(a) * o.s * 0.97, o.y + hop + 0.3, o.z + Math.cos(a) * o.s * 0.97); d.scale.setScalar(1); d.updateMatrix(); eyes.setMatrixAt(i * 2 + k, d.matrix);
        }
      });
      body.instanceMatrix.needsUpdate = eyes.instanceMatrix.needsUpdate = true;
    });
  }

  goal() {
    const { T, scene } = this, g = this.net = new T.Group(); g.position.z = GOAL_Z; scene.add(g);
    const red = this.mat('#ff3b5c', { flatShading: false, emissive: '#ff3b5c', emissiveIntensity: 0.25 }), { half, tall, deep } = NET;
    const bar = (len, x, y, z, rx = 0, rz = 0) => { const m = this.mesh(new T.CylinderGeometry(0.24, 0.24, len, 10), red, x, y, z); m.rotation.set(rx, 0, rz); g.add(m); };
    for (const k of [-1, 1]) { bar(tall, k * half, tall / 2, 0); bar(deep, k * half, 0.2, -deep / 2, Math.PI / 2); }
    bar(half * 2, 0, tall, 0, 0, Math.PI / 2); bar(half * 2, 0, 0.2, -deep, 0, Math.PI / 2);
    const string = this.paint(128, 128, (c) => { c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 7; c.strokeRect(0, 0, 128, 128); });
    string.wrapS = string.wrapT = T.RepeatWrapping;
    const cloth = (w, h) => { const map = string.clone(); map.repeat.set(w * 1.3, h * 1.3); map.needsUpdate = true; return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, transparent: true, side: T.DoubleSide, depthWrite: false })); };
    const slope = Math.hypot(tall, deep), back = cloth(half * 2, slope); back.position.set(0, tall / 2, -deep / 2); back.rotation.x = Math.atan2(deep, tall); g.add(back);
    for (const k of [-1, 1]) {
      const s = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#dfeaff', transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false }));
      s.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([k * half, 0, 0, k * half, tall, 0, k * half, 0, -deep]), 3)); g.add(s);
    }
    this.clothBack = back;
    // The light that flashes for a goal.
    this.lamp = this.mesh(new T.SphereGeometry(0.9, 14, 10), new T.MeshBasicMaterial({ color: '#7a2036' }), 0, tall + 1.2, -deep / 2); g.add(this.lamp);
    // For the runaway goal: wheels, and a raccoon at the back driving.
    this.wheels = new T.Group(); g.add(this.wheels);
    for (const k of [-1, 1]) for (const z of [0, -deep]) this.wheels.add(this.mesh(new T.CylinderGeometry(0.8, 0.8, 0.5, 14).rotateX(Math.PI / 2), this.mat(INK), k * half, 0.7, z), this.mesh(new T.CylinderGeometry(0.35, 0.35, 0.6, 8).rotateX(Math.PI / 2), this.mat('#ffd23f'), k * half, 0.7, z));
    this.wheels.visible = false;
  }

  // ---- goalies ---------------------------------------------------------------------------
  /** A goalie drawn flat: `draw(g)` paints them in a 512 square, standing at the bottom. Pads and a stick go on top. */
  card(draw, size, { pads = true } = {}) {
    const map = (mood) => this.paint(512, 512, (g) => {
      g.lineJoin = g.lineCap = 'round';
      draw(g, mood);
      if (!pads) return;
      const slab = (x, y, w, h, fill) => { g.beginPath(); g.roundRect(x, y, w, h, 16); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); };
      for (const x of [158, 264]) { slab(x, 392, 90, 112, '#fffdf6'); g.fillStyle = '#ff5fa2'; g.fillRect(x + 6, 420, 78, 16); g.fillRect(x + 6, 456, 78, 16); }
      // The stick, and a big glove.
      g.strokeStyle = INK; g.lineWidth = 32; g.beginPath(); g.moveTo(438, 230); g.lineTo(398, 480); g.lineTo(312, 488); g.stroke();
      g.strokeStyle = '#ffb347'; g.lineWidth = 18; g.stroke();
      g.beginPath(); g.arc(78, 300, 46, 0, 7); g.fillStyle = '#4cc9f0'; g.fill(); g.strokeStyle = INK; g.lineWidth = 8; g.stroke();
    });
    const maps = { play: map('play'), oops: map('oops') }, m = this.billboard(maps.play, size, size);
    m.center.set(0.5, 0.02); m.maps = maps;
    return m;
  }

  keepers() {
    const emoji = (e, x = 256, y = 250, r = 190) => (g) => g.drawImage(sprite(e, r), x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
    /** A goalie's helmet with bars across the face. */
    const helmet = (g, x, y, r) => { g.strokeStyle = INK; g.lineWidth = 9; g.fillStyle = '#ff5fa2'; g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); };
    const coon = (g, mood) => { drawRaccoon(g, 256, 492, 420, { pose: mood === 'oops' ? 'cheer' : 'sneak', mood: mood === 'oops' ? 'wow' : 'sly', now: 0 }); };
    const peek = this.card((g, mood) => { drawRaccoon(g, 256, 500, 440, { pose: 'cheer', mood: mood === 'oops' ? 'wow' : 'laugh', now: 0 }); }, 7.5, { pads: false });
    peek.position.set(0, 2.2, -NET.deep - 0.6); peek.visible = false; this.net.add(peek); this.driver = peek;
    const k = this.cast = {
      penguin: this.card((g) => { emoji('🐧')(g); helmet(g, 256, 118, 88); }, 6),
      raccoon: this.card(coon, 7),
      octopus: this.card((g) => emoji('🐙', 256, 256, 205)(g), 8.6, { pads: false }),
      runaway: this.card((g) => { emoji('🦆')(g); }, 5.5),
      pug: this.pug(),
    };
    for (const m of Object.values(k)) { m.visible = false; this.net.add(m); }
    this.shade = this.mesh(new this.T.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new this.T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.05, 1.2); this.net.add(this.shade);
  }

  /** A pug as wide as the goal, in pads and a helmet. */
  pug() {
    const { T } = this, g = new T.Group(), s = { flatShading: false };
    const fawn = this.mat('#e6bd84', s), pale = this.mat('#f6dcb0', s), dark = this.mat('#3a2f3d', s), white = this.mat('#fffdf6', s), pink = this.mat('#ff5fa2', s);
    const round = (parent, r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = this.mesh(new T.SphereGeometry(r, 20, 14), m, x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o; };
    round(g, 3.7, fawn, 0, 3.4, 0, 1.15, 0.95, 0.75); g.belly = round(g, 3, pale, 0, 3.1, 1.1, 1.1, 0.95, 0.75);
    for (const k of [-1, 1]) {
      const pad = this.mesh(new T.BoxGeometry(2, 3, 1), white, k * 2.3, 1.5, 2.2); g.add(pad);
      for (const y of [0.9, 1.9]) g.add(this.mesh(new T.BoxGeometry(2.05, 0.4, 1.05), pink, k * 2.3, y, 2.2));
      round(g, 1.15, fawn, k * 4, 4, 0.9, 1, 1.2, 1); round(g, 1, this.mat(k > 0 ? '#ffb347' : '#4cc9f0', s), k * 4.4, 3.2, 1.8);
    }
    const head = g.head = new T.Group(); head.position.set(0, 7.4, 0.8); g.add(head);
    round(head, 2.6, fawn, 0, 0, 0, 1.12, 0.95, 0.95); round(head, 1.5, dark, 0, -0.7, 1.8, 1.15, 0.8, 0.8);
    round(head, 0.38, this.mat('#17121c', s), 0, -0.05, 2.95, 1.3, 0.8, 0.7);
    g.tongue = round(head, 0.5, this.mat('#ff7a9c', s), 0, -1.7, 2.6, 0.9, 1.1, 0.4);
    for (const k of [-1, 1]) {
      round(head, 0.78, dark, k * 1.3, 0.5, 1.9, 1, 1, 0.6); round(head, 0.62, new T.MeshBasicMaterial({ color: '#17121c' }), k * 1.35, 0.55, 2.15); round(head, 0.2, new T.MeshBasicMaterial({ color: '#fff' }), k * 1.35 + 0.18, 0.85, 2.7);
      const ear = round(head, 0.95, dark, k * 2.7, 0.9, 0.2, 0.45, 1.15, 0.85); ear.rotation.z = k * 0.5;
    }
    const hat = this.mesh(new T.SphereGeometry(2.75, 20, 10, 0, 7, 0, Math.PI / 2.6), pink, 0, 0.35, -0.15); hat.scale.x = 1.12; head.add(hat);
    return g;
  }

  /** Move the goalie. `k` comes from newKeeper(); it may be null. */
  setKeeper(k, now, dt) {
    const t = now / 1000, kind = k?.kind;
    this.net.position.x = k?.net || 0;
    this.wheels.visible = this.driver.visible = !!kind?.drives;
    this.driver.material.map = this.driver.maps[k?.down ? 'oops' : 'play'];
    for (const w of this.wheels.children) w.rotation.z = -this.net.position.x / 0.8;
    for (const [id, m] of Object.entries(this.cast)) m.visible = kind?.id === id;
    this.shade.visible = !!k;
    if (!k) return;
    const m = this.cast[kind.id], big = m.isSprite ? (m.size ||= m.scale.x) : 1;
    // down: 0 up, then counts seconds since being beaten. blown: knocked into the net by a super shot.
    const fell = Math.min(1, (k.down || 0) / (kind.fills ? 0.7 : 0.45)), drop = fell * fell, hop = k.happy > 0 ? Math.abs(Math.sin(k.happy * 9)) * 1.4 : 0;
    const wob = Math.sin(t * 2.2) * 0.06;
    m.position.set(k.x, hop + (k.blown ? Math.sin(fell * Math.PI) * 1.5 : 0), (kind.fills ? 0.4 : 1) - (k.blown || kind.fills ? drop * 2.6 : 0));
    this.shade.position.x = k.x; this.shade.scale.set(kind.fills ? 5 : big * 0.32, 1, kind.fills ? 3 : 1.3);
    if (m.isSprite) {
      m.material.map = m.maps[k.down ? 'oops' : 'play'];
      const sq = Math.sin(t * 3) * 0.02 + (k.happy > 0 ? Math.sin(k.happy * 18) * 0.06 : 0);
      m.scale.set(big * (1 - sq), big * (1 + sq), 1);
      m.material.rotation = wob + (k.lean || 0) * -0.7 + (k.down ? (k.blown ? fell * Math.PI * 2 : drop * 1.35 * (k.x > 0 ? 1 : -1)) : 0);
    } else {
      m.rotation.set(-drop * 1.45, 0, k.down ? 0 : wob + (k.jolt > 0 ? Math.sin(k.jolt * 22) * 0.16 * k.jolt : 0));
      m.head.rotation.set(Math.sin(t * 1.3) * 0.08, Math.sin(t * 0.7) * 0.3, 0);
      m.tongue.scale.y = 0.44 + Math.abs(Math.sin(t * 5)) * 0.2;
      const sq = (k.jolt > 0 ? Math.sin(k.jolt * 26) * 0.12 * k.jolt : 0) + Math.sin(t * 2) * 0.015; m.belly.scale.set(1.1 + sq, 0.95 + sq, 0.75 + sq);
    }
  }

  // ---- the puck, and bits left in the air ------------------------------------------------
  puckAndBits() {
    const { T, scene } = this;
    this.puck = new T.Group();
    this.puck.add(this.mesh(new T.CylinderGeometry(0.62, 0.62, 0.42, 20), this.mat('#1d1530', { flatShading: false })), this.mesh(new T.CylinderGeometry(0.4, 0.4, 0.44, 20), this.mat('#ff9f1c', { flatShading: false, emissive: '#ff9f1c', emissiveIntensity: 0.4 })));
    this.puckShade = this.mesh(new T.CircleGeometry(0.7, 16).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.35, depthWrite: false }), 0, 0.04, 0);
    this.bits = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, fog: false }), BITS);
    this.bits.frustumCulled = false; for (let i = 0; i < BITS; i++) this.bits.setColorAt(i, this.c.set('#fff'));
    scene.add(this.puck, this.puckShade, this.bits);
  }

  setPuck(p, now) {
    this.puck.visible = this.puckShade.visible = !!p;
    if (!p) return;
    const far = Math.max(1, Math.hypot(this.cameras[0].position.x - p.x, this.cameras[0].position.z - p.z) / 30);
    this.puck.position.set(p.x, p.y + 0.25, p.z); this.puck.scale.setScalar(far); this.puck.rotation.y = now / 90;
    this.puckShade.position.set(p.x, 0.04, p.z); this.puckShade.scale.setScalar(far);
  }

  /** Snow, sparks and fire: `list` of { x, y, z, age, life, size, color }, newest last. */
  setBits(list) {
    const { d, c, bits: m } = this, show = list.slice(-BITS);
    d.rotation.set(0, 0, 0);
    for (let i = 0; i < BITS; i++) {
      const o = show[i];
      if (o) { d.position.set(o.x, o.y, o.z); m.setColorAt(i, c.set(o.color)); }
      d.scale.setScalar(o ? o.size * Math.max(0, 1 - o.age / o.life) : 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }

  // ---- things on the ice --------------------------------------------------------------------
  picture(e, size) { return this.billboard((this.maps ||= {})[e] ||= this.paint(256, 256, (g) => g.drawImage(sprite(e, 106), 0, 0, 256, 256)), size, size); }

  makeItem(o) {
    const { T } = this;
    if (o.kind === 'star') { const m = this.picture('⭐', 2.6); m.position.y = 1.8; return m; }
    if (o.kind === 'boost') {
      const map = (this.maps ||= {}).boost ||= this.paint(256, 256, (g) => {
        g.fillStyle = '#ff9f1c'; g.beginPath(); g.roundRect(6, 6, 244, 244, 40); g.fill(); g.lineJoin = g.lineCap = 'round';
        for (const y of [80, 140, 200]) for (const [c, w] of [[INK, 40], ['#ffe14d', 24]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(66, y); g.lineTo(128, y - 42); g.lineTo(190, y); g.stroke(); }
      });
      return this.mesh(new T.PlaneGeometry(4.6, 5.4).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map, transparent: true }), 0, 0.06, 0);
    }
    const g = new T.Group();
    if (o.kind === 'penguin') { const m = this.picture('🐧', 3.4); m.center.set(0.5, 0.08); g.add(m); g.pic = m; return g; }
    const snow = this.mat('#ffffff', { flatShading: false, emissive: '#cfe6ff', emissiveIntensity: 0.25 }), ink = new T.MeshBasicMaterial({ color: INK });
    for (const [r, y] of [[1.3, 1], [0.95, 2.6], [0.7, 3.8]]) g.add(this.mesh(new T.SphereGeometry(r, 14, 10), snow, 0, y, 0));
    for (const k of [-1, 1]) g.add(this.mesh(new T.SphereGeometry(0.1, 6, 5), ink, k * 0.25, 4, 0.63));
    g.add(this.mesh(new T.ConeGeometry(0.14, 0.9, 7).rotateX(Math.PI / 2), this.mat('#ff8a2b'), 0, 3.8, 0.95), this.mesh(new T.CylinderGeometry(0.5, 0.55, 0.8, 12), ink, 0, 4.75, 0), this.mesh(new T.CylinderGeometry(0.85, 0.85, 0.12, 14), ink, 0, 4.4, 0));
    return g;
  }

  /** Keep the models matching the game's list of things on the ice. */
  syncItems(list, now) {
    const live = new Set(list);
    for (const [o, m] of this.items) if (!live.has(o)) {
      this.scene.remove(m); this.items.delete(o);
      const pictures = new Set(Object.values(this.maps || {}));
      m.traverse((q) => { if (!q.isSprite) q.geometry?.dispose(); if (q.material && !pictures.has(q.material)) q.material.dispose(); });
    }
    for (const o of list) {
      let m = this.items.get(o);
      if (!m) { m = this.makeItem(o); this.items.set(o, m); this.scene.add(m); }
      m.position.x = o.x; m.position.z = o.z;
      if (o.kind === 'star') { m.position.y = 1.8 + Math.sin(now / 250 + o.z) * 0.2; m.material.rotation = Math.sin(now / 300 + o.z) * 0.2; }
      else if (m.pic) m.pic.material.rotation = o.hit ? now / 90 : Math.sin(now / 220 + o.z) * 0.12;
      if (o.kind === 'penguin') m.position.y = o.y || 0;
    }
  }

  /** Flash the light, shake the net and get the crowd going. `goal` is seconds since a goal, or null. */
  celebrate(goal, now, dt) {
    const on = goal !== null && goal < 4;
    this.party += ((on ? 1 : 0) - this.party) * Math.min(1, dt * 3);
    this.lamp.material.color.set(on && Math.floor(now / 140) % 2 ? '#ffef9a' : on ? '#ff2b4a' : '#7a2036');
    this.lamp.scale.setScalar(on ? 1.3 : 1);
    this.clothBack.position.z = -NET.deep / 2 - (on && goal < 0.8 ? Math.sin(goal * 25) * (0.8 - goal) : 0);
  }

  aimCamera(at, look, k, fov = 58) {
    const cam = this.cameras[0];
    for (const a of ['x', 'y', 'z']) { cam.position[a] += (at[a] - cam.position[a]) * k; this.look[a] += (look[a] - this.look[a]) * k; }
    cam.lookAt(this.look);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
