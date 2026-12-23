// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DogTracks, searchTiles, fromCrop, predict } from '../src/dogs.js';

const dog = (x, y, { score = 0.8, w = 0.12, h = 0.2 } = {}) => ({ score, x, y, w, h, face: { x: x + w / 2, y: y + 0.05, size: 0.05 } });

test('search pieces cover the whole floor and stay inside the picture', () => {
  for (const [vw, vh] of [[1280, 720], [640, 480], [720, 1280]]) {
    const tiles = searchTiles(vw, vh);
    for (const t of tiles) assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.side <= vw + 1e-6 && t.y + t.side <= vh + 1e-6);
    for (let x = 0; x < vw; x += 10) assert.ok(tiles.some((t) => x >= t.x && x <= t.x + t.side && t.y + t.side === vh), `gap at ${x}`);
  }
});

test('one look is not enough, two are', () => {
  const t = new DogTracks();
  t.see([dog(0.3, 0.6)], 0);
  assert.equal(t.believed.length, 0);
  t.see([dog(0.31, 0.6)], 100);
  assert.equal(t.believed.length, 1);
});

test('weak sightings alone never count', () => {
  const t = new DogTracks();
  for (let i = 0; i < 5; i++) t.see([dog(0.3, 0.6, { score: 0.36 })], i * 100);
  assert.equal(t.believed.length, 0);
});

test('two pugs stay two pugs, with steady ids', () => {
  const t = new DogTracks();
  for (let i = 0; i < 20; i++) t.see([dog(0.1 + i * 0.01, 0.6), dog(0.7 - i * 0.01, 0.6)], i * 100);
  assert.deepEqual(t.believed.map((d) => d.id), [1, 2]);
  assert.ok(t.believed[0].box.x < t.believed[1].box.x);
});

test('a dog that leaves is forgotten, but not for one missed look', () => {
  const t = new DogTracks();
  t.see([dog(0.3, 0.6)], 0); t.see([dog(0.3, 0.6)], 100);
  t.see([], 600); assert.equal(t.believed.length, 1);
  t.see([], 1500); assert.equal(t.believed.length, 0);
});

test('a half-dog at the edge of a search piece does not shrink a known dog', () => {
  const t = new DogTracks();
  t.see([dog(0.3, 0.6)], 0); t.see([dog(0.3, 0.6)], 100, t.list[0]);
  t.see([dog(0.3, 0.6, { w: 0.05 })], 200);
  assert.equal(t.believed.length, 1); assert.equal(t.list[0].box.w, 0.12);
});

test('crop to picture mirrors left and right', () => {
  const d = fromCrop({ score: 1, x: 0, y: 0.5, w: 0.5, h: 0.5, face: { x: 0.1, y: 0.6, size: 0.2 } }, { x: 0, y: 288, side: 432 }, 1280, 720);
  assert.ok(Math.abs(d.x + d.w - 1) < 1e-9);          // left edge of the camera is the right edge on TV
  assert.ok(d.face.x > d.x + d.w / 2 && d.face.x < 1);
  assert.ok(Math.abs(d.y + d.h - 1) < 1e-9);
});

test('a trotting dog is drawn a little ahead of where it was last seen, but not forever', () => {
  const t = new DogTracks();
  for (let i = 0; i <= 10; i++) t.see([dog(0.2 + i * 0.02, 0.6)], i * 100, t.list[0]);   // 0.2 screens a second
  const [d] = t.believed;
  assert.ok(Math.abs(predict(d, 1100).box.x - 0.42) < 0.005);
  assert.ok(predict(d, 9000).box.x < 0.48);
});
