import type { CSSProperties } from "react";
import { useGetIdentity } from "ra-core";
import { Link } from "react-router";
import { CalendarCheck, FileText, FolderKanban, Target } from "lucide-react";
import { TIME_ZONE, greetingFor } from "./greeting";
import "./dashboard-hero.css";

const QUICK_LINKS = [
  { to: "/my-day", label: "My Day", icon: CalendarCheck },
  { to: "/deals", label: "Leads", icon: Target },
  { to: "/quotes", label: "Quotes", icon: FileText },
  { to: "/projects", label: "Projects", icon: FolderKanban },
];

const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

/** The dashboard's greeting band, in the same brand style as sign-in. */
export const DashboardHero = ({ now = new Date() }: { now?: Date }) => {
  const { identity } = useGetIdentity();
  const firstName = identity?.fullName?.trim().split(/\s+/)[0];
  const greeting = greetingFor(now);
  const heading = firstName ? `${greeting}, ${firstName}` : greeting;
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(now);

  return (
    <section
      aria-label="Welcome"
      className="dashboard-hero flex flex-col gap-5 px-5 py-6 sm:px-7 md:flex-row md:items-end md:justify-between"
    >
      <svg
        className="dashboard-hero-art"
        viewBox="0 0 32 32"
        aria-hidden="true"
      >
        <path
          d="M23.07 8.93A10 10 0 1 0 23.07 23.07"
          fill="none"
          stroke="#e8c272"
          strokeWidth="2.2"
          strokeLinecap="round"
          pathLength={100}
        />
        <path
          d="M15.5 16.2l3.6 3.6 8.4-8.6"
          fill="none"
          stroke="#22c55e"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />
      </svg>

      <div className="space-y-2">
        <p
          className="dashboard-hero-fade text-xs font-medium uppercase tracking-[0.16em] text-[var(--hero-muted)]"
          style={stagger(0)}
        >
          {today} · Dubai
        </p>
        <h2 className="dashboard-hero-title" aria-label={heading}>
          {greeting.split(" ").map((word, i) => (
            <span key={word} className="dashboard-hero-word" style={stagger(i)}>
              {i > 0 ? ` ${word}` : word}
            </span>
          ))}
          {firstName ? (
            <span
              className="dashboard-hero-word dashboard-hero-name"
              style={stagger(2)}
            >
              {`, ${firstName}`}
            </span>
          ) : null}
          <span className="dashboard-hero-dot" aria-hidden="true" />
        </h2>
        <p
          className="dashboard-hero-fade max-w-lg text-sm text-[var(--hero-muted)]"
          style={stagger(1)}
        >
          Here is what is moving across your companies today.
        </p>
      </div>

      <nav aria-label="Quick links" className="flex flex-wrap gap-2">
        {QUICK_LINKS.map(({ to, label, icon: Icon }, i) => (
          <Link
            key={to}
            to={to}
            className="dashboard-hero-link dashboard-hero-fade"
            style={stagger(i + 2)}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </section>
  );
};
