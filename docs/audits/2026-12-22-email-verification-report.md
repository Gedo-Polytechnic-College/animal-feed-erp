# Email link verification fix — STOP report

Branch: `fix/email-link-verification` (off `main`). Not merged — holding per
"Auto mode, STOP before merge."

## 1. Real root cause

**Not PKCE/flowType, and not the ambiguous `verifyOtp` response shape.**
Both were real, separate bugs fixed along the way (see §2), but the actual
blocker — proven with evidence from the new Mailpit real-path e2e test, not
a theory — was a database trigger conflict:

`profiles_guard_update()` (migration `0001_profiles.sql`, extended by
`0147_email_change_verification.sql`) only allows a change to
`profiles.email_status` when `auth.role() = 'service_role'` or
`current_user_role() = 'main_admin'`. Both of those read
`request.jwt.claims`, which only exists inside a PostgREST request.

`sync_profile_email()` (`0147`) is the trigger on `auth.users` that sets
`profiles.email_status = 'real'` the moment Supabase Auth itself applies a
confirmed email change. That trigger fires inside **GoTrue's own internal
transaction, on its own raw Postgres connection** — never through
PostgREST. There is no `request.jwt.claims` there at all, so both guard
checks evaluate to `null`/false, and the guard fell through to:

```
raise exception 'Only Main Management may change this field';
```

GoTrue's transaction rolled back and it reported a generic 500 to the
client.

### The evidence

The new real-path e2e tests (`e2e/auth-confirm.spec.ts`) drive the actual
self-service flow: sign in, request an email change from the Profile page
via `updateUser()` (not `admin.generateLink`), read the real email from the
local stack's mail catcher, click Confirm. Running this against CI
surfaced the email-change confirmations consistently failing. A temporary
CI diagnostic step (`scripts/dump-auth-link-failures.ts`, removed once
done) printed the sanitized `audit_log` rows this branch's new logging
writes on every confirm failure:

```json
{
  "reason": "unknown_error",
  "after": {
    "via": "code",
    "link_type": "email_change",
    "error_name": "AuthRetryableFetchError",
    "error_status": 500,
    "error_message": "Error confirm email",
    "authenticated_user_present": true,
    "authenticated_user_email_status": "placeholder"
  }
}
```

Same result for both the link-based and the 6-digit-code-based test, every
attempt, every retry — a deterministic server-side failure, not a flaky
client-side one.

Traced that exact string, `"Error confirm email"`, to GoTrue's own source
(`internal/api/verify.go`, `emailChangeVerify`): it is the literal message
wrapped around a failure from `user.ConfirmEmailChange(tx, ...)` inside
GoTrue's transaction — which is exactly where `sync_profile_email()`'s
cascading update runs.

**This means self-service email-change confirmation has likely never
worked**, in production or anywhere else, since `0147` added
`email_status = 'real'` without exempting this one non-PostgREST write
path. It matches the original production bug report exactly, and has
nothing to do with PKCE.

### The fix

Same bypass convention this codebase already uses for this exact kind of
situation — an internal, non-PostgREST write that still needs to get past
the guard — in `expire_auditor_access()` (`0074`) and
`register_sign_in_attempt()` (`0004`/`0009`):

```sql
-- supabase/migrations/0149_fix_email_change_guard_bypass.sql
create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_profile_guard', 'true', true);
  update public.profiles set email = new.email, email_status = 'real' where id = new.id;
  perform set_config('app.bypass_profile_guard', 'false', true);
  return new;
end;
$$;
```

`flowType` was **not** changed. The evidence never pointed to it, and per
instructions it was only to be changed if the test proved it necessary.

## 2. Everything changed

