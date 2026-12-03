#!/usr/bin/env node
/* eslint-disable no-console -- CLI reporting script */
/**
 * RLS coverage guard.
 *
 * A `CREATE POLICY` is inert until the table has `ALTER TABLE ... ENABLE ROW
 * LEVEL SECURITY`. This script statically audits the SQL in supabase/schemas/
 * and supabase/migrations/ and fails if any table that defines one or more
 * policies does not also have RLS enabled (in either place). That invariant was
 * violated by 40 feature tables (messages, conversations, projects, leads, ...),
 * leaving them readable/writable across tenants.
 *
 * The table inventory comes from the declarative schema (schemas/); the
 * enable/policy inventory spans schemas + migrations so that RLS enabled only
 * in a migration is still counted.
 *
 * Run locally with `node scripts/check-rls.mjs` or via `make check-rls`.
 */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const schemasDir = join(__dirname, "..", "supabase", "schemas");
const migrationsDir = join(__dirname, "..", "supabase", "migrations");

// Matches an optional `public.` qualifier and captures the bare table name.
// The trailing (?!\.) makes schema-qualified names from other schemas (e.g.
// `storage.objects`, managed by Supabase) fail to match instead of being
// truncated to their schema name.
const IDENT = '(?:"?public"?\\.)?"?([a-zA-Z0-9_]+)"?(?![\\w.])';

function collect(file) {
  const sql = readFileSync(file, "utf8");
  const pick = (re) => [...sql.matchAll(re)].map((m) => m[1].toLowerCase());

  return {
    tables: pick(
      new RegExp(
        `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${IDENT}`,
        "gi",
      ),
    ),
    rlsEnabled: pick(
      new RegExp(
        `alter\\s+table\\s+(?:if\\s+exists\\s+)?${IDENT}\\s+enable\\s+row\\s+level\\s+security`,
        "gi",
      ),
    ),
    policyTargets: pick(
      new RegExp(
        `create\\s+policy\\s+(?:"[^"]+"|'[^']+'|[a-zA-Z0-9_]+)\\s+on\\s+${IDENT}`,
        "gi",
      ),
    ),
  };
}

const readSqlFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".sql"))
        .map((f) => join(dir, f))
    : [];

const schemaFiles = readSqlFiles(schemasDir);
const migrationFiles = readSqlFiles(migrationsDir);

const tables = new Set();
const rlsEnabled = new Set();
const policyTargets = new Set();

// Table inventory: declarative schema only.
for (const file of schemaFiles) {
  collect(file).tables.forEach((t) => tables.add(t));
}

// RLS + policy inventory: schemas + migrations.
for (const file of [...schemaFiles, ...migrationFiles]) {
  const found = collect(file);
  found.rlsEnabled.forEach((t) => rlsEnabled.add(t));
  found.policyTargets.forEach((t) => policyTargets.add(t));
}

const violations = [...policyTargets].filter((t) => !rlsEnabled.has(t)).sort();
const unprotected = [...tables]
  .filter((t) => !rlsEnabled.has(t) && !policyTargets.has(t))
  .sort();

console.log("RLS coverage check");
console.log(`  schema files          : ${schemaFiles.length}`);
console.log(`  migrations scanned    : ${migrationFiles.length}`);
console.log(`  tables (schema)       : ${tables.size}`);
console.log(`  tables with policies  : ${policyTargets.size}`);
console.log(`  tables with RLS on    : ${rlsEnabled.size}`);

if (unprotected.length > 0) {
  console.log("");
  console.log(
    `WARNING: ${unprotected.length} table(s) have neither RLS nor policies (deny-by-default needed):`,
  );
  for (const t of unprotected) console.log(`  - ${t}`);
}

if (violations.length > 0) {
  console.error("");
  console.error(
    `FAILED: ${violations.length} table(s) define policies but do NOT have RLS enabled.`,
  );
  console.error(
    "Their policies are inert and multi-tenant isolation does not apply:",
  );
  for (const t of violations) console.error(`  - ${t}`);
  console.error("");
  console.error(
    "Fix: add `alter table public.<table> enable row level security;` to",
  );
  console.error("supabase/schemas/05_policies.sql and ship a migration.");
  process.exit(1);
}

console.log("");
console.log("OK: every table with policies has RLS enabled.");
