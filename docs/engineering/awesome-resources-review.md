# Engineering resources review

Reviewed 2026-12-18 using https://github.com/sindresorhus/awesome as an index.
Nothing was installed. Project rule 8 applies before adding any package: confirm it
exists on the registry, licence MIT/Apache/BSD only, recent release, pinned version.

Registry facts below were read from `npm view` on 2026-12-18 ("last update" is the
registry's modified date). Current stack (package.json): React ^19.1, TypeScript
~5.8, Vite ^8.3, @supabase/supabase-js ^2.90, zod ^4.1, Vitest ^5, @playwright/test
^1.60, ra-core ^5.15, ra-i18n-polyglot ^5.15, livekit-client ^2.25, date-fns ^4.4.

## Already in the stack (no action)

React, TypeScript, Vite, Tailwind v4, shadcn/Base UI, TanStack Query, React Hook
Form, zod, Vitest (browser mode), Playwright, Supabase CLI (`supabase test db`),
date-fns, ra-i18n-polyglot (translations), LiveKit.

## Recommendations

| Resource | URL | Purpose | Licence | Maintenance | Fits stack | Why GroupCRM needs it | Install? |
|---|---|---|---|---|---|---|---|
| Supabase database linter / Security Advisor | https://supabase.com/docs/guides/database/database-linter | Flags RLS gaps, `SECURITY DEFINER` without search_path, exposed views | (platform) | Active | Yes | Roadmap item "Security Advisor warnings"; catches policy drift | No: run `npx supabase db lint` / dashboard advisors |
| eslint-plugin-jsx-a11y | https://github.com/jsx-eslint/eslint-plugin-jsx-a11y | Static accessibility lint for JSX | MIT | 6.10.2, updated 2026-11 | Yes (ESLint flat config) | Many hand-built modals; catches missing labels/roles early | Yes, later, pinned, warnings first |
| axe-core / @axe-core/playwright | https://github.com/dequelabs/axe-core | Runtime accessibility checks in browser tests | **MPL-2.0** | 4.14.1, updated 2026-12 | Yes | Strongest automated a11y check | Needs an explicit licence decision (not MIT/Apache/BSD) |
| Arabic via existing polyglot i18n | https://github.com/marmelab/react-admin/tree/master/packages/ra-i18n-polyglot | Translations (already used for English/French) | MIT | Active | Yes | UAE users; Arabic + RTL is missing | No new package: add an Arabic catalogue + `dir="rtl"` handling |
| i18next + react-i18next | https://www.i18next.com/ | Full i18n framework | MIT | 27.2 / 18.0, updated 2026-12 | Yes | Only if polyglot proves too limited | No (polyglot first) |
| @sentry/react | https://github.com/getsentry/sentry-javascript | Error and performance monitoring | MIT | 11.28, updated 2026-12 | Yes | Production errors are currently invisible unless a user reports them | Later, after a data-handling decision (PII scrubbing, EU/US region) |
| @tanstack/react-virtual | https://tanstack.com/virtual | Virtualised long lists | MIT | 3.15, updated 2026-12 | Yes | Messenger history and large lists on mobile | Only when a measured list is slow |
| frappe-gantt | https://github.com/frappe/gantt | SVG Gantt chart | MIT | 1.4.1, updated 2026-12 | Framework-agnostic (wrap in a component) | Projects has a Gantt tab; a real chart needs task dates/dependencies first | Later, after task dependencies exist |
| pgTAP | https://pgtap.org/ | Assertion library for PostgreSQL tests | PostgreSQL licence | Active | Yes (bundled with Supabase) | Our DB tests are plain SQL scripts that raise on failure; pgTAP gives clearer reports | Optional; existing pattern works |
| OWASP ASVS / Cheat Sheets | https://owasp.org/www-project-application-security-verification-standard/ | Security requirements checklist | CC BY-SA | Active | n/a | Reference for reviews (auth, session, access control) | No (reference) |
| WCAG 2.2 quick reference | https://www.w3.org/WAI/WCAG22/quickref/ | Accessibility criteria | W3C | Active | n/a | Target AA for forms and dialogs | No (reference) |

## Categories reviewed with nothing to add

- **React / TypeScript / testing / CI**: current choices are mainstream and current;
  no change justified.
- **CRM and business process automation**: no library fits our multi-company RLS
  model; automation should be built on PostgreSQL triggers + a scheduler
  (Supabase Cron / pg_cron when enabled on QA), not a third-party engine.
- **Observability beyond errors**: Supabase logs + Vercel/Cloudflare analytics are
  enough until production traffic justifies more.

## Upgrade notes

No upgrade is recommended in this review. Any future upgrade must be checked
against `package-lock.json` and `.npmrc` `min-release-age` (npm refuses versions
published too recently; never override it).
