# Deployment runbook

This is a runbook for taking Animal Feed ERP to production. It describes
the steps to take **when ready** — it does not create any project, and
none of the commands below should be run against the DEV project
(`ipycqsamyzfhtiwdcrfh`) except the one step that's explicitly scoped to it.

Development and production are, and must remain, separate Supabase
projects (see `CLAUDE.md`: the DEV ref's "production" label in the
Supabase CLI's own output is **not** our real production — real production
is its own project, ref `ijpdskojvjrmsvujudqn`).

Every step below marked **owner step** requires the account owner's
direct involvement (a Render account, a billing decision, a production
Supabase project) — an assistant should document these, never perform them
unsupervised.

## 1. Render setup (owner step)

Render runs this app as an ordinary persistent Node process (`next start`)
— no serverless/edge split, so `proxy.ts` (the renamed `middleware.ts`,
how this app enforces sign-in and role-based route access — spec section
6, layer 2 of 3) works unchanged. This was confirmed by an actual test
deploy, not assumed from docs alone — see section 12 for the hosts where
that assumption *didn't* hold.

1. Create a Render account (or use the existing one). From the dashboard,
   **New +** → **Blueprint**, and connect the
   `Gedo-Polytechnic-College/animal-feed-erp` GitHub repo.
2. The first time, GitHub will ask an **org owner or admin** to approve
   Render's GitHub App for this org/repo — a GitHub-side click, not
   something `render.yaml` controls.
3. Render reads `render.yaml` from the connected branch and proposes one
   Web Service, `feed-erp` (Free plan, Frankfurt region — the closest of
   Render's five regions to Ethiopia; it cannot be changed after creation).
4. `render.yaml` lists 4 env vars as `sync: false`. Render prompts for
   their real values once, during Blueprint approval — typed directly into
   Render's own dashboard, never into a terminal, a file, or this
   assistant. See section 5 for which value goes where.
5. `NEXT_PUBLIC_SITE_URL` isn't known until the service exists (the name
   can get a random suffix if `feed-erp` is taken). Enter a placeholder at
   creation, then once the service is **Live**, copy its real URL from the
   dashboard, edit `NEXT_PUBLIC_SITE_URL` on the service's Environment tab
   to that real value, and save — Render redeploys automatically.
6. **Reading logs**: the service's **Logs** tab in the dashboard, live and
   searchable — this is where a failed build or runtime error shows up.
7. **Manual Deploy**: the service's **Manual Deploy** button redeploys the
   latest commit on demand, or lets you pick an earlier commit — this is
   also the rollback mechanism (section 11).
8. The Blueprint was first created against the `feat/render-test` branch,
   since `render.yaml` didn't exist on `main` until this change merged.
   **Once this merges, switch the Blueprint's connected branch to `main`**
   in the service's Settings tab — an owner step, not something this repo
   can do for itself.

## 2. Free vs. paid instance

- **Free** (current): spins down after 15 min idle, ~1 min cold start to
  wake, 512 MB RAM, ephemeral disk (nothing persisted between restarts).
  Render's own docs say not to use it for production traffic — fine for
  this DEV-connected test, not fine once real users depend on it.
- **Paid** (`0.5c-512mb`, ~$7/mo, **pending company approval**): always on,
  no spin-down, same 512 MB RAM. Changing from Free to this is a dashboard
  setting on the existing service (Settings → Instance Type) — no code or
  `render.yaml` change needed; `render.yaml`'s `plan: free` only sets the
  *default* for a brand-new Blueprint deploy, not an existing service.

## 3. How every deploy is verified

A successful build is never treated as proof the app actually works end
to end. `scripts/smoke-deploy.ts` is the real gate — it checks, against a
real deployed URL, that an unauthenticated visit to a protected page
still redirects to `/sign-in` (proof the proxy/route-guard is actually
running) and that `/health` responds correctly with no secret-like
content. Run it against every new deploy:
```
npm run smoke:deploy -- <deploy-url>
```
Beyond the automated check, do these 4 manual checks by hand once per
deploy (all 4 passed on the first Render test, confirmed from Ethiopia
without a VPN):
1. The sign-in page loads.
2. `/health` returns 200.
3. Visiting `/dashboard` while signed out redirects to sign-in.
4. Signed in as a non-admin role (e.g. Seller), opening a restricted page
   directly (e.g. Settings) shows "Access denied."

