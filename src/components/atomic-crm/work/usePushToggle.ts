import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  disablePush,
  enablePush,
  getPushState,
  isPushOptedOut,
  setPushOptedOut,
} from "./pushSubscription";

export const pushStateQueryKey = ["push-state"];

/** This device's alert state, and turning it on or off. */
export function usePushToggle() {
  const queryClient = useQueryClient();
  const { data: state } = useQuery({
    queryKey: pushStateQueryKey,
    queryFn: getPushState,
    meta: { persist: false },
  });

  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => {
      if (state === "on") {
        setPushOptedOut(true);
        await disablePush();
      } else {
        await enablePush();
        setPushOptedOut(false);
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: pushStateQueryKey }),
  });

  return {
    state,
    isOptedOut: isPushOptedOut(),
    isPending,
    error: error
      ? error instanceof Error
        ? error.message
        : "Something went wrong."
      : null,
    toggle: () => mutate(),
  };
}
