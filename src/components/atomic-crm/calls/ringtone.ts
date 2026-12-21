const BEEP_HZ = 480;
const BEEP_SECONDS = 0.8;
const BEEP_EVERY_MS = 2000;
const VOLUME = 0.05;

/**
 * A soft repeating ring made with the Web Audio API (no sound file). Browsers
 * may refuse to play before the person has interacted with the page; then it
 * stays silent and the visual card still shows. Returns a stop function.
 */
export function startRingtone(): () => void {
  try {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return () => undefined;
    const ctx = new AudioCtx();
    let stopped = false;
    const beep = () => {
      if (stopped || ctx.state === "closed") return;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = BEEP_HZ;
      gain.gain.value = VOLUME;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + BEEP_SECONDS);
    };
    beep();
    const timer = window.setInterval(beep, BEEP_EVERY_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      void ctx.close().catch(() => undefined);
    };
  } catch {
    return () => undefined;
  }
}