## 4. How to publish an update

1. Push a branch, open/merge a PR as usual — CI (`db-and-e2e-checks.yml`)
   must be green before merging, same as always.
2. **If the branch has a migration, do section 4a first** — merging before
   production has the migration leaves the newly deployed app briefly
   running against a database that hasn't caught up.
3. Merging to `main` makes Render build and deploy automatically (the
   Blueprint's connected branch auto-deploys on every push to it).
4. Run `npm run smoke:deploy -- <site-url>` against the result, plus the 4
   manual checks (section 3), before trusting the deploy.

## 4a. Migration-before-merge (standing rule)

Render auto-deploys `main`'s app code to production the instant a merge
lands (step 3 above) — there is no separate "deploy" approval step in
between. So that the newly deployed app is never left running against a
production database that hasn't caught up, **for any branch with a
migration, production gets that migration before the branch merges, not
after:**

1. CI green on the branch (the usual Stop 2).
2. Push the migration to DEV (`ipycqsamyzfhtiwdcrfh`) and verify — health
   check (`npm run prod:health-check`) and/or pgTAP green. Claude may run
   this step itself, with the same per-push approval `CLAUDE.md` already
   requires.
3. Push the **same** migration to production (`ijpdskojvjrmsvujudqn`) and
   verify the same way — **the owner's own shell only.** Claude gives the
   exact commands; it never runs anything against the production ref
   itself, even with approval already given.
4. Only then merge the branch to `main`.

**This requires every migration to be backward-compatible with whatever
app code is *currently* deployed in production at step 2-3's time** — the
old app will keep calling the old RPC signatures/columns for the short
window between the migration landing and the new app code's own deploy
finishing. Concretely: add, don't rename or drop, a column or function the
live app still reads/calls; a changed RPC should keep accepting calls
shaped the way the current production app actually makes them (e.g. same
required parameters, same positions) even as it adds new behavior for the
new app code's benefit. A migration that *isn't* compatible this way needs
its own plan for the gap (e.g. a two-step migration across two merges)
agreed before it's written, not discovered after.

**Production push, exact commands (run in your own PowerShell, not by
Claude):**
```powershell
npx supabase link --project-ref ijpdskojvjrmsvujudqn
Get-Content supabase/.temp/project-ref   # confirm it prints exactly: ijpdskojvjrmsvujudqn
npx supabase db push --remote
npx tsx --env-file=.env.production.local scripts/run-prod-health-check.ts
npx supabase link --project-ref ipycqsamyzfhtiwdcrfh   # switch back to DEV
Get-Content supabase/.temp/project-ref   # confirm it prints exactly: ipycqsamyzfhtiwdcrfh
```
The health check must show **all 6 checks passing** on production (unlike
on DEV, where pgtap-present is expected and harmless — see section 5.5).

## 5. Production Supabase setup (owner step — requires owner approval)

**The real production Supabase project now exists**, ref `ijpdskojvjrmsvujudqn`
— the steps below describe how it was set up (kept for reference/redo) and
remain the checklist for anything not yet confirmed done. Every command
below runs in the owner's own shell, never by Claude, and never against the
DEV project (`ipycqsamyzfhtiwdcrfh`).

1. Create a new Supabase **Pro** project in the dashboard (the company's
   one paid Supabase cost, per the hosting decision). Note its project
   ref and region.
2. Link the CLI to it and push every migration, in order:
   ```
   npx supabase login
   npx supabase link --project-ref ijpdskojvjrmsvujudqn
   npx supabase db push --remote
   ```
   This applies every file in `supabase/migrations/` — check
   `ls supabase/migrations/` for the current count before you run this.
3. **Real people's names, emails and phones never go in this repo.**
   Copy `.env.production.local.example` to `.env.production.local` (already
   gitignored — confirm with `git check-ignore -v .env.production.local`
   before typing real values into it) and fill in
   `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `PRODUCTION_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, and `SUPABASE_DB_HOST`
   (the last one only if the project isn't in `prod:health-check`'s
   default region — check Settings → Database → Connection pooling →
   Host). If any of the 5 real accounts' `fullName`/`username`/`email`/
   `phone` should differ from the placeholder `SEED_USERS` array in
   `scripts/seed-users.ts`, put those in `.local/prod-users-input.json`
   (also gitignored) instead of editing the script — see that script's own
   header comment for the shape. Never put either file's contents on the
   command line.
4. **Seed the 6 real accounts, once:**
   ```
   npx tsx --env-file=.env.production.local scripts/seed-users.ts
   ```
   `PRODUCTION_PROJECT_REF` is this script's own safety check: it refuses
   to run unless `NEXT_PUBLIC_SUPABASE_URL`'s project matches it exactly,
   so a stale `.env.local` still pointing at DEV can't accidentally create
   the 6 real accounts in the wrong project. The whole script is
   idempotent, but it is meant to run exactly once per environment. Every
   created account's temporary password is written once to
   `.local/prod-users.json` (gitignored) — never printed, logged, or
   committed; hand them out from that file, then delete it once everyone
   has theirs (there is no expiry on these — only a credential issued
   later via MM-25 or `admin:recover-main-admin` carries the
   `temporary_credential.expiry_minutes` time limit).

   The script's own `public.seed_formula_data()` call is opt-in — off
   unless `SEED_FORMULA_DATA=true` is also set — so re-running it to add
   or recover an account never silently re-touches formula data too:
   ```
   SEED_FORMULA_DATA=true npx tsx --env-file=.env.production.local scripts/seed-users.ts
   ```
5. **pgTAP is never installed on production, by design** — see
   `0000_extensions.sql`'s own comment. Run the production health check
   instead (plain, read-only, safe to re-run at any time):
   ```
   npx tsx --env-file=.env.production.local scripts/run-prod-health-check.ts
   ```
   Confirms RLS everywhere, no anon write grants, no SECURITY DEFINER
   function callable by anon/PUBLIC, no duplicate function overloads,
   pgtap absent, and the applied migration count matches the repo exactly.
   **Never** run `npm run test:pgtap` against this project.

   The pgtap-absent check is expected to **FAIL** if run against DEV
   instead — `npm run test:pgtap` installs pgtap there on purpose for
   every pgTAP run, so finding it present there is normal, not a defect.
   This check only enforces the never-on-production rule above; it must
   **pass** on the real production project.
6. **Auth settings** (Supabase dashboard → Authentication):
   - **Site URL**: the Render production domain.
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
7. **Backups**: nothing to enable here — the Pro plan's included daily
   backups *are* the backup plan (see the "Optional paid add-ons" note
   below for why this is daily snapshots, not point-in-time).

**Optional paid add-ons (NOT approved — owner decision):**
- **Point-in-time recovery (PITR)**: a paid Supabase add-on, on top of
  the $25/mo Pro plan that's the only approved cost. Only Pro's included
  daily backups are in scope here. If finer-than-a-day recovery is ever
  needed, that's a separate cost the owner would need to approve first —
  do not enable it unsupervised.

## 6. Main Admin lockout recovery (owner/developer only)

Main Admin (role `main_admin`) can issue anyone else a temporary
credential (MM-25), but can never issue one to itself (C42 — deliberate,
no self-service path for this account), and no other role has this
power. If the Main Admin's password and every signed-in session are both
lost, nothing inside the app can recover it.

**`npm run admin:recover-main-admin`** is the fallback (owner/developer
only, run from a trusted machine with `.env.local` or the right env vars
set — never commit or type the service-role key anywhere else):

1. Looks up the one `main_admin` account automatically — it never lets
   you target any other role.
2. If `NEXT_PUBLIC_SUPABASE_URL` points at anything other than the DEV
   project (`ipycqsamyzfhtiwdcrfh`), it stops and requires you to type
   the exact project ref back, plus a fixed confirmation phrase it shows
   you — never just a flag — before touching anything. Deliberately
   slow: a locked-out Main Admin is urgent, but running this against the
   wrong project by mistake would be worse.
3. Asks for a reason (required), then asks for a new password twice,
   with hidden (unechoed) input — never printed, logged, or written to
   disk by this script.
4. Treats that password as temporary, not final: sets
   `must_change_password = true` and the same expiry MM-25 uses
   (`settings.temporary_credential.expiry_minutes`), so the real Main
   Admin must still choose their own password at their next sign-in.
5. Writes the same audit row MM-25 writes, with `acted_as` recorded as
   `"operator (admin-recover-main-admin.ts)"` — there's no Main Admin
   session to attribute it to (the reason this script exists), but the
   recovery itself is never invisible in the audit log.

**Last resort, if this script can't be run** (no access to a machine with
the repo and the service-role key): the Supabase dashboard's
Authentication → Users page. Checked against Supabase's own docs: they
confirm an admin can delete a user there, and that setting a password
programmatically is an Admin API capability (`updateUserById`) — but they
do **not** document a dashboard button that lets an admin type a new
password directly for an existing user. Treat that as unverified, not a
confirmed capability — check the live dashboard yourself before relying
on it. The Admin API is the same mechanism the script above already uses,
so if the dashboard doesn't offer direct password-setting, the script is
the real fallback, not the dashboard UI.

