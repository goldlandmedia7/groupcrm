# Production release plan (develop -> production)

Status: **plan only. Nothing here has been run against production.**
Written 2026-12-29, facts checked again 2026-12-31. Replaces the version on `docs/production-migration-plan`.

- Production project: `wzeepawnofhelprgptnk`. QA project: `nkwewheqnlvaacqhazmo`.
- **[approval]** marks a step that needs its own go-ahead from the owner.
- `[ ]` marks something not done or not confirmed yet.

## 1. What has to move

`main` was last updated on 2026-12-15 (PR #80).

| Area | Change once the project VAT commit is merged into `develop` |
|---|---|
| Database | 52 migrations of 101, from `20261215000000` to `20261231100000` |
| New functions | `file-download`, `meeting-invite`, `meeting-livekit-webhook`, `meeting-member-request`, `meeting-sweep`, `push-config`, `push-send` |
| Changed functions | `delete_note_attachments`, `meeting-guest-admit`, `meeting-guest-request`, `meeting-guest-token`, `meeting-moderate`, `meeting-token`, `postmark`, `user-access`, `users` |
| Shared code | `_shared` changed, so every other function live in production is redeployed too |
| Website | Everything merged since PR #80 |

**The old website does not work properly on the new database.** Since
`20261230180000` the database no longer assumes company 1, and the old website does
not send a company, so people in several companies cannot add contacts, client
companies or leads. Chat and note files have also moved to private buckets. The
release therefore needs a short window in which nobody uses the CRM.

## 2. Find out what production looks like

Production has never been inspected, so its real state is unknown.

1. **[approval]** The owner opens the production project, SQL editor, pastes
   `docs/devops/production-preflight.sql` and runs it. It is one read-only `SELECT`
   and returns counts and object names only.
2. The owner sends back the result, and the list of functions shown under Edge
   Functions.

How to read it:

| Result | Meaning |
|---|---|
| Any `Blocker` above 0 | A migration will stop. Fix the data in the rehearsal first |
| `Departments` above 0 | `20261218120000` refuses to run by design; its rows must be moved to a company first |
| `Release tables already present` is not `none` | Some migrations were already applied by hand; work out which before going on |
| `Extensions needed but not available` is not `none` | Reminders or push notifications cannot be installed as they are |
| Under `Security`, anything but `none` in the first two rows | A gap in production today; tell the owner straight away |
| `Notes` / `tasks the release will move` | Corrected automatically. Keep the numbers |
| `... whose owner does not work in that company` | Probably filed under the wrong company. The release does not move these: the owner decides |
| `Active people with no company` | They cannot add anything after the release. Give them a company first |
| `Public files` above 0 | Old files that anyone with the link can open. See section 8 |

Keep the `Rows by company` numbers: section 7 compares against them.

## 3. Before the rehearsal

- [x] Merge `feat/mobile-chat` into `develop` (PR #184).
- [x] Merge the proforma and tax invoices into `develop` (PR #185).
- [ ] Apply `20261231100000_project_payments_with_vat.sql` on QA, then merge the project
      VAT commit into `develop`. `20261230220000` is already on QA.
- [ ] Merge the `package-lock.json` fix. Without it CI stops at `npm ci`, so no test or
      migration check has run on `develop` since at least 2026-12-22.
- [x] Two migrations shared version `20261223160000`, which must be unique in the
      ledger. `overdue_reminders` is now `20261223170000`, with its content unchanged.
- [x] `20261229150000_tags_and_favicon_write_rules.sql` applied on QA (2026-12-29).
- [x] `supabase/tests/user_lifecycle.sql` updated to the current access list.
- [ ] CI green on `develop`, including `supabase test db`. That proves all the
      migrations apply in order to an empty database.
- [ ] Test the new website on QA with one real user from each company, and one person
      who works in several.
- [ ] Rotate leaked secrets: revoke the Supabase access token that was pasted in chat,
      and rotate the LiveKit API secret. Confirm with the owner if this is already done.
- [ ] Move `public/Stamped Sign.png` and `public/WORD FILE GL LETTERHEAD.pdf` out of
      `public/` on the build PC. A build made there would publish them.

## 4. Prepare production settings

Names only. Values are typed into Supabase or the host, never into git or chat.

- [ ] Backups: confirm daily backups are on, and that a backup can be restored.
- [ ] Function secrets: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`,
      `CRM_BASE_URL`, `VAPID_KEYS_JSON` (a new key pair, not the QA one),
      `VAPID_SUBJECT`, `PUSH_WEBHOOK_SECRET` (new). Postmark, Twilio and WhatsApp ones
      only if those features are used.
- [ ] Vault secrets: `push_function_url` (production `push-send`) and
      `push_webhook_secret` (same value as `PUSH_WEBHOOK_SECRET`). Without them push
      notifications stay off and nothing else breaks.
- [ ] LiveKit webhook pointed at production `meeting-livekit-webhook`.
- [ ] Website variables for the production project only: `VITE_SUPABASE_URL`,
      `VITE_SB_PUBLISHABLE_KEY`, and `VITE_IS_DEMO` not `true`. No secret in any
      `VITE_*` variable.
- [ ] Know which host serves the production website, and that the previous version can
      be put back from there.

## 5. Rehearsal

**[approval]** Creating a temporary Supabase project may cost money, and it will hold
real customer data, so only the people who run the release get access.

1. Restore a production backup into the temporary project.
2. Empty its Vault secrets, set no Postmark, Twilio or WhatsApp secrets, and stop its
   scheduled jobs, so it cannot contact real people.
3. Run the pre-flight check and compare it with production.
4. Apply the pending migrations in file order, each in a transaction. Stop at the first
   error, fix it on `develop`, restore again and start over.
5. Deploy the functions, run `supabase/tests`, and do the checks in section 7.
6. Write down how long steps 4 and 5 took. That sets the length of the window.
7. Delete the temporary project.

Do not touch production until one rehearsal has run from start to end without a fix.

## 6. Release (in this order)

1. Tell everyone the window. No merges to `develop` or `main` until it is over.
2. **[approval]** Merge the exact rehearsed commit into `main`. If the host deploys
   `main` by itself, **switch that off first**: the new website must come last.
3. Ask everyone to stop using the CRM, and run the pre-flight check again for final
   numbers.
4. **[approval]** Take a manual backup and check that it finished. The database backup
   does not contain the uploaded files themselves, only the list of them.
5. **[approval]** Apply the pending migrations exactly as rehearsed, stopping at the
   first error. Then record each one with `supabase migration repair --status applied`
   if they were not applied with `db push`.
6. **[approval]** Set the function and Vault secrets from section 4.
7. **[approval]** Deploy the changed functions, then the new ones, then the rest of those
   already live. Check that `verify_jwt` matches `supabase/config.toml` for each.
8. **[approval]** Deploy the website built from the same `main` commit.
9. Do the checks in section 7, then tell everyone they can start, and to close and reopen
   the app so that they get the new version.

## 7. Checks before people come back

- `Rows by company` totals match the numbers from step 3. Notes and tasks may move
  between companies by the numbers in `Wrong company`; no total may go down.
- Under `Security`: `none`, `none`, and only the `attachments` bucket is public.
- All `the release will move` counts are now 0.
- `cron.job` lists `meeting-reminders`, `expire-direct-calls`,
  `purge-read-notifications` and `overdue-reminders`.
- `user-access`, `push-config` and `meeting-token` answer 401 without a login, and
  `push-send` answers 401 without its secret.
- With one real person from each company: sign in; add a contact, a client company, a
  lead, a task and a note with a file; send a chat photo. Each record is in their own
  company, and the other two people cannot see it. Delete the test records afterwards.
- With a person in several companies and "Group" selected: the form asks for the company.
- A test meeting: the host joins, a guest waits and is let in.
- On one Android phone and one iPhone: sign in, open a chat, open a project.

## 8. After the release

- **Old public files.** Files added before the release stay public until they are moved.
  If the pre-flight check counted any, write and rehearse a separate move:
  copy each file to its private bucket, point its note or message at the copy, check that
  it opens, and only then delete the public one.
- **Records under the wrong company.** Give the owner the list and move only what they
  confirm. Notes and tasks follow automatically.
- Turn on automatic database deploys only after the ledger is right
  (`SUPABASE_DEPLOY_PIPELINE.md`).

## 9. If something goes wrong

| Problem | What to do |
|---|---|
| A migration fails | It is rolled back on its own; earlier ones stay. Do not improvise: restore the backup, or go on only with a fix that was rehearsed |
| Counts are wrong or data is missing | Restore the backup from step 4 |
| A function fails | Redeploy it from the previous `main` commit, if it works with the new database |
| The website fails | Fix forward if it is quick. Putting the old website back is only a stopgap, because of the limits in section 1 |

Restoring the backup loses everything entered after it was taken. That is why nobody
uses the CRM until section 7 passes, and why the decision to go back is made before then.
After a restore, also put the previous functions and website back.

## 10. Decisions for the owner

1. When is the window, and who tells the staff?
2. May we create a temporary project with a copy of production for the rehearsal?
3. Who runs the production steps, and who checks each company afterwards?
4. Which of these are used in production from day one: push notifications, meetings,
   inbound email, SMS, WhatsApp?
