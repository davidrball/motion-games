// App shell: start screen, camera + pose tracking, the frame loop, keyboard
// shortcuts, and switching between screens ("scenes").
//
// A scene is an object with: enter(), update(dt, now, pose), draw(ctx, now, pose),
// and optionally onKey(key) and exit().

import { PoseTracker } from './pose.js';
import { Stage } from './stage.js';
import { Hands } from './hands.js';
import { Mouse } from './mouse.js';
import { FULL } from './swing.js';
import { PromptBox, coachState } from './coach.js';
import { unlockAudio } from './audio.js';
import { music, SCENE_SONGS } from './music.js';
import { BodyCheck } from './scenes/bodycheck.js';
import { FruitGame } from './scenes/fruit.js';
import { GoalieGame } from './scenes/goalie.js';
import { drawTitle } from './scenes/title.js';
import { Menu } from './scenes/menu.js';
import { BubbleGame } from './scenes/bubbles.js';
import { RunGame } from './scenes/run.js';
import { PlaneGame } from './scenes/plane.js';
import { ScubaGame } from './scenes/scuba.js';
import { JungleGame } from './scenes/jungle.js';
import { PlaygroundGame } from './scenes/playground.js';
import { SpellGame } from './scenes/spell.js';
import { NumberGame } from './scenes/numbers.js';
import { SoundGame } from './scenes/sounds.js';
import { BowlingGame } from './scenes/bowling.js';
import { GolfGame } from './scenes/golf.js';
import { HockeyGame } from './scenes/hockey.js';
import { TennisGame } from './scenes/tennis.js';
import { BalloonGame } from './scenes/balloon.js';
import { BoxingTest } from './scenes/boxing.js';
import { FreezeGame } from './scenes/freeze.js';
import { YogaGame } from './scenes/yoga.js';
import { Credits } from './scenes/credits.js';
import { StickerBook } from './scenes/stickerbook.js';
import { Stickers } from './stickers.js';
import { SetupScene } from './scenes/setup.js';
import { PhotoBooth } from './photo.js';
import { DogShow } from './dogshow.js';
import { HoldButton, label, CORNER } from './ui.js';
import { Wipe } from './wipe.js';
import { drawHowTo, sayHowTo } from './howto.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Pose models, fastest to most accurate. M steps through them; so does the D panel.
const MODELS = ['lite', 'full', 'heavy'];

const app = {
  stage: new Stage($('stage')),
  prompt: new PromptBox($('prompt')),
  tracker: null,
  settings: {
    model: [params.get('model'), localStorage.getItem('model')].find((m) => MODELS.includes(m)) || 'full',
    skeleton: true,
    players: Number(localStorage.getItem('players')) === 2 ? 2 : 1,
    debug: params.has('debug'),
  },
  scene: null,
  poses: [],
  pose: null,
};
app.hands = new Hands(app.stage);
app.mouse = app.hands.mouse = new Mouse(app.stage);
if (params.has('debug')) window.app = app;   // handy in the browser console
app.photos = new PhotoBooth(app.stage);
app.stickers = new Stickers();
app.dogs = new DogShow(app);
app.hands.reach = localStorage.getItem('reach') !== '0';

app.setPlayers = async (n) => {
  app.settings.players = n;
  localStorage.setItem('players', String(n));
  if (app.tracker) await app.tracker.setPlayers(n);
  app.setupSkipped = false;   // new players: do the setup box again
};

const SCENES = {
  menu: () => new Menu(app),
  fruit: () => new FruitGame(app),
  goalie: () => new GoalieGame(app),
  bubbles: () => new BubbleGame(app),
  run: () => new RunGame(app),
  plane: () => new PlaneGame(app),
  scuba: () => new ScubaGame(app),
  jungle: () => new JungleGame(app),
  playground: () => new PlaygroundGame(app),
  spell: () => new SpellGame(app),
  numbers: () => new NumberGame(app),
  sounds: () => new SoundGame(app),
  bowling: () => new BowlingGame(app),
  golf: () => new GolfGame(app),
  hockey: () => new HockeyGame(app),
  tennis: () => new TennisGame(app),
  balloon: () => new BalloonGame(app),
  freeze: () => new FreezeGame(app),
  yoga: () => new YogaGame(app),
  boxing: () => new BoxingTest(app),
  check: () => new BodyCheck(app),
  credits: () => new Credits(app),
  stickers: () => new StickerBook(app),
  setup: () => new SetupScene(app),
};
const sceneCache = {};