## 7. Email-based password recovery (owner step)

Main Admin's own temporary-credential recovery (section 6) always works
without email. This section is what makes the email-based path (SH-02,
"forgot password") actually deliver mail — it doesn't today without it,
and the dashboard setting below also unlocks every staff member's own
Profile page email change, not just Main Admin's.

**1. Configure free SMTP (owner step, DEV project for now — there is no
separate production project yet).** Either works:
- **Gmail**: turn on 2-Step Verification on the sending Gmail account,
  then create an App Password (Google Account → Security → 2-Step
  Verification → App passwords). Host `smtp.gmail.com`, port `587`
  (or `465`), username the full Gmail address, password the App
  Password — never the account's normal password. Consumer Gmail caps
  at 500 recipients/emails per day; watch for this if the factory grows
  past a handful of real-email accounts.
- **Brevo** (alternative, if Gmail's limit or deliverability becomes a
  problem): its free-plan SMTP credentials, same fields below.

**2. Supabase dashboard → Authentication → SMTP Settings.** Enter the
host/port/username/password from step 1 and the sender name/address.
This alone raises Supabase's own built-in email limit from 2/hour
(testing only) to 30/hour; Authentication → Rate Limits can raise it
further if ever needed.

**3. Supabase dashboard → Authentication → Providers → Email → turn
OFF "Secure email change."** With it on (the default), confirming an
email change requires clicking a link sent to *both* the old and the
new address — impossible for every account today, since the old address
is a non-deliverable placeholder (`...@placeholder.animal-feed-erp.local`).
With it off, only the new address needs confirming.

