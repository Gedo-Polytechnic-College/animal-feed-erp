# Production setup, phase A — plan

Owner-approved for this task only. Production Supabase ref: `ijpdskojvjrmsvujudqn`
(org "Gedo-polytechnic-Feed-Production", Frankfurt, Free plan now → Pro tomorrow
afternoon). DEV stays `ipycqsamyzfhtiwdcrfh`, untouched. Based on `docs/DEPLOYMENT.md`
sections 5, 8, 9, 10.

Status: **Approved, with changes (see below). Executing.**

## 1. Link to production

- `npx supabase link --project-ref ijpdskojvjrmsvujudqn` needs the DB password at an
  interactive prompt. My shell tool can't pause mid-command for you to type into it
  without the password passing through my context — so **you run this one command
  yourself**, in your own terminal, when we're ready. I'll give you the exact command;
  you type the password there, not me.
- Before every `db push` after that: I show `cat supabase/.temp/project-ref` and only
  proceed if it prints exactly `ijpdskojvjrmsvujudqn`.
- After phase A finishes: `npx supabase link --project-ref ipycqsamyzfhtiwdcrfh`, and I
  show the ref again to confirm we're back on DEV.

## 2. Push migrations

- `npx supabase db push --remote` (after confirming the ref) — applies all 154 files in
  `supabase/migrations/`, in order. No `--yes` without showing you the ref check first.
- Do **not** install pgtap (it never is on production, by design — `0000_extensions.sql`).
- No demo/test seed data of any kind. No `npm run test:pgtap`, no `npm run seed:demo`-type
  script, no e2e or vitest DB tests pointed at this project, ever.

## 3. Health check

- `npx tsx --env-file=.env.production.local scripts/run-prod-health-check.ts` (no secrets
  on the command line — see item 4.2 below for that file).
- All 6 checks must pass, **including pgtap-absent** (unlike the DEV run we just did,
  where that check is expected to fail — production is the one place it must pass).
- If anything fails here, I stop and report before touching anything else.

## 4. Real users — revised per your approval

Changes from the original draft of this plan, per your approval message:

1. **No real names/emails/phones in `seed-users.ts` or git, ever** — not even as a
   proposal in a committed doc (this doc's first draft got that wrong; caught by the auto
   mode classifier before it was committed, now fixed). `seed-users.ts` keeps its 5
   generic placeholder `SEED_USERS` entries unchanged. The script now optionally reads
   `.local/prod-users-input.json` (gitignored) and overrides `fullName`/`username`/
   `email`/`phone` per `userNo` from it — `userNo`/`role` always come from the script's
   own array, never the input file. I've created that file locally with the 5 people and
   the usernames you approved (`girma`, `ademasu`, `faji`, `tolosa`, `desatu`) — not
   reproduced here. Emails used exactly as given (confirmed intentional, company's own
   spelling). Auditor (`userNo` 6) is hard-excluded from the override even if present in
   the input file — stays placeholder, inactive.
2. **No secrets on the command line.** `.env.production.local` (gitignored, confirm with
   `git check-ignore -v .env.production.local` before filling it in — already verified
   the pattern matches) holds `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `PRODUCTION_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_DB_HOST`. Template:
   `.env.production.local.example` (committed, no real values). Scripts load it via
   `npx tsx --env-file=.env.production.local <script>` — Node's own `--env-file`, not a
   third-party loader; verified it correctly take precedence over the script's own
   `.env.local` fallback.
3. **`seed_formula_data()` — reported separately before running anything.** See the
   Stop 2 report for the full table/row-count breakdown. Short version: it inserts real
   company formulas (5 of the 7 fixed products, sourced from
   `docs/Formula_seed_data_v1.xlsx`, the same file `0047_formula_seed_data.sql` already
   hardcodes) into `formulas`/`formula_versions`/`formula_lines`/`cost_snapshots`/
   `audit_log` — no demo/test rows, no products, no raw materials (both are fixed,
   unconditional schema-level data from migrations 0010/0047, already present the moment
   all 154 migrations are pushed), and no prices (`cost_snapshots`' price columns are
   explicitly `null` — no purchase exists yet, correctly).
4. **Temporary passwords**: written only to `.local/prod-users.json` (gitignored), never
   printed. No time-based expiry on these specifically — `must_change_password = true`
   forces a change at next sign-in, with no deadline. (The 60-minute
   `temporary_credential.expiry_minutes` setting only applies to a credential issued
   *later* via MM-25 or `admin:recover-main-admin`, not to this initial seed.)

**Auditor**: stays seeded inactive, as it is on DEV (no 6th person yet) — the app works
fine with it empty; Main Admin can sign in and use every other role regardless. To add a
real auditor later: Main Admin uses the MM user screen's "Activate Auditor" action
(`activateAuditor` in `lib/admin/actions.ts`) to set an access-until end date, and
separately changes the auditor's email from its placeholder to the real person's via the
same screen's staff email-change action (requires SMTP, section 6 below) — two independent
steps, neither needs code or a migration.

**Running it**: `npx tsx --env-file=.env.production.local scripts/seed-users.ts` —
`PRODUCTION_PROJECT_REF` is the script's own safety check against a stale DEV
`.env.local`. This also runs `seed_formula_data()` once (item 3 above) — not the same
thing as the opening stock/supplier data in item 7 below.

## 5. New IDLE_COOKIE_SECRET

- Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  and write it straight to a gitignored local file (e.g. `.local/prod-idle-cookie-secret.txt`)
  — never printed to this chat or the terminal output I can see, never reused from DEV's
  value.

## 6. `docs/deploy/production-dashboard-checklist.md` — for you to do by hand

Will list, step by step (env var **names** only, never values):
- **Supabase Auth**: custom SMTP (company Gmail + App Password — same pattern as
  `DEPLOYMENT.md` section 7), Site URL, Redirect URLs, the Recovery and Change-Email
  templates (identical bodies to DEV's), Email OTP length, "Secure email change" OFF.
- **Render**: new Web Service `feed-erp-prod`, connected to `main`, Free instance for now
  (upgrade to the $7 `0.5c-512mb` plan tomorrow), all 9 env vars from `render.yaml`
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `NEXT_PUBLIC_SITE_URL`, `IDLE_COOKIE_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASSWORD`) typed into Render's dashboard with production values.
- Keep the existing `feed-erp` service exactly as-is, pointed at DEV, for testing.

## 7. Opening data — not phase A

Stock levels, raw materials, chart-of-accounts balances, and the Tamiru Chaka supplier
debt (200,000 ETB) all wait for phase B (after formulas/product cost are ready). The plan
doc will note, not execute: phase B will most likely use the app's own Opening Stock
screen and supplier/customer debt entry (same as DEV was seeded), run once by Main Admin
after sign-in — no separate script, since these are ordinary business transactions the
app already supports, not seed data.

## Rules I'm holding to throughout

No merging on red CI. No invented business rules — item 4's usernames and the auditor
handling above are proposals for your approval, not decisions I'm making unilaterally.
Every secret (DB password, service-role key, IDLE_COOKIE_SECRET, temporary passwords)
stays out of the command line where avoidable, out of anything I print, and out of git —
`.env*` is already ignored; `.local/` will be added and verified before any secret is
written there.

---

Waiting for your approval before starting any of this.
