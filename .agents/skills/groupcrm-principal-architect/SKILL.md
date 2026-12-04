---
name: groupcrm-principal-architect
description: Principal Architect standards for Group CRM (goldlandmedia7/groupcrm) covering strict database/environment isolation, QA-first Git flow, Supabase migrations & Edge Functions parity, and CI/CD hygiene.
---

# Group CRM — Principal Architect Workflow & Isolation Standards

Follow these non-negotiable engineering rules whenever working on `c:\CRM\atomic-crm` (`goldlandmedia7/groupcrm`):

## 1. Strict Environment & Database Isolation
- **Never mix Goldland Website and Group CRM databases:**
  - `cdqenmdmpgzdiljzvcse` is **ONLY** for the Goldland Contracting public website (`goldlandcontracting.ae`). Never link `atomic-crm` to it or push CRM migrations to it.
  - `wzeepawnofhelprgptnk` is **Group CRM Production** (`connect.goldlandcontracting.ae` / `main`).
  - `nkwewheqnlvaacqhazmo` is **Group CRM QA** (`qa-connect.goldlandcontracting.ae` / `develop`) and **local dev** (`.env.development.local` / `.env.local` / `.env`) — never point local dev or QA to Production (`wzeepawnofhelprgptnk`).
- **Vercel Environment Scoping:**
  - `Production` env vars (`VITE_SUPABASE_URL`, `VITE_SB_PUBLISHABLE_KEY`) → Production Supabase (`wzeepawnofhelprgptnk`).
  - `Preview` env vars → QA Supabase (`nkwewheqnlvaacqhazmo`).
  - Never put `sb_secret_*` or `SUPABASE_SERVICE_ROLE_KEY` in any `VITE_*` variable.

## 2. QA-First Git & Release Flow
- **Single source of truth:** `https://github.com/goldlandmedia7/groupcrm.git`
- **Branching model:**
  - `feature/*` → PR → `develop` (triggers QA Preview deploy)
  - Verify in QA (UI, console, auth, DB queries, Edge Functions)
  - Only after QA sign-off → PR / merge `develop` → `main` (triggers Production deploy)
- **Before every push to `develop`:**
  1. Run `npm run lint` (0 errors).
  2. Run `npx tsc --noEmit` (0 errors).
  3. Run `npx prettier --config ./.prettierrc.json --end-of-line auto --check "**/*.{mjs,js,json,ts,tsx,css,md,html}"`.
  4. Run `node scripts/check-rls.mjs` and `npm run test:unit:functions`.

## 3. Full-Stack Parity Checklist (Database + Edge Functions + Frontend)
Whenever deploying or migrating an environment (QA or Production), verify **all three** layers:
1. **Database migrations:** All files in `supabase/migrations/` are applied (`supabase_migrations.schema_migrations` count matches local files), and every table in `public` has RLS enabled (`rowsecurity = true`).
2. **Edge Functions:** Deploy all functions (`npx supabase functions deploy --project-ref <ref>`) and verify `/functions/v1/health` does not return `404`.
3. **Frontend build:** Verify the live JS bundle contains the expected `VITE_SUPABASE_URL` for that environment (check for stale PWA service worker caches via Incognito / `Ctrl+Shift+R`).
