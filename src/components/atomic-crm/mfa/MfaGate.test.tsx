import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import type * as RaCore from "ra-core";

// A small fake of Supabase Auth MFA: the session level becomes aal2 only
// when the right code is verified, like the real service.
const auth = vi.hoisted(() => ({
  requiresMfa: false,
  rpcFails: false,
  level: "aal1",
  factors: [] as Array<Record<string, string>>,
  validCode: "246810",
  provider: undefined as undefined | { getMfaStatus?: () => Promise<unknown> },
  // Trusted-device tokens the fake database knows (token -> user).
  trusted: new Map<string, string>(),
  trustFails: false,
  notify: vi.fn(),
}));

vi.mock("../providers/supabase/supabase", () => {
  const verifiedFactors = () =>
    auth.factors.filter((factor) => factor.status === "verified");
  const mfa = {
    getAuthenticatorAssuranceLevel: async () => ({
      data: {
        currentLevel: auth.level,
        nextLevel: verifiedFactors().length ? "aal2" : "aal1",
      },
      error: null,
    }),
    listFactors: async () => ({ data: { all: auth.factors }, error: null }),
    enroll: async () => {
      auth.factors.push({
        id: "factor-new",
        factor_type: "totp",
        status: "unverified",
        created_at: "2026-12-18T00:00:00Z",
      });
      return {
        data: {
          id: "factor-new",
          totp: {
            qr_code: "data:image/svg+xml;base64,PHN2Zy8+",
            secret: "ABC",
          },
        },
        error: null,
      };
    },
    unenroll: async ({ factorId }: { factorId: string }) => {
      auth.factors = auth.factors.filter((factor) => factor.id !== factorId);
      return { error: null };
    },
    challengeAndVerify: async ({
      factorId,
      code,
    }: {
      factorId: string;
      code: string;
    }) => {
      if (code !== auth.validCode) {
        return { error: new Error("Invalid TOTP code entered") };
      }
      auth.factors = auth.factors.map((factor) =>
        factor.id === factorId ? { ...factor, status: "verified" } : factor,
      );
      auth.level = "aal2";
      return { error: null };
    },
  };
  return {
    getSupabaseClient: () => ({
      auth: {
        mfa,
        getSession: async () => ({
          data: { session: { user: { id: "auth-user-1" } } },
        }),
      },
      rpc: async (name: string, args: Record<string, string> = {}) => {
        if (auth.rpcFails)
          return { data: null, error: new Error("network down") };
        if (name === "crm_trust_this_device") {
          if (auth.trustFails || auth.level !== "aal2") {
            return { data: null, error: new Error("Enter your code first") };
          }
          const token = "a".repeat(63) + String(auth.trusted.size);
          auth.trusted.set(token, "auth-user-1");
          return { data: token, error: null };
        }
        if (name === "crm_is_trusted_device") {
          return {
            data: auth.trusted.get(args._token) === "auth-user-1",
            error: null,
          };
        }
        return { data: auth.requiresMfa, error: null };
      },
    }),
  };
});

vi.mock("ra-core", async (importOriginal) => ({
  ...(await importOriginal<typeof RaCore>()),
  useGetIdentity: () => ({ identity: { id: "user-1" } }),
  useLogout: () => vi.fn(),
  useNotify: () => auth.notify,
  useAuthProvider: () => auth.provider,
}));

import { MfaGate } from "./MfaGate";
import { loadMfaStatus } from "./mfaApi";

const renderGate = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MfaGate>
        <p>CRM home</p>
      </MfaGate>
    </QueryClientProvider>,
  );

const VERIFIED = {
  id: "factor-1",
  factor_type: "totp",
  status: "verified",
  friendly_name: "Phone",
  created_at: "2026-12-01T00:00:00Z",
};

