// Spoken prompts using the browser's built-in text-to-speech (works offline on
// Windows with the standard voices). Little kids can't read the screen yet, so
// the spelling game talks to them.

let voice = null;

function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('en'));
  // Prefer friendly-sounding local voices when they exist.
  const prefer = ['Aria', 'Jenny', 'Zira', 'Samantha', 'Google US English'];
  return prefer.map((n) => voices.find((v) => v.name.includes(n))).find(Boolean) || voices.find((v) => v.localService) || voices[0] || null;
}
if ('speechSynthesis' in window) {
  voice = pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

/** Say something. `interrupt` stops whatever is being said first. */
export function say(text, { rate = 0.85, pitch = 1.15, interrupt = true } = {}) {
  if (!('speechSynthesis' in window)) return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = rate; u.pitch = pitch;
  speechSynthesis.speak(u);
}

/** Letters are easier to understand when spoken as their names: "A" alone can sound like "uh". */
export function letterName(ch) {
  const names = { A: 'ay', E: 'ee', I: 'eye', O: 'oh', U: 'you', Y: 'why' };
  return names[ch] || ch;
}
