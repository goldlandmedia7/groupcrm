import { CoreAdminContext, Form, ResourceContextProvider } from "ra-core";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { testI18nProvider } from "@/components/atomic-crm/providers/commons/i18nProvider";

import { ArrayInput } from "./array-input";
import { RefreshButton } from "./refresh-button";
import { SimpleFormIterator } from "./simple-form-iterator";
import { TextInput } from "./text-input";

// Icon-only buttons need a name a screen reader can announce; a tooltip
// alone is not one.
describe("icon-only buttons", () => {
  it("names the refresh button", async () => {
    const screen = await render(
      <CoreAdminContext i18nProvider={testI18nProvider}>
        <RefreshButton />
      </CoreAdminContext>,
    );

    await expect
      .element(screen.getByRole("button", { name: "Refresh" }))
      .toBeInTheDocument();
  });

  it("names every remove button in a list of items", async () => {
    const screen = await render(
      <CoreAdminContext i18nProvider={testI18nProvider}>
        <ResourceContextProvider value="configuration">
          <Form record={{ stages: [{ label: "New" }, { label: "Won" }] }}>
            <ArrayInput source="stages" label={false}>
              <SimpleFormIterator>
                <TextInput source="label" label={false} />
              </SimpleFormIterator>
            </ArrayInput>
          </Form>
        </ResourceContextProvider>
      </CoreAdminContext>,
    );

    await expect
      .element(screen.getByRole("button", { name: "Remove" }).first())
      .toBeVisible();
    expect(
      screen.getByRole("button", { name: "Remove" }).elements(),
    ).toHaveLength(2);
  });
});
