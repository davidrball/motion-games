// Finds the family dogs in the camera picture (for the Silly Dogs option).
//
// A dog across the room is only a few dozen pixels wide once the whole picture
// is shrunk for the detector, so we look at one square piece at a time: mostly
// along the floor, plus a close-up around each dog we already know about.
// The looking happens in a worker; this file decides where to look next and
// keeps track of which dog is which.
//
// Coordinates are fractions of the *mirrored* camera picture, like the poses.

const MIN_GAP_MS = 90;        // at most ~11 looks a second
const CROP_PX = 448;          // size the pieces are sent to the worker at
const MAX_DOGS = 4;
const SURE = 0.55;            // a dog needs one look this good (people and cushions can score up to about here)
const HITS = 2;               // ...and this many looks before we believe it
const LEAD_MS = 350;          // guess at most this far ahead for a moving dog
const FORGET_MS = 1200;       // gone this long: forget it

/** Square pieces of a vw x vh picture to search, as {x, y, side} in pixels. */
export function searchTiles(vw, vh) {
  const row = (side, y) => {
    const n = Math.max(1, Math.ceil((vw - side) / (side * 0.7)) + 1);
    return Array.from({ length: n }, (_, i) => ({ x: n === 1 ? 0 : ((vw - side) * i) / (n - 1), y, side }));
  };
  const full = Math.min(vw, vh), low = Math.round(full * 0.6);
  return [...row(low, vh - low), ...row(full, vh - full)];
}

const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

/** Put a track where the dog is now, and note how fast it's going. */
function moveTo(t, d, now) {
  const secs = (now - t.movedAt) / 1000;
  const speed = (from, to) => clamp((to - from) / secs, -0.6, 0.6);
  // Centres, not edges, so a change of box size doesn't look like running.
  const v = secs > 0.03 && secs < 1 ? { x: speed(t.box.x + t.box.w / 2, d.x + d.w / 2), y: speed(t.box.y + t.box.h / 2, d.y + d.h / 2) } : { x: 0, y: 0 };
  t.v = t.v ? { x: (t.v.x + v.x) / 2, y: (t.v.y + v.y) / 2 } : v;
  t.box = { x: d.x, y: d.y, w: d.w, h: d.h }; t.face = d.face; t.movedAt = now;
}

/** Where a known dog probably is by now: it kept trotting while we were looking. */
export function predict(t, now) {
  const secs = Math.min(LEAD_MS, now - t.movedAt) / 1000, dx = t.v.x * secs, dy = t.v.y * secs;
  return { box: { ...t.box, x: t.box.x + dx, y: t.box.y + dy }, face: { ...t.face, x: t.face.x + dx, y: t.face.y + dy } };
}

/** Who's who: matches each look's dogs to the ones already known. */
export class DogTracks {
  constructor() { this.list = []; this.nextId = 1; }

  /**
   * @param dogs boxes seen in this look: {score, x, y, w, h, face}
   * @param target the known dog this look was a close-up of, if any
   */
  see(dogs, now, target = null) {
    const free = new Set(this.list);
    for (const d of [...dogs].sort((a, b) => b.score - a.score)) {
      const near = (t) => Math.hypot(t.box.x + t.box.w / 2 - d.x - d.w / 2, t.box.y + t.box.h / 2 - d.y - d.h / 2) < 0.6 * Math.max(t.box.w, d.w);
      let track = [...free].filter((t) => overlap(t.box, d) > 0.35 || near(t)).sort((a, b) => overlap(b.box, d) - overlap(a.box, d))[0];
      if (!track) {
        // A second box on a dog we've already matched this look isn't a new dog.
        if (this.list.some((t) => overlap(t.box, d) > 0.5) || this.list.length >= MAX_DOGS) continue;
        track = { id: this.nextId++, hits: 0, best: 0, box: d, face: d.face };
        this.list.push(track);
      }
      free.delete(track);
      // Search pieces can cut a dog in half, so while close-ups are coming in, only those move it.
      if (track.hits < HITS || track === target || now - track.movedAt > 400) moveTo(track, d, now);
      track.hits++; track.best = Math.max(track.best, d.score); track.seenAt = now;
    }
    // Two tracks can end up on one dog; keep the older.
    this.list = this.list.filter((t, i) => !this.list.slice(0, i).some((o) => overlap(o.box, t.box) > 0.7));
    this.expire(now);
  }

