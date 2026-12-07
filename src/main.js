// Step 1: "Body check" screen. Shows the mirrored camera full screen with a
// skeleton over the player and big glowing hands, plus friendly prompts that
// help you find the right spot in the room. Games will build on this.

import { PoseTracker, BONES, LM } from './pose.js';
import { Stage } from './stage.js';

const $ = (id) => document.getElementById(id);
const stage = new Stage($('stage'));
const params = new URLSearchParams(location.search);

const settings = {
  model: params.get('model') || localStorage.getItem('model') || 'full',
  skeleton: true,
  debug: params.has('debug'),
};

let tracker = null;

// ---------------------------------------------------------------------------
// Start-up: a button press is needed so the browser allows fullscreen + sound.
async function start() {
  const btn = $('start-btn');
  btn.disabled = true;
  try {
    $('start-msg').textContent = 'Waking up the camera…';
    if (!tracker || tracker.model !== settings.model) tracker = await PoseTracker.create({ model: settings.model });
    const savedCam = localStorage.getItem('cameraId');
    try { await tracker.startCamera(savedCam || undefined); }
    catch (e) { if (savedCam) await tracker.startCamera(); else throw e; }   // saved camera unplugged
    await fillCameraList();
    $('start').classList.add('gone');
    goFullscreen();
  } catch (err) {
    console.error(err);
    $('start-msg').innerHTML = friendlyError(err);
    btn.disabled = false;
  }
}

function friendlyError(err) {
  if (location.protocol === 'file:')
    return 'Please open this with <b>play.bat</b> (the camera does not work from a file:// page).';
  if (err?.name === 'NotAllowedError')
    return 'The camera was blocked. Click the camera icon in the address bar, allow it, then press Start again.';
  if (err?.name === 'NotFoundError') return 'No camera found. Is the webcam plugged in?';
  if (err?.name === 'NotReadableError') return 'The camera is busy. Close Zoom/Teams/Camera app and press Start again.';
  return `Something went wrong: ${err?.message || err}`;
}

function goFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
}

async function fillCameraList() {
  const sel = $('camera-select');
  const cams = await PoseTracker.listCameras();
  const current = tracker.stream?.getVideoTracks()[0]?.getSettings().deviceId;
  sel.innerHTML = cams.map((c, i) => `<option value="${c.deviceId}">${c.label || `Camera ${i + 1}`}</option>`).join('');
  if (current) sel.value = current;
}

$('camera-select').addEventListener('change', async (e) => {
  localStorage.setItem('cameraId', e.target.value);
  await tracker.startCamera(e.target.value);
});

$('start-btn').addEventListener('click', start);

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'enter') { if (!$('start').classList.contains('gone')) start(); }
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : goFullscreen();
  else if (k === 'd') settings.debug = !settings.debug;
  else if (k === 's') settings.skeleton = !settings.skeleton;
  else if (k === 'm') {
    settings.model = settings.model === 'full' ? 'lite' : 'full';
    localStorage.setItem('model', settings.model);
    location.reload();
  }
});

// Show the mouse pointer while it is moving (for the parent), hide it otherwise.
let cursorTimer;
addEventListener('mousemove', () => {
  document.body.classList.add('show-cursor');
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => document.body.classList.remove('show-cursor'), 2000);
});

// ---------------------------------------------------------------------------
// Coaching: work out a friendly prompt from where the player is standing.
function coach(pose) {
  if (!pose) return 'Come and stand in front of the TV!';
  const p = pose.points;
  const visible = (i) => p[i].visibility > 0.5 && p[i].x > 0.02 && p[i].x < 0.98 && p[i].y > 0.02 && p[i].y < 0.98;
  const shoulderWidth = Math.abs(p[LM.LEFT_SHOULDER].x - p[LM.RIGHT_SHOULDER].x);
  const cx = (p[LM.LEFT_SHOULDER].x + p[LM.RIGHT_SHOULDER].x) / 2;

  if (shoulderWidth > 0.35) return 'Take a big step back!';
  if (!visible(LM.NOSE)) return 'Step back so I can see your head!';
  if (cx < 0.25 || cx > 0.75) return 'Move to the middle!';
  if (shoulderWidth < 0.06) return 'Come a bit closer!';
  if (!visible(LM.LEFT_WRIST) || !visible(LM.RIGHT_WRIST)) return 'Show me your hands! 👋';
  return '';
}

// ---------------------------------------------------------------------------
// Drawing
function drawSkeleton(ctx, pose) {
  const p = pose.points.map((pt) => ({ ...stage.toScreen(pt), v: pt.visibility }));
  const u = stage.unit;
  ctx.lineCap = 'round';
  ctx.lineWidth = u * 1.4;
  ctx.strokeStyle = 'rgba(120, 220, 255, 0.85)';
  for (const [a, b] of BONES) {
    if (p[a].v < 0.4 || p[b].v < 0.4) continue;
    ctx.beginPath(); ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y); ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (let i = 11; i < 33; i++) {
    if (p[i].v < 0.4) continue;
    ctx.beginPath(); ctx.arc(p[i].x, p[i].y, u * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  // Head: a friendly circle around the face.
  if (p[0].v > 0.4) {
    const r = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y) * 0.38;
    ctx.beginPath(); ctx.arc(p[0].x, p[0].y, r, 0, Math.PI * 2); ctx.stroke();
  }
}

// Hand trails so swipes look fun (and so you can see how fast tracking is).
const trails = { left: [], right: [] };
const HAND_COLORS = { left: '#ff5fa2', right: '#ffd23f' };

function drawHands(ctx, pose, now) {
  const u = stage.unit;
  for (const side of ['left', 'right']) {
    const trail = trails[side];
    const h = pose?.hands[side];
    if (h && h.visibility > 0.4) trail.push({ ...stage.toScreen(h), t: now });
    while (trail.length && now - trail[0].t > 180) trail.shift();
    if (trail.length > 1) {
      ctx.strokeStyle = HAND_COLORS[side];
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 1; i < trail.length; i++) {
        const k = i / trail.length;
        ctx.globalAlpha = k * 0.8;
        ctx.lineWidth = u * 4 * k;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const last = trail[trail.length - 1];
    if (last && now - last.t < 100) {
      ctx.save();
      ctx.shadowColor = HAND_COLORS[side]; ctx.shadowBlur = u * 4;
      ctx.fillStyle = HAND_COLORS[side];
      ctx.beginPath(); ctx.arc(last.x, last.y, u * 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

let lastPrompt = null, promptSince = 0;
function setPrompt(text, now) {
  // Only change the prompt after it has been stable for a moment, to avoid flicker.
  if (text !== lastPrompt) { lastPrompt = text; promptSince = now; return; }
  if (now - promptSince < 400) return;
  const el = $('prompt');
  if (text) { el.textContent = text; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!tracker?.ready) return;
  const pose = tracker.update();
  const { ctx } = stage;
  stage.drawVideo(tracker.video);
  if (pose && settings.skeleton) drawSkeleton(ctx, pose);
  drawHands(ctx, pose, now);
  setPrompt(coach(pose), now);

  $('debug').classList.toggle('hidden', !settings.debug);
  if (settings.debug) {
    const v = tracker.video;
    $('debug-text').textContent =
      `tracking ${tracker.fps.toFixed(0)} fps · model ${tracker.model} (${tracker.delegate}) · camera ${v.videoWidth}×${v.videoHeight}` +
      ` · ${pose ? 'player found' : 'no player'}`;
  }
}
requestAnimationFrame(frame);
