import { describe, expect, it } from "vitest";

import { friendlyErrorMessage } from "./friendlyError";

describe("friendlyErrorMessage", () => {
  it.each([
    [
      "Edge Function returned a non-2xx status code",
      "Something went wrong on our side. Please try again in a moment. If it keeps happening, tell your administrator.",
    ],
    [
      'new row violates row-level security policy for table "quotes"',
      "You don't have permission to do this. Ask your administrator if you need access.",
    ],
    [
      "TypeError: Failed to fetch",
      "We couldn't connect to the server. Check your internet connection and try again.",
    ],
    [
      'duplicate key value violates unique constraint "sales_employee_code_key"',
      "This already exists. Check for a duplicate entry and try again.",
    ],
    [
      'null value in column "title" of relation "tasks" violates not-null constraint',
      "Some required information is missing. Fill in every field marked with * and try again.",
    ],
    ["JWT expired", "Your session has expired. Please sign in again."],
    [
      "Lead could not be created: permission denied for table leads",
      "You don't have permission to do this. Ask your administrator if you need access.",
    ],
  ])("rewrites %j in plain words", (technical, plain) => {
    expect(friendlyErrorMessage(technical)).toBe(plain);
  });

  it("keeps messages that are already written for people", () => {
    const message = "Another user already has this employee code.";
    expect(friendlyErrorMessage(message)).toBe(message);
  });
});
