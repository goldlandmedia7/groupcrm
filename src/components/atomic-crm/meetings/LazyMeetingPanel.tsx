import { Suspense, type ComponentProps } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Button } from "@/components/ui/button";
import { lazyNamed } from "../misc/lazyNamed";
import { loadMeetingPanel } from "./loadMeetingPanel";
import type { MeetingPanel } from "./MeetingPanel";

const Panel = lazyNamed(loadMeetingPanel, "MeetingPanel");

const FRAME =
  "flex min-h-60 flex-col items-center justify-center gap-4 rounded-xl bg-card p-6 text-sm text-foreground";

/** The call screen; the video library downloads only when a call needs it. */
export const LazyMeetingPanel = (
  props: ComponentProps<typeof MeetingPanel>,
) => (
  <ErrorBoundary
    fallback={
      <div role="alert" className={FRAME}>
        <p>The call could not open. Check your connection and try again.</p>
        {props.onEndCall && (
          <Button variant="outline" onClick={props.onEndCall}>
            Close
          </Button>
        )}
      </div>
    }
  >
    <Suspense
      fallback={
        <div role="status" className={FRAME}>
          Opening the call…
        </div>
      }
    >
      <Panel {...props} />
    </Suspense>
  </ErrorBoundary>
);
