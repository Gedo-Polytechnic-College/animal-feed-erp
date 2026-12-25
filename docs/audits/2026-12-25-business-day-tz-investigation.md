# `business-day.spec.ts:507` investigation — 2026-12-25

Follow-up to `docs/proposals/retest-fixes-stop2.md`'s open flag: `business-day.spec.ts:507` (the credit-sale
test) had failed on its first attempt in 4 consecutive CI runs, every time triggered inside the 21:00-23:59 UTC
window, then passed cleanly the moment it was re-run past 00:00 UTC. You called this "not a flake" and asked
for it to be investigated as a likely remaining timezone bug, reproduced by faking the clock to 22:30 UTC, with
a fix in a small branch if real. PR: `fix/business-day-transfer-selector` → #12.

## Reproduced on demand, not waited for

Rather than waiting for the real window, the CI runner's own clock was faked to `2026-12-25 22:30:00 UTC`
(`sudo date -u -s`, a disposable VM — safe to mutate, destroyed after the job) right before the e2e suite ran,
then `npm run e2e:main` was run exactly as CI normally runs it. This reproduced the exact failure, 2 times in a
row, with the exact same error every time: `Bags (10) exceeds seller-warehouse stock (0) for product <id>`.

This also ruled out one confound along the way: running `business-day.spec.ts` alone (skipping role-specs,
cross-cutting, etc.) under the same faked clock did **not** reproduce the failure — it only reproduces as part
of the full `npm run e2e:main` sequence. That pointed straight at state left behind by an earlier phase, not a
bug internal to this one file.

## Root cause 1 — `.first()` on `/transfers/incoming` picks the wrong pending transfer

`/transfers/new`'s date field defaults to `getAddisTodayIsoDate()` — a bare civil date like `"2026-12-26"`, not
a timestamp. When that string is sent as `send_transfer`'s `p_dispatch_at`, Postgres casts it to `timestamptz`
under the function's own Addis-Ababa-scoped session (`0159`'s `ALTER FUNCTION ... SET timezone`) — which means
it becomes **midnight Addis time**, not "now". Every transfer dispatched through that form on the same Addis
calendar day — which is effectively every transfer in a single ~10-minute CI run — ends up with the *identical*
`dispatch_at`.

`/transfers/incoming` lists transfers `order("dispatch_at", { ascending: false })`. With every same-day transfer
tied on that column, "newest first" doesn't reliably mean "the one just created" — it's whatever the query
happens to return first on a tie.

`production.spec.ts` ("sends an outgoing transfer to the seller warehouse", an earlier e2e phase, role-specs)
dispatches its own 1-bag transfer to the same shared demo product ("Horii Foonii") and never confirms it — by
design, nothing else in the suite was written to need it confirmed. That leaves a permanent stray `in_transit`
row. `business-day.spec.ts`'s own test 10 and test 16 then did:

```ts
await page.getByRole("button", { name: t("app.confirmReceiptTitle"), exact: true }).first().click();
```

— assuming its own just-dispatched transfer would always be "first". On a tie with the stray transfer, that
assumption broke, and the wrong one got confirmed. Confirmed directly: a diagnostic dump of `fg_movements` for
the product, taken right before the failing sale, showed this file's own transfer's `in_transit → seller_warehouse`
rows simply weren't there yet — they only landed roughly 36 real seconds later, during the test retry.

**`seller.spec.ts` has the identical shared-product setup but doesn't have this bug** — its own comment at
lines 304-307 already explains why: it creates its transfer via a raw `send_transfer` RPC call with no
`p_dispatch_at` override, so `coalesce(p_dispatch_at, now())` gives it a *real* "now" timestamp, always later
than any midnight-collapsed value from the same day. `business-day.spec.ts` goes through the UI form instead,
which doesn't have that luxury.

**The app itself is correct.** A real Seller confirming a transfer always clicks a specific row's button
(`confirm-receipt-dialog.tsx` takes one `transferId`, set via `onClick={() => setConfirming(tr.id)}` per row) —
there is no "confirm whichever is first" path in the product. Only the test's shortcut assumed that.

**Fix:** added a `confirmReceiptForTransfer(page, transferId)` helper that looks up the transfer's `transfer_no`
and scopes the click to that row specifically, and used it in both places (tests 10 and 16) that used `.first()`.

## Root cause 2 — found while verifying root cause 1's fix, under the same faked clock

With tests 10/16 fixed, re-running under the same faked clock surfaced a **second**, previously-masked failure:
test 22 ("All 4 financial reports load; the Balance Sheet check delta is 0...") now failed on its own, first
attempt — no retry needed. Previously this test's failures had only ever been observed as a *cascade*: the old
test-12 bug always triggered Playwright's whole-file retry before test 22 could run cleanly on attempt 1, so its
failure was (reasonably, at the time) written off as a retry artifact.

`balance_sheet_as_of`'s sub-functions each filter a real business date column (`sale_date`, `wastage_date`,
`movement_date`, ...) against `p_as_of_date` — and every one of those columns is Addis-scoped (`0159`) on rows
this file's own actions write. But `business-day.spec.ts`'s own `logBalanceCheck` helper, test 0's baseline, and
test 22's final check all computed `p_as_of_date` via plain `new Date().toISOString().slice(0, 10)` — UTC.
During the window, UTC is a calendar day behind Addis: the test's own "as of" snapshot excluded this run's own
same-(Addis)-day entries, showing up as a real-looking nonzero delta with no actual accounting bug behind it.

This is the same class of bug the original retest already fixed in the app (`lib/reports/period.ts`) — it had
just also leaked into this one test file's own diagnostic assertions, which an earlier pass through this branch
judged (reasonably, at the time, since nothing had yet proven it mattered) as "diagnostic logging, not causing
any observed failure."

**Fix:** switched all three call sites to `getAddisTodayIsoDate()`, matching what the real financial-reports
page itself now computes as "today".

## Verification

| Run | Clock | `.first()` fix | UTC-date fix | Result |
|---|---|---|---|---|
| 1 | faked 22:30 UTC | no | no | test 12 fails (reproduces the original bug) |
| 2 | faked 22:30 UTC | yes | no | test 12 passes; test 22 fails (new, previously-masked bug) |
| 3 | faked 22:30 UTC | yes | yes | fully green |
| 4 | real time, diagnostic removed | yes | yes | fully green |

## Scope

No migration, no application code changed — both fixes are in `e2e/business-day.spec.ts` only. Nothing to push
to DEV or production. PR #12 is ready to merge once you're satisfied.
