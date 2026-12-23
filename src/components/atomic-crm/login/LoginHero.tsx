import type { CSSProperties } from "react";
import { ShieldCheck } from "lucide-react";
import { AppLogo } from "../brand/AppLogo";

const OPERATING_COMPANIES = [
  { code: "GL", name: "Goldland Contracting", focus: "Approvals & fit-out" },
  { code: "AT", name: "Abbadi Tech", focus: "MEP & technical services" },
  { code: "CV", name: "Casavera Interiors", focus: "Interiors & joinery" },
];

const JOURNEY = ["Lead", "Quotation", "Approval", "Project", "Invoice"];

/** Headline lines; `i` is the word's place in the rise-in sequence. */
const HEADLINE: { text: string; i: number; accent?: boolean }[][] = [
  [
    { text: "Every ", i: 0 },
    { text: "project,", i: 1 },
  ],
  [
    { text: "one ", i: 2 },
    { text: "connected", i: 3, accent: true },
  ],
  [{ text: "workspace", i: 4 }],
];

const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

/** Decorative "C" arc with a check, drawn large behind the hero content. */
const HeroArt = () => (
  <svg className="login-hero-art" viewBox="0 0 32 32" aria-hidden="true">
    <path
      className="login-art-arc"
      d="M23.07 8.93A10 10 0 1 0 23.07 23.07"
      fill="none"
      stroke="#e8c272"
      strokeWidth="2.2"
      strokeLinecap="round"
      pathLength={100}
    />
    <path
      className="login-art-check"
      d="M15.5 16.2l3.6 3.6 8.4-8.6"
      fill="none"
      stroke="#22c55e"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      pathLength={100}
    />
  </svg>
);

/** The brand panel shown beside the sign-in form on large screens. */
export const LoginHero = () => (
  <aside
    className="login-hero hidden lg:flex lg:w-[46%] xl:w-1/2 flex-col justify-between p-10 xl:p-14"
    aria-label="About Connect"
  >
    <HeroArt />
    <AppLogo
      size="md"
      tagline="Goldland CRM"
      imageClassName="h-10 w-auto object-contain"
    />

    <div className="max-w-xl space-y-8">
      <p className="login-headline">
        {HEADLINE.map((line, lineIndex) => (
          <span key={lineIndex} className="block">
            {line.map((word) => (
              <span
                key={word.text}
                className={
                  word.accent ? "login-word login-accent" : "login-word"
                }
                style={stagger(word.i)}
              >
                {word.text}
              </span>
            ))}
            {lineIndex === HEADLINE.length - 1 && (
              <span className="login-dot" aria-hidden="true" />
            )}
          </span>
        ))}
      </p>

      <p
        className="login-reveal max-w-md text-base leading-relaxed text-[var(--hero-muted)]"
        style={stagger(0)}
      >
        Leads, quotations, approvals, projects and invoices for all three
        operating companies, in one place, with each team seeing exactly what it
        needs.
      </p>

      <ol className="login-reveal login-flow" style={stagger(1)}>
        {JOURNEY.map((step, i) => (
          <li key={step} className="contents">
            {i > 0 && (
              <span className="login-flow-arrow" aria-hidden="true">
                →
              </span>
            )}
            <span className="login-flow-step" style={stagger(i)}>
              {step}
            </span>
          </li>
        ))}
      </ol>

      <ul
        className="login-reveal grid grid-cols-1 xl:grid-cols-3 gap-3"
        style={stagger(2)}
      >
        {OPERATING_COMPANIES.map((company) => (
          <li
            key={company.code}
            className="login-company flex items-center gap-3 p-3"
          >
            <span className="login-company-code" aria-hidden="true">
              {company.code}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">
                {company.name}
              </span>
              <span className="block text-xs text-[var(--hero-muted)]">
                {company.focus}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <div
        className="login-reveal login-progress"
        style={stagger(3)}
        aria-hidden="true"
      >
        {[0, 1, 2, 3].map((i) => (
          <span key={i} style={stagger(i)} />
        ))}
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hero-line)] pt-5 text-xs text-[var(--hero-muted)]">
      <span className="flex items-center gap-1.5">
        <ShieldCheck className="size-4 text-[var(--hero-green)]" />
        Role-based access · each company's data kept separate
      </span>
      <span>© {new Date().getFullYear()} Connect · Asia/Dubai (UTC+4)</span>
    </div>
  </aside>
);
