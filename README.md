# Animal Feed ERP

Next.js (App Router) + TypeScript + Tailwind + Supabase (Postgres with Row Level Security). An internal ERP for a single animal-feed company: raw-material purchasing, formula-driven production, finished-goods sales, and the accounting that ties them together (FIFO costing, commission, overhead allocation, a full Income Statement and Balance Sheet).

**Status: built and under active development, not yet live.** 149 migrations, 67 pgTAP test files (727 assertions), and 244 Vitest unit tests all pass against the DEV Supabase project. Six roles are implemented end to end: **Seller**, **Production**, **Formula Manager**, **Management**, **Main Admin**, and a read-only **Auditor**. Built so far: purchasing and supplier resolution, raw-material and finished-goods stock with FIFO cost layers, formula drafting/approval/versioning, production batches with attendance and variance tracking, transfers between locations, pricing and sales with voids/returns/refunds, stock adjustments and wastage write-offs (both main_admin-overridable with an audited reason), messages and notifications, worker pay/salaries/expenses/capital and cash & bank, the four core financial reports, temporary-credential expiry, and email-based password recovery / email-address verification. See `docs/Technical_Specification.md` for the full decision log and `docs/User_Screen_Inventory.md` for the per-role screen list.

No real production Supabase project exists yet — see `docs/DEPLOYMENT.md` for the runbook that creates one when the company is ready to go live.

## Setup

1. Create a Supabase project (development and production are separate projects — never run `seed` against production casually, the only exception is the supervised first-day steps in `docs/DEPLOYMENT.md`; never run `test:pgtap` against production at all — pgTAP is a test-only tool, not installed there by design, use `prod:health-check` instead).
2. `npx supabase login`, then `npx supabase link --project-ref <your-project-ref>`.
3. Copy `.env.example` to `.env.local` and fill in the three Supabase values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) from **Settings → API Keys**.
   - **If any value contains a `#`:** wrap it in double quotes (`SUPABASE_SERVICE_ROLE_KEY="abc#def"`), e.g. `KEY="value"` not `KEY=value`. `.env.local` is parsed like a shell/dotenv file, where an unquoted `#` starts a comment and silently truncates everything after it — this cost real debugging time once already. The same rule applies to any other env var you add here, including `SUPABASE_DB_PASSWORD` below and the `SMTP_*` variables (see `docs/DEPLOYMENT.md` section 7).
4. `npm install`
5. Run the migrations: `npx supabase db push --remote` (applies everything in `supabase/migrations/`, in order). Before running this against anything but the DEV ref, re-read `CLAUDE.md`.
6. `npm run i18n:generate` — builds `messages/en.json` / `messages/om.json` from `docs/UI_Terms_Afaan_Oromoo.xlsx` plus `messages/overrides.*.json` (hand-written strings not in the sheet, e.g. ones that interpolate a setting value). Re-run this whenever the sheet or the overrides files change.
7. `npm run seed` — creates the six fixed accounts (one per role; the Auditor is seeded inactive by design, see `docs/Technical_Specification.md` section 10). Prints each temporary password once; set `SEED_USER{1-6}_EMAIL` env vars first for any account that has a real, reachable email — an account without one gets a non-delivering placeholder address and recovers access via email-change self-service (see `docs/DEPLOYMENT.md` section 7) or Main Management → User Management instead.
8. `npm run dev`

## Scripts

- `npm run dev` / `npm run build` / `npm run start`
- `npm run test` — Vitest unit tests (Ethiopian calendar, password/identifier validators, route-guard/nav-config access rules, i18n key coverage, admin self-action guards, and more)
- `npm run lint`
- `npm run i18n:generate` / `npm run i18n:check` / `npm run i18n:translation-doc` — see above; `i18n:check` fails the build if any `t("key")` used in the app is missing from `en.json`, and `i18n:translation-doc` regenerates `docs/AO_translation_needed.md`, the list of hand-written strings still needing an Afaan Oromoo translation
- `npm run seed` — see above
- `npm run test:pgtap` — runs the RLS/policy tests in `supabase/tests/*.sql` directly against your linked project over the session pooler, without needing Docker (`supabase test db` needs Docker even with `--remote`, which this project doesn't have installed). Self-installs pgtap (a test-only tool, never created by a migration — see `0000_extensions.sql`) on whichever database it connects to, so **only ever point this at dev or a disposable CI stack, never production**. Needs `SUPABASE_DB_PASSWORD` in `.env.local` (reset it from **Settings → Database** if you don't have it) — mind the `#`-quoting rule above. If your project's pooler host/port/user differ from the defaults in `scripts/run-pgtap-tests.ts`, override them with `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` env vars. Every test wraps itself in `begin; ... rollback;`, so it's safe to run repeatedly against a project with real seeded data — nothing it does persists.
- `npm run prod:health-check` — the production-safe equivalent: a handful of plain, read-only SELECTs (`scripts/prod-health-check.sql`, no extension created, nothing written), safe against a live production database at any time. See `docs/DEPLOYMENT.md` section 5 for the first-day use of this.
- `npm run e2e` / `npm run e2e:main` — Playwright end-to-end suite; run in CI against a local Supabase stack with real migrations applied (see `.github/workflows/`).
- `npm run dev:reset-password` / `npm run admin:recover-main-admin` — last-resort local/DEV recovery scripts; see `docs/DEPLOYMENT.md` section 6.

## Open items before go-live

- **No production Supabase project exists yet**, by design — only the development project (`ipycqsamyzfhtiwdcrfh`, migrated, seeded, and pgTAP-tested). `docs/DEPLOYMENT.md` section 5 has the exact steps for when it's created.
- **Opening stock has no real figures yet**: `record_opening_stock` exists and is tested, but no screen calls it with real numbers yet, since the accountant's final figures aren't in hand.
- **The 6 real staff emails have not been collected** — accounts without one keep a non-delivering placeholder address (`email_status`) until upgraded via the email-change flow described in `docs/DEPLOYMENT.md` section 7.
- **The Supabase-dashboard side of email-based recovery** (Site URL, SMTP, "Secure email change" off, redirect URLs, the two email templates — `docs/DEPLOYMENT.md` section 7) needs to be done once by hand and tested end to end before relying on it; it cannot be verified from the code alone.
- **Render is on the Free plan** (spin-down after 15 minutes idle) pending the company's approval of a low-cost paid instance — see `docs/DEPLOYMENT.md` section 2.
- A mobile-viewport visual QA pass over the data-dense list/table screens (most have no responsive Tailwind breakpoints yet) is recommended before frontline staff use this on phones.
