import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Letterhead } from "./letterheads";

interface PrintableDocumentProps {
  letterhead: Letterhead | null;
  children: ReactNode;
}

const DEFAULT_INK = "#1f2937";

/**
 * A quotation or invoice on company paper. On screen it shows the
 * letterhead's top and bottom bands; when printed (or saved as PDF) the full
 * A4 letterhead sits behind every page, and each page keeps clear of the
 * letterhead's header and footer (see `.print-document` in index.css).
 */
export const PrintableDocument = ({
  letterhead,
  children,
}: PrintableDocumentProps) => {
  const style = {
    "--doc-ink": letterhead?.ink ?? DEFAULT_INK,
    "--doc-accent": letterhead?.accent ?? DEFAULT_INK,
    "--doc-margin-top": letterhead?.marginTop,
    "--doc-margin-bottom": letterhead?.marginBottom,
  } as CSSProperties;

  return (
    <>
      <div
        style={style}
        className="overflow-hidden rounded-lg border border-border bg-white text-[var(--doc-ink)] shadow-sm"
      >
        {letterhead && (
          <img
            src={letterhead.header}
            alt={letterhead.legalName}
            className="block w-full select-none"
            draggable={false}
          />
        )}
        <div className="px-4 py-6 sm:px-[8%]">{children}</div>
        {letterhead && (
          <img
            src={letterhead.footer}
            alt=""
            className="block w-full select-none"
            draggable={false}
          />
        )}
      </div>

      {createPortal(
        <div
          style={style}
          className="print-document text-[var(--doc-ink)]"
          data-letterhead={letterhead ? "yes" : "no"}
        >
          {letterhead && (
            <img src={letterhead.page} alt="" className="print-document-page" />
          )}
          <table className="print-document-frame">
            <thead>
              <tr>
                <td>
                  <div className="print-document-top" />
                </td>
              </tr>
            </thead>
            <tfoot>
              <tr>
                <td>
                  <div className="print-document-bottom" />
                </td>
              </tr>
            </tfoot>
            <tbody>
              <tr>
                <td className="print-document-body">{children}</td>
              </tr>
            </tbody>
          </table>
        </div>,
        document.body,
      )}
    </>
  );
};
