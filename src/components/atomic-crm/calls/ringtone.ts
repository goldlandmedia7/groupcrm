import { getAudioContext } from "@/lib/alertSound";
import { RING_SECONDS } from "./callsApi";

const TONES_HZ = [440, 480];
const VOLUME = 0.2;
/** Two short rings, then a pause, like a desk phone. */
const RINGS_AT = [0, 0.6];
const RING_LENGTH = 0.4;
const CYCLE_SECONDS = 2.5;

/**
 * Rings until stopped, or for as long as a call can ring. The whole ring is
 * scheduled at once on the audio clock: browsers slow down timers in a tab
 * that is in the background, but not audio that is already planned. Browsers
 * may refuse to play before the person has interacted with the page; then it
 * stays silent and the visual card still shows. Returns a stop function.
 */
export function startRingtone(): () => void {
  const ctx = getAudioContext();
  if (!ctx) return () => undefined;
  try {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    const start = ctx.currentTime;
    for (let at = start; at < start + RING_SECONDS; at += CYCLE_SECONDS) {
      for (const offset of RINGS_AT) {
        gain.gain.setValueAtTime(VOLUME, at + offset);
        gain.gain.setValueAtTime(0, at + offset + RING_LENGTH);
      }
    }
    const oscillators = TONES_HZ.map((hz) => {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.value = hz;
      oscillator.connect(gain);
      oscillator.start(start);
      oscillator.stop(start + RING_SECONDS);
      return oscillator;
    });
    return () => {
      oscillators.forEach((oscillator) => oscillator.disconnect());
      gain.disconnect();
    };
  } catch {
    return () => undefined;
  }
}
