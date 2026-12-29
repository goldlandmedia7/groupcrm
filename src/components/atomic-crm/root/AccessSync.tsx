import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccessSync } from "@/hooks/useRealtimeSync";
import { useTenantContext } from "@/hooks/useTenant";

/** Collapses bursts of change events (a role save touches many rows). */
const REFRESH_DELAY_MS = 250;

const AUTH_QUERIES = [
  "canAccess",
  "getIdentity",
  "getPermissions",
  "creatableTenants",
] as const;

/**
 * Re-evaluates every access check (menus, buttons, guarded routes) when the
 * user's roles, permissions, overrides, memberships or profile change in the
 * database, or when they switch company, without a page reload.
 */
export const AccessSync = () => {
  const queryClient = useQueryClient();
  const { activeTenantId } = useTenantContext();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      for (const query of AUTH_QUERIES) {
        void queryClient.invalidateQueries({ queryKey: ["auth", query] });
      }
    }, REFRESH_DELAY_MS);
  }, [queryClient]);

  useAccessSync(refresh);

  const previousTenant = useRef(activeTenantId);
  useEffect(() => {
    if (previousTenant.current === activeTenantId) return;
    previousTenant.current = activeTenantId;
    refresh();
  }, [activeTenantId, refresh]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return null;
};
