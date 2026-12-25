# Retest fixes — plan (STOP 1)

Fixes every Critical/High/Medium finding from `docs/audits/2026-12-24-full-retest.md`, plus the
doc-drift items from that report's top-10 list, in one branch `feat/retest-fixes`. No Critical
findings existed in the retest; this covers every High and Medium finding, which is everything
the retest flagged as real.

## 1. [HIGH] "today" must be Africa/Addis_Ababa everywhere, not UTC/browser-local

**Root cause**: nothing in the DB pins a session timezone (confirmed: `show timezone` → `UTC` on
DEV, no migration ever sets it), and the client computes "today" from `new Date()` — both drift
from the real Addis Ababa business day for part of every day (21:00–23:59:59 UTC = 00:00–02:59
Addis Ababa).

**DB side** — new migration `0159`, touching only the functions already modified by `0158` (no
signature changes, so this stays a plain `create or replace function`, no overload risk, no new
backward-compatibility surface). **Revised per feedback**: not `set local timezone` inside the
function body (which leaks to the rest of the calling transaction — harmless today since
PostgREST runs one RPC per transaction, but still a sharper edge than needed) — instead a
**function-scoped `SET` attribute** on the function definition itself, the same mechanism this
codebase already uses for `SET search_path TO 'public'`:
`... SECURITY DEFINER SET search_path TO 'public' SET timezone TO 'Africa/Addis_Ababa' AS $function$ ...`.
Postgres pushes and automatically pops this GUC value around the single function call — restored
on return *and* on an exception, and correctly scoped if one of these functions ever called
another with a different `SET timezone` (not the case today, but the attribute form is exactly as
safe either way, where a hand-written `set local` as the first statement would not reliably be).
Applied to `validate_transaction_date`, `create_customer_order`, `save_sale`, `save_batch`,
`save_purchase_draft`, `record_rm_receipt`, `request_wastage` — every function that reads
`current_date` for a "what is today" business decision. Scoped to only these 7 functions, not a
database- or role-level timezone change — a global change would also touch ~45 other
`current_date`/`current_timestamp` usages across 20+ unrelated migrations (balance sheet,
income statement, etc. — all already parameter-driven `as_of` dates, not "today" lookups), which
is out of scope and would need its own, separately-reviewed audit.

**Confirmed, as asked**: `timestamptz` columns (`dispatch_at`, `received_at`, `decided_at`,
`created_at`, etc.) are stored as an absolute UTC instant internally, independent of any session
or function GUC — this `SET timezone` attribute cannot change what gets written to any
`timestamptz` column, ever; it only changes how `current_date` (and any in-function `::date` cast
or `extract(...)`/`date_trunc(...)` on `now()`) resolves to a civil calendar day while that
function's body is executing. **Backward-compatible, confirmed**: this change adds a function
attribute only — no parameter added, removed, renamed, or reordered, no return-type change, no
new error condition except the exact timezone-window bug being narrowed (a call that used to be
wrongly rejected in that 3-hour window now succeeds; every call that already succeeded continues
to succeed identically). The currently-deployed app code calls these 7 RPCs by name with the same
arguments either way, so it keeps working unmodified before and after `0159` is live — the same
backward-compatibility bar `0158` itself was already held to.

