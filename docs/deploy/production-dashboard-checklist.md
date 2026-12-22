# Production dashboard checklist — for you to do by hand

Neither of these two dashboards (Supabase, Render) can be configured by this assistant —
both require clicking through a web UI with your own account. Env var values are never
written here, only their names.

## A. Supabase Auth (project `ijpdskojvjrmsvujudqn`, "feed-erp-prod")

Same settings DEV already has (`docs/DEPLOYMENT.md` section 7), applied to this project instead:

1. **Authentication → SMTP Settings**: your company Gmail address + an App Password
   (Google Account → Security → 2-Step Verification → App passwords — turn on 2-Step
   Verification first if not already). Host `smtp.gmail.com`, port `587`, username the
   full Gmail address, password the App Password (never the account's normal password).
2. **Authentication → Providers → Email → turn OFF "Secure email change."** Every
   account's email starts as a non-deliverable placeholder (except the 5 real ones you
   just seeded); with this on, a change needs confirmation from both the old and new
   address, which is impossible for a placeholder.
3. **Authentication → URL Configuration → Site URL**: set once the Render service
   (section B below) is Live and you have its real URL — a placeholder until then.
4. **Authentication → URL Configuration → Redirect URLs**: add the bare origin of that
   same URL (no path). Keep `http://localhost:3000` and `http://localhost:3100` too, for
   local testing. **Required, not optional** — see `DEPLOYMENT.md` section 7 step 5 for
   why a missing entry here silently breaks every confirm link.
5. **Authentication → Email Templates → "Reset Password"** — replace the body with
   `supabase/templates/recovery.html`'s exact content (same file DEV uses, and the one
   local/CI test against).
6. **Authentication → Email Templates → "Change Email Address"** — replace the body with
   `supabase/templates/email_change.html`'s exact content.
7. **Authentication → Email → "Email OTP Length"**: set to `8`, matching DEV (GoTrue's own
   default is `6`; the app accepts 6–10 so either works, but matching DEV avoids a
   surprise if anyone's used to the 8-digit code).
8. **Test before relying on it** — same 3 checks `DEPLOYMENT.md` section 7 step 9
   describes: a password reset with your own real email lands signed-in on
   `/reset-password`; a self-service email change (Profile page) sends exactly one email;
   a Main-Admin-requested staff email change (MM user screen) sends one too.

## B. Render — new service `feed-erp-prod`

1. **New +** → **Blueprint** (or **Web Service**, pointed at `render.yaml`), connected to
   the `Gedo-Polytechnic-College/animal-feed-erp` repo, branch `main`. Name it
   `feed-erp-prod` (distinct from the existing `feed-erp`, which stays on DEV).
2. Instance: **Free** for now, consistent with today's approval — upgrade to the paid
   `0.5c-512mb` (~$7/mo) instance tomorrow afternoon, same as the Supabase Pro upgrade
   (Settings → Instance Type, no code change needed).
3. Region: Frankfurt (closest of Render's regions to Ethiopia — same reasoning as the
   existing DEV service).
4. **Environment tab** — set these 9, typed directly into Render's dashboard, with
   production's real values (never typed here, never in a file this assistant can read):
   - `NEXT_PUBLIC_SUPABASE_URL` → `https://ijpdskojvjrmsvujudqn.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → from this project's Settings → API
   - `SUPABASE_SERVICE_ROLE_KEY` → same page
   - `NEXT_PUBLIC_SITE_URL` → placeholder at creation; once Live, copy the real URL here
     and save (Render redeploys automatically) — then go back and set Supabase's Site
     URL/Redirect URLs (section A3/A4) to match
   - `IDLE_COOKIE_SECRET` → the value just generated into
     `.local/prod-idle-cookie-secret.txt` on this machine — **never reuse DEV's value**
   - `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` → same Gmail + App Password
     as section A1
5. **Keep the existing `feed-erp` service exactly as it is**, still pointed at DEV
   (`ipycqsamyzfhtiwdcrfh`) — this is unrelated and stays for testing.
6. Once Live: run the smoke test and the 4 manual checks against the real URL
   (`docs/DEPLOYMENT.md` section 3) before telling anyone it's ready.

## When both are done

Tell me the real site URL and I'll run `npm run smoke:deploy -- <url>` against it, plus
confirm the 4 manual checks make sense to try by hand.
