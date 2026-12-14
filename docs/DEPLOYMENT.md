# Deployment runbook

This is a runbook for taking Animal Feed ERP to production. It describes the
steps to take **when ready** — it does not create any project, and none of
the commands below should be run against the dev project
(`ipycqsamyzfhtiwdcrfh`).

Development and production are, and must remain, separate Supabase projects.

## 1. Supabase production setup

1. Create a new Supabase project in the dashboard. Note its project ref
   (the `<ref>` in `https://<ref>.supabase.co`) and region.
2. Link the CLI to it and push every migration, in order:
   ```
   npx supabase login
   npx supabase link --project-ref <production-ref>
   npx supabase db push --remote
   ```
   This applies all 89 files in `supabase/migrations/` (`0000_extensions.sql`
   through the current highest-numbered migration — `0088_...` as of this
   writing; check `ls supabase/migrations/` for the actual current count
   before you run this, since more will have been added since).
3. **Seed the 6 real accounts and the formula/product data, once:**
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<production-ref>.supabase.co \
   SUPABASE_SERVICE_ROLE_KEY=<production-service-role-key> \
   PRODUCTION_PROJECT_REF=<production-ref> \
   npm run seed
   ```
   `PRODUCTION_PROJECT_REF` is a safety check in `scripts/seed-users.ts`: the
   script refuses to run unless `NEXT_PUBLIC_SUPABASE_URL`'s project matches
   it exactly, so a stale `.env.local` still pointing at dev can't
   accidentally create the 6 real accounts in the wrong project. After
   creating the accounts, it also calls `public.seed_formula_data()`
   (migration 0089) to populate the formula/product seed data —
   `0047_formula_seed_data.sql` itself skips that part at migration-apply
   time, since on a fresh database no account exists yet for it to record
   as the approver. The whole script is idempotent (skips any `user_no`
   that already exists; `seed_formula_data()` is a no-op if already
   seeded), so re-running it is safe, but it is meant to run exactly once
   per environment.
4. **pgTAP is never installed on production, by design — see
   `0000_extensions.sql`'s own comment.** It's a test-only tool, and
   every migration in that directory, including the one that used to
   create it, is replayed verbatim onto this new project in step 2 — so
   anything created there is created here too. The pgTAP suite (and the
   `pg_temp.real_profiles` view and formula-seed checks it depends on)
   only ever runs against dev or a disposable CI stack, never here;
   `scripts/run-pgtap-tests.ts` self-installs pgtap on whichever
   database it's pointed at, which is exactly why it must never be
   pointed at this one.

   **Run the production health check instead** — plain, read-only
   SELECTs, no extension, no write, safe to run against a live
   production database at any time (`scripts/prod-health-check.sql`):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<production-ref>.supabase.co \
   SUPABASE_DB_PASSWORD=<production-db-password> \
   npm run prod:health-check
   ```
   Confirms, on this freshly-migrated-and-seeded database specifically
   (not just the long-lived dev project or a disposable CI stack): every
   public table has RLS enabled, anon has no write grant anywhere, no
   SECURITY DEFINER function is callable by anon/PUBLIC, no function has
   an accidental duplicate overload, pgtap is indeed absent, and the
   applied migration count matches `supabase/migrations/`'s own file
   count exactly. The same script runs in CI's migration-replay job
   right after replay, so the check itself is proven on every run, not
   only the one time a human runs it here.

   `README.md`'s setup instructions put this plainly: don't run `seed`
   against production *casually* — the seed in step 3 is the one
   supervised exception this runbook exists to describe, not a standing
   invitation for routine use. The health check in this step is always
   safe to re-run — it never writes anything.
5. **Auth settings** (Supabase dashboard → Authentication):
   - **Site URL**: your deployed Vercel domain.
   - **Redirect URLs**: add `<site-url>/reset-password`. That is the only
     redirect this app uses — there is no OAuth or magic-link sign-in, and
     no middleware-based session refresh, so no other URL needs allow-listing
     (confirmed against `lib/auth/actions.ts`'s `resetPasswordForEmail` call,
     the only place a redirect URL is built).
   - **Email → OTP expiry**: match `password_reset.link_valid_minutes` in the
     `settings` table (15 minutes by default). This is still an open item
     per `README.md` step 6.
   - **SMTP**: configure a real SMTP provider under Auth → Email. Supabase's
     built-in sender has low rate limits that are fine for dev but not
     sized for real production traffic. Also still open per `README.md`
     step 7.
