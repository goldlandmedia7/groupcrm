import { createContext, useContext } from "react";

export interface MobileShellValue {
  // The element in the shared top bar that a page's <MobileHeader> fills.
  headerSlot: HTMLElement | null;
}

// Present only inside <MobileLayout>. When absent (a page rendered on its own,
// e.g. in a unit test) <MobileHeader>/<MobileContent> draw their own chrome.
export const MobileShellContext = createContext<MobileShellValue | null>(null);

export const useMobileShell = (): MobileShellValue | null =>
  useContext(MobileShellContext);
