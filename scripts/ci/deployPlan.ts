// Decides what the Supabase deploy workflow may do, so a merge can never:
//  - publish a function that was never deliberately put live on that project,
//  - flip a live function's sign-in requirement (verify_jwt),
//  - replay dozens of migrations when the remote migration ledger is out of date.
// Runs in CI with Node's built-in TypeScript support (no dependencies).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export interface LiveFunction {
  slug: string;
  verify_jwt: boolean;
}

export interface FunctionPlan {
  deploy: string[];
  notLive: string[];
  liveWithoutSource: string[];
  mismatches: { slug: string; live: boolean; config: boolean }[];
}

/** verify_jwt per function from config.toml; Supabase's default is true. */
export const configuredVerifyJwt = (
  configToml: string,
  slug: string,
): boolean => {
  const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const section = new RegExp(
    `^\\[functions\\.${escaped}\\]\\s*$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`,
    "m",
  ).exec(configToml);
  const value = section?.[1].match(/^\s*verify_jwt\s*=\s*(true|false)\s*$/m);
  return value ? value[1] === "true" : true;
};

export const planFunctionDeploys = (
  live: LiveFunction[],
  localSlugs: string[],
  configToml: string,
): FunctionPlan => {
  const liveBySlug = new Map(live.map((fn) => [fn.slug, fn]));
  const local = new Set(localSlugs);
  const mismatches = live
    .filter((fn) => local.has(fn.slug))
    .map((fn) => ({
      slug: fn.slug,
      live: fn.verify_jwt,
      config: configuredVerifyJwt(configToml, fn.slug),
    }))
    .filter((row) => row.live !== row.config);
  return {
    deploy: [...local].filter((slug) => liveBySlug.has(slug)).sort(),
    notLive: [...local].filter((slug) => !liveBySlug.has(slug)).sort(),
    liveWithoutSource: live
      .map((fn) => fn.slug)
      .filter((slug) => !local.has(slug))
      .sort(),
    mismatches,
  };
};

/** Migrations `supabase db push --dry-run` says it would apply. */
export const pendingMigrations = (dryRunOutput: string): string[] => [
  ...new Set(dryRunOutput.match(/\b\d{14}_[\w-]+\.sql\b/g) ?? []),
];

const localFunctionSlugs = (dir: string): string[] =>
  readdirSync(dir).filter(
    (name) =>
      !name.startsWith("_") &&
      !name.startsWith(".") &&
      statSync(join(dir, name)).isDirectory(),
  );

const main = (args: string[]): number => {
  const [command, ...rest] = args;
  if (command === "functions") {
    const [liveJsonFile] = rest;
    const live = JSON.parse(
      readFileSync(liveJsonFile, "utf8"),
    ) as LiveFunction[];
    const plan = planFunctionDeploys(
      live,
      localFunctionSlugs("supabase/functions"),
      readFileSync("supabase/config.toml", "utf8"),
    );
    console.error(
      `not live here, skipped (deploy once by hand): ${plan.notLive.join(", ") || "none"}`,
    );
    console.error(
      `live without source in this branch: ${plan.liveWithoutSource.join(", ") || "none"}`,
    );
    if (plan.mismatches.length > 0) {
      for (const row of plan.mismatches) {
        console.error(
          `::error::${row.slug}: live verify_jwt=${row.live} but config.toml says ${row.config}`,
        );
      }
      return 1;
    }
    process.stdout.write(`${plan.deploy.join("\n")}\n`);
    return 0;
  }
  if (command === "migrations") {
    const [dryRunFile, maxText] = rest;
    const pending = pendingMigrations(readFileSync(dryRunFile, "utf8"));
    const max = Number(maxText);
    console.error(`pending migrations: ${pending.length}`);
    pending.forEach((name) => console.error(`  ${name}`));
    if (pending.length > max) {
      console.error(
        `::error::${pending.length} pending migrations (limit ${max}). The remote migration ledger is probably out of date; repair it before deploying (see docs/devops/SUPABASE_DEPLOY_PIPELINE.md).`,
      );
      return 1;
    }
    return 0;
  }
  console.error(
    "usage: deployPlan.ts functions <live.json> | migrations <dry-run.txt> <max>",
  );
  return 2;
};

if (process.argv[1]?.endsWith("deployPlan.ts")) {
  process.exitCode = main(process.argv.slice(2));
}
