import {
  ListContextProvider,
  ResourceContextProvider,
  type CreateParams,
  type DataProvider,
} from "ra-core";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { buildCompany, StoryWrapper } from "@/test/StoryWrapper";
import { CompanyCreate } from "../companies/CompanyCreate";
import { ContactCreate } from "../contacts/ContactCreate";
import { DataImportButton } from "../dataImport/DataImportButton";
import { DealCreate } from "../deals/DealCreate";

const GOLDLAND = 1;
const CASAVERA = 3;
const EVERY_COMPANY = [1, 2, 3];

type Created = { resource: string; data: Record<string, unknown> };
let created: Created[] = [];

const contactForm = (
  <ResourceContextProvider value="contacts">
    <ContactCreate />
  </ResourceContextProvider>
);
const companyForm = (
  <ResourceContextProvider value="companies">
    <CompanyCreate />
  </ResourceContextProvider>
);

const renderFor = (tenantIds: number[], children: React.ReactNode) =>
  render(
    <StoryWrapper
      data={{ companies: [buildCompany({ id: 1, name: "Acme" })] }}
      dataProvider={{
        getCreatableTenantIds: async () => tenantIds,
        create: (async (resource: string, params: CreateParams) => {
          created.push({ resource, data: params.data });
          return { data: { ...params.data, id: 90 + created.length } };
        }) as DataProvider["create"],
      }}
    >
      {children}
    </StoryWrapper>,
  );

type Screen = Awaited<ReturnType<typeof renderFor>>;

const companyField = (screen: Screen) =>
  screen.getByRole("combobox", { name: /operating company/i });

const fillContact = async (screen: Screen) => {
  await screen.getByLabelText(/first name/i).fill("Grace");
  await screen.getByLabelText(/last name/i).fill("Hopper");
};

const save = (screen: Screen) =>
  screen.getByRole("button", { name: /^(save|create)/i }).click();

const createdIn = (resource: string) =>
  created
    .filter((entry) => entry.resource === resource)
    .map(({ data }) => data.tenant_id);

describe("operating company of a new record", () => {
  beforeEach(async () => {
    created = [];
    localStorage.clear();
    await page.viewport(1400, 1000);
  });

  it("files a contact under the only company of the person, without asking", async () => {
    const screen = await renderFor([CASAVERA], contactForm);
    await fillContact(screen);
    await expect.element(companyField(screen)).not.toBeInTheDocument();

    await save(screen);

    await expect.poll(() => createdIn("contacts")).toEqual([CASAVERA]);
  });

  it("uses the company selected in the header", async () => {
    localStorage.setItem("atomic-crm-active-tenant", "casavera");
    const screen = await renderFor(EVERY_COMPANY, contactForm);
    await fillContact(screen);
    await expect.element(companyField(screen)).not.toBeInTheDocument();

    await save(screen);

    await expect.poll(() => createdIn("contacts")).toEqual([CASAVERA]);
  });

  it("asks when Group is selected, and saves nothing until it is answered", async () => {
    const screen = await renderFor(EVERY_COMPANY, contactForm);
    await expect.element(companyField(screen)).toBeVisible();
    await fillContact(screen);

    await save(screen);
    await expect.element(screen.getByText("Required")).toBeVisible();
    expect(created).toEqual([]);

    await companyField(screen).click();
    await screen.getByRole("option", { name: /Casavera/ }).click();
    await save(screen);

    await expect.poll(() => createdIn("contacts")).toEqual([CASAVERA]);
  });

  it("files a client company under the company of the person", async () => {
    const screen = await renderFor([CASAVERA], companyForm);
    await screen.getByPlaceholder(/company name/i).fill("Marina Hotel");

    await save(screen);

    await expect.poll(() => createdIn("companies")).toEqual([CASAVERA]);
  });

  it("files a lead under the company of the person", async () => {
    const screen = await renderFor(
      [CASAVERA],
      <ListContextProvider value={{ data: [] } as never}>
        <DealCreate open />
      </ListContextProvider>,
    );
    await screen.getByRole("textbox", { name: /^name/i }).fill("Villa fit-out");
    await screen
      .getByRole("combobox", { name: /^(company|organization)/i })
      .click();
    await screen.getByRole("option", { name: "Acme" }).click();

    await save(screen);

    await expect.poll(() => createdIn("deals")).toEqual([CASAVERA]);
  });

  it("adds a client company from inside a form to the company chosen there", async () => {
    const screen = await renderFor(EVERY_COMPANY, contactForm);
    await expect.element(companyField(screen)).toBeVisible();
    const clientCompany = screen.getByRole("combobox", {
      name: /^(company|organization)/i,
    });
    const addClientCompany = async () => {
      await clientCompany.click();
      await screen.getByPlaceholder("Search...").fill("Marina Hotel");
      await screen.getByRole("option", { name: /Create Marina Hotel/ }).click();
    };

    await addClientCompany();
    await expect
      .element(screen.getByText("Choose the operating company first"))
      .toBeVisible();
    expect(created).toEqual([]);

    await companyField(screen).click();
    await screen.getByRole("option", { name: /Casavera/ }).click();
    await addClientCompany();

    await expect.poll(() => createdIn("companies")).toEqual([CASAVERA]);
  });

  it("imports a CSV, and the client companies it names, into the chosen company", async () => {
    const screen = await renderFor(
      [GOLDLAND, CASAVERA],
      <DataImportButton resource="contacts" />,
    );
    await screen.getByRole("button", { name: /import csv/i }).click();
    await expect.element(companyField(screen)).toBeVisible();
    const input =
      document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const csv = "first_name,last_name,company\nGrace,Hopper,Marina Hotel";
    await page
      .elementLocator(input)
      .upload(new File([csv], "contacts.csv", { type: "text/csv" }));
    const start = screen.getByRole("button", { name: /start import/i });
    await expect.element(start).toBeDisabled();

    await companyField(screen).click();
    await screen.getByRole("option", { name: /Casavera/ }).click();
    await start.click();

    await expect.poll(() => createdIn("contacts")).toEqual([CASAVERA]);
    expect(createdIn("companies")).toEqual([CASAVERA]);
  });
});
