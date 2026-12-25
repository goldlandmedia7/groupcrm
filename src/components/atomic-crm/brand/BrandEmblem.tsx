import { useId, type CSSProperties } from "react";

/*
 * The full Connect emblem for loading screens. Its styles are in
 * public/brand-emblem.css (linked by index.html, so the first-paint splash
 * and this component look identical). index.html repeats this markup for
 * the splash; BrandEmblem.test.tsx checks the two drawings stay the same.
 */

/** Paths of the drawing, shared with the splash copy in index.html. */
export const EMBLEM_PATHS = {
  ring: "M175.2 64.8A78 78 0 1 0 179.8 170.1",
  swoosh: "M63.8 93.8A62 62 0 0 0 109.2 181.1",
  tower:
    "M100 50L102.5 78L105 94L108 110L111 128L114 160H86L89 128L92 110L95 94L97.5 78Z",
  sail: "M117 160V96Q141 110 139 160Z",
  sailMast: "M117 96V88",
  blockA: "M70 160V128H80V160Z",
  blockB: "M58 160V142H68V160Z",
  blockC: "M80 160V116H86V160Z",
  doc: "M142 98H162L170 106V142H142Z",
  docFold: "M162 98V106H170",
  docLines: "M148 112H162M148 119H164M148 126H158",
  check: "M151 134L158 141L176 121",
  leafStem: "M176 62C184 55 188 47 191 36",
  leafA: "M186 50C198 48 205 40 207 29C196 31 188 39 186 50Z",
  leafB: "M181 56C172 49 170 38 174 28C183 34 185 45 181 56Z",
} as const;

const COMPANIES = [
  { name: "CASAVERA", sub: "INTERIORS" },
  { name: "GOLDLAND", sub: "CONTRACTING LLC" },
  { name: "ABBADI", accent: "TECH" },
] as const;

const WORD = "CONNECT";

interface BrandEmblemProps {
  /** Show the loading dots under the companies. */
  withDots?: boolean;
}

export const BrandEmblem = ({ withDots = false }: BrandEmblemProps) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gold = `emblem-gold-${uid}`;
  const green = `emblem-green-${uid}`;
  const ground = `emblem-ground-${uid}`;
  const p = EMBLEM_PATHS;

  return (
    <div className="emblem" aria-hidden="true">
      <svg
        className="emblem-art"
        viewBox="0 0 240 240"
        fill="none"
        focusable="false"
      >
        <defs>
          <linearGradient
            id={gold}
            x1="40"
            y1="30"
            x2="200"
            y2="210"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#f8e3a8" />
            <stop offset="0.5" stopColor="#d6a646" />
            <stop offset="1" stopColor="#9c6a17" />
          </linearGradient>
          <linearGradient
            id={green}
            x1="60"
            y1="90"
            x2="110"
            y2="185"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#1f8f3e" />
            <stop offset="1" stopColor="#5fe07c" />
          </linearGradient>
          <clipPath id={ground}>
            <rect x="40" y="20" width="160" height="140" />
          </clipPath>
        </defs>

        <path
          className="emblem-ring"
          d={p.ring}
          stroke={`url(#${gold})`}
          strokeWidth="15"
          strokeLinecap="round"
          pathLength={100}
        />
        <path
          className="emblem-swoosh"
          d={p.swoosh}
          stroke={`url(#${green})`}
          strokeWidth="11"
          strokeLinecap="round"
          pathLength={100}
        />

        <g clipPath={`url(#${ground})`}>
          <path
            className="emblem-building"
            style={{ "--i": 0 } as CSSProperties}
            d={p.blockB}
            fill={`url(#${gold})`}
            opacity="0.75"
          />
          <path
            className="emblem-building"
            style={{ "--i": 1 } as CSSProperties}
            d={p.blockA}
            fill={`url(#${gold})`}
            opacity="0.85"
          />
          <path
            className="emblem-building"
            style={{ "--i": 2 } as CSSProperties}
            d={p.blockC}
            fill={`url(#${gold})`}
            opacity="0.9"
          />
          <path
            className="emblem-building"
            style={{ "--i": 3 } as CSSProperties}
            d={p.tower}
            fill={`url(#${gold})`}
          />
          <g className="emblem-building" style={{ "--i": 4 } as CSSProperties}>
            <path
              d={p.sail}
              stroke={`url(#${gold})`}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <path
              d={p.sailMast}
              stroke={`url(#${gold})`}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        </g>

        <g className="emblem-doc">
          <path
            d={p.doc}
            stroke={`url(#${gold})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path
            d={p.docFold}
            stroke={`url(#${gold})`}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d={p.docLines}
            stroke={`url(#${gold})`}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
        <path
          className="emblem-check"
          d={p.check}
          stroke="#3ccf62"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />

        <g className="emblem-leaf">
          <path
            d={p.leafStem}
            stroke={`url(#${gold})`}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d={p.leafA}
            stroke={`url(#${gold})`}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path
            d={p.leafB}
            stroke={`url(#${gold})`}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </g>
      </svg>

      <p className="emblem-word" data-text={WORD}>
        {Array.from(WORD).map((letter, i) => (
          <span
            key={i}
            className="emblem-letter"
            style={{ "--i": i } as CSSProperties}
          >
            {letter}
          </span>
        ))}
      </p>
      <p className="emblem-tagline">CRM PLATFORM</p>

      <ul className="emblem-companies">
        {COMPANIES.map((company) => (
          <li key={company.name} className="emblem-company">
            <span className="emblem-company-name">
              {company.name}
              {"accent" in company && (
                <>
                  {" "}
                  <em>{company.accent}</em>
                </>
              )}
            </span>
            {"sub" in company && (
              <span className="emblem-company-sub">{company.sub}</span>
            )}
          </li>
        ))}
      </ul>

      {withDots && (
        <span className="emblem-dots">
          <span />
          <span />
          <span />
          <span />
          <span />
        </span>
      )}
    </div>
  );
};
