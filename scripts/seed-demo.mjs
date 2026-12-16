#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const appEnv = (
  process.env.APP_ENV ||
  process.env.NODE_ENV ||
  ""
).toLowerCase();
const supabaseUrl = (
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  ""
).toLowerCase();

if (appEnv === "production" || supabaseUrl.includes("wzeepawnofhelprgptnk")) {
  console.error(
    "REFUSING TO RUN: seed:demo is blocked in production environments.",
  );
  process.exit(1);
}

const isReset = process.argv.includes("--reset");
const sqlFile = path.resolve(process.cwd(), "supabase/seed_demo.sql");

if (!fs.existsSync(sqlFile)) {
  console.error(`Missing ${sqlFile}`);
  process.exit(1);
}

if (isReset) {
  const resetSql = `
    DELETE FROM public.tasks WHERE text LIKE '[DEMO]%';
    DELETE FROM public.deals WHERE name LIKE '[DEMO]%';
    DELETE FROM public.contacts WHERE last_name LIKE '%[DEMO]%';
    DELETE FROM public.organizations WHERE name LIKE '[DEMO]%';
  `;
  console.warn("Resetting demo data on linked QA/local Supabase...");
  execSync(`npx supabase db query "${resetSql.replace(/\s+/g, " ").trim()}"`, {
    stdio: "inherit",
  });
} else {
  console.warn("Seeding demo data from supabase/seed_demo.sql...");
  execSync(`npx supabase db query --file "${sqlFile}"`, { stdio: "inherit" });
}
