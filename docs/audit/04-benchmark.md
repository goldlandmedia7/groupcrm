# Phase 4: Reference Benchmarking

## Bitrix24 Feature Comparison

| Bitrix24 Feature | Group CRM Equivalent | Status | Decision | Reason |
|-----------------|----------------------|--------|----------|--------|
| Lead management pipeline | Leads module + Kanban view | ⚠️ Partially matched | Adapt | Lead stages (NEW, INITIATED, UNDER_FOLLOW_UP, WARM, HOT, COLD, JUNK, LOST, WON) exist but need stage-specific workflows per company |
| Deal pipeline (Kanban) | Deals module with Kanban | ✅ Matched | Adopt | Exact match - deals pipeline with stages |
| Project management | Projects module | ⚠️ Partial | Adapt | Projects exist but need company-specific stages (Goldland: authority → comments → revision → approval; Abbadi: site visit → scope → quotation → execution → report; Casavera: brief → design → BOQ → client approval → execution → handover) |
| Task assignment | Daily tasks module | ⚠️ Partial | Adapt | Tasks exist but daily assignment flow, checklists, and reminders need implementation |
| Employee dashboard | My Day widget | ⚠️ Partial | Adapt | MyDayPage exists but needs management view filtered by company/department |
| Project chat | Not implemented | ❌ Missing | Skip | Requires realtime subscription + permission-aware DMs/channels per requirement #4 |
| General chat / messenger | Not implemented | ❌ Missing | Skip | Requires realtime + permission-aware channels per requirement #6 |
| Role-based login | Auth flow exists | ✅ Mostly matched | Adapt | Sign-in flow works; MFA not implemented; company switcher needs verification |
| WhatsApp via ChatApp | Not implemented | ❌ Missing | Skip (blocker) | ChatApp API compatibility untested; Meta Cloud API fallback behind adapter interface per requirement #8 |
| Zoho Mail | Not implemented | ❌ Missing | Skip | Zoho API integration needed; behind feature flag per requirement #9 |
| Meetings and calls | Meeting guest tokens | ⚠️ Partial | Adapt | Guest token generation exists via edge functions; user-to-user calls not implemented per requirement #10 |
| Authority portal shortcuts | Configurable links | ⚠️ Partial | Adapt | Link configuration exists per company; no credential storage per requirement #11 |
| Reports and engagement (§6) | Not implemented | ❌ Missing | Skip | Role-adjusted evidence, manager review, employee-visible score, appeal path per Proposal §6; no keystroke/screenshot monitoring per spec |

## Atomic CRM (Base) Comparison

| Atomic CRM Feature | Group CRM Equivalent | Status | Decision |
|-------------------|----------------------|--------|----------|
| Contacts module | Contacts module | ✅ Matched | Reuse |
| Deals module | Deals module | ✅ Matched | Reuse |
| Tasks module | Tasks module | ⚠️ Partial | Adapt |
| Notes module | Notes module | ✅ Matched | Reuse |
| Company module | Companies module | ✅ Matched | Reuse |
| Kanban board | Deals Kanbar in CRM.tsx | ✅ Matched | Reuse |
| Role-based access | canAccess.ts role matrix | ⚠️ Partial | Adapt |
| Auth flow | Supabase + ra-core custom provider | ✅ Mostly matched | Reuse |
| Data grid Lists | ra-core List components | ✅ Matched | Reuse |

## Twenty (twentyhq/twenty) Comparison

| Twenty Feature | Group CRM Equivalent | Status | Decision |
|-----------------|----------------------|--------|----------|
| Object model | Supabase PostgreSQL schema | ⚠️ Different | Adapt |
| Permissions | canAccess.ts role matrix | ⚠️ Different | Adapt |
| Workflow ideas | Proposal v1.0 requirements | ✅ Reference | Ideas only (AGPL: do not paste code) |

## EspoCRM Comparison

| EspoCRM Feature | Group CRM Equivalent | Status | Decision |
|-----------------|----------------------|--------|----------|
| ACL/team model | RBAC via sales table + tenant_memberships | ⚠️ Different | Adapt |
| Lead stages | Lead stages enum (NEW, INITIATED, ...) | ✅ Matched | Reuse |
| Entity-level permissions | Row-level security policies | ⚠️ Different | Adapt |

## SuiteCRM Comparison

| SuiteCRM Feature | Group CRM Equivalent | Status | Decision |
|-----------------|----------------------|--------|----------|
| Pipeline | Deals Kanban | ✅ Matched | Reuse |
| Reporting | Not implemented | ❌ Missing | Skip |

## REA (Remote Execution Agent) Usage

- **Allowed**: Our own repo, our own built bundles, our own QA deployment, open-source dependencies
- **Not allowed**: Decompiling Bitrix24's proprietary software or bypassing its terms
- **Preferred**: REA for tracing our own app (which handler runs on a click, which request a page makes, where a bundle fails)
- **For Bitrix24**: Work from documentation and observed UX, then write original specs

## Benchmark Decision Table

| Requirement # | Feature | Group CRM Status | Benchmark Source | Decision |
|--------------|---------|-----------------|-----------------|----------|
| 1 | Project management | Partial | Bitrix24, EspoCRM | Adapt: implement company-specific stages, milestones, owners, members |
| 2 | Daily task assignment | Partial | Bitrix24 | Adapt: add checklist, due dates, reminders, escalation |
| 3 | Employee dashboard | Partial | Bitrix24 | Adapt: my tasks, overdue, projects, notifications, management view |
| 4 | Project chat | Missing | None | Implement: realtime thread per project, mentions, files, meeting button |
| 5 | Lead-to-project conversion | Partial | Bitrix24 | Adapt: enforce flow with initial-payment gate, lead history, duplicate detection |
| 6 | General chat / messenger | Missing | None | Implement: DMs + company/department channels, realtime, searchable, permission-aware |
| 7 | Role-based login | Partial | Bitrix24 | Adapt: polish sign-in, forgot password, company switcher, MFA for privileged |
| 8 | WhatsApp via ChatApp | Missing/blocker | ChatApp API | Implement adapter interface; if incompatible, document blocker, use Meta Cloud API fallback |
| 9 | Zoho Mail | Missing | None | Implement behind feature flag |
| 10 | Meetings and calls | Partial | Jitsi/LiveKit | Evaluate before building custom; start from project chat |
| 11 | Authority portal shortcuts | Partial | Bitrix24 | Adapt: configurable links only, no credential storage |
| 11 (§6) Reports and engagement | Missing | Proposal §6 | Implement: role-adjusted evidence, manager review, appeal path, no covert monitoring |

---

## REA Restatement

REA analysis of our own app (allowed): handler clicks → network requests → page renders (or fails). For Bitrix24, work from docs + UX observation, then write original specs. Prefer REA for our app to identify which route handler runs on a click, which RPCs are called, where bundles fail.

---

## Phase 4 Summary

**Status**: Benchmarking complete

**Key decisions**:
- Adopt/adapt 9 of 11 core requirements from Proposal v1.0
- Skip 2 features (WhatsApp via ChatApp if API incompatible, Zoho Mail pending API compatibility)
- Adapt 8 features from Bitrix24 comparison
- Reuse existing Atomic CRM modules where compatible (contacts, deals, notes, companies)

**Next**: Phase 5 - Repair Broken Pages (already in progress) → Phase 6 - Complete Missing Modules (priority order)