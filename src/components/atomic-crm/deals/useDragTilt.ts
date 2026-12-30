import { useEffect, useRef } from "react";

const MAX_TILT_DEG = 4;
/** Degrees of tilt per pixel moved in a millisecond. */
const TILT_PER_SPEED = 3;
/** With no movement for this long, the card straightens. */
const REST_MS = 80;

/**
 * Leans a dragged card into its movement: the faster it goes, the more it
 * tilts. Put the ref on an element inside the one the drag library moves.
 */
export function useDragTilt<T extends HTMLElement>(isDragging: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const element = ref.current;
    if (!isDragging || !element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let last: { x: number; time: number } | null = null;
    let restTimer: number | undefined;
    const straighten = () => {
      element.style.rotate = "0deg";
    };
    const lean = (x: number, time: number) => {
      if (last && time > last.time) {
        const speed = (x - last.x) / (time - last.time);
        const tilt = Math.max(
          -MAX_TILT_DEG,
          Math.min(MAX_TILT_DEG, speed * TILT_PER_SPEED),
        );
        element.style.rotate = `${tilt.toFixed(2)}deg`;
      }
      last = { x, time };
      window.clearTimeout(restTimer);
      restTimer = window.setTimeout(straighten, REST_MS);
    };
    const handleMouse = (event: MouseEvent) =>
      lean(event.clientX, event.timeStamp);
    const handleTouch = (event: TouchEvent) => {
      if (event.touches[0]) lean(event.touches[0].clientX, event.timeStamp);
    };

    // Captured first: the drag library may stop these events.
    const options = { capture: true, passive: true };
    window.addEventListener("mousemove", handleMouse, options);
    window.addEventListener("touchmove", handleTouch, options);
    return () => {
      window.removeEventListener("mousemove", handleMouse, options);
      window.removeEventListener("touchmove", handleTouch, options);
      window.clearTimeout(restTimer);
      element.style.rotate = "";
    };
  }, [isDragging]);

  return ref;
}
