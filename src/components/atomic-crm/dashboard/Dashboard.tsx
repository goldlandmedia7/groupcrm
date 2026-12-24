import { useGetList } from "ra-core";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import type { Contact, ContactNote } from "../types";
import { DashboardActivityLog } from "./DashboardActivityLog";
import { DashboardStepper } from "./DashboardStepper";
import { DealsChart } from "./DealsChart";
import { HotContacts } from "./HotContacts";
import { TasksList } from "./TasksList";
import { Welcome } from "./Welcome";
import { UrgentFollowupsWidget } from "./UrgentFollowupsWidget";
import { MyDayBannerWidget } from "./MyDayBannerWidget";
import { DashboardSkeleton } from "../misc/Skeletons";
import { DashboardHero } from "./DashboardHero";

export const Dashboard = () => {
  const {
    data: dataContact,
    total: totalContact,
    isPending: isPendingContact,
    refetch: refetchContacts,
  } = useGetList<Contact>("contacts", {
    pagination: { page: 1, perPage: 1 },
  });

  const {
    total: totalContactNotes,
    isPending: isPendingContactNotes,
    refetch: refetchNotes,
  } = useGetList<ContactNote>("contact_notes", {
    pagination: { page: 1, perPage: 1 },
  });

  const {
    total: totalDeal,
    isPending: isPendingDeal,
    refetch: refetchDeals,
  } = useGetList<Contact>("deals", {
    pagination: { page: 1, perPage: 1 },
  });

  useRealtimeSync(() => {
    refetchContacts();
    refetchNotes();
    refetchDeals();
  });

  const isPending = isPendingContact || isPendingContactNotes || isPendingDeal;

  if (isPending) {
    return <DashboardSkeleton />;
  }

  if (!totalContact) {
    return (
      <div className="space-y-4 mt-1">
        <DashboardHero />
        <DashboardStepper step={1} />
      </div>
    );
  }

  if (!totalContactNotes) {
    return (
      <div className="space-y-4 mt-1">
        <DashboardHero />
        <DashboardStepper step={2} contactId={dataContact?.[0]?.id} />
      </div>
    );
  }

  return (
    <div className="space-y-4 mt-1">
      <DashboardHero />
      <MyDayBannerWidget />
      <UrgentFollowupsWidget />
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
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
