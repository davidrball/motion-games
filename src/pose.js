// Webcam + MediaPipe pose tracking, shared by every game.
//
// Usage:
//   const tracker = await PoseTracker.create({ model: 'full' });
//   await tracker.startCamera();
//   const pose = tracker.update();   // call once per animation frame
//
// All landmark coordinates returned by update() are normalised to the
// *mirrored* camera image (0..1, x grows to the player's right as they see
// themselves on the TV), and smoothed with a One Euro filter so fast hand
// swipes stay responsive while still-standing jitter is removed.
//
// Frames where the skeleton is plainly impossible for someone standing up
// (torso lying sideways or upside down) are thrown away. If that keeps
// happening, MediaPipe is told to look for the player from scratch: once its
// tracker has latched onto a wrong pose, it keeps cropping and rotating each
// new frame to match that wrong pose, so the mistake feeds itself.

import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { PlayerLock, measure } from './lock.js';

// MediaPipe BlazePose landmark indices we care about.
export const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13, RIGHT_ELBOW: 14,
  LEFT_WRIST: 15, RIGHT_WRIST: 16,
  LEFT_INDEX: 19, RIGHT_INDEX: 20,
  LEFT_HIP: 23, RIGHT_HIP: 24,
  LEFT_KNEE: 25, RIGHT_KNEE: 26,
  LEFT_ANKLE: 27, RIGHT_ANKLE: 28,
  LEFT_FOOT: 31, RIGHT_FOOT: 32,
};

// Pairs of landmarks to draw as "bones".
export const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],          // torso
  [11, 13], [13, 15], [12, 14], [14, 16],          // arms
  [15, 19], [16, 20],                              // hands
  [23, 25], [25, 27], [24, 26], [26, 28],          // legs
  [27, 31], [28, 32],                              // feet
];

// ---------------------------------------------------------------------------
// One Euro filter (Casiez et al. 2012): low lag when moving fast, smooth when
// moving slowly. Exactly what we want for swiping hands.
class LowPass {
  constructor() { this.y = null; }
  filter(x, a) { this.y = this.y === null ? x : a * x + (1 - a) * this.y; return this.y; }
}
class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.02, dCutoff = 1.0) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.x = new LowPass(); this.dx = new LowPass(); this.lastT = null; this.lastX = null;
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.lastT === null) { this.lastT = t; this.lastX = x; this.dx.y = 0; return this.x.filter(x, 1); }
    const dt = Math.max(1e-3, t - this.lastT);
    const dxRaw = (x - this.lastX) / dt;
    const edx = this.dx.filter(dxRaw, OneEuro.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    this.lastT = t; this.lastX = x;
    return this.x.filter(x, OneEuro.alpha(cutoff, dt));
  }
  reset() { this.x.y = null; this.dx.y = null; this.lastT = null; this.lastX = null; }
}

