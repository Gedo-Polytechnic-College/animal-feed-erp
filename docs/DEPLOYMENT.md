# Deployment runbook

This is a runbook for taking Animal Feed ERP to production. It describes
the steps to take **when ready** — it does not create any project, and
none of the commands below should be run against the DEV project
(`ipycqsamyzfhtiwdcrfh`) except the one step that's explicitly scoped to it.

Development and production are, and must remain, separate Supabase
projects (see `CLAUDE.md`: the DEV ref's "production" label in the
Supabase CLI's own output is **not** our real production, which does not
exist yet).

Every step below marked **owner step** requires the account owner's
direct involvement (a Netlify account, a billing decision, a production
Supabase project) — an assistant should document these, never perform them
unsupervised.

## 1. Known risk: proxy.ts packaging on Netlify

Netlify's Next.js Runtime (the `@netlify/plugin-nextjs` build plugin,
pinned in `package.json`'s `devDependencies` rather than left to
auto-update — Netlify's own advice is not to pin, but this app deliberately
overrides that) has an **open, unresolved bug**:
[opennextjs-netlify#3575](https://github.com/opennextjs/opennextjs-netlify/issues/3575) —
Next.js 16's `proxy.ts` (the renamed `middleware.ts`, which is how this
app enforces sign-in and role-based route access — spec section 6, layer 2
of 3) can fail to package correctly for Netlify's Edge Functions. As of
the last update to this doc, two users reported their own workarounds
(webpack instead of Turbopack; downgrading to Next.js 16.2.12) **still
failed**, just differently — there is no version confirmed to fix this.

**This is why the deploy process below never treats a successful build as
proof the app actually works.** `scripts/smoke-deploy.ts` is the real
gate: it checks, against a real deployed URL, that an unauthenticated
visit to a protected page still redirects to `/sign-in` (proof the
proxy/route-guard is actually running, not silently skipped by a packaging
failure) and that `/health` responds correctly. Every deploy — Preview or
production — must pass it before being trusted.

If the smoke test (or the build itself) fails because of this issue, do
not attempt to patch around it unsupervised — stop and report back. The
one prepared-but-inert fallback is reverting `proxy.ts` to the pre-Next-16
`middleware.ts` convention it was renamed from; this has not been done
(the bug may not affect this app's exact setup, and doing it pre-emptively
would be fixing a problem that might not exist), but it's the first thing
to try if the smoke test fails on this specific symptom.

## 2. Netlify setup (owner step)

1. Create a Netlify account (or use the existing one) and a new site,
   connected to `Gedo-Polytechnic-College/animal-feed-erp`.
