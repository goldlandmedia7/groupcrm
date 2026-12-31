import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";

const HOLD_MS = 900;

const isActivationKey = (event: KeyboardEvent) =>
  event.key === "Enter" || event.key === " ";

/** Phone screen readers send a pointer with no size and no pressure. */
const isVirtualPointer = (event: PointerEvent) =>
  event.pressure === 0 && event.width <= 1 && event.height <= 1;

/**
 * A button for something that cannot be undone: it acts only after being held,
 * by pointer, Enter or Space. Letting go early cancels. Screen readers activate
 * buttons with a plain click and cannot hold, so theirs acts at once.
 */
export function HoldToConfirmButton({
  onConfirm,
  disabled = false,
  children,
}: {
  onConfirm: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [isHolding, setIsHolding] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const isVirtualPress = useRef(false);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setIsHolding(false);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const start = () => {
    if (disabled || timer.current !== undefined) return;
    setIsHolding(true);
    timer.current = window.setTimeout(() => {
      cancel();
      onConfirm();
    }, HOLD_MS);
  };

  const handlePointerDown = (event: PointerEvent) => {
    isVirtualPress.current = isVirtualPointer(event);
    if (event.button === 0 && !isVirtualPress.current) start();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!isActivationKey(event)) return;
    // Stops the click the browser would send for a short key press.
    event.preventDefault();
    if (!event.repeat) start();
  };

  const handleKeyUp = (event: KeyboardEvent) => {
    if (!isActivationKey(event)) return;
    event.preventDefault();
    cancel();
  };

  const handleClick = (event: MouseEvent) => {
    const isAssistive = event.detail === 0 || isVirtualPress.current;
    isVirtualPress.current = false;
    if (isAssistive) onConfirm();
  };

  return (
    <Button
      type="button"
      variant="destructive"
      size="sm"
      disabled={disabled}
      data-holding={isHolding}
      style={{ "--hold-ms": `${HOLD_MS}ms` } as CSSProperties}
      className="relative touch-none overflow-hidden [-webkit-touch-callout:none]"
      onPointerDown={handlePointerDown}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={cancel}
      onClick={handleClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span aria-hidden className="hold-fill absolute inset-0" />
      <span className="relative">{children}</span>
    </Button>
  );
}
