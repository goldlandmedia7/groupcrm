# Production Rollback Runbook

## Policy
- **Frontend**: Restored immediately to the previous known-good `gh-pages` build via `.github/workflows/rollback.yml`.
- **Database**: **Never run destructive automatic DB rollbacks** (`DROP TABLE`, `DROP COLUMN`, `db reset`). All schema migrations must be backward-compatible (additive columns/tables, nullable new columns) so the previous frontend version continues to function cleanly against the current schema.

---

## One-Click Frontend Rollback Procedure

1. Open **GitHub → Actions → Production Rollback** (`rollback.yml`).
2. Click **Run workflow**.
3. Fill in:
   - `target_gh_pages_sha`: Leave **blank** to revert 1 deployment commit on `gh-pages`, or paste a specific `gh-pages` commit SHA.
   - `reason`: Short incident or ticket description (e.g., `Health check failed after release prod-v20261201-1700`).
4. An authorized reviewer approves the **`production`** GitHub Environment gate.
5. The workflow:
   - Checks out the Production `gh-pages` branch history.
   - Resets `gh-pages` to the previous stable commit with `--force-with-lease`.
   - Verifies HTTP `200` on `PROD_APP_URL`.
   - Publishes a Rollback Report to the workflow summary.

## Post-Incident Follow-Up
1. Re-deploy the previous Edge Function version from the corresponding `prod-v*` tag if an Edge Function change caused the regression:
   ```bash
   git checkout prod-vYYYYMMDD-HHMM-<shortsha>
   npx supabase functions deploy --project-ref "$PROD_SUPABASE_PROJECT_ID"
   ```
2. Open a `fix/*` or `hotfix/*` branch, add a regression test, validate in QA (`develop`), and re-promote through `production-deploy.yml`.
