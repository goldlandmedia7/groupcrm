import { describe, expect, it } from "vitest";
import { childFolders, folderOptions, folderPath } from "./fileTree";

const folder = (
  id: number,
  name: string,
  parent_id: number | null = null,
  sort_order = 0,
) => ({ id, name, parent_id, sort_order });

const folders = [
  folder(1, "Drawings", null, 1),
  folder(2, "Submissions", null, 2),
  folder(3, "Revision B", 1),
  folder(4, "Revision A", 1),
  folder(5, "Electrical", 3),
];

describe("childFolders", () => {
  it("lists the top level in the standard order", () => {
    expect(childFolders(folders, null).map((f) => f.name)).toEqual([
      "Drawings",
      "Submissions",
    ]);
  });

  it("sorts subfolders by name when they share an order", () => {
    expect(childFolders(folders, 1).map((f) => f.name)).toEqual([
      "Revision A",
      "Revision B",
    ]);
  });
});

describe("folderPath", () => {
  it("returns the chain from the top level", () => {
    expect(folderPath(folders, 5).map((f) => f.name)).toEqual([
      "Drawings",
      "Revision B",
      "Electrical",
    ]);
  });

  it("is empty at the top level or for an unknown folder", () => {
    expect(folderPath(folders, null)).toEqual([]);
    expect(folderPath(folders, 99)).toEqual([]);
  });

  it("stops on a loop instead of hanging", () => {
    const looped = [folder(1, "A", 2), folder(2, "B", 1)];
    expect(folderPath(looped, 1).map((f) => f.name)).toEqual(["B", "A"]);
  });
});

describe("folderOptions", () => {
  it("offers the top level, then every folder indented under its parent", () => {
    expect(folderOptions(folders, "Project files")).toEqual([
      { id: null, label: "Project files" },
      { id: 1, label: "\u2003Drawings" },
      { id: 4, label: "\u2003\u2003Revision A" },
      { id: 3, label: "\u2003\u2003Revision B" },
      { id: 5, label: "\u2003\u2003\u2003Electrical" },
      { id: 2, label: "\u2003Submissions" },
    ]);
  });
});
