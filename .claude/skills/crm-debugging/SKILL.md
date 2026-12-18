---
name: crm-debugging
description: Evidence-first debugging for GroupCRM - reproduce on QA or in a test, find the exact failing layer (UI, data provider, RLS, trigger, RPC, edge function, realtime, deployment), prove the root cause, then fix minimally. Use for any bug report, crash stack, "it doesn't save", 401/403/400, blank page, or failing CI job.
---

# Evidence-first debugging

A fix without a reproduced cause is a guess. Work down this ladder and stop at
the first layer that explains the evidence.

## 1. Capture the evidence

- Exact error text, stack, URL, user role and company, time.
- Minified React/Base UI errors: decode the code (e.g. Base UI #31 =
  `Menu.GroupLabel` outside `Menu.Group`). Map the component stack to `src/`.
- CI: the failing step (`/actions/runs/<id>/jobs`), then the job log. Public
  annotations rarely name the test; ask the user for the log or `gh auth login`
  if `gh` is not authenticated. Never guess which test failed.

## 2. Locate the layer

| Symptom | Look at |
|---|---|
| Crash on render | the component in the stack; write a browser test that renders it |
| UI says saved, nothing in DB | the data provider call: does every column exist on QA? `information_schema.columns` |
| 400 from PostgREST | column/constraint/check names in the message |
| 401 | session / token expiry (`providers/commons/authSession.ts`), edge fn `AuthMiddleware` |
| 403 / "permission denied" / 0 rows | RLS policy, grants, `crm_has_permission` result for that user and company |
| Works for admin, not staff | permission key or data scope; `crm_my_permissions()` as that user |
| Stale screen | realtime publication + `REALTIME_SYNC_TABLES`, `broadcastCrmMutation` |
| Works locally, not on QA | deployed bundle vs branch, env vars, migration not applied on QA |

Load `rls-rbac-security` for anything database-side.

## 3. Reproduce

Prefer the cheapest faithful reproduction:
1. a vitest browser test (`vitest-browser-react`, `page`) that fails on current code;
2. a rolled-back SQL script on QA acting as the affected role;
3. Playwright / browser on QA with a test account (never real customer data).

The failing test must fail before the fix and pass after. Keep it as the
regression test.

## 4. Fix minimally, then widen the search

- Change only what the cause requires; note adjacent problems instead of fixing them.
- Search for the same pattern elsewhere. A source-scanning guard test is cheap
  (e.g. `src/components/ui/dropdown-menu.test.ts` fails on any
  `DropdownMenuLabel` used outside a `DropdownMenuGroup`).

## 5. Verify

Load `crm-verification`. Report: symptom, root cause with evidence, fix, test
that proves it, anything still unverified (e.g. "not click-tested on QA").
