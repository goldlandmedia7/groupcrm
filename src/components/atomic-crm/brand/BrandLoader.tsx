import { BrandEmblem } from "./BrandEmblem";
import { BrandDots, BrandMark } from "./BrandMark";

interface BrandLoaderProps {
  /** Read out to screen readers; shown under the dots when given. */
  message?: string;
  /** Fill the whole screen (first load) instead of the content area. */
  fullScreen?: boolean;
}

/**
 * Branded loading state. Full screen it shows the Connect emblem, the same
 * as the first-paint splash in index.html, so the hand-over is seamless;
 * inside a page it shows the compact animated mark.
 */
export const BrandLoader = ({
  message,
  fullScreen = false,
}: BrandLoaderProps) => (
  <div
    role="status"
    aria-live="polite"
    data-brand-loader
    className={`flex flex-col items-center justify-center gap-6 ${fullScreen ? "fixed inset-0 z-50 bg-background" : "h-full min-h-[50vh] w-full"}`}
  >
    {fullScreen ? (
      <BrandEmblem withDots />
    ) : (
      <>
        <BrandMark size="lg" animate="loop" stacked decorative />
        <BrandDots />
      </>
    )}
    <span className={message ? "text-xs text-muted-foreground" : "sr-only"}>
      {message ?? "Loading"}
    </span>
  </div>
);
