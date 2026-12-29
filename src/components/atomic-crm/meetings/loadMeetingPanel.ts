export const loadMeetingPanel = () => import("./MeetingPanel");

/**
 * Starts downloading the call screen ahead of time, e.g. while it still rings.
 * A failure is ignored here: opening the call tries again and reports it.
 */
export const preloadMeetingPanel = (): void => {
  void loadMeetingPanel().catch(() => undefined);
};
