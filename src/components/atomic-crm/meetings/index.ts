import { createElement, lazy, Suspense, type ComponentType } from "react";

const LazyMeetingsPage = lazy(() => import("./MeetingsPage"));
const LazyMeetingDetail = lazy(() => import("./MeetingDetail"));

function withSuspense<P extends object>(Component: ComponentType<P>) {
  return function SuspendedComponent(props: P) {
    return createElement(
      Suspense,
      {
        fallback: createElement(
          "div",
          { className: "p-6 text-xs text-muted-foreground" },
          "Loading meetings...",
        ),
      },
      createElement(Component, props),
    );
  };
}

export const meetings = {
  list: withSuspense(LazyMeetingsPage),
  show: withSuspense(LazyMeetingDetail),
};

export default meetings;
