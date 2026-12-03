# Animal Feed ERP — Phase 1 (Master data and stock core)

**Status: Phase 1 complete — 2026-12-03.** Migrated against the development Supabase project: products (7 fixed, seeded, read-only), raw materials, suppliers, customers, workers, worker_pay, the rm_movements/fg_movements ledgers with their balance views, and the first event function (`record_opening_stock`). Screens: MM-09 Worker List, F-04/F-05 Ingredient Library, M-07 Supplier Information, S-05/S-06/S-07 Customers. 82 Vitest + 102 pgTAP assertions passing (up from Phase 0's 51 + 40). See "Open items" below for what's still open.

Next.js (App Router) + TypeScript + Tailwind + Supabase. See `docs/Technical_Specification.md` for the full build plan and `docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx` for the screen specs.

## Setup

1. Create a Supabase project (development and production are separate projects — never run `seed` or the pgTAP tests against production).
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
- `npm run test:pgtap` — runs the RLS/policy tests in `supabase/tests/*.sql` directly against your linked project over the session pooler, without needing Docker (`supabase test db` needs Docker even with `--remote`, which this project doesn't have installed). Needs `SUPABASE_DB_PASSWORD` in `.env.local` (reset it from **Settings → Database** if you don't have it) — mind the `#`-quoting rule above. If your project's pooler host/port/user differ from the defaults in `scripts/run-pgtap-tests.ts`, override them with `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` env vars. Every test wraps itself in `begin; ... rollback;`, so it's safe to run repeatedly against a project with real seeded data — nothing it does persists.

## Open items before Phase 2 / go-live

- **SMTP** and **Auth → Email → OTP expiry** (steps 6–7 above) are not configured yet — password-reset emails won't send until they are.
- **Open question** Q29 (staff emails) is stored as per-account `email_status`, per Technical_Specification.md section 16 — nothing was guessed. Q28 (fiscal year start) and Q5 (who adds raw materials) were both answered during Phase 1 — see section 16.
- **No production Supabase project exists yet**, by design — only a development project (`ipycqsamyzfhtiwdcrfh`, migrated, seeded, and pgTAP-tested as of this phase). Create it, and its own `.env.local`/deployment config, before go-live.
- **Opening stock has no real figures yet** (Q21, Phase 2+): `record_opening_stock` exists and is tested, but no screen calls it, since the accountant's numbers aren't in hand. Nothing was seeded.
- **20 hand-written strings have no Afaan Oromoo translation yet** — see `docs/AO_translation_needed.md` (ingredient/supplier/worker/customer form copy added in Phase 1). Send to Gemechis, then fill in `messages/overrides.om.json` and re-run `npm run i18n:generate`.
- **Ingredient nutrient profiles** (`ingredient_nutrients`) and **WAC/latest price** are Phase 2/3 — F-04/F-05 show a locked "Pending — no purchases yet" placeholder until then.
