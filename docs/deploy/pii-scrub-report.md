# Real-PII scrub — committed files

Repo-wide grep for real names, emails, phone numbers and the supplier name across every
git-tracked file (not just `production-setup-plan.md`, which is where this started). The
repo is now private, so this is cleanup, not an incident response — but the rule stands:
real staff/third-party PII doesn't belong in committed text, usernames and roles do.

## What was found and fixed

| File | Before | After |
|---|---|---|
| `docs/deploy/production-reset-plan.md` (5 places) | the Formula Manager's real first name, capitalized, used as a name in prose | `` `faji` `` (the approved username, matching this repo's existing convention everywhere else) |
| `docs/deploy/production-setup-plan.md` (1 place) | the maize supplier's real full name, spelled out | "the maize supplier" |

No other real names, emails or phone numbers were found. Specifically checked and ruled
out as false positives or already-fine:

- **Your own name ("Gemechis")**, in `docs/Technical_Specification.md` and two scripts'
  console messages — left as-is, per your answer: it's your own name on your own project,
  already in every git commit's author field regardless.
- **Usernames already in lowercase/backtick form** (`faji`, `girma`, `ademasu`, `tolosa`,
  `desatu`) — this is the established, approved redaction already in use throughout the
  repo; left alone.
- **Placeholder/template emails** (`your-account@gmail.com` in `.env.example`,
  `seller@example.com`, `admin@email.com` in test fixtures/`supabase/config.jsonc`) — not
  real.
- **Test-fixture phone numbers and names** (`+251911000001`/`002`/`037`, `0912345678`,
  "Abebe Kebede (test fixture)", "Chaltu Garoma (test fixture)") — synthetic pgTAP/Vitest
  fixtures, several explicitly labeled as such; generic placeholder Ethiopian names, not
  real individuals.
- **CI run IDs** in `docs/audits/2026-12-22-email-verification-report.md` happened to match
  a phone-number-shaped regex (10-11 digits) — not phone numbers.
- No `.env*` file other than the three tracked `.example` templates is committed; those
  three contain no real values.

## Also updated this round

- **Opening-data reports**: the company has now confirmed the opening cost-per-bag figures
  (raw-material cost only) are approved — previously recorded as still pending per the
  workbook's own "4 Pending" sheet at the time of the import. Updated the wording in
  `docs/deploy/opening-data-plan.md` and `docs/deploy/opening-data-report.md` to reflect
  this. **No data change**: the `audit_log`/`formula_versions` reason text already written
  to the database describes what was known at the time it was written and isn't incorrect,
  just conservative — left as-is, per your instruction.
- Also fixed, while in `opening-data-plan.md`, the same real-supplier-name slip already
  caught and corrected on the `fix/opening-data-script-privileged-connection` branch before
  that merge (mentioned in `opening-data-report.md`) — confirmed it reads clean here too.

## What this doesn't touch

- Git commit **author** metadata (`Gemechis`, your own name) — unrelated to this task and
  not something a content scrub changes.
- No git history was rewritten and nothing was force-pushed to `main`, per your explicit
  instruction. This is a normal forward-only commit on a new branch, merged normally.
