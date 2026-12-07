// Friendly prompts that help a small player find the right spot in the room.
import { LM } from './pose.js';

// Set by the app each frame: with two players, the main one is rarely in the middle.
export const coachState = { players: 1 };

export function coach(pose, { needFullBody = false } = {}) {
  if (!pose) return 'Come and stand in front of the TV!';
  const p = pose.points;
  const visible = (i) => p[i].visibility > 0.5 && p[i].x > 0.02 && p[i].x < 0.98 && p[i].y > 0.02 && p[i].y < 0.98;
  const shoulderWidth = Math.abs(p[LM.LEFT_SHOULDER].x - p[LM.RIGHT_SHOULDER].x);
  const cx = (p[LM.LEFT_SHOULDER].x + p[LM.RIGHT_SHOULDER].x) / 2;

  if (shoulderWidth > 0.35) return 'Take a big step back!';
  if (!visible(LM.NOSE)) return 'Step back so I can see your head!';
  if (coachState.players < 2 && (cx < 0.25 || cx > 0.75)) return 'Move to the middle!';
  if (shoulderWidth < 0.06) return 'Come a bit closer!';
  if (needFullBody && (!visible(LM.LEFT_ANKLE) || !visible(LM.RIGHT_ANKLE))) return 'Step back so I can see your feet!';
  if (!visible(LM.LEFT_WRIST) && !visible(LM.RIGHT_WRIST)) return 'Show me your hands! 👋';
  return '';
}

/** Debounces prompt changes so the text doesn't flicker. */
export class PromptBox {
  constructor(el) { this.el = el; this.last = null; this.since = 0; }
  set(text, now) {
    if (text !== this.last) { this.last = text; this.since = now; return; }
    if (now - this.since < 400) return;
    if (text) { if (this.el.textContent !== text) this.el.textContent = text; this.el.classList.remove('hidden'); }
    else this.el.classList.add('hidden');
  }
  hide() { this.last = ''; this.el.classList.add('hidden'); }
}