6. **Backups / point-in-time recovery**: enable PITR if your plan tier
   supports it. This is a decision only you can make based on your actual
   Supabase plan — check **Settings → Add-ons** or **Settings → Database**
   for what your tier offers. Do this *before* go-live: see the rollback
   section below for why.

## 2. Vercel setup

1. Create a new Vercel project linked to `Gedo-Polytechnic-College/animal-feed-erp`.
2. Build command: the default (`next build`) works as-is — there's no
   custom build config in `package.json` or `next.config.ts` beyond the
   `next-intl` plugin and a Turbopack CSS loader rule, neither of which
   needs special Vercel configuration.
3. Set the environment variables below, **scoped to the Production
   environment** (not Preview/Development — those should keep pointing at
   dev, or at a separate preview project, if you set up preview deploys
   later).
4. No extra bundle-safety work is needed: `lib/supabase/admin.ts` imports
   `server-only`, so the build fails if it's ever pulled into a client
   bundle, and every service-role-key use already goes through either that
   file or a `"use server"` Server Action — both already verified this
   session to never leak into a client bundle.

## 3. Environment variables

**Public — safe in the client bundle:**
| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production project's URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production project's anon key — safe by RLS design |
| `NEXT_PUBLIC_SITE_URL` | The deployed domain, e.g. `https://your-app.vercel.app` |

**Secret, server-only — must be set on Vercel:**
| Variable | Notes |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Used by Server Actions and `lib/supabase/admin.ts`. Never prefix with `NEXT_PUBLIC_`. |

**Secret, local/CI only — never needed as a Vercel env var for the running app:**
| Variable | Notes |
|---|---|
| `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` / `SUPABASE_DB_PASSWORD` | Only used by ad-hoc scripts, `npm run test:pgtap` (dev/CI only — never production), and `npm run prod:health-check` (the one of these actually meant to run against production) to reach the DB directly over the session pooler |
| `SEED_USER1_EMAIL` … `SEED_USER6_EMAIL` | Only read once, by `npm run seed` |
| `PRODUCTION_PROJECT_REF` | Only read once, by `npm run seed`, as the safety check in step 4 above |

**e2e-only — never needed in any deployed environment:**
| Variable | Notes |
|---|---|
| `E2E_SELLER_PASSWORD`, `E2E_PRODUCTION_PASSWORD`, `E2E_FORMULA_PASSWORD`, `E2E_MANAGEMENT_PASSWORD`, `E2E_MAINADMIN_PASSWORD`, `E2E_LOCKOUT_PASSWORD`, `E2E_AUDITOR_PASSWORD`, `E2E_SKIP_GLOBAL_SETUP` | Playwright suite only |

## 4. First-day checklist

1. Create the production Supabase project.
2. Push all migrations (`supabase db push --remote`).
3. Seed the 6 real accounts and the formula/product data (`npm run seed`
   with `PRODUCTION_PROJECT_REF` set) — **before** the health check, not
   after, so the seed step itself is covered too.
4. Run `npm run prod:health-check` against it; confirm all 6 checks are
   clean. **Never** run `npm run test:pgtap` against production — pgTAP
   is a test-only tool, not installed here, by design (step 1.4 above).
5. Securely distribute temporary passwords to the 6 real people, out-of-band
   (not email) — `scripts/seed-users.ts` gives every account a
   non-delivering placeholder email unless you set `SEED_USER{N}_EMAIL`
   first, so email delivery can't be relied on for this step anyway.
6. Deploy to Vercel with the Production env vars set.
7. Smoke-test sign-in and the forced-password-change flow for each of the
   6 roles.
8. Confirm the Auditor account (`user_no` 6) was seeded but is **inactive**
   — it must stay that way until Main Admin explicitly activates it with an
   end date.
9. Confirm backups/PITR are enabled.

## 5. Rollback plan

**Application code:** Vercel's instant rollback to the previous deployment
covers this — no caveats.

**Database migrations: there is no "undo."** This project has no
down-migrations — every migration in `supabase/migrations/` only ever moves
forward (the convention throughout, e.g. "the original sale is never
edited" in `0051_sales.sql`, "never edited afterwards" in `0003_audit_log.sql`
— the same never-revert discipline applies to the migrations themselves).
If a migration causes a production problem, the fix is always a **new**
corrective migration, never an edit to or revert of the one that shipped.

The only real recovery path for a genuinely broken migration (one that
corrupted or lost data) is a **point-in-time-recovery restore** — and PITR
only works if it was turned on *before* the incident. There is no reactive
fix once the window has already passed. Enable backups/PITR in step 6 of
section 1 before go-live, not after something goes wrong.