// Hold-to-quit button in the top-left corner of every game: back to the menu.
// It needs a longer hold than other buttons so it doesn't fire by accident.
const quitBtn = new HoldButton({ emoji: '🏠', text: 'Quit', ...CORNER, holdMs: 1800, onSelect: () => setScene('menu') });
app.quitBtn = quitBtn;   // so a game can tell when someone is reaching for it
app.setScene = (name, opts) => setScene(name, opts);

// Games get the "step into the box" setup first, unless the players already
// did it and are still in view (so it doesn't come back every game).
const NO_SETUP = new Set(['menu', 'check', 'setup', 'credits', 'stickers']);
const SETUP_MEMORY_MS = 20000;
function needsSetup() {
  const lock = app.tracker?.lock;
  if (!lock?.enabled || app.setupSkipped) return false;
  const now = performance.now();
  for (let i = 0; i < app.settings.players; i++) {
    const a = lock.anchors[i];
    if (!a?.calib || now - a.seenAt > SETUP_MEMORY_MS) return true;
  }
  return false;
}

const wipe = new Wipe();
let howToAt = 0;   // when the current screen came into view
let howToSaid = true;

/** Change screen, with a wipe. `covered` starts from a dark screen (nothing to close over). */
function setScene(name, { skipSetup = false, covered = false } = {}) {
  wipe.start(() => showScene(name, skipSetup), performance.now(), { covered });
}

function showScene(name, skipSetup) {
  if (!SCENES[name]) name = 'menu';
  if (!skipSetup && !NO_SETUP.has(name) && needsSetup()) {
    (sceneCache.setup ||= SCENES.setup()).next = name;
    name = 'setup';
  }
  app.scene?.exit?.();
  app.scene = sceneCache[name] ||= SCENES[name]();
  app.sceneName = name;
  document.body.dataset.scene = name;
  if (name === 'menu') window.speechSynthesis?.cancel();   // don't carry on explaining a game we've left
  // Each screen has its own song; a scene can pick one with `music = 'name'` (or null for none).
  music.scene = name;
  music.play('music' in app.scene ? app.scene.music : (name in SCENE_SONGS ? SCENE_SONGS[name] : 'play'));
  app.scene.enter();
  quitBtn.reset();
  howToAt = performance.now() + 250; howToSaid = false;
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
}

// ---------------------------------------------------------------------------
// Start-up: a button press is needed so the browser allows fullscreen + sound.
const fontReady = document.fonts.load('600 40px Fredoka').catch(() => {});   // some icons are drawn with it
async function start() {
  const btn = $('start-btn');
  if (btn.disabled) return;
  btn.disabled = true;
  unlockAudio();
  try {
    await fontReady;
    $('start-msg').textContent = 'Waking up the camera…';
    if (!app.tracker) app.tracker = await PoseTracker.create({ model: app.settings.model });
    console.info('[start] pose model ready:', app.tracker.model, app.tracker.delegate);
    app.tracker.lock.enabled = localStorage.getItem('lock') !== '0';
    await app.tracker.setPlayers(app.settings.players);
    app.hands.calibFor = (pose) => app.tracker.lock.calibFor(pose);
    const savedCam = localStorage.getItem('cameraId');
    try { await app.tracker.startCamera(savedCam || undefined); }
    catch (e) {   // saved camera unplugged or stuck: try the default one
      if (!savedCam) throw e;
      console.warn('[start] saved camera failed, trying the default one', e);
      await app.tracker.startCamera();
    }
    await fillCameraList();
    $('start').classList.add('gone');
    goFullscreen();
    keepAwake();
    if (localStorage.getItem('dogs') === '1') app.dogs.set(true);
    setScene(location.hash.slice(1) || 'menu', { covered: true });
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
  if (err?.name === 'NotReadableError' || err?.name === 'AbortError')
    return 'The camera is busy. Close anything else using it (another game tab or window, Zoom, Teams, the Camera app), then press Start again.';
  if (err?.name === 'CameraTimeout' || err?.name === 'CameraNoFrames')
    return "The camera isn't answering. Close anything else that might be using it (Zoom, Teams, the Camera app, another game tab), then press Start again. If it still won't start, unplug and replug the webcam, or restart the laptop.";
  return `Something went wrong: ${err?.message || err}`;
}

// Keep the screen from going to sleep while the game is open (Screen Wake Lock API).
// The browser drops the lock when the tab is hidden, so take it again when it's visible.
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (err) {
    console.warn('Could not keep the screen awake', err);
  }
}
document.addEventListener('visibilitychange', () => { if (app.tracker) keepAwake(); });

function goFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
}

async function fillCameraList() {
  const sel = $('camera-select');
  const cams = await PoseTracker.listCameras();
  const current = app.tracker.stream?.getVideoTracks()[0]?.getSettings().deviceId;
  sel.innerHTML = cams.map((c, i) => `<option value="${c.deviceId}">${c.label || `Camera ${i + 1}`}</option>`).join('');
  if (current) sel.value = current;
}

$('camera-select').addEventListener('change', async (e) => {
  localStorage.setItem('cameraId', e.target.value);
  await app.tracker.startCamera(e.target.value);
});
// Switching model reloads the page: it's simplest, and the choice is remembered.
// (location.reload, not location.replace: the URL usually ends in #menu, and
// "going" to the same URL with a #hash just scrolls instead of reloading.)
function setModel(model) {
  localStorage.setItem('model', model);
  const url = new URL(location.href);
  if (url.searchParams.has('model')) {   // otherwise ?model= would override the new choice
    url.searchParams.delete('model');
    history.replaceState(history.state, '', url);
  }
  location.reload();
}
$('model-select').value = app.settings.model;
$('model-select').addEventListener('change', (e) => setModel(e.target.value));
$('start-btn').addEventListener('click', start);

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const started = $('start').classList.contains('gone');
  if (k === ' ' || k === 'enter') { if (!started) start(); return; }
  if (k === 'f') return document.fullscreenElement ? document.exitFullscreen() : goFullscreen();
  if (k === 'd') { app.settings.debug = !app.settings.debug; return; }
  if (k === 'm') {
    return setModel(MODELS[(MODELS.indexOf(app.settings.model) + 1) % MODELS.length]);
  }
  if (!started) return;
  if (k === 'h' || k === 'escape') return app.sceneName === 'menu' ? app.scene.open(null, { quiet: true }) : setScene('menu');
  if (k === '1') return setScene('fruit');
  if (k === '2') return setScene('goalie');
  if (k === '3') return setScene('bubbles');
  if (k === '4') return setScene('run');
  if (k === '5') return setScene('spell');
  if (k === '6') return setScene('numbers');
  if (k === '7') return setScene('sounds');
  if (k === '8') return setScene('bowling');
  if (k === '9') return setScene('balloon');
  if (k === 'z') return setScene('freeze');
  if (k === 'a') return setScene('plane');
  if (k === 'u') return setScene('scuba');
  if (k === 'w') return setScene('jungle');
  if (k === 'y') return setScene('playground');
  if (k === 'o') return setScene('golf');
  if (k === 'j') return setScene('hockey');
  if (k === 'e') return setScene('tennis');
  if (k === 'q' && app.sceneName !== 'golf') return setScene('yoga');   // in golf, Q changes club
  if (k === 'x') return setScene('boxing');
  if (k === 'k') return setScene('stickers');
  if (k === 'b') { app.hands.reach = !app.hands.reach; localStorage.setItem('reach', app.hands.reach ? '1' : '0'); return; }
  if (k === 'v') { app.musicNote = { text: `🎵 Music: ${music.cycleLevel()}`, until: performance.now() + 1500 }; return; }
  if (k === 'g') return app.dogs.set(!app.dogs.on);
  if (k === 'p') return app.setPlayers(app.settings.players === 1 ? 2 : 1);
  if (k === '0') return setScene('check');
  if (k === 'i') return setScene('credits');
  if (k === 'c') {   // redo the setup box, then carry on where we were
    if (app.tracker.lock.enabled) { app.setupSkipped = false; (sceneCache.setup ||= SCENES.setup()).next = NO_SETUP.has(app.sceneName) ? 'menu' : app.sceneName; setScene('setup', { skipSetup: true }); }
    return;
  }
  if (k === 'l') {
    const on = !app.tracker.lock.enabled;
    localStorage.setItem('lock', on ? '1' : '0');
    return app.tracker.setLock(on);
  }
  if (k === 's' && app.sceneName === 'check') { app.settings.skeleton = !app.settings.skeleton; return; }
  app.scene?.onKey?.(k);
});

