# Supabase deploy pipeline

`.github/workflows/deploy-supabase.yml` applies migrations and updates Edge
Functions:

- **QA** (`nkwewheqnlvaacqhazmo`): automatically on every push to `develop`
  that touches `supabase/migrations`, `supabase/functions`, `supabase/config.toml`
  or `scripts/ci`.
- **Production** (`wzeepawnofhelprgptnk`): only by hand (Actions → "Deploy
  Supabase" → target `production`), only from `main`, through the `production`
  GitHub Environment. Configure required reviewers on that environment.

The workflow is **off** until the repository variable
`SUPABASE_DEPLOY_ENABLED` is `true`. Do not enable it before the ledger repair
below is done for that project.

## Safety rules built in (`scripts/ci/deployPlan.ts`, unit-tested)

1. **Stale ledger guard.** The job runs `supabase db push --dry-run` first and
   stops if it fails or would apply more than `MAX_PENDING_MIGRATIONS`
   (default 5) migrations. A long pending list means the remote ledger does not
   reflect what is already applied; replaying would fail or damage data.
2. **Only live functions are updated.** A function that was never deployed to
   that project (stubs such as `meeting-ics`, `whatsapp-webhook`) is skipped.
   Putting a new function live is a deliberate, manual first deploy.
3. **Sign-in requirement never flips.** If a live function's `verify_jwt`
   differs from `supabase/config.toml`, the job stops before deploying.
4. **No secrets are synced.** Function secrets stay managed in each project.

## Secrets and variables

Per GitHub Environment (`qa`, `production`):

| Name | Kind | Value |
|---|---|---|
| `QA_SUPABASE_ACCESS_TOKEN` / `PROD_SUPABASE_ACCESS_TOKEN` | secret | A Supabase access token used only by CI |
| `QA_SUPABASE_DB_PASSWORD` / `PROD_SUPABASE_DB_PASSWORD` | secret | That project's database password |
| `QA_SUPABASE_PROJECT_ID` / `PROD_SUPABASE_PROJECT_ID` | secret | `nkwewheqnlvaacqhazmo` / `wzeepawnofhelprgptnk` |

Repository variables: `SUPABASE_DEPLOY_ENABLED` (`true` to switch on),
optional `MAX_PENDING_MIGRATIONS`.

## State found on QA (2026-12-21)

- The ledger (`supabase_migrations.schema_migrations`) has 2 rows; the repo has
  73 migration files. Most migrations were applied with `db query`, which does
  not record them.
- The 2 ledger rows (`20261215092806`, `20261215092819`) were applied from the
  dashboard and never committed. Their SQL is kept for reference in
  `qa-dashboard-migrations/`. They must **not** be added to
  `supabase/migrations/`: on a fresh database they would run before the tables
  they change exist (the `20261217130000` messaging baseline already captures
  almost all of their objects idempotently).
- QA does not exactly match the migration files. Examples:
  - from `20261215000000_enterprise_chat_architecture.sql`, the tables exist
    but its `on_messages_after_*` triggers, `idx_message_receipts_*` /
    `idx_notifications_*` indexes and `messages_*_conversation_members`
    policies do not;
  - `messages_participant_update` / `messages_participant_delete` exist
    although `20261217140000` drops them;
  - `init_state` is `security_invoker = true` on QA only;
  - `conversation_reads_member_*` restrictive policies exist on QA only;
  - table `conversation_typing` exists on QA only (unused, empty, no policies).

## Ledger repair (before enabling)

Needs Docker (for an exact schema diff) and explicit approval per project.

1. Install Docker Desktop, then for the project:
   `npx supabase db diff --linked --schema public,storage -f drift_<project>`
   This produces the exact SQL difference between the migration files and the
   live database. Review it: each difference is either a migration to add to
   the repo (QA is right) or a change to apply to QA (the repo is right).
2. Commit the resulting idempotent migration(s) and prove them with a
   rolled-back run (see the `rls-rbac-security` skill).
3. Clean the ledger:
   `npx supabase migration repair --linked --status reverted 20261215092806 20261215092819`
   `npx supabase migration repair --linked --status applied <every version in supabase/migrations>`
4. `npx supabase db push --linked --dry-run` must report nothing to push.
5. Set `SUPABASE_DEPLOY_ENABLED=true`.

Repeat for production with its own approval; its ledger state was not
inspected.