**4. Supabase dashboard → Authentication → URL Configuration → Site
URL.** Set this to `https://feed-erp.onrender.com`. The templates below
build the link from `{{ .RedirectTo }}`, not `{{ .SiteURL }}` (see step
5 for why) — but Site URL is still GoTrue's fallback whenever a caller
doesn't pass a `redirectTo`/`emailRedirectTo`, and the default landing
page after a provider sign-in.

**5. Supabase dashboard → Authentication → URL Configuration → Redirect
URLs.** Add the bare origin `https://feed-erp.onrender.com` (no path —
keep `http://localhost:3000` and `http://localhost:3100` too, for local
testing). `requestPasswordReset` and `updateOwnContactDetails` both pass
this bare origin as `redirectTo`/`emailRedirectTo` (`lib/auth/actions.ts`,
`lib/profile/actions.ts`), which becomes `{{ .RedirectTo }}` in the
templates below. **This exact entry is required**, not optional: if the
redirect URL a caller passes isn't on this allow-list, GoTrue silently
discards it and falls back to the static Site URL instead — which is
what caused every confirm link to point at the wrong host whenever the
app's actual origin differed from Site URL (this is what
`fix/email-link-verification` actually diagnosed and fixed; see
`docs/audits/2026-12-22-email-verification-report.md`).

