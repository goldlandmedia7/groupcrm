# Secrets & GitHub Environments Configuration Guide

> Live mapping: `connect.goldlandcontracting.ae` uses Supabase `wzeepawnofhelprgptnk`; `qaconnect.goldlandcontracting.ae` uses `nkwewheqnlvaacqhazmo`. Both sites are hosted on ONE Vercel project, `groupcrm` in the Goldland team: `main` = Production (connect), `develop` = Preview branch domain (qaconnect). The old personal project `groupcrm-easi` is retired. Supabase deploys: see `SUPABASE_DEPLOY_PIPELINE.md`.
>
> Vercel environment variables (Project Settings -> Environment Variables), names only:
>
> | Name | Production (`main`) | Preview (`develop` and other branches) |
> |---|---|---|
> | `VITE_SUPABASE_URL` | production Supabase URL | QA Supabase URL |
> | `VITE_SB_PUBLISHABLE_KEY` | production publishable key | QA publishable key |
> | `VITE_INBOUND_EMAIL` | optional | optional |
> | `VITE_ATTACHMENTS_BUCKET` | optional (`attachments`) | optional (`attachments`) |
>
> Never set `VITE_IS_DEMO` on either; never put a service-role key or any secret in a `VITE_*` variable.

Configure two **GitHub Environments** under **Repository Settings → Environments**:
1. `qa` — No required reviewers (auto-deploys from `develop`), Deployment branches: `develop` only.
2. `production` — **Required reviewers enabled** (add authorized release approvers), Deployment branches: `main` only.

> **Security Rule**: Never share Production secrets with `qa`, and never store `LIVEKIT_API_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*` frontend variables.

The browser obtains LiveKit room tokens only through the authenticated
`meeting-token` Edge Function. Configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and
`LIVEKIT_API_SECRET` as Edge Function secrets in each Supabase project and
deploy the meeting functions. Do not configure a `VITE_LIVEKIT_API_SECRET`.

The user invitation function creates the account and sends a password setup
email through Supabase Auth. Configure the Auth Site URL, redirect allowlist,
and email provider for each environment. Build-time
`VITE_SUPABASE_URL`/`VITE_SB_PUBLISHABLE_KEY` must refer to that same Supabase
project; a closed connection to `/rest/v1` is an environment/network
connectivity issue and cannot be repaired by form validation.

---

## Environment A: `qa` (GitHub Environment)

### Environment Variables (`vars`)
| Name | Example / Description |
|---|---|
| `QA_SUPABASE_URL` | `https://<qa-project-ref>.supabase.co` |
| `QA_SB_PUBLISHABLE_KEY` | QA Supabase publishable (`sb_publishable_...`) key |
| `QA_APP_URL` | `https://qaconnect.goldlandcontracting.ae` (used for post-deploy health checks) |
| `QA_CNAME` | `qa-groupcrm.goldlandcontracting.ae` (written to `dist/CNAME`) |
| `QA_DEPLOY_REPOSITORY` | `Asjad-Zaki/groupcrm-qa` (dedicated QA Pages repo so custom domain doesn't conflict with Prod) |
| `QA_DEPLOY_BRANCH` | `qa-pages` (default) |
| `QA_INBOUND_EMAIL` | Optional QA Postmark inbound email |
| `QA_ATTACHMENTS_BUCKET` | `attachments` |

### Environment Secrets (`secrets`)
| Name | Description |
|---|---|
| `QA_SUPABASE_ACCESS_TOKEN` | Supabase CLI personal/CI access token |
| `QA_SUPABASE_DB_PASSWORD` | QA Postgres database password |
| `QA_SUPABASE_PROJECT_ID` | QA Supabase project ref |
| `QA_LIVEKIT_URL` | `wss://<qa-livekit>.livekit.cloud` |
| `QA_LIVEKIT_API_KEY` | QA LiveKit API key (synced to QA Edge Functions) |
| `QA_LIVEKIT_API_SECRET` | QA LiveKit API secret (synced to QA Edge Functions) |
| `QA_DEPLOY_TOKEN` | GitHub PAT if deploying to a separate QA Pages repository |
| `QA_POSTMARK_WEBHOOK_USER` | Optional QA Postmark webhook username |
| `QA_POSTMARK_WEBHOOK_PASSWORD` | Optional QA Postmark webhook password |
| `QA_POSTMARK_WEBHOOK_AUTHORIZED_IPS` | Optional comma-separated IP allowlist |

---

## Environment B: `production` (GitHub Environment)

### Environment Variables (`vars`)
| Name | Example / Description |
|---|---|
| `PROD_SUPABASE_URL` | `https://wzeepawnofhelprgptnk.supabase.co` |
| `PROD_SB_PUBLISHABLE_KEY` | Production Supabase publishable key |
| `PROD_APP_URL` | `https://connect.goldlandcontracting.ae` |
| `PROD_CNAME` | `groupcrm.goldlandcontracting.ae` (written to `dist/CNAME`) |
| `PROD_DEPLOY_REPOSITORY` | `Asjad-Zaki/groupcrm` (or dedicated Prod pages repo) |
| `PROD_DEPLOY_BRANCH` | `gh-pages` (default) |
| `PROD_INBOUND_EMAIL` | Production Postmark inbound email |
| `PROD_ATTACHMENTS_BUCKET` | `attachments` |

### Environment Secrets (`secrets`)
| Name | Description |
|---|---|
| `PROD_SUPABASE_ACCESS_TOKEN` | Production Supabase CLI access token |
| `PROD_SUPABASE_DB_PASSWORD` | Production Postgres database password |
| `PROD_SUPABASE_PROJECT_ID` | `wzeepawnofhelprgptnk` |
| `PROD_LIVEKIT_URL` | `wss://crm-fm742mor.livekit.cloud` |
| `PROD_LIVEKIT_API_KEY` | Production LiveKit API key (Edge Functions only) |
| `PROD_LIVEKIT_API_SECRET` | Production LiveKit API secret (Edge Functions only) |
| `PROD_DEPLOY_TOKEN` | GitHub PAT if deploying to a separate Prod Pages repository |
| `PROD_POSTMARK_WEBHOOK_USER` | Production Postmark webhook username |
| `PROD_POSTMARK_WEBHOOK_PASSWORD` | Production Postmark webhook password |
| `PROD_POSTMARK_WEBHOOK_AUTHORIZED_IPS` | Production Postmark IP allowlist |
