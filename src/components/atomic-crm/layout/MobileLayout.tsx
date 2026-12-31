import { Error } from "@/components/admin/error";
import { Notification } from "@/components/admin/notification";
import { PageSkeleton } from "../misc/Skeletons";
import { Suspense, useMemo, useState, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { ScrollRestoration } from "react-router";

import { DataImportProvider } from "../dataImport/DataImportProvider";
import { useConfigurationLoader } from "../root/useConfigurationLoader";
import { AccessSync } from "../root/AccessSync";
import { MfaGate } from "../mfa/MfaGate";
import { PasswordChangeGate } from "../password/PasswordChangeGate";
import { MobileNavigation } from "./MobileNavigation";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { OfflineBanner } from "./OfflineBanner";
import { PullToRefresh } from "./PullToRefresh";
import { CallCenter } from "../calls/CallCenter";
import { AlertsPrompt } from "../work/AlertsPrompt";
import { MobileTopBar } from "./MobileHeader";
import { MOBILE_MAIN_CLASS } from "./MobileContent";
import { MobileShellContext } from "./MobileShellContext";

/**
 * The frame every page gets on a phone: a top bar (page title, search, calls,
 * notifications), padded content, and the bottom navigation. Pages built only
 * for desktop therefore stay navigable without a mobile variant of their own.
 */
export const MobileShell = ({ children }: { children: ReactNode }) => {
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const shell = useMemo(() => ({ headerSlot }), [headerSlot]);

  return (
    <MobileShellContext.Provider value={shell}>
      <MobileTopBar slotRef={setHeaderSlot} />
      <OfflineBanner className="fixed inset-x-0 top-[calc(3.5rem+env(safe-area-inset-top))] z-30" />
      <main className={MOBILE_MAIN_CLASS} id="main-content">
        <AlertsPrompt className="mb-3 rounded-lg border" />
        <ErrorBoundary FallbackComponent={Error}>
          <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
        </ErrorBoundary>
      </main>
      <InstallAppPrompt />
      <MobileNavigation />
    </MobileShellContext.Provider>
  );
};

export const MobileLayout = ({ children }: { children: ReactNode }) => {
  useConfigurationLoader();
  return (
    <MfaGate>
      <PasswordChangeGate>
        <DataImportProvider>
          <ScrollRestoration />
          <AccessSync />
          <CallCenter />
          <PullToRefresh />
          <MobileShell>{children}</MobileShell>
          <Notification
            mobileOffset={{
              bottom: "calc(72px + env(safe-area-inset-bottom))",
            }}
          />
        </DataImportProvider>
      </PasswordChangeGate>
    </MfaGate>
  );
};