**Client side**: add one small shared helper (`getAddisTodayIsoDate()`, Ethiopia has no DST so a
fixed +3h shift from UTC is exact — no ICU/Intl dependency needed) next to the existing
`TIME_ZONE = "Africa/Addis_Ababa"` constant in `lib/i18n/format-date.ts`, export it, and use it in
place of `new Date()` in: `lib/shared/transaction-date.ts` (the pure-TS mirror's "today" default),
`components/shared/ethiopian-date-picker.tsx` (the picker's own "today" default). Also fixing, for
the same root cause and to avoid reintroducing the exact inconsistency this closes:
`app/(app)/dashboard/page.tsx`'s 3 identical `new Date().toISOString().slice(0,10)` call sites,
and `lib/reports/period.ts`'s `getPeriodRange` (currently explicit UTC-field arithmetic, per its
own header comment citing the dashboard's UTC convention as its reason — once the dashboard
changes, this must change too or the two would newly disagree). `getPeriodRange` changes to derive
its Y/M/D fields from the Addis-Ababa-shifted instant instead of raw UTC fields; its "day/week/
month/year" arithmetic is untouched.

**New tests**:
- pgTAP: extend `069_transaction_date_validation.sql` (or a new `071`) with 2 cases that set the
  session clock near the UTC boundary (`set local timezone to 'UTC'; set local "TimeZone"` isn't
  how you fake `now()` in Postgres — plan is to use `set role` + a frozen test clock via
  `pg_sleep`-free approach: assert directly against `(now() at time zone 'Africa/Addis_Ababa')::date`
  rather than wall-clock timing, i.e. test the *logic*, not real wall-clock waiting) proving
  `validate_transaction_date` accepts a date equal to Addis Ababa's current day even when UTC's
  `current_date` would disagree.
- Vitest: 2 unit tests for `getAddisTodayIsoDate()` with injected fixed instants at 23:30 UTC
  (= 02:30 Addis, next day) and 00:30 UTC (= 03:30 Addis, same day) — exactly the user's requested
  00:30/23:30 boundary cases, asserting the returned date matches the Addis Ababa day, not UTC's.

## 2. [MEDIUM] Orders: show both calendars

`app/(app)/orders/orders-list-client.tsx:102` — swap `formatDate(o.needed_by_date, locale)` for
`<EthiopianDateDisplay value={o.needed_by_date} locale={locale} />`, matching every other
transaction-date column. One-line change, no test gap (route-crawl/i18n coverage already exercise
this page).

## 3. [MEDIUM] Price proposal: one rule, in both places

**Chosen rule: tighten the RPC to Main Admin-only; leave the UI as-is.** `decide_price_proposal`
(`supabase/migrations/0080_security_pass_role_check_fixes.sql:578-581`) currently allows
`management` or `main_admin` to decide; `propose_price` correctly stays open to both (unchanged).
**Why this direction, not widening the UI**: the UI's Main-Admin-only restriction is an already-
documented, already-shipped business decision (`docs/proposals/seller-price-list-stop2-report.md`),
not a bug — widening it to let Management decide too would be a *new* policy change about who
holds pricing authority, which is a decision for the business owner, not something to default into
while closing a bug. Tightening the RPC is the smaller, reversible, already-intended change.
New migration `0159` (same file as item 1) also narrows `decide_price_proposal`'s role check to
`v_role <> 'main_admin'` (dropping `'management'` from the allow-list); its self-decide/override-
reason branch is untouched. New pgTAP case in `supabase/tests/`'s price-proposal test file:
Management attempting to decide a proposal it didn't propose now gets `throws_ok`.

## 4. [MEDIUM] Reports/KPIs: only final transactions count

**Exact status list, as asked.** `purchases.status`'s CHECK constraint
(`supabase/migrations/0021_purchases.sql:23-24`, never altered by any later migration — confirmed
by grepping every migration for an `alter table public.purchases` touching `status`) allows
exactly 6 values and no others:

- `draft` — not yet submitted (exclude)
- `waiting_u5` — pending Main Admin approval (exclude — pending)
- `waiting_u4` — pending Management approval (exclude — pending)
- `fully_approved` — approved (include)
- `rejected` — rejected (exclude)
- `rejected_goods_held` — rejected, but goods were already physically received pending a
  resolution process (exclude — still a rejection outcome, not an approved purchase)

There is no `cancelled` value, and — this is the important part for your "received/partially
received/paid/closed" question — **there is no status *after* `fully_approved` either.**
Receiving (`rm_receipts`), partial receiving, payment (`supplier_payments`), and closing an
under-delivered order (`close_purchase_delivery`) are all tracked on *separate* columns
(`delivery_closed_at`, etc.) and summarized only in the derived `purchase_payables` VIEW's own
`receipt_status`/`payment_status` labels (`not_received`/`partly_received`/`fully_received`,
`unpaid`/`partly_paid`/`paid`) — confirmed by reading that view
(`supabase/migrations/0033_purchase_payables_view_fix.sql`) and `close_purchase_delivery` itself
(`supabase/migrations/0080_security_pass_role_check_fixes.sql:443-459`, which *requires*
`status = 'fully_approved'` as a precondition and only ever writes `delivery_closed_at`/
`delivery_closed_by`/`delivery_closed_reason` — never touches `status`). A purchase keeps
`status = 'fully_approved'` forever after approval, through receiving, partial receiving,
payment, and delivery-closing alike.

**So the original plan was already exactly right, for a reason worth stating plainly**: `.eq(
"status", "fully_approved")` on both `purchases` queries in
`lib/main-admin/company-wide-report-data.ts:107-108` is the complete "approved-or-later" filter —
there is no "later" to also include, because the schema has no status value for it. Checked the
other two cases you asked about while here: **sales voids** — `void_requests` is already filtered
to `.eq("status", "approved")` (line 98), correctly excludes pending/rejected void requests;
**pending wastage/adjustments** — `wastage_records` is already filtered to `.eq("status",
"approved")` (line 121), correctly excludes pending; stock adjustments aren't part of Company-Wide
Reports at all (no query references them). Only the purchases queries need the one-line fix.

New vitest case in whatever test file covers `aggregatePurchases`/`buildKpiRow`: (a) a draft or
rejected purchase in the period must not appear in the KPI sum; (b) **the case you asked for** —
a `fully_approved` purchase that has since been fully received *and* fully paid (i.e. has rows in
`rm_receipts`/`supplier_payments` and/or a non-null `delivery_closed_at`) must still appear in the
KPI sum, proving the filter doesn't accidentally key off any of those downstream facts.

## 5. [MEDIUM] Commission: a real test for seller + period correctness

Traced `commission_accrual`'s UNION ALL (`supabase/migrations/0136_sales_commission.sql:357-388`):
sale-sourced rows already correctly carry `sale_commission_events()`'s own `event_date` (= the
sale's own, possibly-backdated `sale_date`) into the view's shared `batch_date` column (a confusing
shared column name from the UNION, not a bug) — so a backdated sale's commission already lands in
*its own* period, not today's, at the SQL level. The real gap is test coverage, not logic:
- `supabase/tests/070_backdated_sale_commission.sql`'s own comment overclaims that commission is
  "keyed off the recording session" — true only of the eligibility check, not of `save_sale`'s
  `select id from profiles where role='seller' limit 1` profile-id lookup. Soften the comment to
  say plainly that this is unprovable with today's fixed one-Seller schema, linking to
  `CLAUDE.md`'s "Roster changes" section — not a code fix, a comment-accuracy fix.
- Add a new assertion to the same file: after the backdated sale, query
  `public.sale_commission_events()` directly, filtered to the exact backdated date, and assert the
  row's `event_date` equals that backdated date (proving period-correctness) and its
  `beneficiary_id` equals the known seller profile id (proving seller-correctness, within the
  limitation already noted above). Also assert that querying for *today's* period does **not**
  pick up this event — the concrete "wrong period" failure mode this item is guarding against.

## 6. [MEDIUM] Close the access-matrix test gap

`e2e/access-matrix.spec.ts:125` — extend the auditor write-button scan to also visit
`EXTRA_STATIC_PATHS.auditor` (`/formulas/versions`, `/formulas/nutrition`,
`/formulas/nutrient-targets`, `/main-management/cash-bank`) and one real seeded detail page per
`UUID_CHILD_ROUTES.auditor` entry (`/sales/[id]`, `/purchases/[id]`, `/production/batches/[id]`,
`/transfers/[id]`, `/suppliers/[id]`, `/formulas/[id]`), reusing whatever seeded-id lookup pattern
the file's other tests already use to get a real id for each entity type.

## 7. Documentation drift (repo docs/tutorial narration only — not the PDFs)

- `docs/tutorials/plan.md:27-30` — replace the stale 537 kg whole-bag quick-pick description with
  the current partial-bags behavior; widen §1.7 (Auditor's tutorial scope) to reflect the current
  23-item nav.
- `docs/tutorials/status.md:101-104` — mark the 03-seller partial-bags TODO done (it was, in
  `7e7ab72`).
- `docs/User_Screen_Inventory.md` — update the Auditor summary (14 → 23 areas) and the 6+ wrong/
  incomplete role lists (`/stock-adjustments`, `/prices`, `/main-management/workers`,
  `/main-management/salaries`, `/production/batches`, `/transfers`, `/production/attendance`); add
  the Ethiopian date picker/backdate-reason field to all 7 forms that have it, plus the 3 missing
  fields (receipt-date, dispatch-date, wastage-date) and the sales price-preview/running-totals/
  price-changed-dialog section.
- `docs/User_Button_Inventory.md` — add an entry for the interactive date-picker control.
- `docs/tutorials/scripts/08-auditor.en.md` — widen the narration to cover the Auditor's current
  menu, not just the 5 original scenes.
- `docs/tutorials/scripts/02-production.en.md` — mention the date field in scenes 3/6/7 (currently
  silent, not wrong — lowest priority of this list).

---

## Not in this branch (flagged in the retest, not fixed here)

- The 3 flaky e2e timing-race tests (retest §1) — self-healing, pre-existing, unrelated to any of
  this branch's changes; a separate timing-hardening pass, not a correctness fix.
- `balance_sheet_as_of`'s lack of a structural (vs. test-scenario) Assets=Liabilities+Equity
  check (retest §3) — a verification-depth gap with no demonstrated live bug; out of scope for a
  bug-fix branch.
- The theoretical float-precision nit in `convertQuantity` (retest §2) — not reproducible with any
  real pack weight.
- The `overrides.*.json` → `messages/*.json` manual-sync process risk (retest §6) — process note,
  not a code defect.

## Sequence (per `CLAUDE.md`'s migration-before-merge rule)

1. Implement all of 1-7 on `feat/retest-fixes`.
2. Push, get CI green (pgTAP + vitest + e2e, including the new boundary/period/access-matrix
   tests).
3. Push migration `0159` to DEV (`ipycqsamyzfhtiwdcrfh`), verify (health check + pgTAP).
4. **STOP 2**: report results, give you the exact production push commands for `0159` — you run
   them yourself, in your own shell, per the standing rule. I never touch production directly.
5. Only after you confirm production has `0159` and is healthy: merge to `main`.

Waiting for your approval on this plan before writing any code.
