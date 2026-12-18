# Animal Feed ERP — Phase 4 (Transfers and sales)

**Status: Phase 4 complete — 2026-12-04.** Migrated against the development Supabase project: finished-goods transfers (`transfers`/`transfer_lines`/`transfer_cases`), standard and special-customer prices (`price_proposals`/`active_prices`), sales (`sales`/`sale_lines`/`sale_payments`), deliveries and transport fees (`deliveries`/`transport_fees`), voids/returns/refunds (`void_requests`/`returns`/`refunds`), seller- and production-side stock adjustments (`stock_adjustments`), and the `sale_balances`/`customer_balances` reporting views, plus 15 new event functions: `send_transfer`, `confirm_transfer_receipt`, `add_transfer_findings`, `decide_transfer_case`, `propose_price`, `decide_price_proposal`, `save_sale`, `receive_payment`, `request_void`, `decide_void`, `record_physical_return`, `verify_return`, `record_refund`, `request_stock_adjustment`, `approve_adjustment`. Screens: S-01 to S-13, S-17 (User 1), P-12 to P-14, P-19 (User 2), M-08 to M-10 (User 4), MM-06, MM-07, MM-29 (User 5). Q6–Q13 are decided (Technical_Specification.md section 16); S-14/S-15/S-16 (notifications/messages) stay deferred to Phase 6. 97 Vitest + 322 pgTAP assertions passing (up from Phase 3's 213 pgTAP). See "Open items" below for what's still open.

**Phase 3 (Formulas, nutrition, costing and production) — 2026-12-04.** Formula drafts with a 100%-exact approval gate, one `approved_latest` version per formula, ingredient nutrient profiles, cost snapshots frozen at approval, and production batches with the 2% variance hold/approval workflow. Screens: F-01 to F-05 (User 3), P-06 to P-08 (User 2), MM-05 (User 5). Q14–Q18 are decided; Q19–Q23 (the costing method itself — WAC vs. latest purchase price, transport cost mode, and Restricted-receipt WAC timing) are still pending for the accountant.

**Phase 1 (Master data and stock core) — 2026-12-03.** Products (7 fixed, seeded, read-only), raw materials, suppliers, customers, workers, worker_pay, the rm_movements/fg_movements ledgers with their balance views, and the first event function (`record_opening_stock`). Screens: MM-09 Worker List, F-04/F-05 Ingredient Library, M-07 Supplier Information, S-05/S-06/S-07 Customers.

Next.js (App Router) + TypeScript + Tailwind + Supabase. See `docs/Technical_Specification.md` for the full build plan and `docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx` for the screen specs.

## Setup

1. Create a Supabase project (development and production are separate projects — never run `seed` against production casually, the only exception is the supervised first-day steps in `docs/DEPLOYMENT.md`; never run `test:pgtap` against production at all — pgTAP is a test-only tool, not installed there by design, use `prod:health-check` instead).
2. `npx supabase login`, then `npx supabase link --project-ref <your-project-ref>`.
3. Copy `.env.example` to `.env.local` and fill in the three Supabase values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) from **Settings → API Keys**.
   - **If any value contains a `#`:** wrap it in double quotes (`SUPABASE_SERVICE_ROLE_KEY="abc#def"`), e.g. `KEY="value"` not `KEY=value`. `.env.local` is parsed like a shell/dotenv file, where an unquoted `#` starts a comment and silently truncates everything after it — this cost real debugging time once already. The same rule applies to any other env var you add here, including `SUPABASE_DB_PASSWORD` below.
4. `npm install`
5. Run the migrations: `npx supabase db push --remote` (applies everything in `supabase/migrations/`, in order).
6. In the Supabase dashboard, set **Auth → Email → OTP expiry** to match `password_reset.link_valid_minutes` in the `settings` table (15 minutes by default) — Supabase's own reset-link expiry is a project setting, not something this app's database can enforce by itself. *(Still open — not done yet.)*
7. Configure an SMTP provider under **Auth → Email** so password-reset emails actually send. *(Still open — not done yet.)*
8. `npm run i18n:generate` — builds `messages/en.json` / `messages/om.json` from `docs/UI_Terms_Afaan_Oromoo.xlsx` plus `messages/overrides.*.json` (hand-written strings not in the sheet, e.g. ones that interpolate a setting value). Re-run this whenever the sheet or the overrides files change.
9. `npm run seed` — creates the five fixed accounts (Technical_Specification.md section 10). Prints each temporary password once; set `SEED_USER{1-5}_EMAIL` env vars first for any account that has a real, reachable email (Q29 is still open, so accounts without one get a non-delivering placeholder address and recover access through Main Management → User Management instead of email).
10. `npm run dev`

