# Phase A: Auth & Session Diagnosis (`docs/audit/06-auth-diagnosis.md`)

**Branch:** `fix/auth-session` (from `origin/develop`)  
**Date:** 2026-12-09

---

## 1. Places That Can End a Session
From `git grep -n "signOut\|onAuthStateChange" src/` and inspection of `src/components/atomic-crm/providers/supabase/authProvider.ts`:
- `authProvider.ts`:
  - `checkAuth`: Previously called `getIsInitialized()` *before* `getSession()`; if `init_state` returned `false` or 401/error, it called `clearAuthSessionCache()` and `await getSupabaseClient().auth.signOut()`, throwing `{ redirectTo: "/sign-up" }` (fixed on `develop` in `66a25ad8` by checking `getSession()` first).
  - `checkError`: On HTTP `401`, attempts `refreshSession()`; if refresh fails, calls `clearAuthSessionCache()` and throws `error` (causing `ra-core` to redirect to `/login`).
  - `logout`: Calls `clearAuthSessionCache()` and `getSupabaseClient().auth.signOut({ scope: "local" })`.
  - `onAuthStateChange`: Not currently wired in `supabase.ts` / `authProvider.ts` for `SIGNED_OUT` / `TOKEN_REFRESHED` / `USER_UPDATED`.

## 2. Supabase Client Count
- `git grep -n "createClient" src/` found **1** browser client:
  - `src/components/atomic-crm/providers/supabase/supabase.ts` (`getSupabaseClient()` singleton).
- **Gap**: `storageKey` is not explicitly set per environment (local / QA / prod), and `detectSessionInUrl: true` is set without hash-routing awareness.

## 3. Service-Role Key Check
- `git grep -n "service_role\|SERVICE_ROLE" .env* src/` returned **0 matches** in `src/` and `.env*` files.
- Frontend uses `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SB_PUBLISHABLE_KEY` only.

## 4. Source of "Every 2 Seconds" / F12 Logout Loop
1. **Viewport resize on F12 (`499x512` Responsive mode)**: Opening DevTools in Responsive mode shrinks width below `768px`, switching `<CRM>` from `<DesktopAdmin>` to `<MobileAdmin>`, which remounts `<Admin>` and re-runs `checkAuth` + `getIdentity` + `checkError`.
2. **`init_state` 401/false before session check**: When `checkAuth` ran `getIsInitialized()` before `getSession()`, any `init_state` failure triggered `signOut()`.
3. **Missing `public.companies` (404) & `contacts?id=eq.9` (406)**: `companies` was renamed to `organizations` (`20261103000000_s1_rename_companies_to_organizations.sql`); `contacts?id=eq.9` used `.single()` on a missing row.

## 5. Supabase Auth Settings (Dashboard — User to Verify)
- **JWT expiry**, **Refresh-token rotation & reuse interval**, **Enable email confirmations**, and **Allowed Redirect URLs** (`http://localhost:5174/**`, `https://qaconnect.goldlandcontracting.ae/**`, `https://connect.goldlandcontracting.ae/**`) are managed in the Supabase Dashboard (`Authentication -> URL Configuration` / `Settings`).

## 6. Exact Trigger Sequence
1. User is on `localhost:5174` or QA/Prod.
2. Route change or `F12` resize remounts `<Admin>` -> `ra-core` calls `checkAuth()`.
3. Previously, `checkAuth()` called `getIsInitialized()` first -> `401` on `init_state` -> `signOut()` -> redirect to `/#/login` or `/#/sign-up`.
