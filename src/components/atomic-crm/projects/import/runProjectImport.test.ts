import { describe, expect, it, vi } from "vitest";
import type { DataProvider } from "ra-core";
import type { ImportAction, ImportPlan } from "./planProjectImport";
import { describeSaveError, runProjectImport } from "./runProjectImport";

const createAction = (line: number, reference: string): ImportAction =>
  ({
    kind: "create",
    row: { line, reference_no: reference },
    data: { reference_no: reference },
  }) as unknown as ImportAction;

const planOf = (actions: ImportAction[]): ImportPlan => ({
  actions,
  creates: actions.length,
  updates: 0,
  unchanged: 0,
});

describe("runProjectImport", () => {
  it("keeps saving after a refused row and reports it with its line", async () => {
    const create = vi.fn(
      (_resource: string, { data }: { data: { reference_no: string } }) =>
        data.reference_no === "GLP-02"
          ? Promise.reject(
              new Error(
                'new row violates row-level security policy for table "projects"',
              ),
            )
          : Promise.resolve({ data: { id: 1, ...data } }),
    );
    const dataProvider = { create } as unknown as DataProvider;
    const actions = Array.from({ length: 7 }, (_, index) =>
      createAction(index + 2, `GLP-0${index + 1}`),
    );
    const progress: number[] = [];

    const result = await runProjectImport(
      dataProvider,
      planOf(actions),
      (done) => progress.push(done),
    );

    expect(result.created).toBe(6);
    expect(result.failures).toEqual([
      {
        line: 3,
        reference: "GLP-02",
        message:
          "You do not have permission to add or edit projects in this company.",
      },
    ]);
    expect(progress).toEqual([5, 7]);
  });
});

describe("describeSaveError", () => {
  it("explains duplicate references and bad values in plain words", () => {
    expect(describeSaveError({ code: "23505", message: "duplicate key" })).toBe(
      "Another project already uses this reference number.",
    );
    expect(
      describeSaveError({
        code: "22008",
        message: "date/time field value out of range",
      }),
    ).toBe(
      "A value has the wrong format (date/time field value out of range).",
    );
    expect(describeSaveError(new Error(""))).toBe(
      "The project could not be saved.",
    );
  });
});
