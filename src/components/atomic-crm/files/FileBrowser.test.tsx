import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { CoreAdminContext, memoryStore, type AuthProvider } from "ra-core";
import type { CrmFile, FileFolder } from "./filesApi";

const api = vi.hoisted(() => ({
  canChangeFiles: vi.fn(),
  listFolders: vi.fn(),
  listFiles: vi.fn(),
  ensureProjectFolders: vi.fn(),
  createFolder: vi.fn(),
  renameFolder: vi.fn(),
  deleteFolder: vi.fn(),
  renameFile: vi.fn(),
  moveFile: vi.fn(),
  trashFile: vi.fn(),
  restoreFile: vi.fn(),
  uploadFile: vi.fn(),
  getFileLink: vi.fn(),
}));

vi.mock("./filesApi", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

import { FileBrowser } from "./FileBrowser";

const authProvider: AuthProvider = {
  login: async () => undefined,
  logout: async () => undefined,
  checkAuth: async () => undefined,
  checkError: async () => undefined,
  getPermissions: async () => undefined,
  canAccess: async () => true,
};

const folder = (
  id: number,
  name: string,
  parent_id: number | null = null,
): FileFolder => ({
  id,
  tenant_id: 1,
  project_id: 9,
  parent_id,
  name,
  sort_order: id,
  created_at: "2026-12-01T08:00:00Z",
});

const file = (
  id: number,
  name: string,
  overrides: Partial<CrmFile> = {},
): CrmFile => ({
  id,
  tenant_id: 1,
  project_id: 9,
  folder_id: null,
  name,
  extension: name.split(".").pop() ?? "",
  mime_type: null,
  size_bytes: 2_500_000,
  status: "ready",
  uploaded_by: null,
  created_at: "2026-12-10T08:00:00Z",
  deleted_at: null,
  ...overrides,
});

// The server's state, changed by the mocked calls like the real ones.
let folders: FileFolder[] = [];
let files: CrmFile[] = [];

const renderBrowser = (projectId: number | null = 9) =>
  render(
    <CoreAdminContext authProvider={authProvider} store={memoryStore()}>
      <FileBrowser
        scope={{ tenantId: 1, projectId }}
        rootLabel="Project files"
      />
    </CoreAdminContext>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  folders = [
    folder(1, "Drawings"),
    folder(2, "Submissions"),
    folder(3, "Revision B", 1),
  ];
  files = [
    file(10, "Site plan.pdf"),
    file(11, "Old notes.txt", { deleted_at: "2026-12-20T08:00:00Z" }),
  ];
  api.canChangeFiles.mockResolvedValue(true);
  api.listFolders.mockImplementation(async () => folders);
  api.listFiles.mockImplementation(
    async (_scope, folderId: number | null, trash: boolean) =>
      files.filter((f) =>
        trash
          ? f.deleted_at != null
          : f.deleted_at == null && f.folder_id === folderId,
      ),
  );
  api.ensureProjectFolders.mockImplementation(async () => {
    folders = [folder(1, "Drawings"), folder(2, "Submissions")];
  });
  api.trashFile.mockImplementation(async (id: number) => {
    files = files.map((f) =>
      f.id === id ? { ...f, deleted_at: "2026-12-24T08:00:00Z" } : f,
    );
  });
  api.restoreFile.mockImplementation(async (id: number) => {
    files = files.map((f) => (f.id === id ? { ...f, deleted_at: null } : f));
  });
});

