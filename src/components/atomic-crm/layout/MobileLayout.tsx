import { Error } from "@/components/admin/error";
import { Notification } from "@/components/admin/notification";
import { Skeleton } from "@/components/ui/skeleton";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { ScrollRestoration } from "react-router";

import { DataImportProvider } from "../dataImport/DataImportProvider";
import { useConfigurationLoader } from "../root/useConfigurationLoader";
import { AccessSync } from "../root/AccessSync";
import { MfaGate } from "../mfa/MfaGate";
import { PasswordChangeGate } from "../password/PasswordChangeGate";
import { MobileNavigation } from "./MobileNavigation";
import { PullToRefresh } from "./PullToRefresh";
import { CallCenter } from "../calls/CallCenter";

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
          <ErrorBoundary FallbackComponent={Error}>
            <Suspense
              fallback={<Skeleton className="h-12 w-12 rounded-full" />}
            >
              {children}
            </Suspense>
          </ErrorBoundary>
          <MobileNavigation />
          <Notification mobileOffset={{ bottom: "72px" }} />
        </DataImportProvider>
      </PasswordChangeGate>
    </MfaGate>
  );
};
