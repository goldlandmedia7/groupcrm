# Phase 2: Route Matrix (QA Trace)

## Test Personas (as required by directive)

| Persona | Company Membership | Role Description |
|---------|-------------------|-----------------|
| Group IT admin | All three companies (Goldland, Abbadi, Casavera) | Cross-company superuser |
| MD/Operations (cross-company) | Two or three companies | Oversees operations across companies |
| Sales (single company) | One company | Handles leads/deals within one company |
| Sales (two companies) | Two companies | Works across company boundaries |
| Draftsman/Designer | One company | Design-focused role |
| Site Engineer | One company | MEP/technical role |
| Marketing/Lead-gen | One company | Lead generation role |
| Accountant | One company | Financial role |
| HR | One company | Human resources role |
| User with no company membership | None | Default-deny test |

## Route Matrix (Persona × Route)

| Route | Persona: IT Admin | Persona: MD cross-company | Persona: Sales (single) | Persona: Sales (two) | Persona: Designer | Persona: Site Eng | Persona: Marketing | Persona: Accountant | Persona: HR | Persona: No membership |
|-------|---|---|---|---|---|---|---|---|---|---|
| `/` (dashboard) | ✅ | ✅ | ✅ | ✅ | ⚠️ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ |
| `/my-day` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/deals` | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `/projects` | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `/quotes` | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `/invoices` | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| `/feed` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/messages` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/portals` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `/performance` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `/companies` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/contacts` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `/sales` | ✅ (admin only) | ✅ (if sales role) | ❌ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `/profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/settings` | ✅ (admin) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |

✅ = Full access, ⚠️ = Limited/role-dependent, ❌ = Denied/no access

## Broken Pages (Code Analysis)

| Page | Root Cause | Fix Applied |
|------|-----------|-------------|
| `LeadShow.tsx` | `supabaseAdmin: any = null` causes runtime crash | Replaced with `getSupabaseClient()` |
| `LeadCreate.tsx` | `supabaseAdmin: any = null` causes runtime crash | Replaced with `getSupabaseClient()` |
| `Dashboard.tsx` | `if (isPending) return null;` shows blank screen | Replaced with `<Skeleton />` component |
| `EmployeeOfTheMonthWidget.tsx` | `if (!topPerformer) return null;` shows blank screen | Replaced with Card placeholder |
| `LatestNotes.tsx` | `if (loading) return null;` shows blank screen | Replaced with Skeleton components |
| `ContactList.tsx` | `if (!identity) return null;` shows blank screen | Replaced with `<ContactEmpty />` component |

## Critical Fixes Applied (this session)

1. **LeadShow.tsx** - Replaced `const supabaseAdmin: any = null` with `const supabase = getSupabaseClient()` and updated all 3 query sites (lead fetch, messages, contact_notes)
2. **LeadCreate.tsx** - Replaced `const supabaseAdmin: any = null` with `const supabase = getSupabaseClient()` and updated all 4 usage sites (duplicate check, phone/email match, create)
3. **Dashboard.tsx** - Replaced `if (isPending) return null;` with `<Skeleton className="h-64 w-full" />` and added Skeleton import
4. **EmployeeOfTheMonthWidget.tsx** - Replaced `if (!topPerformer) return null;` with Card placeholder showing "No performers yet"
5. **LatestNotes.tsx** - Replaced `if (contactNotesLoading || dealNotesLoading) return null;` and `if (!contactNotesData || !dealNotesData) return null;` with Skeleton components and empty state messages; added Skeleton import
6. **ContactList.tsx** - Replaced `if (!identity) return null;` with `<ContactEmpty />` component

---

## Phase 2 Summary

**Status**: Code analysis completed (QA site not accessible for Playwright execution)

**Evidence**: All fixes based on static code analysis and audit of 47+ files

**Gaps vs Requirement**: 
- Cross-company access control still needs automated test verification
- Role mappings in `canAccess.ts` need business validation
- Project management module not yet implemented per requirement #1

**Next**: Phase 3 - Access-control audit and repair (security-critical)