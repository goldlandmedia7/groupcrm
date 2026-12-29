import { useEffect, useRef } from "react";
import { showSystemNotification } from "@/lib/systemNotification";
import { useNavigate } from "react-router";
import { useCanAccess } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isSupabaseBackendAvailable } from "../meetings/livekitService";
import { getSupabaseClient } from "../providers/supabase/supabase";
import { PushNotificationsItem } from "./PushNotificationsItem";
import { refreshPushSubscription } from "./pushSubscription";
import { useWorkContext } from "./useWorkData";
import { listWorkNotifications, markNotificationsRead } from "./workApi";
import type { WorkNotification } from "./workTypes";

const timeAgo = (iso: string): string => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
};

// Daily reminder digests point at a whole page; only these pages are accepted.
const DIGEST_PATHS = new Set(["/my-day", "/deals", "/invoices"]);

// An access-request alert reaches two people: the administrator who decides it
// (sent to the Requests tab) and the requester told of the decision (sent to
// their own requests, since Users & access is closed to them).
const targetOf = (item: WorkNotification, canManageUsers: boolean): string =>
  item.payload?.path && DIGEST_PATHS.has(item.payload.path)
    ? item.payload.path
    : item.payload?.meeting_id
      ? `/meetings/${item.payload.meeting_id}/show`
      : item.payload?.request_id
        ? canManageUsers
          ? "/users-access?tab=requests"
          : "/request-access"
        : item.payload?.call_id
          ? "/messages"
          : item.payload?.deal_id
            ? `/deals/${item.payload.deal_id}/show`
            : item.payload?.lead_id
              ? `/leads/${item.payload.lead_id}/show`
              : item.payload?.task_id
                ? `/my-day?task=${item.payload.task_id}`
                : item.payload?.report_id
                  ? "/my-day?tab=reports"
                  : item.payload?.shift_id
                    ? "/my-day?tab=shifts"
                    : "/my-day";

/** Task and report alerts for the signed-in person, updated live. */
export function NotificationBell() {
  const { userId } = useWorkContext();
  if (!userId || !isSupabaseBackendAvailable()) return null;
  return <LiveNotificationBell userId={userId} />;
}

function LiveNotificationBell({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { canAccess: canManageUsers = false } = useCanAccess({
    resource: "users",
    action: "manage",
  });
  const queryKey = ["work-notifications", userId];

  // Keep this device's alerts going to whoever is signed in now.
  useEffect(() => {
    void refreshPushSubscription().catch(() => undefined);
  }, [userId]);
  const { data: items = [] } = useQuery({
    queryKey,
    queryFn: () => listWorkNotifications(userId),
    meta: { persist: false },
  });
  const unread = items.filter((item) => !item.read_at);
  const keyRef = useRef(queryKey);
  keyRef.current = queryKey;

  useEffect(() => {
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`work-notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          // Every change, not only new alerts: marking one read in another
          // tab or on the phone must clear it here too.
          event: "*",
          schema: "public",
          table: "user_notifications",
          filter: `user_id=eq.${userId}`,
        },
        (change) => {
          const row = (change.new ?? {}) as Partial<WorkNotification>;
          if (
            row.notification_type === "message" ||
            row.notification_type === "conversation_added"
          ) {
            return;
          }
          void queryClient.invalidateQueries({ queryKey: keyRef.current });
          if (
            change.eventType === "INSERT" &&
            document.visibilityState === "hidden" &&
            "Notification" in window &&
            Notification.permission === "granted" &&
            row.title
          ) {
            void showSystemNotification(row.title, {
              body: row.body ?? undefined,
              route: targetOf(row as WorkNotification, false),
              tag: row.id ? `alert-${row.id}` : undefined,
            });
          }
        },
      )
      .subscribe((status) => {
        // Alerts sent while the connection was down are not replayed:
        // reload the list each time the channel (re)connects.
        if (status === "SUBSCRIBED") {
          void queryClient.invalidateQueries({ queryKey: keyRef.current });
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  const markAllRead = async () => {
    await markNotificationsRead(unread.map((item) => item.id));
    await queryClient.invalidateQueries({ queryKey });
  };

  const open = async (item: WorkNotification) => {
    if (!item.read_at) {
      await markNotificationsRead([item.id]);
      void queryClient.invalidateQueries({ queryKey });
    }
    navigate(targetOf(item, canManageUsers));
  };

  return (
    <DropdownMenu
      onOpenChange={(isOpen) => {
        // Ask once, at a moment the person chose to look at alerts.
        if (
          isOpen &&
          "Notification" in window &&
          Notification.permission === "default"
        ) {
          void Notification.requestPermission();
        }
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative size-9"
            aria-label={
              unread.length
                ? `Notifications, ${unread.length} unread`
                : "Notifications"
            }
          />
        }
      >
        <Bell className="size-4" />
        {unread.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[92vw]">
        <div className="flex items-center justify-between px-2 py-1.5">
          {/* Plain heading: Base UI group labels must sit inside a Menu.Group. */}
          <p
            role="heading"
            aria-level={2}
            className="text-xs font-medium text-muted-foreground"
          >
            Notifications
          </p>
          {unread.length > 0 && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => void markAllRead()}
            >
              Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            No notifications yet
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                className="flex flex-col items-start gap-0.5 py-2"
                onClick={() => void open(item)}
              >
                <span
                  className={cn(
                    "flex w-full items-start gap-2 text-sm",
                    !item.read_at && "font-semibold",
                  )}
                >
                  {!item.read_at && (
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                  )}
                  <span className="min-w-0 break-words">{item.title}</span>
                </span>
                {item.body && (
                  <span className="line-clamp-2 text-xs text-muted-foreground">
                    {item.body}
                  </span>
                )}
                <span className="text-[11px] text-muted-foreground">
                  {timeAgo(item.created_at)}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
        <DropdownMenuSeparator />
        <PushNotificationsItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
