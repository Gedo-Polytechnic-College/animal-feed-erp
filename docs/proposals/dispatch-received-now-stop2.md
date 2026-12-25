# STOP 2 — `fix/dispatch-received-now-on-today`

Branch: `fix/dispatch-received-now-on-today`. Migration: `0160_dispatch_received_now_on_today.sql`.
Follow-up to PR #12 (merged) and `docs/audits/2026-12-25-business-day-tz-investigation.md`.

## What this branch does

`send_transfer` and `record_rm_receipt` resolve "today" (no date override, or the date picker's own
today's-date override) to midnight Addis time, exactly like a genuine backdate -- because a bare civil
date, cast to `timestamptz` inside these functions' Addis-scoped sessions (`0159`), always lands on
midnight regardless of which day it names. Two transfers (or receipts) dispatched the same Addis day
therefore tie on `dispatch_at`/`received_at`. This tie is what let `business-day.spec.ts:507` pick the
wrong pending transfer (test-only fix already in `main` via PR #12) -- but the tie itself, and the
unstable sort order it causes on real pages, is product behaviour, not just a test artifact.

**Fix:** when the resolved date is today (Addis), store the real current instant (`now()`) instead of
midnight -- exactly what already happens when the caller omits the parameter entirely. Midnight Addis is
used only for a genuine backdated date, where time-of-day was never meaningful and existing callers
(including the pgTAP suite) already pass a plain date expecting a date-level result. Same signatures, same
column types -- backward-compatible.

**Also:** every list sorted by `dispatch_at`/`received_at` now tie-breaks by `created_at`, so order stays
stable even on a tie this fix doesn't (or can't) remove -- two rows in the same real second, or any row
written before this migration:
- `/transfers/incoming` (`app/(app)/transfers/incoming/page.tsx`)
- the dashboard's in-transit list (`app/(app)/dashboard/page.tsx`)
- `/raw-materials/receipts` (`app/(app)/raw-materials/receipts/page.tsx`)
- a purchase's own receipts list (`app/(app)/purchases/[id]/page.tsx`)

## A mistake caught and fixed before this report

`CREATE OR REPLACE FUNCTION` doesn't carry over a function's existing `SET` configuration parameters.
My first version of `0160` silently dropped `0159`'s `ALTER FUNCTION ... SET timezone TO 'Africa/Addis_Ababa'`
on these same two functions -- caught by `071_retest_fixes.sql` failing in CI, not by review. Fixed by
re-applying the two `ALTER FUNCTION` statements at the end of `0160`, and by running the equivalent
statement directly against DEV (via `supabase db query --remote`, not a migration -- `0160` was already
applied there) to bring DEV's live functions back in sync with the corrected file.

## New pgTAP coverage

`supabase/tests/072_dispatch_received_now_on_today.sql`: both functions with no override, with an
explicit override of today's own date, and with a genuine backdate -- proving the first two store a real
"now" instant and the third is unchanged (still midnight Addis).

## Verification

- DEV (`ipycqsamyzfhtiwdcrfh`): migration `0160` applied via `supabase db push --remote --yes`; health check
  5/6 (the one expected non-pass on DEV only: pgtap installed, by design); migration count matches repo (161).
- CI on this branch, full `npm run e2e:main` + full pgTAP suite: green (`51759770928`) after two
  iterations caught by CI itself (the dropped timezone scoping above, and a pgTAP fixture missing the
  now-required `p_fg_unit_cost` for sellable opening stock -- unrelated pre-existing requirement, not
  something this branch changed).

## Production -- commands for you to run yourself

Per the standing rule, I never touch production directly. Run these in your own shell, in order:

```bash
# 1. Link to production (only if not already linked there)
npx supabase link --project-ref ijpdskojvjrmsvujudqn

# 2. Push migration 0160 (only this one is pending)
npx supabase db push --remote

# 3. Health check -- expect 6/6 clean on production (pgtap must NOT be installed there)
npm run prod:health-check

# 4. Switch back to DEV
npx supabase link --project-ref ipycqsamyzfhtiwdcrfh
```

Tell me once production is healthy and I'll merge `fix/dispatch-received-now-on-today` into `main`.
