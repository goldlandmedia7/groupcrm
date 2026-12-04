#!/usr/bin/env node
/* eslint-disable no-console -- CLI reporting script */
/**
 * Database reproducibility guard.
 *
 * `supabase db reset` replays supabase/migrations/*.sql in filename order on an
 * empty database. If a migration touches a table that no earlier migration
 * created (out-of-band schema drift), the reset breaks — and so does any fresh
 * deploy via `supabase db push`.
 *
 * This script simulates that replay statically (no database needed):
 *   * For each migration, in order, it collects the tables the file CREATES
 *     (create table / rename to) and the tables it USES (alter table without
 *     `if exists`, create index ... on, create policy ... on, FK references,
 *     insert into, update, delete from).
 *   * Any table used before it exists is reported as a reset breaker.
 *   * It also lists tables declared in supabase/schemas/ that no migration ever
 *     creates (declarative-schema-only tables) → not reproducible from migrations.
 *
 * Run with `node scripts/db-baseline-check.mjs` or `make db-baseline-check`.
 * Pass --strict to exit non-zero when breakers exist (wire into CI once the
 * baseline migration has reconciled the history).
 */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const migrationsDir = join(root, "supabase", "migrations");
const schemasDir = join(root, "supabase", "schemas");
const strict = process.argv.includes("--strict");

// Schemas we never manage and expect to pre-exist.
const SYSTEM_SCHEMAS = new Set([
  "auth",
  "storage",
  "extensions",
  "pg_catalog",
  "information_schema",
  "vault",
  "realtime",
  "graphql",
  "graphql_public",
  "net",
  "pgsodium",
  "pgsodium_masks",
  "cron",
  "supabase_functions",
  "supabase_migrations",
]);

// Optional `schema.` qualifier + bare identifier.
const Q = String.raw`(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?`;

/** @returns {string|null} normalized public table name, or null if system/other schema */
function normalize(schema, name) {
  if (schema && schema.toLowerCase() !== "public") return null;
  const n = name.toLowerCase();
  if (SYSTEM_SCHEMAS.has(n)) return null;
  return n;
}

// Remove anything that is not executable DDL/DML at migration top level:
// dollar-quoted bodies (functions, DO blocks), block comments and line comments.
// Function bodies reference tables lazily and must not count as reset breakers.
function strip(sql) {
  return (
    sql
      .replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, " ")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/--[^\n]*/g, " ")
      // Privilege statements (`grant references on table ...`) are not schema
      // dependencies and would otherwise look like FK "references".
      .replace(/^[ \t]*(?:grant|revoke)\b[^\n]*/gim, " ")
  );
}

function matches(sql, re) {
  return [...sql.matchAll(re)]
    .map((m) => normalize(m[1], m[2]))
    .filter(Boolean);
}

function scan(rawSql) {
  const sql = strip(rawSql);

  const creates = new Set([
    ...matches(
      sql,
      new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${Q}`, "gi"),
    ),
  ]);

  // alter table "x" rename to "y"  → y now exists
  for (const m of sql.matchAll(
    new RegExp(
      `alter\\s+table\\s+(?:if\\s+exists\\s+)?${Q}\\s+rename\\s+to\\s+"?(\\w+)"?`,
      "gi",
    ),
  )) {
    const schema = m[1];
    const to = m[3];
    if ((!schema || schema.toLowerCase() === "public") && to) {
      creates.add(to.toLowerCase());
    }
  }

  const uses = new Set([
    // NOTE: `alter table if exists` is a no-op on a missing table, so it is
    // deliberately not treated as a use. Bare `alter table` is. `only` is the
    // pg_dump `alter table only ...` form.
    ...matches(
      sql,
      new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?!if\\s+exists)${Q}`, "gi"),
    ),
    ...matches(
      sql,
      new RegExp(
        `create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?\\S+\\s+on\\s+${Q}`,
        "gi",
      ),
    ),
    ...matches(
      sql,
      new RegExp(
        `create\\s+policy\\s+(?:"[^"]+"|'[^']+'|\\w+)\\s+on\\s+${Q}`,
        "gi",
      ),
    ),
    // \b so `communication_preferences` does not match as a FK "references".
    ...matches(sql, new RegExp(`\\breferences\\b\\s+${Q}`, "gi")),
    ...matches(sql, new RegExp(`insert\\s+into\\s+${Q}`, "gi")),
    ...matches(sql, new RegExp(`update\\s+${Q}\\s+set`, "gi")),
    ...matches(sql, new RegExp(`delete\\s+from\\s+${Q}`, "gi")),
  ]);

  return { creates, uses };
}

const migrationFiles = existsSync(migrationsDir)
  ? readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => ({ name: f, path: join(migrationsDir, f) }))
  : [];

const createdSoFar = new Set();
const breakers = []; // { file, table }

for (const file of migrationFiles) {
  const sql = readFileSync(file.path, "utf8");
  const { creates, uses } = scan(sql);

  // A table is fine if it was created earlier OR in this same file.
  for (const table of uses) {
    if (!createdSoFar.has(table) && !creates.has(table)) {
      breakers.push({ file: file.name, table });
    }
  }

  for (const t of creates) createdSoFar.add(t);
}

// Declarative-schema tables that no migration ever creates.
const schemaTables = new Set();
if (existsSync(schemasDir)) {
  for (const f of readdirSync(schemasDir).filter((x) => x.endsWith(".sql"))) {
    const { creates } = scan(readFileSync(join(schemasDir, f), "utf8"));
    for (const t of creates) schemaTables.add(t);
  }
}
const schemaOnly = [...schemaTables].filter((t) => !createdSoFar.has(t)).sort();

// De-duplicate breakers by table, keeping the first file that hits it.
const byTable = new Map();
for (const b of breakers) {
  if (!byTable.has(b.table)) byTable.set(b.table, b.file);
}
const missingTables = [...byTable.keys()].sort();

console.log("DB reproducibility check (simulated `supabase db reset`)");
console.log(`  migrations replayed  : ${migrationFiles.length}`);
console.log(`  tables created       : ${createdSoFar.size}`);

if (missingTables.length > 0) {
  console.error("");
  console.error(
    `DRIFT: ${missingTables.length} table(s) are used by a migration but created by none.`,
  );
  console.error(
    "`supabase db reset` / a fresh `db push` fails at first use of each:",
  );
  for (const t of missingTables) {
    console.error(`  - ${t}  (first used in ${byTable.get(t)})`);
  }
  console.error("");
  console.error(
    "Fix: generate a baseline migration from the live DB (`npx supabase db dump",
  );
  console.error(
    "--local --schema public`) then back-fill the missing CREATE TABLE statements.",
  );
}

if (schemaOnly.length > 0) {
  console.log("");
  console.log(
    `WARNING: ${schemaOnly.length} table(s) exist only in supabase/schemas/, not in any migration:`,
  );
  for (const t of schemaOnly) console.log(`  - ${t}`);
}

if (missingTables.length === 0) {
  console.log("");
  console.log(
    "OK: every table used by a migration is created by an earlier one.",
  );
  process.exit(0);
}

if (!strict) {
  console.log("");
  console.log("advisory: exiting 0; run with --strict to fail CI.");
}

process.exit(strict ? 1 : 0);
