import { getAudioContext } from "@/lib/alertSound";
import { RING_SECONDS } from "./callsApi";

interface Tone {
  tonesHz: number[];
  volume: number;
  /** Seconds into each cycle at which a ring starts. */
  ringsAt: number[];
  ringLength: number;
  cycleSeconds: number;
  /** Phones that can vibrate do so with each ring. */
  isVibrating: boolean;
}

/** Two short rings, then a pause, like a desk phone. */
const INCOMING: Tone = {
  tonesHz: [440, 480],
  volume: 0.3,
  ringsAt: [0, 0.6],
  ringLength: 0.4,
  cycleSeconds: 2.5,
  isVibrating: true,
};
/** What the caller hears while the other person's device rings. */
const OUTGOING: Tone = {
  tonesHz: [425],
  volume: 0.1,
  ringsAt: [0],
  ringLength: 1,
  cycleSeconds: 4,
  isVibrating: false,
};

/** On and off times in milliseconds for the whole ring. */
const vibrationOf = ({ ringsAt, ringLength, cycleSeconds }: Tone): number[] => {
  const cycle = ringsAt.flatMap((at, index) => {
    const next = ringsAt[index + 1] ?? cycleSeconds;
    return [ringLength * 1000, Math.round((next - at - ringLength) * 1000)];
  });
  const cycles = Math.ceil(RING_SECONDS / cycleSeconds);
  return Array.from({ length: cycles }, () => cycle).flat();
};

const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // The sound and the card still tell the person.
  }
};

/**
 * Rings until stopped, or for as long as a call can ring. The whole ring is
 * scheduled at once on the audio clock: browsers slow down timers in a tab
 * that is in the background, but not audio that is already planned. Browsers
 * may refuse to play before the person has interacted with the page; then it
 * starts at their first tap. Returns a stop function.
 */
const startTone = (tone: Tone): (() => void) => {
  if (tone.isVibrating) vibrate(vibrationOf(tone));
  const stopVibrating = () => {
    if (tone.isVibrating) vibrate(0);
  };
  const ctx = getAudioContext();
  if (!ctx) return stopVibrating;
  try {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    const start = ctx.currentTime;
    for (let at = start; at < start + RING_SECONDS; at += tone.cycleSeconds) {
      for (const offset of tone.ringsAt) {
        gain.gain.setValueAtTime(tone.volume, at + offset);
        gain.gain.setValueAtTime(0, at + offset + tone.ringLength);
      }
    }
    const oscillators = tone.tonesHz.map((hz) => {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.value = hz;
      oscillator.connect(gain);
      oscillator.start(start);
      oscillator.stop(start + RING_SECONDS);
      return oscillator;
    });
    return () => {
      stopVibrating();
      oscillators.forEach((oscillator) => oscillator.disconnect());
      gain.disconnect();
    };
  } catch {
    return stopVibrating;
  }
};

/** Someone is calling me. */
export const startRingtone = (): (() => void) => startTone(INCOMING);

/** I am calling someone. */
export const startRingback = (): (() => void) => startTone(OUTGOING);