2. Build settings: `netlify.toml` in the repo root already sets the build
   command, Node version (22.x — matches the version pinned in
   `.github/workflows/*.yml`'s CI; Node 20 reaches end-of-life April 2026
   and Next 16's own stated minimum, 20.9.0, is well under this anyway),
   and the `@netlify/plugin-nextjs` plugin — nothing to configure manually
   here.
3. **Turn off auto-publishing** (Site configuration → Build & deploy →
   Continuous deployment, or the site's Deploys list → "Lock to stop auto
   publishing"). This is a site-dashboard setting, not something
   `netlify.toml` controls. With it off, every push still builds a deploy,
   but none of them reach the production URL until someone explicitly
   clicks "Publish deploy" — see section 5 (reduction #2 from the credit
   plan: deploy *previews* are free; only a *published* production deploy
   costs credits).
4. Set the Production-scoped environment variables from
   `.env.production.example` (Site configuration → Environment variables →
   scope to the Production deploy context, never Preview/Branch — those
   must keep pointing at DEV). **Do not set these until the real
   production Supabase project exists (section 6) and you've approved it.**
5. **First deploy must be a free Deploy Preview connected to DEV**
   (`ipycqsamyzfhtiwdcrfh`), not production — e.g. push this branch and let
   Netlify build its Deploy Preview, or open a PR. Run:
   ```
   npm run smoke:deploy -- <deploy-preview-url>
   ```
   This is exactly where the section 1 risk gets caught, against a
   throwaway URL, before anything touches production.
6. Only after that smoke test passes, and only once the real production
   Supabase project exists and its env vars are set (section 6): publish a
   deploy to production and re-run `npm run smoke:deploy -- <production-url>`
   against it too.

## 3. Credit monitoring (Free plan, 300 credits/month, hard limit)

- **Where to check the balance**: Netlify team dashboard → Usage & billing
  → Credit balance.
- **Automatic emails**: Netlify sends a usage update email and in-app
  notification at 50%, 75%, and 100% of the monthly allotment automatically
  — no settings page to add recipients or change the thresholds was found
  in the docs; if the billing email needs to change, do that in the
  team's billing settings.
- **Our own rule, not a Netlify feature**: if usage passes 220 credits
  (≈73%) by day 20 of the billing month, report it back rather than
  waiting for Netlify's own 75%/100% emails — a credit-exhausted site goes
  fully down ("Site not available" on every URL) until the next monthly
  reset, with no auto-recharge option on the Free plan.
- **If usage is trending high**: the ranked reduction list from the credit
  plan is the first thing to revisit (below) before considering the
  Personal plan ($9/mo, 1,000 credits) — that decision is the owner's.

## 4. Reductions applied / deferred

Applied now:
- **#2 manual production publish** — auto-publishing is off (section 2.3);
  every push still builds, but only a deliberately-published deploy
  reaches production and costs the 15-credit deploy charge.
- **#4 no polling** — confirmed none exists anywhere in the app. If any
  auto-refresh is ever added, it must be gated on tab visibility
  (`document.visibilityState`) and a long interval, not a bare
  `setInterval`.
- **#5 no image optimization** — `next/image` is not used anywhere today;
  keep it that way, or if it's ever introduced, confirm Netlify's Image
  CDN billing (undocumented as of this writing) before relying on it.

**Deliberately not done** (no behavior change, pending real usage data —
revisit only if month-1 usage is trending toward the High scenario):
- **#1** forcing `proxy.ts` to run as a free Edge Function rather than
  billed compute.
- **#3** paginating large tables to shrink average response size.

## 5. How to publish an update

1. Push a branch, open/merge a PR as usual — CI (`db-and-e2e-checks.yml`)
   must be green before merging, same as always.
2. Merging to `main` makes Netlify build a new deploy automatically, but
   (auto-publish is off) it does **not** reach the production URL yet.
   Netlify gives every deploy, published or not, its own unique preview
   URL in the Deploys list.
3. Run `npm run smoke:deploy -- <that deploy's own URL>` against it.
4. Only if it passes: click "Publish deploy" in the Netlify dashboard (or
   `netlify deploy --prod` via the CLI) to promote it to the production
   domain. Re-run the smoke test against the production URL itself as a
   final confirmation.

## 6. Production Supabase setup (owner step — requires owner approval)

The real production Supabase project does not exist yet. Every command
below is written for when it does; do not run any of it before that
approval, and never against the DEV project (`ipycqsamyzfhtiwdcrfh`).

1. Create a new Supabase **Pro** project in the dashboard (the company's
   one paid Supabase cost, per the hosting decision). Note its project
   ref and region.
2. Link the CLI to it and push every migration, in order:
   ```
   npx supabase login
   npx supabase link --project-ref <production-ref>
   npx supabase db push --remote
   ```
   This applies every file in `supabase/migrations/` — check
   `ls supabase/migrations/` for the current count before you run this.
3. **Seed the 6 real accounts and the formula/product data, once:**
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<production-ref>.supabase.co \
   SUPABASE_SERVICE_ROLE_KEY=<production-service-role-key> \
   PRODUCTION_PROJECT_REF=<production-ref> \
   npm run seed
   ```
   `PRODUCTION_PROJECT_REF` is `scripts/seed-users.ts`'s own safety check:
   it refuses to run unless `NEXT_PUBLIC_SUPABASE_URL`'s project matches it
   exactly, so a stale `.env.local` still pointing at DEV can't
   accidentally create the 6 real accounts in the wrong project. The whole
   script is idempotent, but it is meant to run exactly once per environment.
4. **pgTAP is never installed on production, by design** — see
   `0000_extensions.sql`'s own comment. Run the production health check
   instead (plain, read-only, safe to re-run at any time):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<production-ref>.supabase.co \
   SUPABASE_DB_PASSWORD=<production-db-password> \
   npm run prod:health-check
   ```
   Confirms RLS everywhere, no anon write grants, no SECURITY DEFINER
   function callable by anon/PUBLIC, no duplicate function overloads,
   pgtap absent, and the applied migration count matches the repo exactly.
   **Never** run `npm run test:pgtap` against this project.
5. **Auth settings** (Supabase dashboard → Authentication):
   - **Site URL**: the Netlify production domain.
   - **Redirect URLs**: add `<site-url>/reset-password` — the only
     redirect this app uses (confirmed against `lib/auth/actions.ts`'s
     `resetPasswordForEmail` call, the only place one is built).
   - **Email → OTP expiry**: match `password_reset.link_valid_minutes` in
     the `settings` table (15 minutes by default).
   - **SMTP**: configure a real SMTP provider — Supabase's built-in sender
     isn't sized for real traffic. *Cost flag*: most providers have a free
     tier well above 6 users' password-reset volume (e.g. Resend,
     SendGrid) — confirm whichever one is chosen stays inside its free
     tier, or get explicit approval first if it won't.
6. **Backups**: nothing to enable here — the Pro plan's included daily
   backups *are* the backup plan (see the "Optional paid add-ons" note
   below for why this is daily snapshots, not point-in-time).

**Optional paid add-ons (NOT approved — owner decision):**
- **Point-in-time recovery (PITR)**: a paid Supabase add-on, on top of
  the $25/mo Pro plan that's the only approved cost. Only Pro's included
  daily backups are in scope here. If finer-than-a-day recovery is ever
  needed, that's a separate cost the owner would need to approve first —
  do not enable it unsupervised.

## 7. Environment variables

**Public — safe in the client bundle:**
| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production project's URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production project's anon key — safe by RLS design |
| `NEXT_PUBLIC_SITE_URL` | The Netlify production domain |

**Secret, server-only — set on Netlify, Production scope only:**
| Variable | Notes |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Used by Server Actions and `lib/supabase/admin.ts`. Never prefix with `NEXT_PUBLIC_`. |

**Secret, local/CI only — never needed as a Netlify env var for the running app:**
| Variable | Notes |
|---|---|
| `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` / `SUPABASE_DB_PASSWORD` | Only used by ad-hoc scripts, `npm run test:pgtap` (DEV/CI only — never production), and `npm run prod:health-check` (the one of these actually meant to run against production) |
| `SEED_USER1_EMAIL` … `SEED_USER6_EMAIL` | Only read once, by `npm run seed` |
| `PRODUCTION_PROJECT_REF` | Only read once, by `npm run seed`, as the safety check in section 6.3 |

**e2e-only — never needed in any deployed environment:**
| Variable | Notes |
|---|---|
| `E2E_SELLER_PASSWORD`, `E2E_PRODUCTION_PASSWORD`, `E2E_FORMULA_PASSWORD`, `E2E_MANAGEMENT_PASSWORD`, `E2E_MAINADMIN_PASSWORD`, `E2E_LOCKOUT_PASSWORD`, `E2E_AUDITOR_PASSWORD`, `E2E_SKIP_GLOBAL_SETUP` | Playwright suite only |

## 8. First-day checklist

1. Create the production Supabase project (section 6).
2. Push all migrations, seed the 6 real accounts, run `prod:health-check`
   — confirm all 6 checks are clean.
3. Securely distribute temporary passwords to the 6 real people,
   out-of-band — placeholder emails mean delivery can't be relied on.
4. Deploy to Netlify as a Deploy Preview against DEV first, smoke-test it
   (section 2.5), then publish to production with the real env vars set
   and smoke-test that too (section 2.6).
5. Smoke-test sign-in and the forced-password-change flow for each of the
   6 roles, by hand.
6. Confirm the Auditor account (`user_no` 6) was seeded but is
   **inactive** — Main Admin must explicitly activate it with an end date.
7. Confirm the Pro plan's included daily backups are active (no PITR —
   not approved, costs extra beyond the $25/mo Pro plan; see section 6's
   "Optional paid add-ons" note).
