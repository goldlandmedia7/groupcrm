// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(
  path.resolve(__dirname, "../../public/sw-notifications.js"),
  "utf8",
);
const SCOPE = "https://crm.example.test/";
const CHROME = "Mozilla/5.0 Chrome/140.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari/604.1";

interface Shown {
  title: string;
  tag?: string;
  data: { url: string; kind?: string; alertId?: string };
  renotify: boolean;
  requireInteraction: boolean;
  close: () => void;
}
interface Client {
  url: string;
  focused: boolean;
  focus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
  postMessage: ReturnType<typeof vi.fn>;
}

/** Runs the real worker file against a stand-in for the browser. */
const startWorker = (userAgent = CHROME) => {
  const handlers: Record<string, (event: unknown) => void> = {};
  const windows: Client[] = [];
  const shown: Shown[] = [];
  let onScreen: Shown[] = [];
  const self = {
    navigator: { userAgent },
    location: new URL(`${SCOPE}sw.js`),
    addEventListener: (name: string, handler: (event: unknown) => void) => {
      handlers[name] = handler;
    },
    registration: {
      scope: SCOPE,
      getNotifications: async ({ tag }: { tag: string }) =>
        onScreen.filter((n) => n.tag === tag),
      showNotification: async (
        title: string,
        options: Omit<Shown, "title" | "close">,
      ) => {
        const item: Shown = {
          ...options,
          title,
          close: () => {
            onScreen = onScreen.filter((n) => n !== item);
          },
        };
        onScreen = [...onScreen.filter((n) => n.tag !== item.tag), item];
        shown.push(item);
      },
    },
    clients: { matchAll: async () => windows, openWindow: vi.fn() },
  };
  new Function("self", source)(self);

  const dispatch = (name: string, event: object): Promise<unknown> => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[name]({
      ...event,
      waitUntil: (work: Promise<unknown>) => {
        done = work;
      },
    });
    return done;
  };
  return {
    shown,
    windows,
    openWindow: self.clients.openWindow,
    titles: () => onScreen.map((n) => n.title),
    push: (payload: object) =>
      dispatch("push", { data: { json: () => payload } }),
    tap: (data: object) =>
      dispatch("notificationclick", { notification: { data, close: vi.fn() } }),
  };
};

const client = (focused: boolean): Client => {
  const self: Client = {
    url: `${SCOPE}#/projects`,
    focused,
    focus: vi.fn(async () => self),
    navigate: vi.fn(),
    postMessage: vi.fn(),
  };
  return self;
};

const message = {
  title: "Omar",
  route: "/messages?c=12",
  tag: "chat-12",
  kind: "message",
  alertId: "a",
};
const call = {
  title: "Incoming call from Omar",
  route: "/messages",
  tag: "call-5",
  kind: "call",
  alertId: "c",
  ringMs: 45_000,
};

describe("sw-notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows an alert when Connect is closed or behind another window", async () => {
    const worker = startWorker();
    await worker.push(message);
    worker.windows.push(client(false));
    await worker.push({ ...message, alertId: "b" });
    expect(worker.shown).toHaveLength(2);
    expect(worker.shown[1].renotify).toBe(true);
    expect(worker.shown[0].data.url).toBe(`${SCOPE}#/messages?c=12`);
  });

  it("stays quiet while the person is using Connect, except for a test", async () => {
    const worker = startWorker();
    worker.windows.push(client(true));
    await worker.push(message);
    expect(worker.shown).toHaveLength(0);
    await worker.push({ ...message, kind: "test" });
    expect(worker.shown).toHaveLength(1);
  });

  it("tells an open page to ring for a call, even when it shows nothing", async () => {
    const worker = startWorker();
    const open = client(true);
    worker.windows.push(open);
    await worker.push(message);
    expect(open.postMessage).not.toHaveBeenCalled();
    await worker.push(call);
    expect(open.postMessage).toHaveBeenCalledWith({
      type: "groupcrm:incoming-call",
    });
    expect(worker.shown).toHaveLength(0);
  });

  it("always shows something on iPhone, or Apple ends the subscription", async () => {
    const worker = startWorker(IPHONE);
    worker.windows.push(client(true));
    await worker.push(message);
    expect(worker.shown).toHaveLength(1);
  });

  it("does not sound twice for the same alert", async () => {
    const worker = startWorker();
    await worker.push(message);
    await worker.push(message);
    expect(worker.shown[1].renotify).toBe(false);
  });

  it("keeps a call on screen until it stops ringing", async () => {
    const worker = startWorker();
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(44_000);
    expect(worker.shown[0].requireInteraction).toBe(true);
    expect(worker.titles()).toEqual(["Incoming call from Omar"]);
    await vi.advanceTimersByTimeAsync(2_000);
    await done;
    expect(worker.titles()).toEqual([]);
  });

  it("sounds a call again and again while it rings", async () => {
    const worker = startWorker();
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(46_000);
    await done;
    expect(worker.shown.length).toBeGreaterThan(5);
    expect(worker.shown.slice(1).every((n) => n.renotify)).toBe(true);
    expect(worker.titles()).toEqual([]);
  });

  it("stops sounding once the person dismisses the call", async () => {
    const worker = startWorker();
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(6_000);
    const soFar = worker.shown.length;
    worker.shown[soFar - 1].close();
    await vi.advanceTimersByTimeAsync(40_000);
    await done;
    expect(worker.shown).toHaveLength(soFar);
  });

  it("leaves the sound to the page once the person opens Connect", async () => {
    const worker = startWorker();
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(1_000);
    worker.windows.push(client(true));
    await vi.advanceTimersByTimeAsync(45_000);
    await done;
    expect(worker.shown).toHaveLength(1);
  });

  it("shows a call only once on iPhone", async () => {
    const worker = startWorker(IPHONE);
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(46_000);
    await done;
    expect(worker.shown).toHaveLength(1);
  });

  it("leaves the missed call that replaced the ringing one", async () => {
    const worker = startWorker();
    const done = worker.push(call);
    await vi.advanceTimersByTimeAsync(10_000);
    await worker.push({
      title: "Missed call from Omar",
      tag: "call-5",
      kind: "alert",
      alertId: "d",
    });
    await vi.advanceTimersByTimeAsync(40_000);
    await done;
    expect(worker.titles()).toEqual(["Missed call from Omar"]);
  });

  it("shows a plain alert for a push it cannot read", async () => {
    const worker = startWorker();
    await worker.push({});
    expect(worker.shown[0].title).toBe("Connect");
  });

  it("opens the page of an alert, but keeps the person's page for a call", async () => {
    const worker = startWorker();
    const url = `${SCOPE}#/deals/9/show`;
    await worker.tap({ url });
    expect(worker.openWindow).toHaveBeenCalledWith(url);

    const open = client(false);
    worker.windows.push(open);
    await worker.tap({ url });
    expect(open.navigate).toHaveBeenCalledWith(url);
    open.navigate.mockClear();
    await worker.tap({ url, kind: "call" });
    expect(open.focus).toHaveBeenCalledTimes(2);
    expect(open.navigate).not.toHaveBeenCalled();
  });

  it("never opens another website", async () => {
    const worker = startWorker();
    await worker.tap({ url: "https://evil.example/" });
    expect(worker.openWindow).toHaveBeenCalledWith(SCOPE);
  });
});
