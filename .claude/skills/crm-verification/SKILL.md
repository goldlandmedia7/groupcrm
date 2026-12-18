---
name: crm-verification
description: GroupCRM definition of done and verification loop - which checks to run, how to read their real output, what counts as passed, and how to report. Use before saying any change is done, before committing or pushing, and before recommending a merge.
---

# Verification loop

"It compiles" is not done. Done means the behaviour was observed.

## Commands (run from the repo root, read the output)

| Check | Command | Notes |
|---|---|---|
| Types | `npx tsc --noEmit --project tsconfig.app.json` | same as `npm run typecheck` |
| Lint | `npm run lint` | 0 errors; do not add new warnings |
| Format | `npx prettier --check <changed files>` | the pre-commit hook also formats staged files |
| App + edge unit tests | `CI=true npx vitest run --project app --project functions` | plain `vitest run` also runs `.claude` harness tests that fail on Windows |
| Build | `npm run build` | |
| Database | rolled-back test on QA, then `supabase/tests/*.sql` | see `rls-rbac-security` |
| CI | `.github/workflows/ci.yml`: typecheck, `npm test`, functions tests, build, `supabase test db` | |

Inside the agent harness, developers and reviewers must NOT run these by hand
(`validation-commands.md`); hooks run them.

## Reading results honestly

- Count what ran: "692 passed, 1 skipped" - say skipped tests are skipped.
- A test that times out under full-suite load but passes alone is flaky, not
  passing: report both runs.
- A test written for a fix must fail on the old code (check it once).
- Never delete or weaken a test to go green.

## Behaviour checks for CRM features

Pick what applies and say which you did:
- two users in different companies and roles (allowed and denied);
- fresh login and a reload (data persists);
- realtime: second session updates without refresh;
- mobile width (375px) and keyboard-only use of new forms;
- browser console free of errors; network responses 2xx for the happy path;
- form validation: empty submit shows field messages and saves nothing.

## Report format

Root cause - files changed - database changes (and whether applied to QA) -
checks with their actual numbers - what was not verified - branch/commit.
Branch from latest `origin/develop`; push the feature branch only; the user
opens the PR. Never push to `develop` or `main`.