describe("MfaGate", () => {
  beforeEach(() => {
    auth.requiresMfa = false;
    auth.rpcFails = false;
    auth.level = "aal1";
    auth.factors = [];
    auth.provider = { getMfaStatus: loadMfaStatus };
    auth.trusted.clear();
    auth.trustFails = false;
    auth.notify.mockReset();
    window.localStorage.clear();
  });

  it("opens the CRM straight away for someone who does not need two-step login", async () => {
    const screen = await renderGate();

    await expect.element(screen.getByText("CRM home")).toBeVisible();
  });

  it("makes an admin set up an authenticator before the CRM opens", async () => {
    auth.requiresMfa = true;
    const screen = await renderGate();

    await expect
      .element(screen.getByText("Turn on two-step login"))
      .toBeVisible();
    expect(screen.getByText("CRM home").query()).toBeNull();

    await screen
      .getByRole("button", { name: "Set up authenticator app" })
      .click();
    await expect
      .element(screen.getByRole("img", { name: /QR code/ }))
      .toBeVisible();

    await screen.getByLabelText("Authentication code").fill("12");
    await screen.getByRole("button", { name: "Confirm and turn on" }).click();
    await expect
      .element(screen.getByText("Enter the 6-digit code from your app."))
      .toBeVisible();

    await screen.getByLabelText("Authentication code").fill("246 810");
    await screen.getByRole("button", { name: "Confirm and turn on" }).click();
    await expect.element(screen.getByText("CRM home")).toBeVisible();
  });

  it("asks for a code when the person already has an authenticator", async () => {
    auth.factors = [VERIFIED];
    const screen = await renderGate();

    await expect
      .element(screen.getByText("Enter your authentication code"))
      .toBeVisible();

    await screen.getByLabelText("Authentication code").fill("111111");
    await screen.getByRole("button", { name: "Verify" }).click();
    await expect
      .element(screen.getByText("Invalid TOTP code entered"))
      .toBeVisible();
    expect(screen.getByText("CRM home").query()).toBeNull();

    await screen.getByLabelText("Authentication code").fill("246810");
    await screen.getByRole("button", { name: "Verify" }).click();
    await expect.element(screen.getByText("CRM home")).toBeVisible();
  });

  it("does not run in demo mode, where the auth provider has no two-step login", async () => {
    auth.requiresMfa = true;
    auth.provider = {};
    const screen = await renderGate();

    await expect.element(screen.getByText("CRM home")).toBeVisible();
  });

  it("keeps the CRM closed when the requirement cannot be checked", async () => {
    auth.rpcFails = true;
    const screen = await renderGate();

    await expect
      .element(screen.getByText("We could not check your sign-in"))
      .toBeVisible();
    expect(screen.getByText("CRM home").query()).toBeNull();
  });

  it("skips the code at the next sign-in on a browser trusted for 30 days", async () => {
    auth.factors = [VERIFIED];
    const first = await renderGate();
    await first.getByLabelText("Authentication code").fill("246810");
    await first.getByRole("button", { name: "Verify" }).click();
    await expect.element(first.getByText("CRM home")).toBeVisible();
    await first.unmount();

    // A new sign-in on the same browser starts again without a code.
    auth.level = "aal1";
    const second = await renderGate();

    await expect.element(second.getByText("CRM home")).toBeVisible();
  });

  it("asks again next time when the person does not trust the browser", async () => {
    auth.factors = [VERIFIED];
    const first = await renderGate();
    await first
      .getByRole("checkbox", { name: /Trust this device for 30 days/ })
      .click();
    await first.getByLabelText("Authentication code").fill("246810");
    await first.getByRole("button", { name: "Verify" }).click();
    await expect.element(first.getByText("CRM home")).toBeVisible();
    await first.unmount();

    auth.level = "aal1";
    const second = await renderGate();

    await expect
      .element(second.getByText("Enter your authentication code"))
      .toBeVisible();
  });

  it("says so when this device could not be remembered, and still signs in", async () => {
    auth.factors = [VERIFIED];
    auth.trustFails = true;
    const screen = await renderGate();

    await screen.getByLabelText("Authentication code").fill("246810");
    await screen.getByRole("button", { name: "Verify" }).click();

    await expect.element(screen.getByText("CRM home")).toBeVisible();
    expect(auth.notify).toHaveBeenCalledWith(
      expect.stringMatching(/could not be remembered/),
      { type: "warning" },
    );
  });
});
