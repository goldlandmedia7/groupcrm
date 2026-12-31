import { useCallback } from "react";
import { useDataProvider, useGetIdentity, type DataProvider } from "ra-core";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { useCompanyResolver } from "./useCompanyResolver";
import { createEachRow } from "./createEachRow";
import {
  toConfiguredValue,
  toConfiguredValues,
  toInteger,
  toIsoDate,
  toText,
} from "./parseCell";
import {
  leadContactFrom,
  leadNameFrom,
  type LeadContact,
  type LeadContactOwner,
} from "./leadContact";
import type { ImportRow, ProcessImportBatch } from "./types";

const MISSING_NAME =
  'The name is empty. Every lead needs a "first_name" and "last_name", or a "name": use the column headers of the CSV sample.';

/** One CSV row, with the values needed before its deal can be created. */
type DealRow = {
  row: ImportRow;
  companyName: string | undefined;
  stage: string | undefined;
};

/**
 * Creates a lead per CSV row, in the first stage unless the row names another.
 * A row that names a person (first_name, last_name, email_work, phone_work)
 * also creates that contact and links it to the lead. Unknown columns are
 * ignored, missing ones are left empty — except the name, which the database
 * requires. The `company` column holds a company name: matching companies are
 * reused, unknown ones are created.
 */
export function useDealImport(): ProcessImportBatch {
  const { dealCategories, dealStages } = useConfigurationContext();
  const { identity } = useGetIdentity();
  const dataProvider = useDataProvider();
  const getCompanies = useCompanyResolver();

  return useCallback(
    async (batch, tenantId) => {
      // Parse the company name and the stage once per row: both are needed to
      // resolve companies and column indexes up front, then again per deal.
      const rows: DealRow[] = batch.map((row) => ({
        row,
        companyName: toText(row.company),
        // stage is required, so fall back to the first configured one
        stage: toConfiguredValue(row.stage, dealStages) ?? dealStages[0]?.value,
      }));

      const [companies, indexes] = await Promise.all([
        getCompanies(
          rows
            .map(({ companyName }) => companyName)
            .filter((name): name is string => name !== undefined),
          tenantId,
        ),
        appendedIndexes(rows, dataProvider),
      ]);

      const now = new Date().toISOString();
      return createEachRow(
        rows.map(async ({ row, companyName, stage }) => {
          const contact = leadContactFrom(row);
          const name = leadNameFrom(row, contact);
          // Checked here so the person sees the CSV column to fill, not a
          // database constraint name.
          if (!name) {
            throw new Error(MISSING_NAME);
          }
          const companyId = companyName
            ? companies.get(companyName)?.id
            : undefined;
          const contactId = contact
            ? await createContact(dataProvider, contact, now, {
                company_id: companyId,
                tenant_id: tenantId,
                sales_id: identity?.id,
              })
            : undefined;
          return dataProvider.create("deals", {
            data: {
              name,
              company_id: companyId,
              tenant_id: tenantId,
              contact_ids: contactId === undefined ? [] : [contactId],
              categories: toConfiguredValues(row.categories, dealCategories),
              stage,
              description: toText(row.description),
              // amount lands in a bigint column, which rejects "4500.50"
              amount: toInteger(row.amount),
              expected_closing_date: toIsoDate(row.expected_closing_date),
              sales_id: identity?.id,
              // The importer manages the lead until it is reassigned, as when
              // a lead is created by hand.
              owner_id: identity?.id,
              index: indexes.get(row) ?? 0,
              created_at: now,
              updated_at: now,
            },
          });
        }),
      );
    },
    [dataProvider, dealCategories, dealStages, getCompanies, identity?.id],
  );
}

const createContact = async (
  dataProvider: DataProvider,
  contact: LeadContact,
  now: string,
  owner: LeadContactOwner,
) => {
  const { data } = await dataProvider.create("contacts", {
    data: { ...contact, ...owner, first_seen: now, last_seen: now, tags: [] },
  });
  return data.id;
};

/**
 * One distinct index per imported deal, appended below the deals already in its
 * stage and keeping the CSV row order.
 *
 * The Kanban board sorts each column on `index`, and its drag handler shifts the
 * indexes of the cards around the drop target. A column whose deals all share
 * `index: 0` therefore cannot be reordered — the drop writes `index: 0` again
 * and the card snaps back — and its order is whatever the backend returns.
 */
const appendedIndexes = async (
  rows: DealRow[],
  dataProvider: DataProvider,
): Promise<Map<ImportRow, number>> => {
  const stages = [
    ...new Set(
      rows
        .map(({ stage }) => stage)
        .filter((stage): stage is string => stage !== undefined),
    ),
  ];
  const lastIndexes = new Map(
    await Promise.all(
      stages.map(
        async (stage) =>
          [stage, await lastIndexOf(stage, dataProvider)] as const,
      ),
    ),
  );

  return new Map(
    stages.flatMap((stage) => {
      const firstIndex = (lastIndexes.get(stage) ?? -1) + 1;
      return rows
        .filter((candidate) => candidate.stage === stage)
        .map(({ row }, position) => [row, firstIndex + position] as const);
    }),
  );
};

/** Highest index currently used in a stage, or -1 when it holds no deal. */
const lastIndexOf = async (stage: string, dataProvider: DataProvider) => {
  const { data } = await dataProvider.getList("deals", {
    filter: { stage },
    pagination: { page: 1, perPage: 1 },
    sort: { field: "index", order: "DESC" },
  });
  return data[0]?.index ?? -1;
};
