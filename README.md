# Animal Feed ERP — Phase 0 (Foundation)

**Status: Phase 0 complete — 2026-12-03.** Built, migrated and seeded against the development Supabase project, acceptance-tested end to end (sign-in, lockout, EN|AO, the forced password-change gate, MM-24/25/26), with 51 Vitest + 40 pgTAP assertions passing. See "Known limitations" below for what's still open before Phase 1 / go-live.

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

## Open items before Phase 1 / go-live

- **SMTP** and **Auth → Email → OTP expiry** (steps 6–7 above) are not configured yet — password-reset emails won't send until they are.
- **Open questions** Q28 (fiscal year start) and Q29 (staff emails) are stored as pending settings (`fiscal_year.start_month`/`start_day`, both `null`) and per-account `email_status`, per Technical_Specification.md section 16 — nothing was guessed.
- **No production Supabase project exists yet**, by design — only a development project (`ipycqsamyzfhtiwdcrfh`, migrated, seeded, and pgTAP-tested as of this phase). Create it, and its own `.env.local`/deployment config, before go-live.
