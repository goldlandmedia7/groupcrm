# ECC integration review

Reviewed 2026-12-18. Source: https://github.com/affaan-m/ECC (MIT, release 2.2.3,
2026-10-01), read from its README and install documentation. Nothing was installed.

## What ECC is

An "agent harness" for Claude Code and other coding agents: about 72 agents, 328
skills, 99 command shims, hooks, opt-in rules and a security scanner (AgentShield).
Official install paths for Claude Code: `npx ecc-universal@2.2.3 setup` (guided),
or `/plugin marketplace add https://github.com/affaan-m/ECC` + `/plugin install ecc@ecc`.
Manual installs write to `~/.claude/skills`, `~/.claude/agents` and hook entries in
`~/.claude/settings.json`; plugin installs auto-load ECC hooks.

## Decision: do not install; adopt selected practices

| Reason | Detail |
|---|---|
| Agent name clash | ECC ships `planner`, `code-reviewer`, `security-reviewer`. Our harness routes to our own `planner` and `quality-reviewer`; same-name agents at user level make dispatch ambiguous. |
| Duplicate hooks | ECC's hooks (pre-tool security, destructive git, secret detection, post-edit formatting, session summaries) fire on the same events as our ~30 project hooks (`bash-guard`, `format-on-write`, `validate-on-stop`, ...). Running both doubles cost and produces conflicting blocks. |
| Size | Most skills target stacks we do not use (Go, Python, Django, Spring, Rails, Swift, C++, PyTorch) or business content (articles, investor materials). Each installed skill's description is loaded for routing. |
| Windows | Its continuous-learning observer and memory-vault writes have open defects on native Windows (our main workstation). |
| Data egress | `/astra-review` sends diffs to OpenAI through the Codex CLI. Not acceptable for customer code without a decision. |
| Learning | Auto-learned "instincts" must never override security rules, tenant isolation or git protections; reviewing generated skills costs more than writing the few we need. |

## Practices adopted (as project skills, no new hooks)

| ECC capability | Where it lives now |
|---|---|
| Verification loop (no "done" without evidence) | `.claude/skills/crm-verification` |
| Search first / systematic debugging | `.claude/skills/crm-debugging` |
| Database reviewer checklist | `.claude/skills/rls-rbac-security` (investigation list + rolled-back tests) |
| Security reviewer | existing `quality-reviewer` agent + `security-triggers.md` rule + `rls-rbac-security` |
| Planner / architect | existing `planner` agent + `crm-architecture` skill |
| TDD guide | existing `testing.md` rule (acceptance-test-driven) |
| Build-error resolver | `crm-debugging` (CI section) |
| Hook profiles | already covered by our hooks; none added |

## Capability areas requested, and coverage

| Area | Status |
|---|---|
| Planner, architect, code/security reviewer, test engineer | Covered by harness agents (opt-in) and skills |
| Database / Supabase / PostgreSQL / authz | `rls-rbac-security`, `backend-dev`, `writing-migrations` |
| Frontend / React / TypeScript | `frontend-dev`, `typescript.md`, `web-patterns.md` |
| CI/CD | `crm-verification`; single workflow `.github/workflows/ci.yml` |
| Performance | not a separate skill yet; no recurring performance work to encode |
| Documentation | `documentator` agent; `docs/assumptions.md` decision log |

## If ECC is reconsidered later

Use exactly one method (the guided setup), run it on a copy of `~/.claude` first,
choose `--profile minimal` without hooks, install project-scoped only, rename or
skip agents that clash, review every file it writes, and record the change here.
