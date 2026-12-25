# Plan — `fix/business-questions-findings`

STOP 1: approval requested before any code is written. Fixes 5 findings from
`docs/audits/business-questions.md` (merged, PR #13), one branch, migration rules as usual (DEV push +
verify, then exact production commands for you to run, both *before* merge).

## One open interpretation to confirm before I start

Item 1 names "purchases-of-finished-goods forms" — this system has no such concept (purchases are always
raw materials from suppliers; products are finished goods, never purchased). I'm reading this as
`/main-management/opening-stock` (`app/(app)/main-management/opening-stock/page.tsx`) — Main Admin
assigning an initial stock quantity to a product, the closest thing to "acquiring" finished-goods stock
outside of a batch. Flagging this now so you can correct it if you meant something else — I'll proceed on
this reading unless you say otherwise.

## 1. Deactivated product: block new, allow existing

**Block (hide from the picker + reject server-side if submitted anyway):**
- `production/batches/new` → `save_batch` (latest: `supabase/migrations/0158_ethiopian_dates_backdating.sql:492`)
- `orders/new` → `create_customer_order` (latest: `0158_ethiopian_dates_backdating.sql:353`)
- `main-management/prices` → `propose_price` (`supabase/migrations/0057_price_functions.sql:7`)
- `main-management/opening-stock` → `record_opening_stock` (`supabase/migrations/0106_record_opening_stock_fg_unit_cost.sql:14`) — see interpretation note above

Each gets: (a) the page's own `supabase.from("products")` query adds `.eq("active", true)` — unless editing
something that already references an inactive product (e.g. `update_product`'s own page), which stays
unfiltered so existing data is still viewable; (b) the RPC itself adds `if not (select active from
products where id = p_product_id) then raise exception ...` — so a direct RPC call (not just the UI) is
blocked too, consistent with every other check in this codebase being server-enforced, not just UI-hidden.

**Keep working exactly as today (no filter, no RPC check):**
- `sales/new` → `save_sale` — selling remaining stock
- `transfers/new` → `send_transfer` — moving remaining stock
- Wastage and stock-adjustment requests against an inactive product (so remaining stock can still be
  written off or corrected)

**Unaffected either way:** every report/history page (sales history, batch history, price history,
transfers, stock pages) — none of them filter by `active` today and none should start.

**Reactivating** just flips `active` back to `true` (`set_product_active`, already exists) — since nothing
else was touched while inactive, this alone restores every blocked action with no extra code.

Migration needed: yes, for the 4 RPC-level checks above.

## 2. Expenses: commission/salary guard + reconciliation flag

**Client-side warn + confirm** (`app/(app)/main-management/expenses/expenses-client.tsx`, around its
submit handler): before calling `recordExpense`, check `category` and the free-text `description` against
a small keyword list in both languages (English: "commission", "salary", "bonus"; Afaan Oromo: "komishinii"
— the term already used throughout `messages/om.json` for commission — plus any salary-equivalent term we
settle on). A match shows a confirm dialog: "This looks like it might be a commission or salary payment —
those belong in Salaries → Record Commission Payment, not Expenses. Continue anyway?" — a soft block
(confirm, not a hard server rejection), since this is a judgment call the keyword list can't make with
certainty, and because the task says "warn ... and require a confirm," not "reject."

**Reconciliation check**, added to `app/(app)/main-management/financial-reports/page.tsx` (which already
renders `income_statement`'s `sales_commission` and the Balance Sheet's `commission_payable`, around lines
146-254): a small flagged-rows panel comparing `expenses` entries (by the same keyword match as above,
run server-side this time) against `commission_payments`/`commission_accrual` for the same period, listing
anything that looks like a duplicate for Main Admin to review. Read-only, informational — doesn't block or
auto-correct anything.

Migration needed: likely no schema change, just a new read-only query/view for the reconciliation panel —
confirming once I'm implementing.

## 3. Surface an existing "Propose close" on the close screen

No new approval mechanic — Main Admin stays able to close a delivery unilaterally, as decided. Purely a
display addition: `purchases.delivery_close_proposed_at/by/reason` already exist
(`supabase/migrations/0021_purchases.sql:27-29`) and are already written by
`propose_close_purchase_delivery`, but `purchase-detail-client.tsx` never renders them. Add a small note
next to the Close Delivery button, shown whenever `delivery_close_proposed_at is not null` and the
delivery isn't closed yet: who proposed it, when, and their reason — so Main Admin sees it before deciding,
without being forced through it.

Migration needed: no — the columns and the data already exist; this is a read-only UI addition.

## 4. Block receipts after delivery is closed

`record_rm_receipt` (`supabase/migrations/0158_ethiopian_dates_backdating.sql:860`) gets one new check,
right next to its existing purchase-status check: if `purchases.delivery_closed_at is not null`, raise
`'This purchase's delivery is already closed; no further receipts can be recorded against it'`. Small,
backward-compatible (no signature change) migration.

## 5. Notify the requester when their request is decided

New notification category, following the exact pattern already in
`supabase/migrations/0084_notification_triggers.sql`/`0091_variance_warning_only.sql` (widen
`notifications_type_check`, add a trigger per table, each inserting one row for the *requester* instead of
for Main Admin):

- `wastage_records` (`requested_by`) — on `decide_wastage` approve/reject
- `stock_adjustments` (`requested_by`) — on `approve_adjustment` approve/reject
- `void_requests` (`requested_by`) — on `decide_void` approve/reject
- `price_proposals` (`proposed_by`) — on `decide_price_proposal` approve/reject
- `purchases` (`created_by`) — on `approve_purchase`/`reject_purchase` (status → `fully_approved`,
  `rejected`, or `rejected_goods_held`)

Each fires as an `AFTER UPDATE` trigger on the status transition into a decided state (not a new call
inside the decide/approve functions themselves — same separation-of-concerns as the existing 3 trigger
categories, which are all plain table triggers, never invoked directly). A new notification type (e.g.
`request_decided`) plus `reference_type`/`reference_id` is enough to identify what was decided and link to
it; the actual bell text ("Your wastage request was approved/rejected") is composed client-side the same
way the other 4 types already are
(`app/(app)/notifications/notifications-client.tsx`'s `BODY_KEY_BY_TYPE` map + `t()`), so en/om comes for
free from `messages/en.json`/`messages/om.json` — no new localization mechanism needed, just new keys
(and probably an approved/rejected variant, or a shared body that doesn't name the outcome and relies on
the linked page to show it — to be decided during implementation, not this plan).

Migration needed: yes — widened CHECK constraint + 5 small trigger functions, same shape as 0091's
`notify_batch_over_limit`.

## Sequencing

One branch, `fix/business-questions-findings`, items 1/4/5 need a migration (likely combined into one,
since none are large); items 2/3 are app-code/UI only. Same standing sequence: push the migration to DEV,
verify (pgTAP + health check), give you the exact production commands, wait for your confirmation the
production push succeeded, only merge after that — never before.
