import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeServerKey,
  disablePush,
  enablePush,
  getPushState,
  refreshPushSubscription,
  setPushOptedOut,
} from "./pushSubscription";

const mockSupabase = vi.hoisted(() => {
  const eq = vi.fn(async () => ({ error: null }));
  return {
    eq,
    rpc: vi.fn(async () => ({ error: null })),
    from: vi.fn(() => ({ delete: () => ({ eq }) })),
    functions: { invoke: vi.fn() },
  };
});

vi.mock("../providers/supabase/supabase", () => ({
  getSupabaseClient: () => mockSupabase,
}));

// A 65-byte public key, as push-config returns it (base64url, no padding).
const KEY_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i * 7) % 256);
const KEY = btoa(String.fromCharCode(...KEY_BYTES))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");

const allow = (permission: NotificationPermission) =>
  vi.spyOn(Notification, "permission", "get").mockReturnValue(permission);

function fakeSubscription(key: Uint8Array = KEY_BYTES) {
  return {
    endpoint: "https://push.example.test/device-1",
    options: { applicationServerKey: key.slice().buffer },
    toJSON: () => ({
      endpoint: "https://push.example.test/device-1",
      keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
    }),
    unsubscribe: vi.fn(async () => true),
  };
}

function fakeWorker(existing: ReturnType<typeof fakeSubscription> | null) {
  const created = fakeSubscription();
  const pushManager = {
    getSubscription: vi.fn(async () => existing),
    subscribe: vi.fn(async () => created),
  };
  const registration = { pushManager } as unknown as ServiceWorkerRegistration;
  vi.spyOn(navigator.serviceWorker, "getRegistration").mockResolvedValue(
    registration,
  );
  vi.spyOn(navigator.serviceWorker, "ready", "get").mockReturnValue(
    Promise.resolve(registration),
  );
  return { pushManager, created };
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://crm.example.test");
  vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "public-key");
  mockSupabase.functions.invoke.mockResolvedValue({
    data: { publicKey: KEY },
    error: null,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("decodeServerKey", () => {
  it("turns the server's key back into its bytes", () => {
    expect(Array.from(decodeServerKey(KEY))).toEqual(Array.from(KEY_BYTES));
  });
});

describe("getPushState", () => {
  it("is off until the person allows notifications", async () => {
    allow("default");
    expect(await getPushState()).toBe("off");
  });

  it("reports notifications blocked in the browser", async () => {
    allow("denied");
    expect(await getPushState()).toBe("blocked");
  });

  it("is on when this device is subscribed", async () => {
    allow("granted");
    fakeWorker(fakeSubscription());
    expect(await getPushState()).toBe("on");
  });

  it("is unavailable in the demo, which has no server", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    expect(await getPushState()).toBe("unsupported");
  });
});

describe("enablePush", () => {
  it("subscribes this device with the server key and saves it", async () => {
    vi.spyOn(Notification, "requestPermission").mockResolvedValue("granted");
    const { pushManager } = fakeWorker(null);

    await enablePush();

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "push-config",
      expect.anything(),
    );
    const [options] = pushManager.subscribe.mock.calls[0] as unknown as [
      PushSubscriptionOptionsInit,
    ];
    expect(options.userVisibleOnly).toBe(true);
    expect(Array.from(options.applicationServerKey as Uint8Array)).toEqual(
      Array.from(KEY_BYTES),
    );
    expect(mockSupabase.rpc).toHaveBeenCalledWith(
      "crm_save_push_subscription",
      expect.objectContaining({
        _endpoint: "https://push.example.test/device-1",
        _p256dh: "p".repeat(87),
        _auth: "a".repeat(22),
      }),
    );
  });

  it("saves nothing when the person says no", async () => {
    vi.spyOn(Notification, "requestPermission").mockResolvedValue("denied");
    const { pushManager } = fakeWorker(null);

    await expect(enablePush()).rejects.toThrow(/blocked/);
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it("replaces a subscription made with an older server key", async () => {
    vi.spyOn(Notification, "requestPermission").mockResolvedValue("granted");
    const stale = fakeSubscription(new Uint8Array(65));
    const { pushManager } = fakeWorker(stale);

    await enablePush();

    expect(stale.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalled();
  });

  it("reuses a current subscription", async () => {
    vi.spyOn(Notification, "requestPermission").mockResolvedValue("granted");
    const current = fakeSubscription();
    const { pushManager } = fakeWorker(current);

    await enablePush();

    expect(current.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).toHaveBeenCalled();
  });
});

describe("refreshPushSubscription", () => {
  it("subscribes a device that allowed notifications but never subscribed", async () => {
    allow("granted");
    const { pushManager } = fakeWorker(null);

    await refreshPushSubscription();

    expect(pushManager.subscribe).toHaveBeenCalled();
    expect(mockSupabase.rpc).toHaveBeenCalledWith(
      "crm_save_push_subscription",
      expect.anything(),
    );
  });

  it("leaves a device alone when the person turned alerts off", async () => {
    allow("granted");
    setPushOptedOut(true);
    const { pushManager } = fakeWorker(null);

    await refreshPushSubscription();
    setPushOptedOut(false);

    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it("never asks for permission", async () => {
    allow("default");
    const ask = vi.spyOn(Notification, "requestPermission");

    await refreshPushSubscription();

    expect(ask).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });
});

describe("disablePush", () => {
  it("forgets this device on the server and unsubscribes it", async () => {
    const current = fakeSubscription();
    fakeWorker(current);

    await disablePush();

    expect(mockSupabase.from).toHaveBeenCalledWith("push_subscriptions");
    expect(mockSupabase.eq).toHaveBeenCalledWith(
      "endpoint",
      "https://push.example.test/device-1",
    );
    expect(current.unsubscribe).toHaveBeenCalled();
  });
});