/** Reject with an error named `name` if `promise` hasn't settled in `ms`. */
function withTimeout(promise, ms, name) {
  let timer;
  const timeout = new Promise((_, fail) => {
    timer = setTimeout(() => fail(Object.assign(new Error(name), { name })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Sanity check. Every game is played standing, so the line from mid-shoulders
// down to mid-hips should point roughly down the screen. Reaching or leaning
// to one side tilts it a little; a "sideways kid" tilts it ~90 degrees.
const MAX_TORSO_TILT = 60 * Math.PI / 180;
// A reset rebuilds MediaPipe's graph, and the next frame after it is slow (it
// warms the model up again), so only do it once the skeleton has been nonsense
// for a few frames, and not over and over if it stays confused.
const BAD_FRAMES_BEFORE_RESET = 6;   // ~0.2 s at 30 fps
const RESET_COOLDOWN_MS = 3000;
const TRACKING_CONFIDENCE = 0.7;     // above MediaPipe's 0.5: re-detect more readily

/**
 * True if the raw (unmirrored, 0..1) landmarks could be a person standing up.
 * aspect = video width / height, so the angle is measured in real pixels.
 * Exported for tests.
 */
export function plausibleTorso(raw, aspect = 16 / 9) {
  const ls = raw[LM.LEFT_SHOULDER], rs = raw[LM.RIGHT_SHOULDER];
  const lh = raw[LM.LEFT_HIP], rh = raw[LM.RIGHT_HIP];
  // If the hips are hidden (very close to the camera) we can't judge: allow it.
  if (Math.max(lh.visibility ?? 1, rh.visibility ?? 1) < 0.3) return true;
  const dx = ((lh.x + rh.x) - (ls.x + rs.x)) / 2 * aspect;
  const dy = ((lh.y + rh.y) - (ls.y + rs.y)) / 2;   // positive = hips below shoulders
  if (dy <= 0) return false;
  return Math.atan2(Math.abs(dx), dy) <= MAX_TORSO_TILT;
}

export class PoseTracker {
  static async create({ model = 'full', delegate = 'GPU' } = {}) {
    const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
    const modelAssetPath = new URL(`../models/pose_landmarker_${model}.task`, import.meta.url).href;
    let landmarker;
    try {
      landmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: TRACKING_CONFIDENCE,
      });
    } catch (err) {
      if (delegate !== 'GPU') throw err;
      console.warn('GPU pose tracking failed, falling back to CPU', err);
      return PoseTracker.create({ model, delegate: 'CPU' });
    }
    const t = new PoseTracker(landmarker);
    t.model = model; t.delegate = delegate;
    return t;
  }

  constructor(landmarker) {
    this.landmarker = landmarker;
    this.video = document.createElement('video');
    this.video.playsInline = true; this.video.muted = true; this.video.autoplay = true;
    this.lock = new PlayerLock();   // who the players are (see lock.js)
    this.candidates = [];      // everyone MediaPipe saw this frame, players or not (mirrored, unsmoothed)
    this.maxPlayers = 1;
    this.floorPoses = false;   // yoga: bodies can be sideways or upside down, so don't throw those frames away
    this.slots = [];           // one per tracked person, kept stable across frames
    this.lastVideoTime = -1;
    this.pose = null;          // the main player's smoothed pose (or null)
    this.poses = [];           // everyone being tracked, each with an .id (slot number)
    this.fps = 0; this._fpsT = performance.now(); this._fpsN = 0;
    this.rejected = 0;         // impossible frames thrown away (shown in the D panel)
    this.resets = 0;           // times we made MediaPipe look for the player again
    this.lastResetMs = 0;      // how long the last reset stalled the game, in ms
    this._lastReset = -Infinity;
    this._badRun = 0;          // frames in a row where a player was missing because of a rejected pose
  }

  /**
   * Make MediaPipe forget what it was tracking and run its person detector on
   * the next frame. Setting any option rebuilds its graph, which clears the
   * tracker's memory of the last pose (the model file stays loaded).
   */
  resetTracking() {
    const t0 = performance.now();
    this._lastReset = t0;
    this.resets++;
    this._resetCost = 0;
    Promise.resolve(this.landmarker.setOptions({ minTrackingConfidence: TRACKING_CONFIDENCE }))
      .then(() => { this._resetCost = performance.now() - t0; this._timeNextDetect = true; },
            (err) => console.warn('Pose tracker reset failed', err));
  }

  /**
   * 1 or 2 players. With lock-on, MediaPipe looks for one extra person so it
   * keeps following the player when someone else walks into the picture
   * (otherwise it might swap to them). Each extra person costs a little speed.
   */
  async setPlayers(n) {
    this.maxPlayers = n;
    await this.landmarker.setOptions({ numPoses: n + (this.lock.enabled ? 1 : 0) });
    this.slots = []; this.poses = []; this.pose = null;
    this.lock.clear();
  }

  /** Lock-on on/off (L key). Off is the old behaviour: track the closest people. */
  async setLock(on) {
    this.lock.enabled = on;
    await this.setPlayers(this.maxPlayers);
  }

  /** Make `candidate` (from this.candidates) player `i`, e.g. from the setup box. */
  lockOn(i, candidate, calib = null) {
    this.lock.set(i, candidate.det, performance.now(), calib);
    this.slots = [];   // start each player's smoothing fresh on their new body
  }

  async startCamera(deviceId) {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    const video = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' };
    Object.assign(video, { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } });
    // A webcam that's stuck (held by another app, or a driver that needs a
    // replug) can leave these waiting forever with no error, so give up after
    // a while and say so instead of sitting on "Waking up the camera…".
    console.info('[camera] asking for', deviceId ? 'the saved camera' : 'the default camera');
    const request = navigator.mediaDevices.getUserMedia({ video, audio: false });
    try {
      this.stream = await withTimeout(request, 10000, 'CameraTimeout');
    } catch (err) {
      // If the camera does turn up after we gave up, let it go again.
      request.then((s) => s.getTracks().forEach((t) => t.stop()), () => {});
      throw err;
    }
    try {
      this.video.srcObject = this.stream;
      await withTimeout(this.video.play(), 8000, 'CameraNoFrames');
      await withTimeout(new Promise((ok) => {
        const check = () => (this.ready ? ok() : requestAnimationFrame(check));
        check();
      }), 8000, 'CameraNoFrames');
    } catch (err) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      throw err;
    }
    console.info('[camera] streaming', `${this.video.videoWidth}x${this.video.videoHeight}`);
    this.slots = [];
    return this.stream;
  }

  static async listCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  get ready() { return this.video.readyState >= 2 && this.video.videoWidth > 0; }

  /** Run detection on the newest camera frame. Returns the main player's smoothed pose or null. */
  update() {
    if (!this.ready) return this.pose;
    const v = this.video;
    if (v.currentTime === this.lastVideoTime) return this.pose;   // no new frame yet
    this.lastVideoTime = v.currentTime;

    const now = performance.now();
    const result = this.landmarker.detectForVideo(v, now);
    if (this._timeNextDetect) {   // first frame after a reset: count its warm-up too
      this._timeNextDetect = false;
      this.lastResetMs = this._resetCost + performance.now() - now;
    }
    this._fpsN++;
    if (now - this._fpsT > 1000) { this.fps = (this._fpsN * 1000) / (now - this._fpsT); this._fpsN = 0; this._fpsT = now; }

    // Match each detected person to the slot they were in last frame (nearest
    // shoulders), so player 1 stays player 1 even if the model lists them second.
    // Impossible poses (torso sideways or upside down) are dropped before
    // anything else sees them, so they can't move the lock-on anchors either.
    const aspect = v.videoWidth / v.videoHeight;
    const seen = (result.landmarks || []).map((raw, i) => ({ raw, world: result.worldLandmarks?.[i] || null, ...measure(raw, this.floorPoses ? aspect : 0) }));
    const everyone = this.floorPoses ? seen : seen.filter((d) => plausibleTorso(d.raw, aspect));
    this.rejected += seen.length - everyone.length;
    // Only re-detect when a player is missing because of it. Someone lying on
    // the sofa in the background is rejected every frame, but shouldn't cause
    // a reset as long as the players themselves are fine.
    if (everyone.length < seen.length && everyone.length < this.maxPlayers) this._badRun++;
    else this._badRun = 0;
    this.candidates = everyone.map((det) => ({ det, points: det.raw.map((p) => ({ x: 1 - p.x, y: p.y, visibility: p.visibility ?? 1 })) }));
    const dets = this.lock.select(everyone, this.maxPlayers, now);   // lock-on: only the players
    const used = new Set();
    for (const slot of this.slots) {
      let best = -1, bestD = 0.3;
      dets.forEach((d, i) => {
        if (used.has(i) || !slot.pose) return;
        const dd = Math.hypot(d.cx - slot.cx, d.cy - slot.cy);
        if (dd < bestD) { bestD = dd; best = i; }
      });
      slot.det = best >= 0 ? dets[best] : null;
      if (best >= 0) used.add(best);
    }
    dets.forEach((d, i) => {
      if (used.has(i)) return;
      let slot = this.slots.find((s) => !s.pose && !s.det);
      if (!slot && this.slots.length < this.maxPlayers) { slot = { id: this.slots.length, lost: 0 }; this.slots.push(slot); }
      if (!slot) return;
      slot.det = d; slot.filters = Array.from({ length: 33 }, () => [new OneEuro(), new OneEuro()]);
    });

    const t = now / 1000;
    for (const slot of this.slots) {
      // A player whose pose was rejected has no detection this frame: their last
      // good pose stays on screen briefly, and nothing bad reaches the filters.
      if (!slot.det) {
        if (++slot.lost > 8) slot.pose = null;
        continue;
      }
      slot.lost = 0; slot.cx = slot.det.cx; slot.cy = slot.det.cy;
      const points = slot.det.raw.map((p, i) => ({
        x: slot.filters[i][0].filter(1 - p.x, t),     // mirror so it feels like a mirror
        y: slot.filters[i][1].filter(p.y, t),
        visibility: p.visibility ?? 1,
      }));
      // `raw` is the same without the smoothing, for quick movements like a golf swing.
      const raw = slot.det.raw.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 }));
      // `world` is MediaPipe's 3D guess in metres, not mirrored, smaller z = nearer the camera (see punch.js).
      slot.pose = { id: slot.id, points, raw, world: slot.det.world, time: now, hands: handPoints(points) };
      slot.det = null;
    }
    if (this._badRun >= BAD_FRAMES_BEFORE_RESET && now - this._lastReset > RESET_COOLDOWN_MS) {
      this._badRun = 0;
      this.resetTracking();
    }
    this.poses = this.slots.filter((s) => s.pose).map((s) => s.pose);
    // The main player is the biggest (closest) person.
    const size = (p) => Math.abs(p.points[LM.LEFT_SHOULDER].x - p.points[LM.RIGHT_SHOULDER].x);
    this.pose = this.poses.reduce((a, p) => (!a || size(p) > size(a) ? p : a), null);
    return this.pose;
  }
}

