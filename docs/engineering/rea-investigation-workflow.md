# Evidence-based investigation workflow

Reviewed 2026-12-18. Source: https://github.com/morluto/rea (MIT for REA code).

## REA: evaluated, not adopted

REA ("reverse engineer anything") connects coding agents through MCP to analysis
tools for software **without source code**: native binaries (via Hopper, Ghidra,
IDA or Kuna), JavaScript/Electron apps, .NET assemblies, Android apps, firmware,
websites and recorded runtime/network activity. Setup (`npx rea-agents setup`)
rewrites agent configuration.

Not adopted because:
- we own GroupCRM's source, schema and edge functions; reading them is more exact
  than reconstructing behaviour from bundles;
- its strengths (decompilation, Android, firmware) are unrelated to a web CRM;
- it would add another MCP server and configuration rewrite for no gain;
- analysing third-party systems such as Bitrix24 beyond their public documentation
  is out of scope (authorization and licence terms).

## The workflow we use instead

Use it when a task needs to understand how a screen behaves, why a request fails,
or how a documented workflow should work.

### Sources of evidence (in order of exactness)

1. **Our source code** (LSP for symbols; grep for SQL and strings).
2. **Live QA schema** via read-only `npx supabase db query --linked` (columns,
   policies, function bodies). Schema files may be stale.
3. **A failing test**: vitest browser test or rolled-back SQL acting as a role.
4. **Browser on QA** with a test account: DOM, console, network tab (Playwright
   MCP or Chrome DevTools). Record request URL, status, response error body.
5. **CI evidence**: failing step via the GitHub API, then the job log.
6. **Public documentation** of a product being benchmarked (help center, feature
   pages), never its private APIs or bundles.

### Steps

1. Write the question precisely ("why does saving an invoice show success but no row?").
2. Collect evidence from the most exact source first.
3. Form one hypothesis and test it (a query, a test, one request).
4. Record the finding with its evidence in the PR/report.
5. Turn the finding into a regression test where possible.

### Boundaries

- Only systems we own or are authorised to test: QA (`qaconnect.goldlandcontracting.ae`,
  Supabase `nkwewheqnlvaacqhazmo`). Never production for investigation.
- Never extract, print or store credentials, session tokens, or customer data.
  Use throwaway test users (`@example.invalid`) inside rolled-back transactions.
- Never send GroupCRM customer data to external analysis services.
- Screenshots for reports must not show real customer records.
