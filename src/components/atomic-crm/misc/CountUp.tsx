import { useEffect, useRef, useState } from "react";

const DURATION_MS = 700;

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface CountUpProps {
  value: number;
  /** Turns the running number into text, e.g. an AED amount. */
  format?: (value: number) => string;
}

/**
 * A figure that counts up to its value when it appears, and from the old
 * value to the new one when it changes. Shows the value at once when the user
 * asks for reduced motion.
 */
export const CountUp = ({ value, format = String }: CountUpProps) => {
  const [shown, setShown] = useState(() =>
    prefersReducedMotion() ? value : 0,
  );
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    const from = shownRef.current;
    if (from === value) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const next = from + (value - from) * easeOut(t);
      setShown(t === 1 ? value : Math.round(next));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className="tabular-nums">{format(shown)}</span>;
};