/**
 * The "cursor" for each hand: a point a little past the wrist toward the
 * fingers, which is where a kid's hand actually is on screen.
 * After mirroring, the player's right hand appears on the right of the screen.
 */
function handPoints(p) {
  const hand = (wrist, index, elbow, shoulder) => {
    const w = p[wrist], f = p[index], e = p[elbow], sh = p[shoulder];
    if (w.visibility > 0.35) {
      // Normal case: between wrist and fingertip, nudged a little further along the forearm.
      const dx = w.x - e.x, dy = w.y - e.y;
      return { x: (w.x + f.x) / 2 + dx * 0.15, y: (w.y + f.y) / 2 + dy * 0.15, visibility: w.visibility };
    }
    if (e.visibility > 0.5 && sh.visibility > 0.5) {
      // Wrist lost (often an outstretched arm near the edge of the frame or against a
      // busy background). Arms reaching for something are nearly straight, so carry
      // the upper-arm line on past the elbow to guess where the hand is.
      const dx = e.x - sh.x, dy = e.y - sh.y;
      return { x: e.x + dx * 1.15, y: e.y + dy * 1.15, visibility: 0.5, estimated: true };
    }
    return { x: w.x, y: w.y, visibility: w.visibility };
  };
  return {
    left: hand(LM.LEFT_WRIST, LM.LEFT_INDEX, LM.LEFT_ELBOW, LM.LEFT_SHOULDER),
    right: hand(LM.RIGHT_WRIST, LM.RIGHT_INDEX, LM.RIGHT_ELBOW, LM.RIGHT_SHOULDER),
  };
}