**6. Supabase dashboard → Authentication → Email Templates → "Reset
Password."** Replace the body with:
```html
<h2>Reset your password</h2>

<p>Follow this link to reset your password:</p>
<p><a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=%2Freset-password">Reset password</a></p>

<p>Or, on the same page, choose "Enter the code from the email instead" and enter this code:</p>
<p><strong>{{ .Token }}</strong></p>

<p>If you did not request this, you can ignore this email.</p>
```
(Same text as `supabase/templates/recovery.html`, which the local/CI
stack now uses too — kept in parity so a passing e2e run means this
exact template is what's being tested.) The default template's
`{{ .ConfirmationURL }}` would skip `app/auth/confirm/route.ts` entirely,
and `/reset-password` would never see a session — the link would look
valid but do nothing. `next` is a fixed, allowlisted value
(`lib/auth/safe-redirect.ts`), not `{{ .RedirectTo }}` — never put
user-controlled input there. The code is the fallback on
`/auth/confirm` ("Enter the code from the email instead") for whenever
the link itself doesn't work — `app/auth/confirm/confirm-form.tsx`'s
`confirmEmailCode` action, `verifyOtp({ email, token, type })`. Its
length is whatever this project's Authentication → Email → "Email OTP
Length" dashboard setting says (DEV is 8, not the 6 GoTrue defaults to)
— the app accepts 6–10 digits rather than assuming one length.

**7. Supabase dashboard → Authentication → Email Templates → "Change
Email Address."** This is the one Supabase sends automatically for the
*self-service* path (`auth.updateUser({ email })`, Profile page) — the
Main-Admin-requested path (MM user screen) never uses it, since
`admin.generateLink()` doesn't send email itself (step 9 below). Replace
the body with:
```html
<h2>Confirm your new email address</h2>

<p>Follow this link to confirm this address:</p>
<p><a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=%2Fprofile">Confirm new email</a></p>

<p>Or, on the same page, choose "Enter the code from the email instead" and enter this code:</p>
<p><strong>{{ .Token }}</strong></p>

<p>If you did not request this, you can ignore this email.</p>
```
(Same text as `supabase/templates/email_change.html`.) Requires
migration `0149_fix_email_change_guard_bypass.sql` to be applied (it is,
on DEV, as of `fix/email-link-verification`) — without it, every
self-service email-change confirmation fails with a 500 regardless of
the template, because `profiles_guard_update()` blocks the trigger that
applies it. See the audit report above for the full root-cause trace.

**8. Render dashboard → the service → Environment.** `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` are declared `sync: false` in
`render.yaml` (same pattern as `SUPABASE_SERVICE_ROLE_KEY`) — type the
actual values into Render's dashboard directly, never into `render.yaml`
or the command line. Only needed for the one email Supabase Auth itself
can't send: a staff member's email change requested *by* Main Admin
rather than by the staff member themselves. Self-service changes (each
user's own Profile page, Main Admin included) never need this —
Supabase's own configured SMTP (steps 1–2) sends those.

**9. Test on DEV before relying on this**, with the owner's own real
email: request a password reset, confirm the link lands signed-in on
`/reset-password` (not "link expired"); then, as Main Admin, try a
self-service email change on the Profile page and confirm one email
arrives, not two; then try requesting a staff member's email change from
the MM user screen and confirm that email arrives too. If
`admin.generateLink()`'s `email_change_new` type behaves unexpectedly
with "Secure email change" off (Supabase's own client library carries a
note suggesting the two interact — not confirmed either way against the
live dashboard at the time this was written), that's the one part of
this feature to re-check here first.

Every email change — self-service or Main-Admin-requested — is
audit-logged (`email_change_requested` when asked for,
`email_changed` once the new address is actually confirmed), and
`/forgot-password` always returns the same response whether or not the
account or email exists (SH-02 — unchanged by this feature).

## 8. Environment variables

**Public — safe in the client bundle:**
| Variable | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production project's URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production project's anon key — safe by RLS design |
| `NEXT_PUBLIC_SITE_URL` | The Render production domain |

**Secret, server-only — set on Render, as `sync: false` in `render.yaml`:**
| Variable | Notes |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Used by Server Actions and `lib/supabase/admin.ts`. Never prefix with `NEXT_PUBLIC_`. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | Section 7 step 6 — only used by `requestStaffEmailChange` (MM user screen) to email a staff member's own verification link directly; same credentials as Supabase's own SMTP settings |
| `IDLE_COOKIE_SECRET` | SH-17 server-side idle timeout (`proxy.ts`, `lib/auth/idle-session.ts`) — signs the `last_activity` cookie so it can't be rewritten client-side to hold a session open past `session.idle_timeout_minutes`. **Generate and set this before the deploy that first includes it** — missing or wrong, every signed-in request fails closed (looks idle-expired, forced straight back to sign-in). Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Set it in two places, each its own value: `.env.local` for `npm run dev`/local e2e, and the Render dashboard (service → Environment → New Environment Variable) for the deployed app — never the same value in both, never typed on a shared command line, never committed. |

**Secret, local/CI only — never needed as a Render env var for the running app:**
| Variable | Notes |
|---|---|
| `SUPABASE_DB_HOST` / `SUPABASE_DB_PORT` / `SUPABASE_DB_USER` / `SUPABASE_DB_PASSWORD` | Only used by ad-hoc scripts, `npm run test:pgtap` (DEV/CI only — never production), and `npm run prod:health-check` (the one of these actually meant to run against production) |
| `SEED_USER1_EMAIL` … `SEED_USER6_EMAIL` | Only read once, by `scripts/seed-users.ts`, as a fallback for whichever `userNo`s aren't in `.local/prod-users-input.json` (gitignored — the preferred way to give it a real `fullName`/`username`/`email`/`phone` per account without putting any of that in this repo; see that script's own header comment) |
| `PRODUCTION_PROJECT_REF` | Only read once, by `scripts/seed-users.ts`, as the safety check in section 5 step 4 |

**e2e-only — never needed in any deployed environment:**
| Variable | Notes |
|---|---|
| `E2E_SELLER_PASSWORD`, `E2E_PRODUCTION_PASSWORD`, `E2E_FORMULA_PASSWORD`, `E2E_MANAGEMENT_PASSWORD`, `E2E_MAINADMIN_PASSWORD`, `E2E_LOCKOUT_PASSWORD`, `E2E_AUDITOR_PASSWORD`, `E2E_SKIP_GLOBAL_SETUP` | Playwright suite only |

## 9. First-day checklist

1. Create the production Supabase project (section 5).
2. Push all migrations, seed the 6 real accounts, run `prod:health-check`
   — confirm all 6 checks are clean.
3. Securely distribute temporary passwords to the 6 real people,
   out-of-band — placeholder emails mean delivery can't be relied on.
   `npm run dev:reset-password` is DEV-only; there is no equivalent
   production script by design (see section 5's seed step instead).
4. Switch the Render Blueprint's connected branch to `main` (section 1.8)
   and move the service to the paid instance (section 2) if approved.
5. Re-run the smoke test and the 4 manual checks (section 3) against the
   real production URL with the real env vars set.
6. Smoke-test sign-in and the forced-password-change flow for each of the
   6 roles, by hand.
7. Confirm the Auditor account (`user_no` 6) was seeded but is
   **inactive** — Main Admin must explicitly activate it with an end date.
8. Confirm the Pro plan's included daily backups are active (no PITR —
   not approved, costs extra beyond the $25/mo Pro plan; see section 5's
   "Optional paid add-ons" note).

## 10. Adding a second user to the same role

The schema supports exactly 6 fixed accounts today (`profiles.user_no`:
`unique, check (between 1 and 6)`, migration `0073`) — one seat per role,
plus the Auditor. If the company ever needs a 2nd Seller, Production,
Management, or Formula Manager account, **do not just add a 7th row.**
Two specific SQL functions silently misattribute commission when more
than one profile shares a role, and that bug produces no error — it just
pays the wrong person, quietly, from day one.

**The bug.** `save_sale` (migration `0136_sales_commission.sql`) and
`save_batch` (migration `0130_production_output_loss.sql`) each resolve
"the" commission beneficiary for a role with a plain
`select id from profiles where role = '...' limit 1` — an arbitrary pick
among however many profiles share that role, not "whoever actually did
the work":

- `save_sale` picks one `seller` profile and one `management` profile
  this way, to attribute that sale's seller and management commission.
- `save_batch` picks one `formula` profile this way, to attribute that
  batch's formula-manager commission (`formula_manager_id`, frozen onto
  the batch row).