// Show the mouse pointer while it is moving (for the parent), hide it otherwise.
function updateCursor() {
  document.body.classList.toggle('show-cursor', app.mouse.awake);
  document.body.classList.toggle('on-button', app.mouse.over);
}

// ---------------------------------------------------------------------------
let lastNow = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastNow) / 1000);   // clamp so a hiccup doesn't teleport fruit
  lastNow = now;
  wipe.update(now);
  document.body.classList.toggle('wiping', wipe.busy);
  const { tracker, stage, scene, mouse } = app;
  updateCursor();   // from the last frame's buttons
  mouse.beginFrame(dt);
  if (!$('start').classList.contains('gone')) return drawTitle(stage.ctx, stage, now);
  if (!tracker?.ready || !scene) return;

  const pose = tracker.update();
  app.pose = pose; app.poses = tracker.poses;
  coachState.players = tracker.poses.length;
  app.hands.update(tracker.poses, now);
  const inGame = app.sceneName !== 'menu';
  // While the screen is closing, the old one stands still.
  if (!wipe.closing) scene.update(dt, now, pose);
  if (inGame && !wipe.closing) quitBtn.update(dt, app.hands, stage);
  mouse.endFrame();
  app.dogs.update(dt, now, tracker.video);
  stage.drawVideo(tracker.video);
  scene.draw(stage.ctx, now, pose);
  drawHowTo(stage.ctx, app, now, howToAt);
  if (!howToSaid && !wipe.busy) { howToSaid = true; sayHowTo(app); }
  app.dogs.draw(stage.ctx, now);   // silly dogs, over any game that shows the camera
  if (inGame) quitBtn.draw(stage.ctx, stage, now);
  if (app.musicNote && now < app.musicNote.until) label(stage.ctx, stage, app.musicNote.text, stage.w / 2, stage.h * 0.08, 5, '#fff');
  app.stickers.draw(stage.ctx, stage, now);   // "New sticker!" pop-up, over any screen
  wipe.draw(stage.ctx, stage, now);

  $('debug').classList.toggle('hidden', !app.settings.debug);
  if (app.settings.debug) {
    const v = tracker.video;
    $('debug-text').textContent =
      `tracking ${tracker.fps.toFixed(0)} fps · model ${tracker.model} (${tracker.delegate}) · camera ${v.videoWidth}×${v.videoHeight}` +
      ` · ${tracker.poses.length} of ${app.settings.players} player(s) found · reach zone ${app.hands.reach ? 'on' : 'off'} · fastest swing ${app.hands.topSwing(now).toFixed(1)} (full power ${FULL})` +
      ` · odd frames skipped ${tracker.rejected} · re-detects ${tracker.resets}` +
      (tracker.resets ? ` (last took ${tracker.lastResetMs.toFixed(0)} ms)` : '');
  }
  if (app.settings.debug) $('debug-text').textContent += ` · lock-on ${tracker.lock.enabled ? `on (${tracker.candidates.length} people seen)` : 'off'} · silly dogs ${app.dogs.status}` +
    (app.dogs.on ? ` (${app.dogs.spotter.dogs.length} found, ${app.dogs.spotter.ms.toFixed(0)} ms per look)` : '');
}
requestAnimationFrame(frame);
