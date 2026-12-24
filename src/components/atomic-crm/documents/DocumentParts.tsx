import type { ReactNode } from "react";
import type { Letterhead } from "./letterheads";

interface DocumentTitleProps {
  title: string;
  /** Shown above the title when the company has no letterhead. */
  companyName: string;
  letterhead: Letterhead | null;
  facts: Array<[label: string, value: ReactNode]>;
}

/** Document name on the left, reference facts (number, dates, TRN) on the right. */
export const DocumentTitle = ({
  title,
  companyName,
  letterhead,
  facts,
}: DocumentTitleProps) => (
  <div className="space-y-4">
    {!letterhead && (
      <p className="text-lg font-black tracking-tight">{companyName}</p>
    )}
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between print:flex-row print:items-end print:justify-between">
      <div>
        <h1 className="text-2xl font-black uppercase tracking-[0.18em]">
          {title}
        </h1>
        <div className="mt-1.5 h-1 w-16 rounded-full bg-[var(--doc-accent)]" />
      </div>
      <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-[11px]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  </div>
);

interface PartyBlockProps {
  heading: string;
  children: ReactNode;
}

export const PartyBlock = ({ heading, children }: PartyBlockProps) => (
  <div className="space-y-0.5 rounded-md border border-slate-200 p-3 text-[11px] break-inside-avoid">
    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--doc-accent)]">
      {heading}
    </p>
    {children}
  </div>
);

interface SignatureBlockProps {
  companyName: string;
  letterhead: Letterhead | null;
  /** Right-hand box, e.g. the client's acceptance. Omit for one signature. */
  counterparty?: string;
  /** Name and title under the company signature; "Authorised signatory" when empty. */
  signatory?: string;
}

/** Company signature (with the stamp when the company has one). */
export const SignatureBlock = ({
  companyName,
  letterhead,
  counterparty,
  signatory,
}: SignatureBlockProps) => (
  <div className="grid grid-cols-2 gap-8 pt-1 text-[11px] break-inside-avoid">
    <div>
      <p className="font-semibold">
        For and on behalf of {letterhead?.legalName ?? companyName}
      </p>
      {/* Room for the stamp, which hangs a little below the signature line. */}
      <div
        className="relative"
        style={{
          height: letterhead?.stampHeight
            ? Math.max(64, letterhead.stampHeight - 4)
            : 64,
        }}
      >
        {letterhead && (
          <img
            src={letterhead.stamp}
            alt="Company stamp and authorised signature"
            style={{ height: letterhead.stampHeight ?? 76 }}
            className="pointer-events-none absolute -bottom-3 left-0 w-auto select-none"
            draggable={false}
          />
        )}
      </div>
      <p className="border-t border-slate-300 pt-1 text-slate-500">
        {signatory || "Authorised signatory"}
      </p>
    </div>
    {counterparty && (
      <div className="text-right">
        <p className="font-semibold">{counterparty}</p>
        <div className="h-16" />
        <p className="border-t border-slate-300 pt-1 text-slate-500">
          Name, signature, stamp and date
        </p>
      </div>
    )}
  </div>
);