With one person per role this is harmless. With two, every dollar of
that role's commission goes to whichever profile happens to sort first
in that query — not to whoever made the sale or ran the batch.

**Before creating a 2nd Seller account**: fix `save_sale` to attribute
seller commission to the profile that actually recorded the sale
(`auth.uid()`/`created_by`, both already available inside the function)
instead of the `limit 1` lookup. This is mechanical — there's already a
clear "who did this" signal — but still needs a new migration
(`create or replace function`) and a pgTAP regression test before it
ships.

**Before creating a 2nd Management or Formula Manager account**: there
is no equivalent signal for those two. A sale isn't "created by"
management, and a batch isn't created by the formula manager — so
"whoever did the work" can't be derived from existing data the way it
can for a seller. **Decide the business rule first** (split evenly
across every active profile with that role? one designated lead gets
it? something else?), then encode that decision in `save_sale` /
`save_batch` before the 2nd account exists. Shipping the account before
deciding this means real money gets misattributed in the meantime.

**Also needed, both low-risk and mechanical, once the commission
question above is settled:**

- Widen `profiles_user_no_check` (`between 1 and 6`) to fit the new
  headcount — a one-line constraint change, new migration.
- Add the new account's `{ userNo, role, username, fullName }` entry to
  `scripts/seed-users.ts`'s fixed 6-entry array (and its matching
  `SEED_USER{n}_EMAIL` env var, same convention as the existing 5).
  The script is already idempotent — safe to re-run.