## Scripts

- `npm run dev` / `npm run build` / `npm run start`
- `npm run test` — Vitest unit tests (Ethiopian calendar, password/identifier validators, i18n key coverage, admin self-action guards)
- `npm run lint`
- `npm run i18n:generate` / `npm run i18n:check` / `npm run i18n:translation-doc` — see above; `i18n:check` fails the build if any `t("key")` used in the app is missing from `en.json`, and `i18n:translation-doc` regenerates `docs/AO_translation_needed.md`, the list of hand-written strings still needing an Afaan Oromoo translation
- `npm run seed` — see above
- `npm run test:pgtap` — runs the RLS/policy tests in `supabase/tests/*.sql` directly against your linked project over the session pooler, without needing Docker (`supabase test db` needs Docker even with `--remote`, which this project doesn't have installed). Self-installs pgtap (a test-only tool, never created by a migration — see `0000_extensions.sql`) on whichever database it connects to, so **only ever point this at dev or a disposable CI stack, never production**. Needs `SUPABASE_DB_PASSWORD` in `.env.local` (reset it from **Settings → Database** if you don't have it) — mind the `#`-quoting rule above. If your project's pooler host/port/user differ from the defaults in `scripts/run-pgtap-tests.ts`, override them with `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` env vars. Every test wraps itself in `begin; ... rollback;`, so it's safe to run repeatedly against a project with real seeded data — nothing it does persists.
- `npm run prod:health-check` — the production-safe equivalent: 6 plain, read-only SELECTs (`scripts/prod-health-check.sql`, no extension created, nothing written), safe against a live production database at any time. See `docs/DEPLOYMENT.md` section 6.4 for the first-day use of this.

## Open items before Phase 5 / go-live

- **SMTP** and **Auth → Email → OTP expiry** (steps 6–7 above) are not configured yet — password-reset emails won't send until they are.
- **Q19–Q23** (the costing method: WAC vs. latest purchase price, transport cost mode, Restricted-receipt WAC timing) are still pending for the accountant (Technical_Specification.md section 16) — cost screens keep showing "Pending confirmation" / "No price yet" rather than a guessed figure.
- **Open question** Q29 (staff emails) is stored as per-account `email_status` — nothing was guessed. Q28, Q5, Q1–Q4, Q14–Q18 and Q6–Q13 are all answered — see section 16.
- **No production Supabase project exists yet**, by design — only a development project (`ipycqsamyzfhtiwdcrfh`, migrated, seeded, and pgTAP-tested as of this phase). Create it, and its own `.env.local`/deployment config, before go-live.
- **Opening stock has no real figures yet** (Q21): `record_opening_stock` exists and is tested, but no screen calls it, since the accountant's numbers aren't in hand. Nothing was seeded — every Phase 4 pgTAP test seeds its own fixture stock and rolls it back.
- **106 new hand-written strings have no Afaan Oromoo translation yet** (all from Phase 4: transfers, prices, sales, payments, voids/returns/refunds, and stock-adjustment screen copy) — see `docs/AO_translation_needed.md`. Every string translated in Phases 0–3 is untouched. Send the 106 to Gemechis, then fill in `messages/overrides.om.json` and re-run `npm run i18n:generate`.
- **S-13 "Reports"** is a minimal today/this-month/outstanding summary for the Seller only — a fuller company-wide reports screen (MM's own nav item) is later work, not Phase 4.
- **S-14, S-15, S-16** (notifications and messages) are deferred to Phase 6, per this phase's own instructions.
- **Transfer counts and stock adjustments assume one compound**: Q13's `cancel_and_return` always returns bags to `production_area` — there is no multi-warehouse routing.
