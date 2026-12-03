# Animal Feed ERP — Phase 0 (Foundation)

Next.js (App Router) + TypeScript + Tailwind + Supabase. See `docs/Technical_Specification.md` for the full build plan and `docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx` for the screen specs.

## Setup

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local` and fill in the three Supabase values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
3. Run the migrations in `supabase/migrations/` against that project, in order (via `supabase db push` once the project is linked, or the SQL editor).
4. In the Supabase dashboard, set **Auth → Email → OTP expiry** to match `password_reset.link_valid_minutes` in the `settings` table (15 minutes by default) — Supabase's own reset-link expiry is a project setting, not something this app's database can enforce by itself.
5. Configure an SMTP provider under **Auth → Email** so password-reset emails actually send.
6. `npm install`
7. `npm run i18n:generate` — builds `messages/en.json` / `messages/om.json` from `docs/UI_Terms_Afaan_Oromoo.xlsx` plus `messages/overrides.*.json` (hand-written strings not in the sheet, e.g. ones that interpolate a setting value). Re-run this whenever the sheet or the overrides files change.
8. `npm run seed` — creates the five fixed accounts (Technical_Specification.md section 10). Prints each temporary password once; set `SEED_USER{1-5}_EMAIL` env vars first for any account that has a real, reachable email (Q29 is still open, so accounts without one get a non-delivering placeholder address and recover access through Main Management → User Management instead of email).
9. `npm run dev`

## Scripts

- `npm run dev` / `npm run build` / `npm run start`
- `npm run test` — Vitest unit tests (Ethiopian calendar, password/identifier validators, i18n key coverage)
- `npm run lint`
- `npm run i18n:generate` / `npm run i18n:check` — see above; `i18n:check` fails the build if any `t("key")` used in the app is missing from `en.json`, and warns about any key with no Afaan Oromoo translation yet
- `npm run seed` — see above

## Known limitations of this phase

- **SQL/RLS tests** (`supabase/tests/*.sql`, pgTAP) are written but need `supabase start` (Docker) to run, which wasn't available in the environment this phase was built in. Run `supabase test db` locally or in CI before relying on them.
- **Full end-to-end testing** (sign-in, temporary-credential issuance, settings edits) needs a real linked Supabase project; only the calendar/validator logic and the build itself were verified without one.
- **Open questions** Q28 (fiscal year start) and Q29 (staff emails) are stored as pending settings (`fiscal_year.start_month`/`start_day`, both `null`) and per-account `email_status`, per Technical_Specification.md section 16 — nothing was guessed.
