// Background worker that looks for dogs, so the games never wait for it.
// In:  { bitmap }     a square piece of the camera picture
// Out: { dogs: [{ score, x, y, w, h, face: {x, y, size} }], ms }   fractions of that square
//
// This is a classic (not module) worker because MediaPipe loads its engine with
// importScripts, which module workers don't have.

let detector, faceFinder, FACE_SIZE, FACE_CROP, faceCtx;

async function init() {
  const [{ FilesetResolver, ObjectDetector }, face] = await Promise.all([
    import('../vendor/mediapipe/vision_bundle.mjs'), import('./dogface.js'),
  ]);
  ({ FACE_SIZE, FACE_CROP } = face);
  const here = self.location.href;
  const [fileset, weights] = await Promise.all([
    FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', here).href),
    fetch(new URL('../models/dog_face.bin', here)).then((r) => { if (!r.ok) throw new Error(`dog_face.bin: HTTP ${r.status}`); return r.arrayBuffer(); }),
  ]);
  faceFinder = new face.DogFace(weights);
  faceCtx = new OffscreenCanvas(FACE_SIZE, FACE_SIZE).getContext('2d', { willReadFrequently: true });
  faceCtx.imageSmoothingQuality = 'high';
  // CPU on purpose: the graphics chip is busy with body tracking.
  detector = await ObjectDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL('../models/dog_detector.tflite', here).href, delegate: 'CPU' },
    runningMode: 'IMAGE', scoreThreshold: 0.35, maxResults: 6,
    categoryAllowlist: ['dog', 'cat'],   // a pug's flat face sometimes reads as "cat"
  });
}

function findFace(bitmap, b) {
  const side = Math.max(b.width, b.height) * FACE_CROP;
  const left = b.originX + b.width / 2 - side / 2, top = b.originY + b.height / 2 - side / 2;
  faceCtx.fillStyle = '#000'; faceCtx.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
  faceCtx.drawImage(bitmap, left, top, side, side, 0, 0, FACE_SIZE, FACE_SIZE);
  const f = faceFinder.find(faceCtx.getImageData(0, 0, FACE_SIZE, FACE_SIZE).data);
  return { x: (left + f.x * side) / bitmap.width, y: (top + f.y * side) / bitmap.height, size: (f.size * side) / bitmap.width };
}

const ready = init().then(() => postMessage({ ready: true }), (err) => postMessage({ error: String(err?.message || err) }));

onmessage = async ({ data: { bitmap } }) => {
  await ready;
  const t = performance.now();
  let dogs = [];
  try {
    dogs = (detector?.detect(bitmap).detections || []).map(({ categories: [c], boundingBox: b }) => ({
      score: c.categoryName === 'dog' ? c.score : c.score - 0.1,
      x: b.originX / bitmap.width, y: b.originY / bitmap.height, w: b.width / bitmap.width, h: b.height / bitmap.height,
      face: findFace(bitmap, b),
    }));
  } catch (err) { console.warn('Dog detection failed on a frame', err); }
  bitmap.close();
  postMessage({ dogs, ms: performance.now() - t });
};