describe("FileBrowser", () => {
  it("lists folders and files with their size and date", async () => {
    renderBrowser();
    await expect
      .element(page.getByRole("button", { name: "Drawings" }))
      .toBeVisible();
    await expect.element(page.getByText("Site plan.pdf")).toBeVisible();
    await expect.element(page.getByText("2.4 MB")).toBeVisible();
    await expect.element(page.getByText("10 Dec 2026")).toBeVisible();
    expect(page.getByText("Old notes.txt").query()).toBeNull();
  });

  it("opens a folder and goes back with the breadcrumb", async () => {
    renderBrowser();
    await page.getByRole("button", { name: "Drawings" }).click();
    await expect
      .element(page.getByRole("button", { name: "Revision B" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Drawings", { exact: true }).last())
      .toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Project files" }).click();
    await expect
      .element(page.getByRole("button", { name: "Submissions" }))
      .toBeVisible();
  });

  it("shows upload and folder actions only to people who may change the files", async () => {
    api.canChangeFiles.mockResolvedValue(false);
    renderBrowser();
    await expect.element(page.getByText("Site plan.pdf")).toBeVisible();
    expect(page.getByRole("button", { name: "Upload" }).query()).toBeNull();
    expect(page.getByRole("button", { name: "New folder" }).query()).toBeNull();
    expect(page.getByRole("button", { name: "Trash" }).query()).toBeNull();
  });

  it("creates the standard folders when a manager opens an empty project", async () => {
    folders = [];
    renderBrowser();
    await expect
      .element(page.getByRole("button", { name: "Submissions" }))
      .toBeVisible();
    expect(api.ensureProjectFolders).toHaveBeenCalledWith(9);
  });

  it("does not create folders for someone who cannot change the files", async () => {
    folders = [];
    files = [];
    api.canChangeFiles.mockResolvedValue(false);
    renderBrowser();
    await expect.element(page.getByText("This folder is empty.")).toBeVisible();
    expect(api.ensureProjectFolders).not.toHaveBeenCalled();
  });

  it("refuses a file type that cannot be stored without sending it", async () => {
    renderBrowser();
    await expect
      .element(page.getByRole("button", { name: "Upload" }))
      .toBeVisible();
    const input = page.getByLabelText("Choose files to upload");
    await input.upload(new File(["x"], "setup.exe"));
    await expect
      .element(page.getByText("setup.exe: this type of file cannot be stored."))
      .toBeVisible();
    expect(api.uploadFile).not.toHaveBeenCalled();
  });

  it("uploads into the open folder", async () => {
    api.uploadFile.mockImplementation(
      async (_scope, folderId: number | null, f: File) => {
        files = [...files, file(20, f.name, { folder_id: folderId })];
      },
    );
    renderBrowser();
    await page.getByRole("button", { name: "Drawings" }).click();
    await page
      .getByLabelText("Choose files to upload")
      .upload(new File(["plan"], "GA plan.pdf"));
    await expect
      .element(page.getByRole("button", { name: "GA plan.pdf" }))
      .toBeVisible();
    expect(api.uploadFile.mock.calls[0][1]).toBe(1);
  });

  it("shows the real upload progress on the Upload button", async () => {
    let report: (share: number) => void = () => undefined;
    let finish: () => void = () => undefined;
    api.uploadFile.mockImplementation(
      (_scope, _folderId, _file, onProgress: (share: number) => void) => {
        report = onProgress;
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
    );
    renderBrowser();
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await expect.element(button("Upload")).toBeVisible();

    await page
      .getByLabelText("Choose files to upload")
      .upload(new File(["plan"], "GA plan.pdf"));
    await expect.element(button("Upload 0%")).toBeVisible();
    report(0.45);
    await expect.element(button("Upload 45%")).toBeVisible();

    finish();
    await expect.element(button("Upload")).toBeVisible();
  });

  it("moves a file to the trash and restores it", async () => {
    renderBrowser();
    await page
      .getByRole("button", { name: "Actions for Site plan.pdf" })
      .click();
    await page.getByRole("menuitem", { name: "Move to trash" }).click();
    await expect
      .element(page.getByText("Site plan.pdf"))
      .not.toBeInTheDocument();

    await page.getByRole("button", { name: "Trash" }).click();
    await expect.element(page.getByText("Site plan.pdf")).toBeVisible();
    await page.getByRole("button", { name: "Restore" }).first().click();
    await page.getByRole("button", { name: "Project files" }).click();
    await expect.element(page.getByText("Site plan.pdf")).toBeVisible();
  });

  it("filters the open folder by name", async () => {
    renderBrowser();
    await expect.element(page.getByText("Site plan.pdf")).toBeVisible();
    await page.getByLabelText("Search this folder").fill("draw");
    await expect
      .element(page.getByRole("button", { name: "Drawings" }))
      .toBeVisible();
    expect(page.getByText("Site plan.pdf").query()).toBeNull();
  });
});
