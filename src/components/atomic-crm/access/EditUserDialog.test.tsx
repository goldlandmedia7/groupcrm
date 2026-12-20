import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import type { UserRow } from "./accessApi";

const api = vi.hoisted(() => ({ invokeAccess: vi.fn() }));
vi.mock("./accessApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invokeAccess: api.invokeAccess,
}));

import { EditUserDialog } from "./EditUserDialog";

const user: UserRow = {
  user_id: "6f1c2b4e-8a3d-4e5f-9b7a-1c2d3e4f5a6b",
  first_name: "Pending",
  last_name: "Pending",
  email: "sara.ali@example.com",
  status: "active",
  administrator: false,
  phone: "",
  employee_code: null,
  designation: "",
  department: "",
  memberships: [],
};

const renderDialog = async () => {
  const onSaved = vi.fn();
  await render(
    <EditUserDialog user={user} onClose={() => undefined} onSaved={onSaved} />,
  );
  return onSaved;
};

describe("EditUserDialog", () => {
  beforeEach(() => {
    api.invokeAccess.mockReset();
  });

  it("saves the corrected name and job details for the user", async () => {
    // Arrange
    api.invokeAccess.mockResolvedValue({ success: true });
    const onSaved = await renderDialog();

    // Act
    await page.getByLabelText("First name *").fill("Sara");
    await page.getByLabelText("Last name *").fill("Ali");
    await page.getByLabelText("Designation").fill("Site Engineer");
    await page.getByLabelText("Employee code").fill("GL-104");
    await page.getByRole("button", { name: "Save details" }).click();

    // Assert
    await expect.poll(() => onSaved.mock.calls.length).toBe(1);
    expect(api.invokeAccess).toHaveBeenCalledWith("update_user_details", {
      user_id: user.user_id,
      first_name: "Sara",
      last_name: "Ali",
      phone: "",
      employee_code: "GL-104",
      designation: "Site Engineer",
      department: "",
    });
  });

  it("shows the server's reason and stays open when the save is refused", async () => {
    // Arrange
    api.invokeAccess.mockRejectedValue(
      new Error("Another user already has this employee code."),
    );
    const onSaved = await renderDialog();

    // Act
    await page.getByLabelText("Employee code").fill("GL-001");
    await page.getByRole("button", { name: "Save details" }).click();

    // Assert
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Another user already has this employee code.");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("does not save without a first name", async () => {
    // Arrange
    const onSaved = await renderDialog();

    // Act
    await page.getByLabelText("First name *").fill("   ");
    await page.getByRole("button", { name: "Save details" }).click();

    // Assert
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("First name is required");
    expect(api.invokeAccess).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