8. Check the Netlify credit balance once real usage starts (section 3).

## 9. Rollback plan

**Application code**: Netlify keeps every past deploy; publishing any
previous deploy from the Deploys list (or `netlify deploy --prod` against
its deploy ID) is an instant rollback — the same mechanism used for
ordinary publishing (section 5), just pointed at an older deploy.

**Database migrations: there is no "undo."** This project has no
down-migrations — every migration in `supabase/migrations/` only ever
moves forward. If a migration causes a production problem, the fix is
always a **new** corrective migration, never an edit to or revert of the
one that shipped.

The only real recovery path for a genuinely broken migration (one that
corrupted or lost data) is restoring from the Pro plan's included daily
backup — to the nearest daily snapshot, not a precise point in time, since
PITR is not approved (section 6's "Optional paid add-ons" note). If that
granularity ever proves too coarse for an actual incident, enabling PITR
is a cost decision for the owner to make at that point, not a default to
reach for here.

## Appendix: Vercel

Netlify is the chosen host (the company's one paid cost is Supabase Pro;
Netlify's Free plan covers hosting — see the credit estimate in this
project's planning notes). Vercel remains a viable alternative if Netlify
ever stops working out: `next build` needs no custom config for it beyond
what's already in `next.config.ts`, and `lib/supabase/admin.ts`'s
`server-only` import already guarantees the service-role key can't leak
into a client bundle on any host. No Vercel-specific setup is documented
here beyond that — revisit only if the Netlify path is abandoned.
