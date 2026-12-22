import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Notification } from "@/components/admin/notification";
import { Error } from "@/components/admin/error";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarProvider } from "@/components/ui/sidebar";

import { DataImportProvider } from "../dataImport/DataImportProvider";
import { useConfigurationLoader } from "../root/useConfigurationLoader";
import { AccessSync } from "../root/AccessSync";
import { MfaGate } from "../mfa/MfaGate";
import { PasswordChangeGate } from "../password/PasswordChangeGate";
import Header from "./Header";
import { OfflineBanner } from "./OfflineBanner";
import { AppSidebar } from "./AppSidebar";
import { useSidebarPreference } from "./useSidebarPreference";
import { GlobalShortcutsHandler } from "./GlobalShortcutsHandler";
import { CallCenter } from "../calls/CallCenter";

export const Layout = ({ children }: { children: ReactNode }) => {
  useConfigurationLoader();
  const [isSidebarOpen, setSidebarOpen] = useSidebarPreference();

  return (
    <MfaGate>
      <PasswordChangeGate>
        <DataImportProvider>
          <SidebarProvider
            open={isSidebarOpen}
            onOpenChange={setSidebarOpen}
            className="bg-background text-foreground"
          >
            <GlobalShortcutsHandler />
            <AccessSync />
            <CallCenter />
            <AppSidebar />
            <div className="min-h-svh flex min-w-0 flex-1 flex-col overflow-x-hidden">
              <Header />
              <OfflineBanner />
              <main
                className="w-full flex-1 max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 overflow-x-hidden"
                id="main-content"
              >
                <ErrorBoundary FallbackComponent={Error}>
                  <Suspense
                    fallback={<Skeleton className="h-12 w-12 rounded-full" />}
                  >
                    {children}
                  </Suspense>
                </ErrorBoundary>
              </main>
            </div>
            <Notification />
          </SidebarProvider>
        </DataImportProvider>
      </PasswordChangeGate>
    </MfaGate>
  );
};
