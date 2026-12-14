import { type ReactNode } from "react";

export const MobileContent = ({ children }: { children: ReactNode }) => (
  <main
    className="mx-auto min-h-[100dvh] max-w-screen-xl overflow-x-hidden overflow-y-auto px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[calc(5rem+env(safe-area-inset-top))]"
    id="main-content"
  >
    {children}
  </main>
);
