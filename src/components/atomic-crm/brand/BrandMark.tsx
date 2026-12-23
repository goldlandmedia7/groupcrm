import { useId } from "react";
import "./brand.css";

export type BrandSize = "sm" | "md" | "lg" | "xl";
/** "intro" plays once on mount, "loop" keeps shimmering (loading screens). */
export type BrandAnimation = "intro" | "loop" | "none";

interface BrandMarkProps {
  /** Wordmark text; also the accessible name. */
  name?: string;
  tagline?: string;
  size?: BrandSize;
  animate?: BrandAnimation;
  /** Show only the monogram (collapsed sidebar, icon spots). */
  monogramOnly?: boolean;
  /** Monogram above the wordmark, centered. */
  stacked?: boolean;
  /** Decorative when a surrounding link or heading already names it. */
  decorative?: boolean;
  className?: string;
}

/** The "C" with a check breaking out of it, drawn as vector strokes. */
export const BrandMonogram = () => {
  const gradientId = `brand-gold-${useId().replace(/:/g, "")}`;
  return (
    <span className="brand-monogram">
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient
            id={gradientId}
            x1="4"
            y1="4"
            x2="28"
            y2="28"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#f6dc9b" />
            <stop offset="0.55" stopColor="#d4a23f" />
            <stop offset="1" stopColor="#9c6a17" />
          </linearGradient>
        </defs>
        <path
          className="brand-arc"
          d="M23.07 8.93A10 10 0 1 0 23.07 23.07"
          stroke={`url(#${gradientId})`}
          strokeWidth="4"
          strokeLinecap="round"
          pathLength={100}
        />
        <path
          className="brand-check"
          d="M15.5 16.2l3.6 3.6 8.4-8.6"
          stroke="#22c55e"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />
      </svg>
    </span>
  );
};

/**
 * Connect's animated text logo. Respects "reduce motion": the final state is
 * shown without animation.
 */
export const BrandMark = ({
  name = "Connect",
  tagline,
  size = "sm",
  animate = "intro",
  monogramOnly = false,
  stacked = false,
  decorative = false,
  className,
}: BrandMarkProps) => (
  <span
    className={["brand-mark", className].filter(Boolean).join(" ")}
    data-size={size}
    data-animate={animate}
    data-stacked={stacked ? "true" : undefined}
    {...(decorative
      ? { "aria-hidden": true }
      : { role: "img", "aria-label": tagline ? `${name}, ${tagline}` : name })}
  >
    <BrandMonogram />
    {!monogramOnly && (
      <span className="brand-wordmark" aria-hidden="true">
        <span className="brand-word" data-text={name}>
          {Array.from(name).map((letter, i) => (
            <span
              key={i}
              className="brand-letter"
              style={{ "--i": i } as React.CSSProperties}
            >
              {letter === " " ? "\u00a0" : letter}
            </span>
          ))}
        </span>
        {tagline && <span className="brand-tagline">{tagline}</span>}
      </span>
    )}
  </span>
);

/** Five dots in a wave, under a loading brand mark. */
export const BrandDots = () => (
  <span className="brand-dots" aria-hidden="true">
    <span />
    <span />
    <span />
    <span />
    <span />
  </span>
);
