// Grab-and-carry for "tiles" (letters, numbers, picture cards): rest a hand on
// a tile for a moment to pick it up, it follows that hand, and it floats back
// home if the hand disappears or the game rejects where it was dropped.
// Games decide what happens when a carried tile reaches a target.

import { sfx } from './audio.js';

export const PICKUP_MS = 250;      // hand must rest on a tile this long (stops accidental grabs while passing)
const LOST_HAND_MS = 700;          // a carried tile goes home if its hand vanishes this long

export function makeTile(props) {
  return { heldBy: null, hoverMs: 0, wiggle: 0, done: false, lastSeen: null, ...props, x: props.home.x, y: props.home.y };
}

/**
 * Move tiles for one frame.
 *   radius   tile radius in pixels (pickup area is a bit bigger)
 *   onPickup(tile)   called when a tile is picked up
 *   onCarry(tile)    called each frame while carried; return 'accept' or 'reject' to finish the carry
 */
export function updateTiles(tiles, hands, dt, now, { radius, onPickup, onCarry }) {
  const segs = hands.segments();
  const key = (s) => `${s.player}:${s.side}`;
  const handPos = new Map(segs.map((s) => [key(s), s.b]));
  const busy = new Set(tiles.filter((t) => t.heldBy).map((t) => t.heldBy));

  for (const t of tiles) {
    t.wiggle = Math.max(0, t.wiggle - dt * 2.5);
    if (t.done) continue;
    if (t.heldBy) {
      const p = handPos.get(t.heldBy);
      if (p) {
        t.lastSeen = now;
        t.x += (p.x - t.x) * Math.min(1, dt * 20); t.y += (p.y - t.y) * Math.min(1, dt * 20);
        const verdict = onCarry?.(t);
        if (verdict === 'accept') { t.heldBy = null; t.done = true; }
        if (verdict === 'reject') { t.heldBy = null; t.wiggle = 1; sfx.bonk(); }
      } else if (now - (t.lastSeen ??= now) > LOST_HAND_MS) {
        t.heldBy = null;
      }
      continue;
    }
    // Not held: drift home, and watch for a free hand resting on it.
    t.x += (t.home.x - t.x) * Math.min(1, dt * 6); t.y += (t.home.y - t.y) * Math.min(1, dt * 6);
    if (t.stolen) continue;   // the raccoon has it (see pranks.js)
    const hand = segs.find((s) => !busy.has(key(s)) && Math.hypot(s.b.x - t.x, s.b.y - t.y) < radius * 1.4);
    t.hoverMs = hand ? t.hoverMs + dt * 1000 : 0;
    if (hand && t.hoverMs >= PICKUP_MS) {
      t.heldBy = key(hand); t.lastSeen = now; t.hoverMs = 0;
      busy.add(t.heldBy);
      sfx.tick();
      onPickup?.(t);
    }
  }
}

/** Spots around the edges of the screen for n tiles (fractions of the screen), shuffled. */
export function edgeSpots(stage, n, rand) {
  const all = [   // the top left is kept clear for the Quit button
    [0.1, 0.48], [0.1, 0.7], [0.9, 0.3], [0.9, 0.5], [0.9, 0.7],
    [0.24, 0.88], [0.76, 0.88], [0.41, 0.9], [0.59, 0.9],
  ].sort(() => Math.random() - 0.5);
  return all.slice(0, n).map(([x, y]) => ({ x: (x + rand(-0.015, 0.015)) * stage.w, y: (y + rand(-0.02, 0.02)) * stage.h }));
}

/** Tiles that aren't held are drawn first so the one being carried is on top. */
export function drawOrder(tiles) { return [...tiles].sort((a, b) => (a.heldBy ? 1 : 0) - (b.heldBy ? 1 : 0)); }

/** Visual scale for a tile: grows a little while a hand rests on it, and while carried. */
export function tileScale(t) { return (t.heldBy ? 1.12 : 1) * (t.hoverMs > 0 ? 1 + (t.hoverMs / PICKUP_MS) * 0.12 : 1); }
