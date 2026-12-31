// Sounds made with the Web Audio API (no sound files). Browsers keep audio
// silent until the person has clicked or typed on the page, so one shared
// context is opened at the first click or tap and reused for every later sound.

let shared: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  try {
    if (!window.AudioContext) return null;
    shared ??= new AudioContext();
    if (shared.state !== "running") void shared.resume().catch(() => undefined);
    return shared;
  } catch {
    return null;
  }
}

/** Whether a sound played now would be heard. */
export const isSoundAllowed = (): boolean => shared?.state === "running";

/**
 * Opens audio when the person uses the page. Touch screens count the end of a
 * tap, not its start, and iPhones close audio again when the app was in the
 * background, so this keeps listening. Returns a cleanup.
 */
export function unlockAlertSound(): () => void {
  const events = ["pointerdown", "touchend", "click", "keydown"] as const;
  const unlock = () => {
    if (!isSoundAllowed()) getAudioContext();
  };
  // Capture: a menu or dialog that stops the event must not keep us silent.
  events.forEach((name) => window.addEventListener(name, unlock, true));
  return () =>
    events.forEach((name) => window.removeEventListener(name, unlock, true));
}

const CHIME_VOLUME = 0.2;
const CHIME_NOTES = [
  { hz: 880, at: 0 },
  { hz: 1174.66, at: 0.14 },
];
const NOTE_SECONDS = 0.35;
/** Several alerts at once make one sound. */
const CHIME_EVERY_MS = 3000;
/** A chime that could not play right away is dropped, not played late. */
const CHIME_LATE_MS = 1000;

let lastChimeAt = -Infinity;

/** A short two-note chime for a new alert while Connect is in use. */
export async function playChime(): Promise<void> {
  const askedAt = Date.now();
  if (askedAt - lastChimeAt < CHIME_EVERY_MS) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  lastChimeAt = askedAt;
  if (ctx.state !== "running") {
    await ctx.resume().catch(() => undefined);
    if (Date.now() - askedAt > CHIME_LATE_MS) return;
  }
  for (const { hz, at } of CHIME_NOTES) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(CHIME_VOLUME, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + NOTE_SECONDS);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + NOTE_SECONDS);
  }
}