- No RLS, nav-config, or route-guard changes are needed: both are
  already keyed off the caller's own role (`current_user_role()`,
  `canAccessPath`), not a fixed account identity, so they already
  support more than one profile per role.
- CI's e2e fixtures already occupy `user_no` 7–13 in the **test**
  database only (`scripts/e2e-seed-accounts.ts`) — this never touches
  production, but pick the new real account's `user_no` with that in
  mind so the two numbering schemes don't get confused later.

## 11. Rollback plan

**Application code**: Render keeps every past deploy. Redeploying an
earlier commit from the service's **Manual Deploy** menu (section 1.7)
is an instant rollback. A `git revert` + push works too, but is slower
since it goes through a fresh build.

**Database migrations: there is no "undo."** This project has no
down-migrations — every migration in `supabase/migrations/` only ever
moves forward. If a migration causes a production problem, the fix is
always a **new** corrective migration, never an edit to or revert of the
one that shipped.

The only real recovery path for a genuinely broken migration (one that
corrupted or lost data) is restoring from the Pro plan's included daily
backup — to the nearest daily snapshot, not a precise point in time, since
PITR is not approved (section 5's "Optional paid add-ons" note). If that
granularity ever proves too coarse for an actual incident, enabling PITR
is a cost decision for the owner to make at that point, not a default to
reach for here.

## 12. Rejected hosts and why

Render is the chosen host after testing/evaluating these alternatives,
in order:

- **Vercel Hobby**: the free Hobby plan is restricted to non-commercial
  personal use; commercial use requires Pro (~$20/month per member). The
  company approved only Supabase Pro ($25/mo) plus the minimum necessary
  hosting cost, and Render's paid instance (~$7/mo, section 2) is
  cheaper. Reachability from Ethiopia was never tested, since the pricing
  terms alone ruled it out.
- **Factory PC** (self-hosting on a local Windows PC, optionally exposed
  via Cloudflare Tunnel): rejected because the company needs the system
  reachable from anywhere at all times; a local PC goes down for everyone
  during a factory power or internet outage, and would need its own UPS
  and constant on-site care that no one is staffed to provide.
- **Netlify**: fully built and tested (the config lived in this repo for
  a time) before `*.netlify.app` proved unreachable from Ethiopian ISPs
  without a VPN (`ERR_CONNECTION_TIMED_OUT`, confirmed reachable only
  with a VPN) — matching documented ISP blocks of the same Netlify edge
  IPs. A custom domain wouldn't have fixed this, since the block is on
  the edge IPs themselves, not the hostname.
- **Cloudflare Workers**: never built. The official OpenNext Cloudflare
  adapter does not support Node-runtime middleware, and Next.js 16's
  `proxy.ts` (which this app's auth depends on) requires exactly that —
  confirmed permanent by the adapter's own maintainer, not a pending bug.
  The only workaround would have meant reverting security-critical auth
  code to the deprecated, Edge-only `middleware.ts` convention, which was
  explicitly rejected rather than done for hosting convenience.
