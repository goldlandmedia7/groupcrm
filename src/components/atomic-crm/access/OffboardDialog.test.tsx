import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

const edge = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("../providers/supabase/invokeEdgeFunction", () => ({
  invokeEdgeFunction: (_name: string, body: { action: string }) =>
    edge.invoke(body.action, body),
}));

import { OffboardDialog } from "./OffboardDialog";
import { handoverCandidates } from "./handoverCandidates";
import type { UserRow } from "./accessApi";

const person = (
  id: string,
  first: string,
  tenants: number[],
  status = "active",
): UserRow => ({
  user_id: `00000000-0000-4000-8000-00000000000${id}`,
  first_name: first,
  last_name: "Test",
  email: `${first.toLowerCase()}@example.invalid`,
  status,
  administrator: false,
  memberships: tenants.map((tenant_id) => ({
    tenant_id,
    is_default: tenant_id === tenants[0],
    access_role_id: 4,
    status: "active",
  })),
});

const LEAVER = person("1", "Omar", [1, 2]);
const BOTH = person("2", "Huda", [1, 2]);
const ONLY_ONE = person("3", "Sami", [1]);
const SUSPENDED = person("4", "Rana", [1, 2], "suspended");

describe("OffboardDialog", () => {
  beforeEach(() => {
    edge.invoke.mockReset();
  });

  it("only offers active colleagues who work in every company of the leaver", () => {
    expect(
      handoverCandidates(LEAVER, [LEAVER, BOTH, ONLY_ONE, SUSPENDED]).map(
        (u) => u.first_name,
      ),
    ).toEqual(["Huda"]);
  });

  it("shows the work to move and refuses to submit without confirmation", async () => {
    edge.invoke.mockImplementation((action: string) =>
      action === "offboarding_preview"
        ? Promise.resolve({ data: { leads: 3, tasks: 2, contacts: 0 } })
        : Promise.resolve({ success: true, moved: {} }),
    );
    const screen = await render(
      <OffboardDialog
        user={LEAVER}
        users={[LEAVER, BOTH, ONLY_ONE]}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
    );

    await expect.element(screen.getByText(/3\s*open leads/)).toBeVisible();
    await expect.element(screen.getByText(/2\s*open tasks/)).toBeVisible();
    await screen.getByRole("button", { name: "Offboard" }).click();

    await expect
      .element(screen.getByText("Choose who takes over the work"))
      .toBeVisible();
    await expect
      .element(screen.getByText("Type Omar Test to confirm"))
      .toBeVisible();
    expect(edge.invoke).not.toHaveBeenCalledWith(
      "offboard_user",
      expect.anything(),
    );
  });

  it("offboards to the chosen colleague and shows a server refusal", async () => {
    edge.invoke.mockImplementation((action: string) =>
      action === "offboarding_preview"
        ? Promise.resolve({ data: {} })
        : Promise.reject(
            new Error("Cannot suspend the last active group administrator"),
          ),
    );
    const onDone = vi.fn();
    const screen = await render(
      <OffboardDialog
        user={LEAVER}
        users={[LEAVER, BOTH]}
        onClose={vi.fn()}
        onDone={onDone}
      />,
    );

    await screen
      .getByLabelText(/hand work over to/i)
      .selectOptions("Huda Test");
    await screen.getByLabelText(/reason/i).fill("Resigned, last day today");
    await screen.getByLabelText(/to confirm/i).fill("Omar Test");
    await screen.getByRole("button", { name: "Offboard" }).click();

    await expect
      .element(
        screen.getByText("Cannot suspend the last active group administrator"),
      )
      .toBeVisible();
    expect(edge.invoke).toHaveBeenCalledWith(
      "offboard_user",
      expect.objectContaining({
        user_id: LEAVER.user_id,
        handover_to: BOTH.user_id,
        reason: "Resigned, last day today",
      }),
    );
    expect(onDone).not.toHaveBeenCalled();
  });
});
