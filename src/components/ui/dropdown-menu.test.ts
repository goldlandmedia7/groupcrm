import { describe, expect, it } from "vitest";

// Base UI throws (error #31) when Menu.GroupLabel renders outside Menu.Group,
// which takes the whole layout down. Every file that uses DropdownMenuLabel
// must therefore also use DropdownMenuGroup.
const sources = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("DropdownMenuLabel usage", () => {
  it("is always paired with a DropdownMenuGroup", () => {
    const offenders = Object.entries(sources)
      .filter(
        ([path, code]) =>
          !path.endsWith("/ui/dropdown-menu.tsx") &&
          /<DropdownMenuLabel\b/.test(code) &&
          !/<DropdownMenuGroup\b/.test(code),
      )
      .map(([path]) => path);

    expect(offenders).toEqual([]);
  });
});
