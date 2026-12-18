---
name: bitrix24-feature-analysis
description: How to compare a GroupCRM capability with mature CRM suites (Bitrix24 as the benchmark) and turn a gap into a scoped proposal that fits GroupCRM's operating-company model. Use when the user asks "what are we missing", wants a feature "like Bitrix24", or when updating docs/product/.
---

# Feature benchmarking

Benchmark files: `docs/product/bitrix24-feature-benchmark.md` (status per feature)
and `docs/product/groupcrm-feature-roadmap.md` (priorities). Update them; do not
start new ones.

## Method

1. **Evidence, not memory.** For our side, find the code (folder, table, RPC,
   test). A keyword hit is not a feature: open it and check whether it works
   against the live QA schema (several screens were found saving to columns that
   did not exist). For Bitrix24, use its public product pages and help center only.
2. **Classify** each feature: Implemented / Partial / Missing / Broken /
   Security risk / Later. Write one line of evidence for each.
3. **Fit check** before proposing:
   - Does it respect `tenant_id` isolation and record scope?
   - Who may use it (permission key, data scope)?
   - Which existing table/flow does it extend instead of duplicating?
   - What must be audited or notified?
4. **Score**: business value for Goldland/Abbadi/Casavera, dependencies,
   operational risk, effort (S/M/L).
5. **Scope** the smallest useful slice and list its acceptance criteria.

## Do not

- Copy Bitrix24's UI, names, branding or texts.
- Redesign a working module only to resemble Bitrix24.
- Propose AI that decides employment, awards or monitors keystrokes/screens/private chats
  (project security rule 7).
- Add a dependency without checking registry, licence (MIT/Apache/BSD), release date
  and pinning it (project rule 8).
