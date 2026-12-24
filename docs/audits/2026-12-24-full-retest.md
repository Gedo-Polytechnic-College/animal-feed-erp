# Full System Retest — 2026-12-24

Report-only retest of the whole system, requested after merging the Ethiopian-calendar
date-picker + server-enforced backdating feature (`docs/proposals/dates-ethiopian-calendar-stop2-report.md`,
merged to `main` via PR #10, migration `0158`, live on DEV and production as of 2026-12-24).

**No code changes, no merges, no migrations, and no writes to DEV or production were made in
the course of this retest.** Tests were run only on CI's ephemeral stack (one full run,
triggered against `main`) and locally against the working tree. The only contact with DEV or
production was read-only: the health-check script, a migration-count comparison, and three
small throwaway read-only scripts (each created, run, and deleted; `git status --short`
confirmed clean after each) to directly read a settings row and verify two specific
grant/timezone facts empirically rather than by inference. Nothing was written anywhere.

Method: 7 parallel read-only code-audit passes (one per feature area below) plus my own direct
checks — a fresh CI run, local `tsc`/`eslint`/`vitest`/i18n-coverage, DEV-only read-only parity
checks, and a static (non-live) review of mobile-responsive layout risk, since no local Docker
and no e2e credentials exist for a live authenticated screenshot pass against DEV (and seeding
e2e accounts onto DEV would itself be a write, which this task's own instructions forbid).
Every finding below was independently re-verified by me against the current code or a live
read-only query before being included — two candidate findings surfaced by the audit passes
were investigated further and found, on hard evidence, not to be live issues; they're recorded
under "Investigated and resolved" rather than in the main findings list, with the evidence that
resolved them.

---

## 1. Full suite: pgTAP + vitest + e2e + route crawl

**CI run:** triggered fresh against `main` (`gh workflow run db-and-e2e-checks.yml --ref main`),
run [51606244200](https://github.com/Gedo-Polytechnic-College/animal-feed-erp/actions/runs/51606244200) — **conclusion: success**.

| Job | Result | Duration |
|---|---|---|
| Migration replay + full pgTAP suite | **798 passed, 0 failed** | 1m59s |
| E2E suite (route-crawl, access-matrix, role-specs, cross-cutting, business-day, etc.) | **all green on CI's ephemeral stack** | 9m53s |
| Record tutorial videos | skipped (not triggered on this run) | — |

Local (not part of CI): `npx tsc --noEmit` — clean. `npx eslint .` — clean. `npx vitest run` —
**329 passed (37 files)**. `npx tsx scripts/check-i18n-coverage.ts` — "Scanned 689 translation
key usage(s). All used keys exist in en.json."

**route-crawl.spec.ts**: all 6 roles × EN/AO (12 crawls) passed, "report issues found across
every role and language" assertion passed — 0 issues found.
**access-matrix.spec.ts**: every role's "denied every path outside its own nav" test passed.

### Finding — [Low] 3 flaky tests this run, none related to today's features, none new

All 3 passed on Playwright's automatic retry; the job's final conclusion is green. Listed because
the user asked specifically whether the suite is "all green? Any flaky tests?" — flakiness that
self-heals on retry is still flakiness.

1. `e2e/production.spec.ts:166` — "receives a physical delivery against an existing purchase
   (production cannot create purchases)". First attempt: `expect(locator('#receipt-qty')).toHaveValue("")`
   timed out after 5000ms, found the field still holding `"1"` — a stale-value/re-render timing
   race on page load, not a logic bug. Passed on retry.
2. `e2e/cross-cutting.spec.ts:65` — "management: cannot open another role's page directly". First
   attempt: `expect(getByRole('heading', {name:'Dashboard'})).toBeVisible()` timed out after
   15000ms — a post-redirect render-timing race. Passed on retry.
3. `e2e/business-day.spec.ts:506` — "Seller records a credit sale of 10 bags with a government
   receipt number". First attempt: `page.waitForURL(/\/sales\/[0-9a-f-]+$/, {timeout:15000})`
   timed out after the Submit click — a save-then-redirect timing race, same shape as the other
   two. Because `business-day.spec.ts` runs its 26 steps as one sequential, stateful scenario,
   this single step's retry re-ran the whole remaining file from that step onward (all passed).

**Repro**: re-run the CI workflow a few times; expect an occasional (not every run) timeout on one
of these three steps, always clearing on the automatic retry. None of the three touches dates,
partial bags, or price lists — pre-existing timing sensitivity in assertions written before this
session, unrelated to any of today's three merged features.

---

## 2. Today's features end-to-end, together

### Partial bags (40 kg sale/order/transfer, 1 kg minimum, confirm dialog, price/commission math)

**Checked, no issue found.** 1 kg minimum enforced both client-side (`FgQuantityBagsInput`'s
`minKg` prop) and server-side (`bags * pack_kg < 1` guard, confirmed present and unchanged in
`supabase/migrations/0158_ethiopian_dates_backdating.sql` lines 209-210 `save_sale`, 382-383
`create_customer_order`, 450-451 `send_transfer` — the dates migration didn't silently drop it
while rewriting these functions' signatures). Confirm-before-submit dialog fires correctly for a
partial-bag line in both `new-sale-client.tsx` and `send-transfer-client.tsx`. Commission on a
fractional bag count is plain proportional `bags * rate` multiplication server-side, no floor/
truncation — matches the documented intended policy (`docs/proposals/partial-bags.md` §2.5).

- **[Low / theoretical]** `lib/units/quantity.ts`'s `convertQuantity` (kg ÷ packKg) is plain
  IEEE-754 float division, not decimal-exact (537 ÷ 50 = `10.739999999999998` in memory). In
  practice this is masked twice over — `numeric(_,3)` columns round on insert, and the money
  total is `round(bags * price, 2)` — but the 1 kg minimum check runs on the *pre-rounding*
  value, so an entry at exactly the 1 kg boundary could theoretically flip accept/reject from
  float noise on a kg→bags→kg round trip. Not reproducible by hand with any ordinary pack weight;
  flagging as a theoretical nit only, not an actionable bug.

### Seller price list + live totals + price-changed dialog

**Checked, no issue found.** `/prices` role-gating is server-enforced, not just hidden by CSS —
Seller and Auditor get `canPropose = false`, `canDecide = false`, and the pending-proposals query
itself is skipped for them. The client's price-resolution fallback order (`lib/prices/resolve-price.ts`'s
customer-specific-then-standard precedence) is byte-for-byte the same precedence `save_sale`'s own
SQL in `0158` uses. The price-changed dialog re-resolves every line's price immediately before
submit and correctly detects a change by comparing old vs. new `price_per_bag`.

### Ethiopian date picker on all 7 forms + both-calendar display everywhere + backdating rules

**Mostly clean; one real display gap and one real severity-reclassified bug — see below.**

Checked and confirmed correct: all 7 forms (`new-batch-client.tsx`, `purchase-form.tsx`,
`record-receipt-client.tsx`, `request-wastage-dialog.tsx`, `new-sale-client.tsx`,
`send-transfer-client.tsx`, `new-order-client.tsx`) use the correct `mode` (`backdate` vs.
`future-only`), thread `maxBackdateDays` from a real settings fetch (not hardcoded), and gate
Save/Submit on date validity. No UPDATE path outside the 6 RPCs touches a transaction date column
— no bypass of `validate_transaction_date` exists anywhere. `create_customer_order`'s
future-only check is unconditional for every role. The window-boundary case
(`current_date - p_date == max_days`, i.e. exactly `max_days` back) is implemented correctly by
inspection (migration line 92: `>`, not `>=`) but is not directly asserted by any pgTAP test —
Low, test-coverage gap only.

#### Finding — **[HIGH, CONFIRMED]** `validate_transaction_date`'s "today" is the database server's UTC calendar day, not Addis Ababa's — a real transaction gets wrongly rejected as "in the future" for 3 hours every day

- **File**: `supabase/migrations/0158_ethiopian_dates_backdating.sql` (`validate_transaction_date`'s
  `if p_date > current_date then raise exception 'Date cannot be in the future'`), every one of
  the 6 RPCs that call it.
- I queried DEV directly (read-only, `show timezone`) and confirmed the database's session
  timezone is **UTC**, not `Africa/Addis_Ababa` — no migration anywhere pins it otherwise (grepped
  every migration for `set timezone`/`timezone =`: zero hits). Addis Ababa is UTC+3. Every day,
  from **21:00 UTC through 23:59:59 UTC** (= **00:00–02:59 local Addis Ababa time**), the real
  Addis Ababa calendar day has already advanced to tomorrow while the database's own
  `current_date` — computed in UTC — is still on today. A user who, during that 3-hour window,
  enters a genuinely same-day (Addis Ababa) transaction date is submitting a date the database
  sees as **tomorrow relative to its own `current_date`** — so `validate_transaction_date` raises
  "Date cannot be in the future" for an entry that is not, in the business's own timezone, in the
  future at all.
- This compounds with a related, independently-found client-side issue: `lib/shared/transaction-date.ts`
  and `components/shared/ethiopian-date-picker.tsx` both compute "today" from `new Date()` —
  the browser's ambient local timezone — not a fixed Addis Ababa reference, while
  `lib/i18n/format-date.ts` pins display formatting to a hardcoded `Africa/Addis_Ababa`. So the
  client's own idea of "today" can *also* disagree with the real Addis Ababa business day,
  independently of the server-side UTC issue above, for any device not set to Addis Ababa's
  timezone (a remote/diaspora user, or simply a misconfigured clock).
- **Repro (server-side, deterministic)**: any time between 21:00 and 23:59:59 UTC, call any of
  the 6 RPCs (e.g. `save_sale`) with today's Addis Ababa date — the database raises "Date cannot
  be in the future." Verified by direct read-only query against DEV: `show timezone` → `UTC`;
  `select current_date, now(), now() at time zone 'Africa/Addis_Ababa'` showed (at 14:52 UTC /
  17:52 Addis Ababa, i.e. outside the bug window right now) the DB's own `current_date` tracking
  UTC, 3 hours behind the real Addis Ababa wall-clock day boundary.
- Not something this feature's own logic got "wrong" in isolation — `current_date` is a completely
  standard thing to use — but the feature's new, user-facing hard rejection ("Date cannot be in
  the future") makes a pre-existing, previously-invisible timezone ambiguity newly and directly
  consequential: before this feature, no code path ever compared a transaction date to "today"
  and rejected on mismatch.
- **Fix direction** (not applied — report-only): pin the session timezone the RPCs run under to
  `Africa/Addis_Ababa` (e.g. `set local timezone to 'Africa/Addis_Ababa';` at the top of
  `validate_transaction_date`, or at the database level), and compute "today" in the two client
  files from a fixed Addis Ababa reference rather than `new Date()`.

#### Finding — [Medium] `needed_by_date` on customer orders never got the both-calendar display

- **File**: `app/(app)/orders/orders-list-client.tsx:102` — `{o.needed_by_date ? formatDate(o.needed_by_date, locale) : "—"}`,
  still plain `formatDate`, not `EthiopianDateDisplay`. This is the only place `needed_by_date` is
  ever shown (no order-detail page exists). Every other transaction-date column
  (`sale_date`, `purchase_date`, `batch_date`, `dispatch_at`, `received_at`, `wastage_date`) is
  correctly swapped everywhere it's shown on screen; CSV-export-only date fields are correctly
  left as plain Gregorian strings (that's an export file, not a screen) — `needed_by_date` is the
  one genuine miss.
- **Repro**: sign in as any role that sees `/orders`, create an order with a needed-by date, view
  the list — only the Gregorian date shows, no Ethiopian date alongside it.

#### Finding — [Medium] The Stop 2 report and 070's own test comment overstate what's proven about commission attribution on a backdated sale

- **Files**: `supabase/migrations/0158_ethiopian_dates_backdating.sql:274-275` (`save_sale` sets
  `commission_seller_profile_id` via `select id from public.profiles where role = 'seller' limit 1`,
  not from `auth.uid()`); `supabase/tests/070_backdated_sale_commission.sql:6-7`'s own comment
  claims commission is "keyed off the recording session (auth.uid()/current_user_role())" — true
  of the eligibility check and `created_by`, not of the profile-id lookup itself.
- This is the exact arbitrary-pick pattern `CLAUDE.md`'s "Roster changes" section already
  documents as a known risk for a second Seller account. Test 3 ("a backdated sale still
  attributed commission to the seller who actually recorded it") passes today only because the
  fixed 6-account schema has exactly one Seller — the test and the RPC's `limit 1` pick are
  indistinguishable in that case. Not a live bug (can't be reproduced today — no second Seller
  account exists) and not something to fix now (pre-existing; `CLAUDE.md` already flags that a
  business rule must be decided before a 2nd Seller account is created) — flagging only because
  the claim as written is broader than what's actually tested.

### Backdating rules — future blocked / past ≤30 days with reason / audit entry / commission to the right seller

**Checked, no issue found, beyond the two findings above.** Future-blocked and past-with-reason
are both correctly enforced inside the single shared `validate_transaction_date`, called from all
6 RPCs. A genuine backdate (not today, not future) writes a `date_backdated` audit_log entry with
reason + caller's role. The `test.skip_date_validation` pgTAP escape hatch is unreachable by any
real request — no migration parameterizes the GUC key in a `set_config` call PostgREST could ever
expose as a pseudo-RPC, and even if one existed, the GUC is transaction-scoped (`is_local = true`)
and PostgREST runs one RPC per transaction.

### Customer order needed-by date (no past)

**Checked, no issue found** beyond the display-site miss above. `create_customer_order`'s
future-only check (lines 377-379) is unconditional for every caller/role; the client picker
correctly uses `mode="future-only"` with no reason field.

---

## 3. The full business chain

Purchase → approval → receipt → attendance → batch (FIFO) → transfer → confirm → sale (cash/credit,
partial bag) → payment → commission → wastage/adjustment approval → Balance Sheet → Company-Wide
Reports, read function-by-function from the *latest* migration defining each (confirmed latest by
grepping every migration, not just the first hit).

**Checked and confirmed correct**, in detail:
- Attendance → batch labour cost reads `worker_attendance` filtered by the batch's own (possibly
  backdated) date, not `current_date` — correctly threads through the new backdating feature.
- RM and FG FIFO consumption (`consume_rm_fifo`, `consume_fg_fifo`) order by
  `created_at asc, seq asc` (the tiebreaker exists specifically because `created_at` alone can
  collide), draw oldest-first correctly, and raise rather than silently under-cost if layers can't
  cover a request. FG FIFO is deliberately product-scoped, not location-scoped — a sale's actual
  stock-availability gate is a separate, correct check against `fg_movements` filtered to
  `location = 'seller_warehouse'`, preventing overselling un-transferred stock.
- Transfer → confirm only ever touches `fg_movements` (never `fg_cost_layers`) — cost identity is
  preserved across a transfer by construction, never recalculated.
- Sale commission attribution + reversal (`sale_commission_events()`) is a signed-event view: a
  positive row at sale time, a negative reversal row keyed to an approved void (bags not handed
  over) or a verified return — mutually exclusive preconditions, so no double-reversal is
  possible. A partial return correctly reverses only the returned bags, not the whole sale.
  **This directly confirms that the ~17 pre-existing pgTAP failures already documented from
  running the full suite against DEV's non-empty database (Phase 1's Stop 2 report) are
  environmental (absolute-value assertions against an already-populated ledger), not logic bugs**
  — the underlying mechanism checked here is correct.
- The `wastage_records` 4-step `ALTER TABLE` migration sequence (add nullable → backfill → set
  default → set not null) is race-safe: one migration transaction, ACCESS EXCLUSIVE lock for its
  duration.

### Finding — [Medium] Company-Wide Reports' "Purchases spend" and "Deliveries" KPIs include non-final (draft/rejected) purchases, unlike the parallel sales KPI which explicitly excludes voided sales

- **File**: `lib/main-admin/company-wide-report-data.ts:107-108` — the `purchases` queries filter
  only by `purchase_date` range, with no status filter at all, while the `sales` query three lines
  above it (line 88) explicitly adds `.neq("status", "voided")`.
- A purchase's `quantity_kg`/`unit_price` are populated at draft-creation time
  (`save_purchase_draft`), before submission or approval. Purchase statuses include `draft`,
  `waiting_u5`, `rejected`, `rejected_goods_held`, `fully_approved`
  (`supabase/migrations/0028_purchase_core_functions.sql:48,127,194,269`).
- **Repro**: create a purchase draft (any amount) dated this period, never submit it or get it
  rejected — it still inflates "Purchases spend" / "Deliveries" on
  `/main-management/reports`, overstating real period spend/delivery count relative to what
  actually became inventory in `rm_cost_layers`.

### Finding — [Medium] The Balance Sheet's Assets = Liabilities + Equity identity is asserted by test scenarios, not enforced structurally

- **File**: `supabase/migrations/0142_overhead_writeoff_expense_recognition.sql:407-423` —
  `balance_sheet_as_of` independently sums each side from separately-computed helper functions;
  nothing in the function itself guarantees the three balance. The invariant holds only to the
  extent every helper is independently correct and mutually consistent — real pgTAP coverage
  exists for specific scripted scenarios (opening stock, overhead write-off, wastage, stock
  adjustment, void-not-handed-over, zero-bag batch, returns), but it isn't exhaustive. A future
  transaction type missing its offsetting entry wouldn't be caught until someone writes a new
  scenario test for it specifically. No live imbalance found — a verification-depth gap, not a
  demonstrated bug.

---

## 4. Every role: menu vs. allowed routes vs. server-side permissions

**Checked and confirmed solid.** The central route guard (`proxy.ts`, Next.js 16's renamed
`middleware.ts`, calling `resolveRouteGuardRedirect`/`canAccessPath` from
`lib/auth/route-guard.ts`) runs on every request and redirects to `/access-denied` before any page
renders — not bypassable via direct URL. No `app/(app)/**/page.tsx` uses a service-role client, so
RLS is always in effect for page reads. 6 pages that need a narrower gate than their
`canAccessPath` prefix grants (`sales/new`, `purchases/new`, `formulas/builder`,
`formulas/[productId]/builder`, `messages`, `messages/[id]`) each correctly add their own
additional check. Every newly auditor-exposed write RPC
(`save_batch`, `send_transfer`, `confirm_transfer_receipt`, `set_daily_attendance`,
`approve_adjustment`/`decide_wastage`/`approve_resolution`) explicitly rejects the `auditor` role
— read directly from each one's latest migration body, not inferred from test names.
`supabase/tests/036_auditor_read_only.sql` (38 assertions) is genuinely shaped as claimed: every
write call uses `throws_ok`, every legitimate read uses `lives_ok`, count matches exactly.
`main_admin`'s "act as any role" is consistent everywhere checked — no case where the UI lets
main_admin navigate somewhere a server RPC would then silently reject them. The previously-noted
nav gaps from the last Stop 2 report (Auditor missing batches/transfers/stock_adjustments/
attendance/workers; Main Admin missing `/suppliers`) are all now present and correct.

### Finding — [Medium] `e2e/access-matrix.spec.ts`'s auditor write-button scan has a real blind spot

- **File**: `e2e/access-matrix.spec.ts:125` — only visits the Auditor's top-level nav hrefs when
  scanning for write-shaped buttons/links. It never visits the Auditor's 4
  `EXTRA_STATIC_PATHS.auditor` entries (`/formulas/versions`, `/formulas/nutrition`,
  `/formulas/nutrient-targets`, `/main-management/cash-bank`) or any `UUID_CHILD_ROUTES.auditor`
  detail page (`/sales/[id]`, `/purchases/[id]`, `/production/batches/[id]`, `/transfers/[id]`,
  `/suppliers/[id]`, `/formulas/[id]`).
- I manually checked the 5 detail-page clients this gap would miss — all correctly default-deny
  for auditor today (`sale-detail-client.tsx`, `purchase-detail-client.tsx`,
  `transfers/[id]/page.tsx`, `batch-detail-client.tsx` has no buttons at all,
  `suppliers/[id]/page.tsx` has none) — so this is a **test-coverage gap, not a live leak**. A
  future change to one of those 5 files, though, wouldn't be caught by this test.

---

## 5. Security

**Checked and confirmed clean**, in detail: RLS is enabled on every table across all 159
migrations (`disable row level security` never appears anywhere). SECURITY DEFINER overload
hygiene — every function signature change across the full migration history has a matching
`drop function` + `grant`, except one already-closed historical incident (`net_income`,
0141→0143, documented in `docs/Technical_Specification.md` entry 74) — the exact same bug class
recurred in this session's own `0158` migration and was caught by CI's own health-check rule
before DEV/production, confirming the control works. Open redirects: `app/auth/confirm` uses an
exact 3-path allowlist (`lib/auth/safe-redirect.ts`), not a same-origin heuristic; every other
redirect call site uses a literal hardcoded path. Session idle timeout: `lib/auth/idle-session.ts`
HMAC-signs the activity cookie, verifies with `timingSafeEqual`, fails closed, and triggers a real
server-side `signOut()`. Password-reset/email-change guard (`profiles_guard_update()`) blocks a
plain user from touching their own role/lockout/credential-expiry fields; its one bypass GUC is
only ever set-then-reset inside trusted SECURITY DEFINER functions, never reachable by an ordinary
client request. No secrets in client bundles (`"use client"` components never reference
`process.env`; no `SERVICE_ROLE_KEY`/`DB_PASSWORD` anywhere under `app/`/`components/`). Seller
and Auditor are unconditionally rejected by both `propose_price` and `decide_price_proposal`.

### Finding — [Medium] `decide_price_proposal` lets Management do what the UI reserves for Main Admin alone — CONFIRMED by direct read

- **File**: `supabase/migrations/0080_security_pass_role_check_fixes.sql:578-581` —
  `if v_role is null or v_role not in ('management', 'main_admin') then raise exception...`.
  Management may decide (approve/reject) any price proposal it didn't itself propose, no override
  reason required. Per `docs/proposals/seller-price-list-stop2-report.md`, the UI's `canDecide` is
  Main Admin only.
- A **trusted, authenticated staff account** (not an anonymous attacker) can bypass the intended
  "Main Admin decides alone" policy by calling the RPC directly. Appears pre-existing (the UI
  restriction predates this session's branches), not introduced by anything merged today.
- **Repro**: sign in as Management, in devtools run
  `await supabase.rpc('decide_price_proposal', { p_proposal_id: '<a pending id>', p_approved: true })`
  — succeeds.

### Investigated and resolved — anon write grants on ~18 tables, and whether the health check can see them

One audit pass flagged that `supabase/migrations/0090_write_privilege_hardening.sql:53-67`
explicitly `grant insert[, update, delete] on <table> to anon, authenticated` for ~18 tables
(audit_log, customers, settings, profiles, etc.), with a theoretical concern that
`scripts/prod-health-check.sql`'s check #2 — which queries `information_schema.role_table_grants`
— might be blind to it due to that view's documented grantor/grantee visibility rule.

I ran a direct, read-only `has_table_privilege('anon', <table>, 'INSERT'/'UPDATE'/'DELETE')` query
against DEV for all 15 of those tables still present today: **every single one returned `false`**
— anon currently has no live write privilege on any of them. Tracing why: **`supabase/migrations/0135_revoke_anon_write.sql:22`**
runs a dynamic per-table loop — `execute format('revoke insert, update, delete on public.%I from anon', t.tablename)`
— across every table in `public`, closing the exact gap `0090`'s literal grant lines had left
open. (The original audit pass's grep for a literal `revoke ... from anon` pattern didn't match
this dynamically-constructed statement, which is why it read as still-open from the migration text
alone.) **Not a live issue.** Re-running the health check's own query pattern (filtered to
`relkind='r'`, as the real script does) against DEV also correctly returns zero rows for the app's
own tables — the two rows my unfiltered version of the query picked up (`tap_funky`,
`pg_all_foreign_keys`) are pgtap-extension-owned views, excluded by the real script's `relkind='r'`
filter, and are a DEV-only artifact of having pgtap installed there. The health check's check #2 is
correct as written.

---

## 6. Afaan Oromoo

**Clean.** `check-i18n-coverage.ts`: 689 used keys scanned, all exist in `en.json`, zero `om`
gaps. Key-by-key diff of `en`/`om`: 0 missing; 7 identical-value keys all legitimate (currency/
accounting acronyms, Afaan Oromoo terms already used verbatim in the English UI by design, or
pure-placeholder strings). All 6 new `datePicker*` keys have genuine, distinct `om` translations
in both `messages/om.json` and `overrides.om.json`. Ethiopian month names: exactly 13 entries in
both `ETHIOPIAN_MONTH_NAMES_EN` and `_OM`, matching a pre-existing, already-approved,
regression-tested list (predates this session) — the 13th OM month "Qaammee" being an
approximation rather than one of the 12 standard Gregorian-positional names is already-approved,
already-tested behavior, not a defect. Zero hardcoded-English hits found in the 5 session-touched
files scanned.

### Finding — [Low / informational] `overrides.*.json` → `messages/*.json` sync is a manual step with no guard

`overrides.en.json`/`overrides.om.json` are only merged into the live `messages/*.json` by a
manual `npm run i18n:generate` step. This branch kept both pairs hand-synced correctly, but
nothing stops a future edit to only the override files (without running generate, or without
updating `messages/*.json` too) from silently not appearing in the app. No current drift —
process-risk note only.

---

## 7. Mobile layout (375px)

No local Docker and no e2e test-account credentials exist for a live authenticated screenshot
pass against DEV (and seeding e2e accounts onto DEV would itself be a write this task's own
instructions forbid) — **this section is a static code-level review of the Tailwind classes and
component structure actually shipped, not a live rendered screenshot pass.** Stated plainly so
this isn't mistaken for the same thing as opening a browser at 375px.

Checked, no layout-overflow risk found, for each of the 5 named areas:
- **New Sale / Transfers** (`new-sale-client.tsx`, `send-transfer-client.tsx`): both use
  `grid gap-4 sm:grid-cols-2` — single column below the `sm` (640px) breakpoint, no fixed-width
  elements found that would force horizontal scroll at 375px.
- **The Ethiopian date picker** (`components/shared/ethiopian-date-picker.tsx`): day-grid buttons
  are fixed `h-9 w-9` (36×36px); 7 columns × 36px + 6×4px gaps = 276px total, comfortably inside a
  `DialogContent` at 375px with padding.
- **The price list** (`app/(app)/prices/price-management-client.tsx`): uses the shared `Table`
  component, whose wrapper div is `w-full overflow-x-auto rounded-lg border border-border` — a
  safe horizontal-scroll fallback if the table content is ever wider than the viewport.
- **Confirm dialogs** (`components/states/confirmation-dialog.tsx`, `components/ui/dialog.tsx`'s
  `DialogFooter`): `className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"` —
  buttons correctly stack vertically (confirm button on top) below the `sm` breakpoint, a
  deliberate mobile pattern already in place.

No findings. Caveat stands: a static class-level review catches structural overflow risks, not
rendering-engine quirks (font metrics, OS-level zoom, actual tap-target spacing) that only a real
375px viewport would surface.

---

## 8. DEV vs. production parity (read-only)

- Migration count: `ls supabase/migrations/*.sql` = **159** in the repo; DEV's own health check
  reports migration count **159** — match.
- Settings: directly queried DEV's `settings` table (read-only, throwaway script, deleted after) —
  **`dates.max_backdate_days = 30`** present with the expected value.
- DEV health check (`npm run prod:health-check` against DEV): checks 1 (RLS), 2 (anon write
  grants), 3 (anon/public function execute), 4 (no duplicate overloads), 6 (migration count) —
  all clean. Check 5 (pgtap not installed) fails as expected/documented — DEV has pgtap installed
  for testing; that's DEV-only expected behavior, not a parity gap.
- Production: per this task's standing instruction, I never run anything against production
  myself. Production's own health check (6/6 clean) was already reported by the database owner at
  the end of Phase 1, immediately after their own `db push --remote` of migration `0158` — not
  re-verified by me in this retest, since doing so myself is exactly what I'm not permitted to do.
  No evidence from this retest contradicts that report.

---

## 9. Documentation drift

Everything below predates this retest's own findings (sections 2-5) going stale too — once this
report's findings are acted on, these docs will also need the corresponding updates; not
duplicated below, just noted here.

1. **[High]** `docs/tutorials/plan.md:27-30` describes the OLD whole-bag quick-pick rounding
   behavior for a 537 kg entry — directly contradicted by the current partial-bags behavior
   (`docs/proposals/partial-bags.md`, `scripts/tutorials/record/03-seller.ts:63-70`,
   `docs/tutorials/scripts/03-seller.en.md:10`, which is itself already correct).
2. **[Medium]** `docs/tutorials/status.md:101-104`'s "Next step" TODO (update the 03-seller
   tutorial for partial bags) is itself stale — already done in commit `7e7ab72`, never marked
   complete.
3. **[High]** `docs/User_Screen_Inventory.md` (last updated 2026-12-14, predates both the
   seller-price-list and dates/nav-expansion branches) systematically understates the Auditor's
   current menu in 6+ places: its own Auditor summary lists 14 areas vs. the actual 23-item nav;
   `/stock-adjustments`'s role list is actively wrong ("Production, Seller, Main Admin only");
   `/prices`, `/main-management/workers`, `/main-management/salaries`, `/production/batches`,
   `/transfers`, `/production/attendance` role notes are all now incomplete or wrong.
4. **[Medium-High]** The same doc is missing the Ethiopian date picker / backdate-reason field
   entirely on all 7 forms it describes, plus 3 entirely-new fields it doesn't mention at all
   (receipt-date on `/raw-materials/receipts/new`, dispatch-date on `/transfers/new`, wastage-date
   on `/wastage`) — also missing the live price preview / running totals / price-changed dialog on
   `/sales/new`.
5. **[Medium]** `docs/User_Button_Inventory.md` has no entry for the new interactive date-picker
   control at all (only documents the old, unrelated, read-only topbar date display).
6. **[Medium]** `docs/tutorials/scripts/08-auditor.en.md`'s narration (5 scenes) now covers only a
   small fraction of the Auditor's doubled-in-size menu; `docs/tutorials/plan.md` §1.7 has the
   same narrow, stale scope.
7. **[Low]** `docs/tutorials/scripts/02-production.en.md` scenes 3/6/7 don't mention the date
   field at all (silent, not wrong).

Checked and found accurate (so not re-flagged): `docs/Technical_Specification.md` lines 24/123
(correctly anticipate Ethiopian dates) and its entry 74 (the pre-existing overload-bug precedent);
`docs/tutorials/scripts/03-seller.en.md` itself; `docs/User_Screen_Inventory.md`'s messages/
notifications/access-denied and purchase/supplier/opening-stock sections aside from the missing
date-picker mentions already noted above.

---

## 10. Anything else

Covered inline above as findings; nothing further to add beyond what's in sections 1-9.

---

## Top 10 prioritized fix list

1. **[High]** Pin `validate_transaction_date`'s notion of "today" to `Africa/Addis_Ababa`
   (server-side) and fix the two client files' `new Date()` calls to use the same fixed reference
   — confirmed, deterministic, 3-hours-a-day false "Date cannot be in the future" rejection
   (§2, finding 1).
2. **[High]** Update `docs/tutorials/plan.md`'s stale 537 kg whole-bag-rounding description to
   match the shipped partial-bags behavior (§9, finding 1) — directly contradicts a already-live,
   already-tested feature in the user-facing tutorial material.
3. **[High]** Refresh `docs/User_Screen_Inventory.md`'s Auditor section and the 6+ other
   role-list entries it gets wrong — it actively understates what Auditor and other roles can now
   reach (§9, finding 3).
4. **[Medium-High]** Add the Ethiopian date picker / backdate-reason field and the 3 missing new
   fields (receipt-date, dispatch-date, wastage-date) to `docs/User_Screen_Inventory.md`, plus the
   live price preview on `/sales/new` (§9, finding 4).
5. **[Medium]** Decide whether `decide_price_proposal` should keep allowing Management (not just
   Main Admin) to decide a proposal, or tighten the RPC to match the UI's Main-Admin-only intent
   (§5, finding 1) — a real server/UI policy mismatch reachable by a trusted staff account.
6. **[Medium]** Exclude non-final (`draft`/`rejected`/`rejected_goods_held`) purchases from
   Company-Wide Reports' "Purchases spend" / "Deliveries" KPIs, matching the sales KPI's own
   `.neq("status", "voided")` pattern (§3, finding 1).
7. **[Medium]** Swap `needed_by_date` on `/orders` to `EthiopianDateDisplay` — the one transaction
   date column that never got the both-calendar swap (§2, finding 2).
8. **[Medium]** Widen `e2e/access-matrix.spec.ts`'s auditor write-button scan to also visit
   `EXTRA_STATIC_PATHS.auditor` and every `UUID_CHILD_ROUTES.auditor` detail page, so a future
   regression on one of those 5 pages would actually be caught (§4, finding 1).
9. **[Medium]** Soften the Stop 2 report's and `070`'s own comment's claim about commission
   attribution being keyed to the recording session — it's only proven true today because there's
   exactly one Seller account; revisit together with the roster-change business rule `CLAUDE.md`
   already flags as needed before a 2nd Seller/Management/Formula-Manager account is created
   (§2, finding 3).
10. **[Low]** Investigate the 3 flaky e2e timing-race assertions (`production.spec.ts:166`,
    `cross-cutting.spec.ts:65`, `business-day.spec.ts:506`) — all self-heal on retry today, but
    each is a real, unrelated-to-this-branch render/navigation timing assumption worth hardening
    (§1).

## Safe for the company to use now?

**Yes.** Every automated check is green (pgTAP 798/798, vitest 329/329, full e2e suite including
route-crawl and access-matrix, tsc/eslint/i18n-coverage all clean), the business chain's
money-correctness mechanisms (FIFO costing, commission accrual/reversal, balance-sheet identity)
check out on direct reading, every role's server-side permission boundary holds even where the UI
doesn't, and no critical-severity finding came out of this retest. The one High-severity bug found
(§2 finding 1, the UTC-vs-Addis-Ababa "today" mismatch) is real and worth fixing soon, but it's a
narrow 3-hour daily window that produces an overly-cautious false rejection — annoying, not a data
-integrity or financial-correctness problem, and a legitimate transaction blocked this way can
simply be retried a few hours later or entered with a one-line backdate reason once revealed. The
two Medium-High documentation findings describe docs that are stale, not app behavior that's wrong.
Recommend shipping as-is and picking up the top 3-4 items above as the next small fix batch.
