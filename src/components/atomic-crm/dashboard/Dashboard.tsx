import { useGetList } from "ra-core";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { Deal } from "../types";
import { DashboardActivityLog } from "./DashboardActivityLog";
import { DealsChart } from "./DealsChart";
import { HotContacts } from "./HotContacts";
import { TasksList } from "./TasksList";
import { Welcome } from "./Welcome";
import { UrgentFollowupsWidget } from "./UrgentFollowupsWidget";
import { MyDayBannerWidget } from "./MyDayBannerWidget";
import { DashboardHero } from "./DashboardHero";
import { DashboardFigures } from "./DashboardFigures";
import { ModuleGrid } from "./ModuleGrid";

/**
 * Home: the greeting, the headline figures (each opens its list), what needs
 * attention today, every module as a shortcut, then recent activity.
 */
export const Dashboard = () => {
  const { total: totalDeal, refetch: refetchDeals } = useGetList<Deal>(
    "deals",
    { pagination: { page: 1, perPage: 1 } },
  );
  useRealtimeSync(() => {
    refetchDeals();
  });

  return (
    <div className="mt-1 space-y-6">
      <DashboardHero />
      <DashboardFigures />
      <MyDayBannerWidget />
      <UrgentFollowupsWidget />
      <ModuleGrid />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="md:col-span-3">
          <div className="flex flex-col gap-4">
            {import.meta.env.VITE_IS_DEMO === "true" ? <Welcome /> : null}
            <HotContacts />
          </div>
        </div>
        <div className="md:col-span-6">
          <div className="flex flex-col gap-6">
            {totalDeal ? <DealsChart /> : null}
            <DashboardActivityLog />
          </div>
        </div>
        <div className="md:col-span-3">
          <TasksList />
        </div>
      </div>
    </div>
  );
};