| File | What changed |
|---|---|
| `lib/auth/confirm-failure-reason.ts` | `confirmFailureReason` now distinguishes `no_user_no_error` (error is null, the ambiguous-success shape) from `unknown_error` (a real but code-less error) from a passed-through error code; new `describeConfirmError` sanitizes and extracts name/status/code/message for audit logging (email-redacted, 300-char cap, never the token). |
| `lib/auth/actions.ts` | `confirmEmailLink` refactored around a shared `completeOtpVerification` tail: on `error: null, data.user: null`, checks the visitor's *own* existing session via `getUser()` before treating it as failure (never overrides a real GoTrue error); on genuine failure, audit-logs the sanitized error plus a diagnostic email-status check. New exported `confirmEmailCode` action for the 6-digit fallback. `requestPasswordReset`'s `redirectTo` changed from `${siteUrl}/reset-password` (a path) to a bare `siteUrl` origin — required for `{{ .RedirectTo }}` in the template to combine correctly with the appended `/auth/confirm?...`. |
| `lib/profile/actions.ts` | `updateOwnContactDetails`'s `updateUser({email})` call now passes `{ emailRedirectTo: siteUrl }` — previously passed nothing, so `{{ .RedirectTo }}` was always empty for email-change confirmations. |
| `lib/auth/validators.ts` | New `confirmCodeSchema` (email + 6-digit code + type + next) for the fallback form. |
| `app/auth/confirm/confirm-form.tsx` | Added an "Enter code instead" toggle and `ConfirmCodeForm` (email, 6-digit code, and a type selector when the link itself didn't carry one). |
| `supabase/templates/recovery.html`, `supabase/templates/email_change.html` | New files — real custom templates (previously commented out in `config.jsonc`, so no local/CI test had ever exercised the real email shape at all). Build the confirm link from `{{ .RedirectTo }}` (not `{{ .SiteURL }}` — see §1's evidence on why that distinction mattered) and carry `{{ .Token }}` for the code fallback. |
| `supabase/config.jsonc` | Wired the two templates in; `auth.rate_limit.email_sent` raised `2 → 30` (the new tests send several real emails per run); `http://localhost:3100` added to `additional_redirect_urls` (the e2e suite's own origin, or GoTrue silently falls back to the static `site_url` and reintroduces the link-points-nowhere bug). |
| `supabase/migrations/0149_fix_email_change_guard_bypass.sql` | **The actual fix** — see §1. |
| `supabase/tests/068_email_change_guard_bypass.sql` | New pgTAP test proving the bypass mechanism directly (pgTAP can't fire the real `auth.users` trigger, owned by `supabase_auth_admin`): with no JWT context at all, `email_status` is still guarded by default, and the bypass flag lets that exact update through. |
| `e2e/mail-catcher.ts` | New — reads real emails from the local stack's mail catcher. Built against Mailpit's actual REST API (`GET /api/v1/messages`, filtered client-side by recipient) after discovering the CLI kept the Inbucket-era name/env var (`INBUCKET_URL`) even though the bundled tool itself is now Mailpit. |
| `e2e/auth-confirm.spec.ts` | Replaced the old `admin.generateLink`-based, "known-flaky"-tolerant email-change test with three real-path tests: Profile-page email change while still signed in (reproducing the exact production report), the 6-digit code fallback, and `/forgot-password` → link → set password → sign in with the new password. |
| `messages/overrides.en.json`, `overrides.om.json`, `en.json`, `om.json` | 8 new strings for the code-fallback UI (`confirmCodeToggle`, `confirmCodeIntro`, `confirmCodeLabel`, `confirmCodeTypeLabel`, `confirmCodeTypeRecovery`, `confirmCodeTypeEmailChange`, `confirmCodeInvalidFormat`, `verifyCode`) — EN and your approved/corrected AO text (§5). Also standardized every existing `overrides.om.json` password string to "jecha darbii" (was inconsistently "jecha iccitii" in several places) per your instruction. |

## 3. Supabase dashboard email templates — exact text

Configure these on the DEV project (`ipycqsamyzfhtiwdcrfh`) now, and on real
production once it exists. "Secure email change" must stay **disabled** in
both cases (this is what lets `sync_profile_email()` apply the change from
a single confirmation, on the new address only).

### Reset Password

```html
<h2>Reset your password</h2>

<p>Follow this link to reset your password:</p>
<p><a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=%2Freset-password">Reset password</a></p>

<p>Or, on the same page, choose "Enter the code from the email instead" and enter this 6-digit code:</p>
<p><strong>{{ .Token }}</strong></p>

<p>If you did not request this, you can ignore this email.</p>
```

### Change Email Address

```html
<h2>Confirm your new email address</h2>

<p>Follow this link to confirm this address:</p>
<p><a href="{{ .RedirectTo }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=%2Fprofile">Confirm new email</a></p>

<p>Or, on the same page, choose "Enter the code from the email instead" and enter this 6-digit code:</p>
<p><strong>{{ .Token }}</strong></p>

<p>If you did not request this, you can ignore this email.</p>
```

These are copied verbatim from `supabase/templates/recovery.html` and
`supabase/templates/email_change.html`, which is what the local/CI stack
now actually uses (parity gap closed — previously these were commented out
in `config.jsonc` entirely, so no test had ever run against the real
template shape).

## 4. CI result

Workflow: "DB and E2E checks" (`workflow_dispatch`), repo
`Gedo-Polytechnic-College/animal-feed-erp`, branch
`fix/email-link-verification`.

| Run | Commit | Migration replay + pgTAP | E2E suite | Notes |
|---|---|---|---|---|
| 50891959244 | `014a3de` | ✓ pass | ✗ fail | Baseline real-path tests added; Mailpit vs. Inbucket API mismatch, plus a real strict-mode toast-duplicate bug |
| 50896744917 | `1bcdff4` | ✓ pass | ✗ fail | Mailpit API fixed; surfaced `{{ .SiteURL }}` vs. actual CI origin mismatch |
| 50901438417 | `3cf0475` | ✓ pass | ✗ fail | `{{ .RedirectTo }}` fix; recovery test now passes, email-change still fails — isolated the real bug |
| 50905431459 | `78ff753` | — | ✗ (infra) | `supabase/setup-cli@v1` itself failed — unrelated flake, retriggered |
| 50910688731 | `1f8d97f` | ✓ pass | ✗ fail (diagnostic step itself had a bug) | Diagnostic script's column name was wrong (`created_at` vs. real `occurred_at`) |
| **50923673236** | **`246ebab`** | **✓ pass** | **✓ pass** | **The real fix (`0149`) applied — full suite green** |
| 50926796877 | `8b3bfa2` | ✓ pass | ✓ pass | Confirmation run after removing the temporary diagnostic step/script |
| **50972733854** | `47312fe` | ✓ pass | ✓ pass | Your approved/corrected AO strings + password-term standardization — current branch tip |

Every run from `246ebab` onward is green. Status was independently
re-verified both times via `gh run view --json status,conclusion,headSha`,
not just the `gh run watch` tail.

## 5. Approved AO strings (now committed, pending this STOP's approval to merge)

| key | EN | AO (your approved/corrected text) |
|---|---|---|
| `confirmCodeToggle` | Enter the code from the email instead | Kanaa mannaa koodii imeelii keessaa galchi |
| `confirmCodeIntro` | Enter the email address the code was sent to, and the 6-digit code from that email. | Teessoo imeelii koodiin itti ergame fi koodii lakkoofsa 6 imeelii sana keessa jiru galchi. |
| `confirmCodeLabel` | 6-digit code | Koodii lakkoofsa 6 |
| `confirmCodeTypeLabel` | What is this code for? | Koodiin kun maaliif? |
| `confirmCodeTypeRecovery` | Resetting my password | Jecha darbii koo haaromsuuf |
| `confirmCodeTypeEmailChange` | Confirming an email change | Jijjiirama imeelii mirkaneessuuf |
| `confirmCodeInvalidFormat` | Enter a valid email address and the 6-digit code from the email. | Teessoo imeelii sirrii fi koodii lakkoofsa 6 imeelii irraa galchi. |
| `verifyCode` | Verify code | Koodii mirkaneessi |

Also applied: every existing "password" string in `overrides.om.json` now
uses "jecha darbii" consistently (previously mixed with "jecha iccitii" in
`forcedPasswordChangeBody`, `linkSentBody`, `passwordMinLength`,
`passwordRequireNumber`, `resetLinkMinutes`, `temporaryCredentialShownOnce`).

## 6. Your retest steps

1. Configure the two templates in §3 on the DEV Supabase project
   (`ipycqsamyzfhtiwdcrfh`); confirm "Secure email change" is disabled.
2. Sign in as Main Admin, go to Profile, change the email **without signing
   out** — the exact condition from the original production report.
   Confirm via the emailed link; the profile's email and status should
   update and land you back on `/profile`.
3. From a fresh email-change request, use "Enter the code from the email
   instead" on `/auth/confirm` and confirm with the 6-digit code instead of
   the link.
4. Go to `/forgot-password`, request a reset, confirm via the link, set a
   new password, then sign out and sign back in with it.
5. When satisfied, say so and I'll open the PR / merge `fix/email-link-verification`
   into `main` — holding until then per the stop-before-merge instruction.
