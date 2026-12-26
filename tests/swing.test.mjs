// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingMeter, swingForce, swingLevel, GENTLE, FULL } from '../src/swing.js';

/** A hand moving steadily at `speed` body sizes per second for 200 ms, seen by a 30 fps camera. */
function swing(speed, size, guessedFrom = Infinity) {
  const m = new SwingMeter();
  for (let i = 0; i <= 6; i++) m.add(0, -speed * size * i / 30, size, 1000 + i * 1000 / 30, i >= guessedFrom);
  return m;
}

test('force runs from 0 for a gentle swing to 1 for a full one', () => {
  assert.equal(swingForce(0), 0);
  assert.equal(swingForce(GENTLE), 0);
  assert.equal(swingForce(FULL), 1);
  assert.equal(swingForce(FULL * 3), 1);
  assert.deepEqual([0, 0.5, 1].map(swingLevel), [0, 1, 2]);
});

test('the same swing counts the same near and far from the camera', () => {
  assert.ok(Math.abs(swing(12, 150).peak(1200) - 12) < 1e-6);
  assert.ok(Math.abs(swing(12, 40).peak(1200) - 12) < 1e-6);
});

test('a finished swing is forgotten', () => assert.equal(swing(12, 100).peak(1600), 0));

test('a hand that jumps because it was lost or guessed is not a swing', () => {
  const m = new SwingMeter();
  m.add(0, 0, 100, 1000); m.add(900, 0, 100, 1400);
  assert.equal(m.peak(1400), 0);
  const g = new SwingMeter();
  g.add(0, 0, 100, 1000); g.add(900, 0, 100, 1033, true);
  assert.equal(g.peak(1033), 0);
});