  expire(now) { this.list = this.list.filter((t) => now - t.seenAt < FORGET_MS); }

  get believed() { return this.list.filter((t) => t.hits >= HITS && t.best >= SURE); }
}

export class DogSpotter {
  constructor() {
    this.tracks = new DogTracks();
    this.dogs = [];      // {id, box, face}, smoothed for drawing
    this.state = 'off';  // 'off' | 'loading' | 'on' | 'failed'
    this.ms = 0; this.turn = 0; this.tile = 0; this.lastLook = 0; this.busy = false; this.session = 0;
  }

  start() {
    if (this.worker) return;
    this.state = 'loading';
    const worker = this.worker = new Worker(new URL('./dog-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => {
      if (worker !== this.worker) return;
      if (data.ready) { this.state = 'on'; return; }
      if (data.error) return this.fail(data.error);
      this.busy = false; this.ms = this.ms ? this.ms * 0.9 + data.ms * 0.1 : data.ms;
      const { crop, target, vw, vh } = this.look;
      this.tracks.see(data.dogs.map((d) => fromCrop(d, crop, vw, vh)), this.lastLook, target);   // timed from when the picture was taken
    };
    worker.onerror = (e) => { if (worker === this.worker) this.fail(e.message); };
  }

  fail(why) {
    console.warn('Dog spotting is not available:', why);
    this.stop(); this.state = 'failed';
  }

  stop() {
    this.worker?.terminate(); this.worker = null;
    this.session++;
    this.state = 'off'; this.busy = false; this.dogs = []; this.tracks = new DogTracks();
  }

  /** Call every frame. Sends the next piece to the worker when it's free, and smooths the results. */
  update(video, dt, now = performance.now()) {
    if (this.state !== 'on') return;
    this.tracks.expire(now);
    if (!this.busy && now - this.lastLook > MIN_GAP_MS && video.videoWidth) this.lookAgain(video, now);

    const k = 1 - Math.exp(-dt * 10);
    this.dogs = this.tracks.believed.map((t) => {
      const old = this.dogs.find((d) => d.id === t.id);
      const at = predict(t, now);
      if (!old) return { id: t.id, ...at };
      for (const part of ['box', 'face']) for (const key in old[part]) old[part][key] += (at[part][key] - old[part][key]) * k;
      return old;
    });
  }

  lookAgain(video, now) {
    const vw = video.videoWidth, vh = video.videoHeight;
    // Take turns: a close-up of each known dog, then one search piece.
    const known = this.tracks.list;
    this.turn = (this.turn + 1) % (known.length + 1);
    const target = this.turn > 0 ? known[this.turn - 1] : null;
    let crop;
    if (target) {
      const { x, y, w, h } = predict(target, now).box;
      const side = Math.round(Math.min(vw, vh, Math.max(240, 2 * Math.max(w * vw, h * vh))));
      const cx = (1 - x - w / 2) * vw, cy = (y + h / 2) * vh;   // un-mirror
      crop = { x: clamp(cx - side / 2, 0, vw - side), y: clamp(cy - side / 2, 0, vh - side), side };
    } else {
      const tiles = searchTiles(vw, vh);
      crop = tiles[this.tile++ % tiles.length];
    }
    this.busy = true; this.lastLook = now; this.look = { crop, target, vw, vh };
    const session = this.session;
    createImageBitmap(video, Math.round(crop.x), Math.round(crop.y), crop.side, crop.side, { resizeWidth: CROP_PX, resizeHeight: CROP_PX, resizeQuality: 'medium' })
      .then((bitmap) => {
        if (session !== this.session) return bitmap.close();   // turned off meanwhile
        this.worker.postMessage({ bitmap }, [bitmap]);
      })
      .catch(() => { if (session === this.session) this.busy = false; });   // camera hiccup: try again next frame
  }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Fractions of a crop -> fractions of the whole mirrored picture. */
export function fromCrop(d, crop, vw, vh) {
  const X = (v) => (crop.x + v * crop.side) / vw, Y = (v) => (crop.y + v * crop.side) / vh;
  return {
    score: d.score,
    x: 1 - X(d.x + d.w), y: Y(d.y), w: (d.w * crop.side) / vw, h: (d.h * crop.side) / vh,
    face: { x: 1 - X(d.face.x), y: Y(d.face.y), size: (d.face.size * crop.side) / vw },   // size: fraction of the width
  };
}
