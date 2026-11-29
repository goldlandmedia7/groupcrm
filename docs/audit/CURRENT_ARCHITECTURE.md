# Group CRM — Current Architecture Mapping

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**System Type:** Operations-first Multi-Tenant CRM & Project Delivery Monolith  

---

## 1. System Topology Overview

Group CRM is constructed as a modern modular web application leveraging React 19 on the client and Supabase (PostgreSQL 16, PostgREST, and Deno Edge Functions) on the backend.

```mermaid
graph TD
    User["Staff / Field Engineers / Executives"] -->|HTTPS / Port 5174| Client["Vite + React 19 Frontend"]
    
    subgraph ClientLayer["Frontend Application (src/components/atomic-crm)"]
        Router["React Router (CRM.tsx)"]
        State["ra-core & React Query Persister"]
        AuthProv["AuthProvider (Session / Personas)"]
        DataProv["CrmDataProvider (fakerest / supabase)"]
    end
    
    subgraph EdgeLayer["Edge Runtime (supabase/functions)"]
        AuthFuncs["mfa-setup / users / update_password"]
        CommsFuncs["email-send / sms-send / whatsapp-webhook / postmark"]
        DriveFuncs["drive-proxy / delete_note_attachments"]
        MeetingFuncs["meeting-start / meeting-token / meeting-guest-*"]
        MCPFunc["mcp (AI Database Assistant)"]
    end

    subgraph DataLayer["Storage & Database (PostgreSQL 16)"]
        PostgREST["PostgREST API Engine"]
        RLS["PostgreSQL Row Level Security"]
        Tables["35+ Business Tables (schemas 01-08)"]
        Buckets["Supabase Storage Buckets"]
    end

    Client --> ClientLayer
    Router --> State
    State --> DataProv
    State --> AuthProv
    DataProv -->|PostgREST REST queries| PostgREST
    DataProv -->|Direct RPC & Functions| EdgeLayer
    PostgREST --> RLS
    RLS --> Tables
    EdgeLayer -->|Service Role / JWT| Tables
    EdgeLayer --> Buckets
```

---

## 2. Frontend Architecture & Module Structure

### 2.1 Technology Stack
- **Framework:** React 19, TypeScript 5.8, Vite 6.
- **Design System:** Tailwind CSS v4, Base UI, shadcn-admin-kit (`@shadcn-admin-kit/ra-core`).
- **State & Cache:** TanStack React Query with persistent local storage persister (`gcTime: 24h` for offline field engineers).
- **Navigation:** Hash router (`/#/my-day`, `/#/projects`, `/#/leads`, `/#/quotes`, `/#/portals`, `/#/messages`).

### 2.2 Core Modules & Responsibilities
- `src/components/atomic-crm/my-day/`: Employee daily loop, carry-over tasks, hold reason capture, and end-of-day update modal.
- `src/components/atomic-crm/projects/`: Commercial project hub, stage stepper (Tender -> Engineering -> Authority Submission -> Site Works -> Handover), daily activity logs.
- `src/components/atomic-crm/leads/`: Sales pipeline, lead sources, risk flags, and initial payment gate before project conversion.
- `src/components/atomic-crm/quotes/`: BOQ generator with staged milestones and automated 5% UAE VAT computation.
- `src/components/atomic-crm/invoices/`: Commercial invoices with 10% DLP retention and payment certificates.
- `src/components/atomic-crm/portals/`: Authority submission shortcuts (Dubai Development Authority, DEWA, Dubai Municipality, Civil Defence, Nakheel, Trakhees).
- `src/components/atomic-crm/messenger/`: Real-time project chats, authority submission threads, and user direct messaging.

### 2.3 Data Provider Abstraction
The application features a dual-provider abstraction:
1. `src/components/atomic-crm/providers/fakerest/`: In-memory UAE dataset provider used for zero-dependency client demonstration.
2. `src/components/atomic-crm/providers/supabase/`: Direct PostgREST client connecting to PostgreSQL with full RLS support.
*Hardening Note:* `src/App.tsx` has been hardened so production builds fail closed if Supabase credentials are not present, eliminating any accidental fallback to mock data.

---

## 3. Backend & Edge Functions Architecture

Edge Functions run on Deno within Supabase:
- `_shared/authentication.ts`: Validates JWTs using project JWKS keys (`verifySupabaseJWT`) and provides `UserMiddleware`.
- `_shared/cors.ts`: Manages CORS headers across permitted origins (`casavera.ae`, `goldland.ae`, `abbadi.ae`).
- `_shared/supabaseAdmin.ts`: Provides a service-role Supabase client (`SUPABASE_SERVICE_ROLE_KEY`) for privileged operations.

---

## 4. Database Schema Structure

Database configuration is organized into modular scripts under `supabase/schemas/`:
- `01_tables.sql`: 35+ core tables, including `tenants`, `tenant_memberships`, `roles`, `permissions`, `projects`, `tasks`, `leads`, `quotes`, `messages`.
- `02_functions.sql`: PL/pgSQL helper functions, including `private_is_member`, `private_can`, `is_admin`, and triggers.
- `03_views.sql`: 9 reporting and summary views (8 configured with `security_invoker = on`).
- `04_triggers.sql`: Automated timestamps, audit triggers, and contact note updates.
- `05_policies.sql`: Row Level Security policies enforcing `tenant_id` boundaries.
- `06_grants.sql`: Role grants for `authenticated`, `anon`, and `service_role`.
- `07_storage.sql`: Storage bucket policies for attachments and drive files.
- `08_search.sql`: Full-text search (FTS) indexes using PostgreSQL `gin` vectors.
