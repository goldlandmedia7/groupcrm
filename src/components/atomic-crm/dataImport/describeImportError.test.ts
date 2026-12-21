import { describe, expect, it } from "vitest";

import { describeImportError } from "./describeImportError";

describe("describeImportError", () => {
  it("names the empty column of a NOT NULL violation", () => {
    const error = {
      code: "23502",
      message:
        'null value in column "name" of relation "deals" violates not-null constraint',
    };
    expect(describeImportError(error)).toBe(
      'The "name" column is empty, but every row needs it.',
    );
  });

  it("explains a value of the wrong type with the value itself", () => {
    const error = new Error(
      'invalid input syntax for type bigint: "bd71d520-2aa7-438a-9128-7b123e15b362"',
    );
    expect(describeImportError(error)).toBe(
      '"bd71d520-2aa7-438a-9128-7b123e15b362" is not a valid whole number.',
    );
  });

  it("turns a row-level security refusal into a permission message", () => {
    const error = {
      body: {
        code: "42501",
        message: 'new row violates row-level security policy for table "deals"',
      },
    };
    expect(describeImportError(error)).toBe(
      "You don't have permission to add these records for the selected company.",
    );
  });

  it("keeps a database message that already explains itself", () => {
    const error = {
      code: "23514",
      message: "To move this deal to Won, add: Budget",
    };
    expect(describeImportError(error)).toBe(
      "To move this deal to Won, add: Budget",
    );
  });
});
