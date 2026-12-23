# Production migration plan (develop -> production)

Status: **plan only. Nothing here has been run against production.**
Production project: `wzeepawnofhelprgptnk`. QA project: `nkwewheqnlvaacqhazmo`.
Each step marked **[approval]** needs a separate, explicit go-ahead from the
owner before it runs.

## 1. What has to move

`main` (what production is built from) was last updated on 2026-12-15 (PR #80).
`develop` is far ahead:

| Area | Change |
|---|---|
| Database | 35 new migrations, `20261215000000` to `20261223140000` (49 on `main`, 84 on `develop`) |
| Edge Functions, new | `meeting-invite`, `meeting-livekit-webhook`, `meeting-member-request`, `meeting-sweep`, `push-config`, `push-send` |
| Edge Functions, changed | `meeting-guest-admit`, `meeting-guest-request`, `meeting-guest-token`, `meeting-moderate`, `meeting-token`, `user-access`, `users`, `_shared` |
| `supabase/config.toml` | `verify_jwt` set per function (`meeting-guest-request`, `meeting-guest-token`, `meeting-livekit-webhook`, `push-send` are `false` and check their own secret or token) |
| Frontend | Everything merged since PR #80 (sidebar, portals, projects, quotes and invoices, messenger, meetings, web push, skeletons, ...) |

No migration hardcodes a project id or URL. The push trigger reads its URL and
secret from Vault, so production needs its own values (section 3).

## 2. Production state is unknown

The QA ledger (`supabase_migrations.schema_migrations`) has 2 rows for 84 files,
because most QA migrations were applied with `db query`, and QA has drifted
from the files (see `SUPABASE_DEPLOY_PIPELINE.md`). Production has never been
inspected. Before deciding anything we need to know, read-only:

1. which of the 49 `main` migrations are really applied (objects present, not
   just ledger rows);
2. the ledger rows;
3. whether `public.departments` has rows (`20261218120000` refuses to run if it
   does, by design, and needs a data move first);
4. installed extensions (`pg_cron`, `pg_net`, `http`, `pgjwt`, `unaccent`,
   `citext`) and whether `pg_cron`/`pg_net` can be enabled on this plan;
5. row counts of the main tables, as a baseline to compare after the move;
6. the deployed Edge Functions and their `verify_jwt` (`supabase functions list`).

**[approval]** A read-only inspection of production with a **new** access token
(the token pasted in chat earlier is compromised and must be revoked first).

## 3. Prerequisites (before any production write)

- [ ] **Rotate leaked secrets**: revoke the old Supabase access token; rotate the
      LiveKit API secret and set the new one on QA and production.
- [ ] **CI green on `develop`** (`fix/ci-green`), including `supabase test db`,
      which has never run in CI. This proves all 84 migrations apply cleanly to an
      empty database.
- [ ] **QA ledger repaired** as in `SUPABASE_DEPLOY_PIPELINE.md` (needs Docker for
      `db diff`). Until then, QA is not a faithful rehearsal of production.
- [ ] **Backups**: confirm production daily backups / PITR are on, and take a
      manual backup (`pg_dump` of schema and data) just before the move.
- [ ] **Production function secrets** prepared (names only, values stay in
      Supabase): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`,
      `CRM_BASE_URL`, `VAPID_KEYS_JSON` (a **new** key pair, not QA's),
      `VAPID_SUBJECT`, `PUSH_WEBHOOK_SECRET` (new), plus the existing Postmark,
      Twilio and WhatsApp ones if those features are used.
- [ ] **Production Vault secrets**: `push_function_url` (production `push-send` URL)
      and `push_webhook_secret` (same value as `PUSH_WEBHOOK_SECRET`).
- [ ] **LiveKit webhook** pointed at production `meeting-livekit-webhook`.
- [ ] **Frontend build** fixed (the Cloudflare build is failing) and its production
      variables set: `VITE_SUPABASE_URL` and `VITE_SB_PUBLISHABLE_KEY` for the
      production project only. No secret in any `VITE_*` variable.
- [ ] **Release freeze**: one agreed window, users told; no merges to `develop`
      during it.

## 4. Rehearsal

**[approval]** Restore the production backup into a throwaway Supabase project
(or a local database), apply the 35 migrations there, deploy the functions, run
`supabase/tests` and the smoke checks in section 6. Fix anything that fails
on `develop` and repeat. Production is touched only after a clean rehearsal.

## 5. Cut-over (in this order)

1. **[approval]** Promote: PR `develop` -> `main` of the exact commit that passed
   CI and the rehearsal.
2. **[approval]** Manual backup of production, then apply migrations in file
   order, each inside a transaction, stopping at the first error. If the
   production ledger is clean, `supabase db push --linked` from `main`;
   otherwise apply the pending files one by one and record them with
   `migration repair` (decided from the inspection in section 2).
3. **[approval]** Set function secrets and Vault secrets (section 3).
4. **[approval]** Deploy changed functions, then the new ones
   (`supabase functions deploy <name> --project-ref wzeepawnofhelprgptnk --use-api`).
   Check each `verify_jwt` matches `config.toml`.
5. **[approval]** Deploy the frontend built from the same `main` commit.

Database first, then functions, then frontend: the old frontend keeps working
on the new schema for the few minutes in between, while the new frontend would
fail on the old schema.

## 6. Checks right after

- Row counts match the baseline (no data lost).
- `select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity` = 0.
- `cron.job` has `meeting-reminders`, `expire-direct-calls`,
  `purge-read-notifications`.
- Function probes without a token return 401 (`push-config`, `meeting-token`,
  `user-access`); `push-send` without the secret returns 401.
- Two test accounts in different companies: sign in, open leads, projects,
  quotes, invoices, messenger; one sees nothing of the other's company.
- A test meeting: host joins, guest waits and is admitted.
- Browser console free of errors.

## 7. Rollback

- **Frontend**: redeploy the previous build (`ROLLBACK_RUNBOOK.md`).
- **Functions**: redeploy from the previous `main` commit.
- **Database**: migrations are not reversible one by one. If a check in
  section 6 fails on data, restore the backup taken in step 5.2 (or PITR to
  just before it). Anything written by users after the move would be lost, so
  decide within the release window.

## 8. Docs to correct

`CICD_ARCHITECTURE.md` describes `qa-deploy.yml`, `production-deploy.yml` and
`security-gates.yml`, which are not in `.github/workflows/` on `develop`
(only `ci.yml`, `deploy-supabase.yml`, `uptime.yml`). Update it after the move.
