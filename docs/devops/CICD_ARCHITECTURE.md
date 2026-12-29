# Dual-Environment CI/CD Architecture (QA + Production)

> **Current setup (supersedes the GitHub Pages workflows described below, which no longer exist):**
>
> - Hosting: one Vercel project, `groupcrm` in the Goldland team, connected to this GitHub repository. Pushing `develop` deploys QA (`qaconnect.goldlandcontracting.ae`); merging into `main` deploys Production (`connect.goldlandcontracting.ae`).
> - GitHub Actions: `ci.yml` (typecheck, unit tests, build, database security tests on every PR and push to `develop`/`main`), `deploy-supabase.yml` (migrations and Edge Functions, off until `SUPABASE_DEPLOY_ENABLED=true`), `uptime.yml` (hourly check of both sites and both Supabase projects).
> - No other hosting integration (Cloudflare Workers, a second Vercel account) is connected to this repository.

## 1. Branching Strategy

| Branch | Purpose | Protection Rules |
|---|---|---|
| `main` | Production-ready releases only | Require PR + passing CI (`ci.yml` & `security-gates.yml`), restrict direct pushes |
| `develop` | QA integration branch | Require PR + passing CI; auto-deploys to QA (`qa-deploy.yml`) |
| `feature/*` | New feature development | Branched from `develop`, PRs target `develop` |
| `fix/*` | Non-critical bug fixes | Branched from `develop`, PRs target `develop` |
| `hotfix/*` | Critical production fixes | Branched from `main`, PRs target `main` (and back-merged to `develop`) |

---

## 2. End-to-End Promotion Flow

1. **Develop**: Engineer creates `feature/<name>` from `develop`.
2. **Pull Request -> `develop`**: `ci.yml` and `security-gates.yml` run ESLint, Prettier, `tsc --noEmit`, `scripts/check-rls.mjs`, Vitest (app + Edge Functions), `npm audit`, Gitleaks, Semgrep, OSV-Scanner, and production build validation.
3. **Merge -> `develop`**: `qa-deploy.yml` automatically builds with QA variables, pushes migrations & Edge Functions to the **QA Supabase** project, deploys `dist/` to QA GitHub Pages (`qa-pages`), and runs post-deploy smoke & health checks.
4. **QA Testing & Sign-off**: QA/product team tests the live QA URL (`qa.groupcrm.ae` or QA GitHub Pages URL).
5. **Promote to `main`**: Merge/fast-forward the **exact tested commit SHA** from `develop` into `main` via PR.
6. **Production Approval Gate**: Trigger **Production Promotion** (`production-deploy.yml`) via GitHub Actions `workflow_dispatch` with `target_sha`.
   - `verify-promotion` verifies `target_sha` is on `origin/main` and has a `success` run in `qa-deploy.yml`.
   - `deploy-production` pauses at the **`production` GitHub Environment** until an authorized reviewer clicks **Approve and deploy**.
7. **Production Release**: Builds from `target_sha` with Production credentials, tags `prod-vYYYYMMDD-HHMM-<shortsha>`, deploys Prod Supabase + Edge Functions + `gh-pages`, and runs Production health checks.
