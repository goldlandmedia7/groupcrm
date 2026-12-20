import { type ReactNode } from "react";
import { useMobileShell } from "./MobileShellContext";

// Clears the fixed top bar and the bottom navigation, and keeps a page from
// scrolling sideways.
export const MOBILE_MAIN_CLASS =
  "mx-auto min-h-[100dvh] w-full max-w-screen-xl overflow-x-hidden px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[calc(5rem+env(safe-area-inset-top))]";

export const MobileContent = ({ children }: { children: ReactNode }) => {
  // Inside <MobileLayout> the layout already provides this frame.
  if (useMobileShell()) return <>{children}</>;
  return (
    <main className={MOBILE_MAIN_CLASS} id="main-content">
      {children}
    </main>
  );
};
