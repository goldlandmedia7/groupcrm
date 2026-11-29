# Phase 0 - RECON

## Architecture Diagram (Mermaid)

```mermaid
graph TD
    subgraph Frontend
        A[React 19 + TypeScript] -->|Vite 8| B[Browser]
        B -->|TanStack Query v5| C[React Query]
        B -->|Tailwind CSS v4| D[Styles]
        B -->|Shadcn UI| E[Components]
        B -->|ra-core v5| F[Admin UI]
    end

    subgraph Data\ Provider
        G[ra-data-fakerest / ra-supabase-core]
            -->|Fake REST| H[In-memory DB]
            -->|Supabase| I[PostgreSQL]
    end

    I -->|Row Level Security| J[Tables: 40+]
    I -->|Views| K[Views: activity_log, companies_summary, contacts_summary, deals_summary, etc.]
    I -->|Triggers| L[Triggers: audit, sales_id, lowercase_email, etc.]
    I -->|RLS Policies| M[Policies per table]

    subgraph External\ Integrations
        N[Supabase Auth] -->|Google/OAuth| O[Users]
        P[WhatsApp Business] -->|Webhooks| I
        Q[Postmark] -->|Email| I
        R[Supabase Storage] -->|Attachments| I
    end

    style Frontend fill:#e3f2fd,stroke:#1976d2,stroke-width:2px
    style Data Provider fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
    style External Integrations fill:#fff3e0,stroke:#fb8c00,stroke-width:2px
```

## Trust Boundaries

| Boundary | Description |
|---|---|
| **Browser ↔ Supabase API** | HTTPS, JWT-based auth, RLS enforced in DB |
| **Client LocalStorage** | Fakerest auth state, tenant context, not secure - use for demo only |
| **Server/Edge Functions** | Users, Postmark, merge_contacts, whatsapp, delete_note_attachments |
| **Storage Bucket** | Attachments bucket, signed URLs, Meta Webhooks |
| **CI/CD** | GitHub Actions, Supabase remote |

## Data Stores

| Store | Type | Key Data |
|---|---|---|
| **PostgreSQL** (Supabase) | Primary DB | All business data: leads, deals, projects, tasks, contacts, companies, notes, messages, conversations, tenants, roles, permissions, audit_logs |
| **Supabase Storage** | Object bucket | Avatars, document attachments (NOC, permits), project files |
| **In-memory (Fakerest)** | Demo only | Fake REST API data for development |
| **LocalStorage** | Client | Auth state (fakerest), CRM configuration, tenant context |

## External Integrations

| Integration | Purpose | Risk |
|---|---|---|
| **Supabase Auth** | Email/password, OAuth, magic links | User enumeration, OTP bypass |
| **WhatsApp Webhook** | Inbound/outbound messages | SQL injection via webhook params, mass assignment |
| **Postmark** | Transactional email | SPF/DKIM/DMARC spoofing |
| **Supabase Storage** | File attachments | Unrestricted upload, malware, path traversal |
| **Edge Functions** | users, whatsapp, merge_contacts, delete_note_attachments | Secret exposure, arbitrary code execution |

## Environment Variables (names only)

| Var | Used In |
|---|---|
| `VITE_SUPABASE_URL` | Supabase data provider |
| `VITE_SB_PUBLISHABLE_KEY` | Supabase client init |
| `VITE_ANALYTICS_ID` | Telemetry (optional) |
| Any `.env` secrets | Edge functions, RLS, storage |

## Route & API Inventory

**Routes (from CRM.tsx):**
- `/login`, `/my-day`, `/quotes`, `/invoices`, `/feed`, `/messages`, `/portals`, `/performance`
- Resources: deals, projects, leads, contacts, companies, contact_notes, deal_notes, tasks, daily_reports, conversations, messages, quotations, invoices, feed_posts, meetings, sales, tags

**Key API endpoints (via data providers):**
- `getList/getOne` per resource (ra-core patterns)
- `create`, `update`, `delete` per resource
- `globalSearch` with full-text search
- `signUp`, `signIn` via auth provider
- Edge functions: `users`, `postmark`, `merge_contacts`, `delete_note_attachments`, `whatsapp-*`, `meeting-*`

## Baseline Results

| Command | Status |
|---|---|
| `npm run typecheck` | ✅ Passes (no errors) |
| `npm run lint` | ✅ Passes (only eslintignore warning) |
| `npm run build` | ⏳ Not yet run (will be run in Phase 0) |
| `npm test` | ⏳ Not yet run (existing test suite) |
| `npx playwright test` | ✅ Available, chromium installed |

## Questions for the Prompt Owner

Ask me the 9 questions before Phase 1:

1. Confirm the stack, database, hosting and who runs the servers.
2. Staging URL and one test account per role.
3. Expected users and growth over 12 months; any uptime target.
4. Is each company a separate tenant with separate data, or one shared database with a company filter?
5. Which payment or accounting systems are integrated, if any?
6. WhatsApp: official Business API or a wa.me link?
7. Any AI features (Lara AI or others) inside this CRM?
8. Is Arabic or right-to-left support required?
9. Any data-residency or compliance requirements from clients or the UAE?