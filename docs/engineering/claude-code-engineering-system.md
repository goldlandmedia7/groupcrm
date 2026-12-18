# Claude Code engineering system for GroupCRM

How Claude Code is set up to work on this repository, and the workflow every
change follows. Written 2026-12-18. Update it when the setup changes.

## 1. What is installed

| Layer | Where | What |
|---|---|---|
| Project instructions | `CLAUDE.md`, `AGENTS.md` | Product rules, security rules, commands, architecture of the Atomic base |
| Rules | `.claude/rules/*.md` (14) | Coding style, TypeScript, testing, security triggers, git policy, worktree scope, validation commands, web security, English-only |
| Agent harness | `.claude/agents/` (7) | orchestrator, planner, developer, quality-reviewer, merger, documentator, test-writer. Opt-in only (`#harness`) |
| Hooks | `.claude/hooks/*.mjs`, wired in `.claude/settings.json` | Bash guard, Docker block, migration-write guard, nested-orchestrator block, merge/promotion guards, format-on-write, TypeScript-shortcut check, validation on agent stop, e2e on feature review, session bootstrap/cleanup |
| Skills | `.claude/skills/` | See section 2 |
| Commands | `.claude/commands/` | harness-diff, harness-revert, harness-target, ponytail* |
| MCP servers | `.mcp.json` | Playwright only (browser checks) |
| Plugins | `.claude/settings.json` | Only `typescript-lsp` enabled |

No user-level hooks or plugins are configured, so project hooks never run twice.

## 2. Skills and when they load

Skills load on demand from their description; only the relevant one enters context.

| Need | Skill |
|---|---|
| Where a feature lives, how modules connect to companies and permissions | `crm-architecture` |
| Any database, RLS, RPC, grant, trigger or edge-function change; "permission denied" or "0 rows" | `rls-rbac-security` |
| Bug report, crash, failing CI | `crm-debugging` |
| Before saying done, committing or recommending a merge | `crm-verification` |
| Meetings / LiveKit / guest admission | `livekit-meetings` |
| Messenger / chat realtime | `crm-messaging` |
| "What are we missing compared to Bitrix24" | `bitrix24-feature-analysis` |
| React, forms, lists, data provider | `frontend-dev` (existing) |
| Backend conventions | `backend-dev` (existing) |
| Harness deploy-time migrations | `writing-migrations` (existing) |
| Browser tests | `e2e-conventions`, `playwright-testing` (existing) |
| Theming | `shadcn-customization` (existing) |
| Simplest-solution review | `ponytail*` (existing) |

Deliberately **not** created, because an existing skill already covers them:
react-typescript (`frontend-dev`), supabase-postgresql and edge-functions
(`backend-dev` + `rls-rbac-security`), crm-testing and crm-code-review
(`crm-verification` + `testing.md` rule + quality-reviewer agent), crm-ci-cd
(`crm-verification`; CI is a single workflow), crm-automation and
crm-ux-accessibility (no automation engine exists yet; accessibility rules live in
`frontend-dev` and `crm-verification`; create them when there is real content).

## 3. Workflow for every request

1. **Understand** the business goal and who uses it (company, role).
2. **Investigate** the real code, the live QA schema and logs. Use LSP for symbols.
3. **Reproduce** with a failing test or a rolled-back SQL script (`crm-debugging`).
4. **Root cause** with evidence.
5. **Plan** files, database changes, tests and risks. Ask only for decisions that are the user's.
6. **Implement** the smallest change on a fresh branch from `origin/develop`.
7. **Verify** with real output (`crm-verification`).
8. **Review** security, data integrity, backward compatibility.
9. **Report** root cause, files, database changes (and whether applied to QA),
   test numbers, what was not verified, branch and commit.

Use the smallest set of agents that fits. The harness is for large multi-ticket work
when the user opts in; ordinary fixes are done in the main session.

## 4. Git and environments

- `main` = production. `develop` = QA (`qaconnect.goldlandcontracting.ae`, Supabase `nkwewheqnlvaacqhazmo`).
- One task per branch, created from the latest `origin/develop`
  (`git fetch origin develop:refs/remotes/origin/develop` on clones whose fetch
  refspec only tracks `main`).
- Push the feature branch only; the user opens and merges PRs. Never push to
  `develop` or `main`, never force-push.
- Database changes are applied to QA only, after a rolled-back test passes.
  Never `db push`/`db reset`, never insert migration-ledger rows, never touch production.

## 5. What was evaluated and not adopted

- **ECC** (agent harness toolkit): not installed. It ships its own `planner`,
  `code-reviewer` and `security-reviewer` agents (name clash with ours) and hooks
  on the same events as ours. Its useful practices were folded into the skills
  above. See `ecc-integration-review.md`.
- **REA** (reverse-engineering toolkit): not installed; we own the source.
  See `rea-investigation-workflow.md`.
- **Awesome lists**: used as an index only. See `awesome-resources-review.md`.

## 6. Known gaps in the setup

- `gh` CLI is not authenticated on the main workstation, so CI job logs cannot be
  read by the agent; ask the user for the log or `gh auth login`.
- The Playwright MCP server fails to start on Windows sessions, so UI changes are
  not click-tested by the agent; say so in reports.
- `AGENTS.md` describes the stock Atomic CRM; GroupCRM specifics live in
  `crm-architecture` and `docs/assumptions.md`.
