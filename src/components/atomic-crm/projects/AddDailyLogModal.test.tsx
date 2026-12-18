import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import { AddDailyLogModal } from "./AddDailyLogModal";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  getIdentity: async () => ({ id: 4, fullName: "Junaid Khan" }),
};

const renderModal = (onSubmit = vi.fn(), onClose = vi.fn()) =>
  render(
    <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
      <AddDailyLogModal isOpen onClose={onClose} onSubmit={onSubmit} />
    </CoreAdminContext>,
  );

describe("AddDailyLogModal", () => {
  it("explains what is missing and does not save an empty log", async () => {
    const onSubmit = vi.fn();
    const screen = await renderModal(onSubmit);

    await screen.getByRole("button", { name: "Post daily log" }).click();

    await expect
      .element(screen.getByText("Work executed is required"))
      .toBeVisible();
    await expect
      .element(screen.getByLabelText(/work executed today/i))
      .toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps the form open and shows the reason when saving fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("permission denied"));
    const onClose = vi.fn();
    const screen = await renderModal(onSubmit, onClose);

    await screen
      .getByLabelText(/work executed today/i)
      .fill("Pulled feeder cables to DB-2");
    await screen.getByRole("button", { name: "Post daily log" }).click();

    await expect.element(screen.getByText("permission denied")).toBeVisible();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      author_name: "Junaid Khan",
      work_summary: "Pulled feeder cables to DB-2",
      manpower_count: 0,
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
