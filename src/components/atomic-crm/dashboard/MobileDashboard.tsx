import { DashboardActivityLog } from "./DashboardActivityLog";
import { DashboardFigures } from "./DashboardFigures";
import { ModuleGrid } from "./ModuleGrid";
import { Welcome } from "./Welcome";
import MobileHeader from "../layout/MobileHeader";
import { MobileContent } from "../layout/MobileContent";
import { useConfigurationContext } from "../root/ConfigurationContext";
import { AppLogo } from "../brand/AppLogo";

const Wrapper = ({ children }: { children: React.ReactNode }) => {
  const { title } = useConfigurationContext();
  return (
    <>
      <MobileHeader>
        <div className="flex min-w-0 items-center gap-2 text-secondary-foreground no-underline py-3">
          <h1 className="min-w-0 truncate text-xl font-bold tracking-tight md:text-2xl">
            <span className="sr-only">{title}</span>
            <AppLogo size="sm" decorative imageClassName="h-6 shrink-0" />
          </h1>
        </div>
      </MobileHeader>
      <MobileContent>{children}</MobileContent>
    </>
  );
};

export const MobileDashboard = () => (
  <Wrapper>
    <div className="mt-1 space-y-6">
      {import.meta.env.VITE_IS_DEMO === "true" ? <Welcome /> : null}
      <DashboardFigures />
      <ModuleGrid />
      <DashboardActivityLog />
    </div>
  </Wrapper>
);
