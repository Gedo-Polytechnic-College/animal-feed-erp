# Business-questions investigation — 2026-12-25

Read-only investigation. No code changes. Every answer is backed by the RPC/table/file it's drawn
from, including exact file paths and line references where useful, so each claim can be re-checked
against the current code directly.

---

## 1. Production "Record return" (raw material back to supplier)

The button is `/raw-materials/receipts/new`'s "Return to supplier" tab
(`app/(app)/raw-materials/receipts/new/record-receipt-client.tsx:96-109`), which calls
`recordSupplierReturn` → the RPC `record_supplier_return` (latest definition:
`supabase/migrations/0080_security_pass_role_check_fixes.sql:1564`).

- **Does it reduce raw-material stock?** Yes. It inserts a negative `rm_movements` row
  (`bucket = 'restricted'`, `movement_type = 'return_to_supplier'`, `quantity_kg = -p_returned_qty_kg`),
  directly reducing the Restricted bucket (line 1610-1620).
- **Does it need Main Admin approval?** Indirectly, yes — but the approval gate sits one step earlier,
  on the *resolution*, not on the return itself. `record_supplier_return` can only run against a
  `purchase_resolutions` row whose `status = 'approved'` and whose `resolution_type` is
  `return_to_supplier` or `partial_return_partial_accept` (lines 1591-1596), and the returned quantity is
  capped at `proposed_quantity_kg - accepted_quantity_kg` for that resolution (lines 1598-1603). That
  resolution can only reach `approved` via `approve_resolution`
  (`supabase/migrations/0148_self_approval_guard_adjustments_wastage_resolutions.sql:271`), which is
  **Main Admin only** (line 293). So: Main Admin must approve the resolution first; after that, Production
  *or* Main Admin may record the physical return itself, bounded by what was approved.
- **Does it reduce supplier payable / purchase totals?** `purchases.quantity_kg` and `unit_price` are
  never touched by any of this — the original order record is left exactly as placed. But the actual
  payable (`purchase_payables` view, latest: `supabase/migrations/0076_auditor_owner_privilege_views.sql:10`)
  is computed as `accepted_qty_kg * unit_price`, where `accepted_qty_kg` sums only `rm_movements` rows in
  the **Available** bucket (`movement_type in ('receipt_available', 'release')`, lines 50-55). A returned
  (or written-off) quantity never reaches Available, so it's excluded from the payable by construction —
  the return doesn't need to "subtract" anything because it was never counted as owed in the first place.

## 2. Stock checks on send/sell/waste exceeding what's on hand

All three are checked and rejected server-side, at request time, in every RPC I checked:

- `send_transfer` (`supabase/migrations/0158_ethiopian_dates_backdating.sql:457-462`): sums
  `fg_movements` for `production_area`, raises `'Bags sent (%) exceeds production-area stock (%) for
  product %'` if the line exceeds it.
- `save_sale` (`0158:230-235`): sums `fg_movements` for `seller_warehouse`, raises `'Bags (%) exceeds
  seller-warehouse stock (%) for product %'` if exceeded — this is the exact check that caused the
  `business-day.spec.ts:507` investigation (see `docs/audits/2026-12-25-business-day-tz-investigation.md`).
- `request_wastage` (`0158:1025-1031` for raw material, `1053-1058` for finished goods): sums `available`
  (raw material) or the given `location` (finished goods) and rejects if the requested quantity exceeds it.

`request_stock_adjustment` (`supabase/migrations/0061_adjustment_functions.sql:9`) has **no such check**,
but that's correct, not a gap: `p_counted_quantity` is a physical recount, not a withdrawal — it can
legitimately be *higher* than the system quantity (the system undercounted) just as easily as lower. There
is nothing to bound it against.

## 3. Wastage / stock-adjustment: stock changes only on approve

Confirmed for both, and uniform across Seller- and Production-originated requests (the decide/approve
functions don't distinguish by who originally requested):

- **Wastage**: `request_wastage` only inserts into `wastage_records` — no `rm_movements`/`fg_movements`
  row. `decide_wastage`'s reject branch
  (`supabase/migrations/0148_self_approval_guard_adjustments_wastage_resolutions.sql:228-236`) only
  updates `wastage_records.status`; its approve branch (`238-254`) is the *only* place that inserts the
  movement row, for either a raw material or a finished good, at either location.
- **Stock adjustments**: `request_stock_adjustment` only inserts into `stock_adjustments`. `approve_adjustment`'s
  reject branch (same file, `86-94`) only updates status; its approve branch (`96-164`) computes
  `v_delta` *fresh, at decision time* (current live quantity vs. the counted quantity) and is the only
  place a movement row is created — note this recomputes the delta against the live balance, not the
  stale `system_quantity_at_request` captured when the request was filed, so a movement that happened
  between request and decision is never silently overwritten.

## 4. Purchases: approval vs. receipt

- **At receipt** (`record_rm_receipt`, `0158:860-953`): if the purchase is already `fully_approved`, the
  receipt lands straight in the **Available** bucket and gets a cost layer immediately (`v_bucket :=
  'available'`, cost layer created at lines 940-943). If the purchase is still `waiting_u4`/`waiting_u5`,
  the receipt lands in **Restricted** instead, with no cost layer yet.
- **At approval** (`approve_purchase`, `supabase/migrations/0095_fifo_layers_on_release.sql:98`): releases
  whatever is sitting in Restricted for that purchase into Available, and — per the function's own comment
  at lines 163-165 — **this is the only point a cost layer is created for goods that arrived before
  approval**: "this restricted stock reaches available (and therefore gets a cost layer) only now, at
  release — never at the original receipt."
- **Supplier payable**: not a separate "created" event — it's the live `purchase_payables` view's
  `amount_owed` (`accepted_qty_kg * unit_price`), which becomes nonzero the moment *any* quantity reaches
  Available, whichever happens first (receipt-while-already-approved, or approval releasing a prior
  Restricted receipt).
- **Cash**: untouched by either function. Cash only moves via a separate, manual
  `record_supplier_payment` action — approval and receipt are purely stock/cost-layer events.

## 5. "Propose resolution" and "Propose close delivery"

**Propose resolution** (`propose_resolution`, `supabase/migrations/0030_purchase_resolution_functions.sql:10`):
appears only when `purchase.status = 'rejected_goods_held'` — enforced both by the RPC itself (line 53-55)
and by the UI (`app/(app)/purchases/[id]/purchase-detail-client.tsx:298`). Management or Main Admin only,
one of 4 types (`return_to_supplier`, `accept_under_corrected_purchase`, `write_off_loss`,
`partial_return_partial_accept`), capped at the Restricted quantity still held. On **approve**
(`approve_resolution`, Main Admin only):
- `return_to_supplier`: nothing happens yet — goods stay in Restricted until a later, separate
  `record_supplier_return` call (see Q1).
- `accept_under_corrected_purchase` / the accepted portion of `partial_return_partial_accept`: moves the
  accepted quantity from the *original* purchase's Restricted bucket into the *corrected* purchase's
  Available bucket, and creates a cost layer valued at the **corrected** purchase's own price, not the
  original rejected purchase's price.
- `write_off_loss`: the unaccepted portion is removed from Restricted permanently (a negative `adjustment`
  movement) — a pure loss, no cost layer, nothing reaches Available.

**Propose close delivery** (`propose_close_purchase_delivery`, Management/Main Admin,
`supabase/migrations/0029_purchase_delivery_functions.sql:84`) and **Close delivery**
(`close_purchase_delivery`, Main Admin only, same file, line 134): both appear only when the purchase is
`fully_approved`, has received less than the full ordered quantity, and isn't already closed
(`purchase-detail-client.tsx:198,458-473`). Closing just records `delivery_closed_at/by/reason` on the
purchase — it doesn't touch stock or payable (the payable is already correctly based on accepted quantity,
not ordered quantity, so there's nothing to "true up").

**Finding, not asked for but found while checking this**: `close_purchase_delivery` never checks for a
prior `propose_close_purchase_delivery` call — it has its own independent precondition checks and Main
Admin can call it directly at any time. "Propose" is advisory only; it has no enforcement effect on
"Close." See the bug list below.

## 6. Void approve/reject: seller notification

**No automatic notification is sent.** `supabase/migrations/0084_notification_triggers.sql`'s own header
comment (lines 1-26) is explicit that there are exactly 3 categories of automatic notification in the
whole system: a new message to its recipient, something newly entering a Main Admin's "waiting for me"
list, and raw-material stock crossing below its minimum. There is no fourth category for "a decision was
made on your request." I grepped both `decide_void` (`0060_void_functions.sql:52`, latest:
`0108_void_return_fg_fifo.sql:32`) and the rest of that file for any notification/message call — there is
none. The Seller (or whoever filed the original request) only learns the outcome by reloading a screen
that re-reads the status; this is true for void requests and, by the same absence of any 4th trigger
category, for wastage/adjustment/resolution decisions too.

## 7. Customer return + refund after an approved void

- **Stock (FIFO layer)**: automatically reversed, but the timing depends on whether the bags were ever
  physically handed over. If `bags_handed_over = false`, `decide_void`'s approve branch
  (`0108_void_return_fg_fifo.sql:75-84`) immediately inserts the bags back into `seller_warehouse` and
  creates a fresh "return"-sourced cost layer, valued at that sale's own weighted-average consumption
  cost. If they *were* handed over, nothing happens at void-approval — the bags must be physically
  returned and then a separate `verify_return` call (Main Admin, line 108) records the reversal, landing
  in `seller_warehouse` (fit for resale, with a cost layer) or `held_not_available` (damaged, written off
  as a loss via the new `returns.loss_amount` column, no layer).
- **Cash/bank**: **not automatic.** `record_refund` (`0060_void_functions.sql:237`) is a separate, manual,
  Main-Admin-only action, correctly capped so cumulative refunds can never exceed what was actually
  received for that sale (lines 277-282).
- **Customer debt**: automatically reversed, immediately. `sale_balances`'s own header comment
  (`supabase/migrations/0055_customer_balance_views.sql:4-6`) states the decided rule directly: "A voided
  sale's balance is always 0 (Q12): once a void is approved, nothing is owed on it any more — whatever was
  already paid becomes a separate `refund_due` figure, never customer debt." This is a live view, so it's
  instant, not a step anyone has to run.
- **Commission**: automatically reversed, at the same two trigger points as stock. `sale_commission_events()`
  (`supabase/migrations/0136_sales_commission.sql:285`) generates a negative seller/management commission
  row dated at `vr.decided_at` (void approved + not handed over) or `r.verified_at` (verified return) —
  confirmed exactly matching the view's own comment: "a negative row at the moment a void (bags never
  handed over) or a verified return reverses some or all of it."

## 8. Products: "Add product" and Deactivate/Activate

**"Add product" works today.** The "exactly 7 rows, never written again" lock really did exist
(`0010_products.sql`'s own comment, and a `products_block_write` trigger blocking every write to the
table) — but it was **deliberately replaced** by `supabase/migrations/0133_products_controlled_model.sql`,
which drops that trigger and adds `create_product`/`update_product`/`set_product_active` (Main Admin
only, lines 20-21, 48, 126, 216). `create_product` validates the animal category/breed/stage codes and
assigns the next `display_order`; `update_product` additionally blocks changing `pack_kg` once any batch
exists for that product (lines 163-170), since past batches' computed figures already depend on it. So the
premise in the question ("given the 7-row product lock") is itself now stale — worth flagging since it
may be exactly why this question was asked.

**Deactivate/Activate** (`set_product_active`, line 216) only flips `products.active` and writes an audit
log entry — nothing else. I grepped every migration for any other place `products.active` is read: **zero
hits.** Not `save_sale`, not `save_batch`, not `send_transfer`, not `propose_price`, not
`request_wastage`, not `request_stock_adjustment` — none of them check it. On the UI side, of 28 pages
that query `supabase.from("products")`, exactly **one** (`app/(app)/formulas/nutrient-targets/page.tsx:19`)
filters `.eq("active", true)`; every sale/batch/transfer/price/wastage/adjustment form lists every product
regardless of `active`. **Deactivating a product today has no functional effect anywhere except that one
screen and the main-management products list itself.** History (past sales/batches/prices already
recorded against a product) is untouched either way, which is correct — nothing deletes or hides it.

## 9. Commission: accrual vs. payment, and the Expenses risk

**Accrual vs. payment can't double-count within the commission ledger itself.** `commission_owed`
(`supabase/migrations/0110_commission_ledger.sql:97`) is `sum(commission_accrual) - sum(commission_payments)`
per beneficiary. `record_commission_payment` (line 119) recomputes this same subtraction fresh at call time
and rejects outright if `p_amount > v_owed` (lines 172-184) — so the dedicated payment path cannot overpay
or double-count against its own accrual.

**Can a commission payment be wrongly recorded under Expenses? Yes, functionally possible, though not by
name.** `expenses.category` is a closed 4-value list — `electricity_water`, `rent`,
`machine_maintenance`, `fuel_transport` (`supabase/migrations/0111_expenses.sql:10-12`) — so nobody can
literally select "commission" as a category. But nothing stops Main Admin from recording the same cash
payout to a worker/profile as a (mis-categorized) expense under one of those 4 labels instead of, or in
addition to, `record_commission_payment`. The two ledgers have no link at all: `expenses` has no
beneficiary column, and `record_expense` never reads `commission_accrual` or `commission_payments`. Worse,
that mis-filed amount wouldn't just sit unreconciled — it would actively **inflate the books**: a month's
`expenses` total feeds `fg_overhead_allocation`'s per-bag overhead rate
(`0142_overhead_writeoff_expense_recognition.sql:99-103`), which flows into COGS once those bags are sold.
Meanwhile the real commission accrual is *also* independently, automatically recognized — either folded
into a batch's own `cost_per_bag` as "labour cost" for production/formula commission (confirmed:
`v_labour_cost_total := p_bags_produced * (v_commission_production + v_commission_formula)`,
`0158:701`), or deducted directly in `income_statement` via `sale_commission_events()` for seller/management
commission (`0142:278-280`). A stray expense entry for the same payout would be expensed a second time, on
top of the commission that's already baked in elsewhere.

*(I initially suspected a bigger, structural problem here — that production/formula commission is counted
as a balance-sheet liability via `commission_payable_as_of` but never deducted from net income at all,
which would mean the balance sheet can never balance. That turned out to be wrong: I confirmed
`fg_inventory_rm_labour_value_as_of` values unsold inventory using the same `cost_per_bag` that already
includes the commission "labour" component, so the accrual is correctly carried as inventory value until
sale, then correctly expensed as COGS at sale time — the books do tie out. Noting this here so the
double-check itself is on the record, not just the conclusion.)*

**Proposed guard**: since the category list is closed and already excludes anything commission-shaped by
name, a database CHECK constraint can't catch a disguised entry — the fix has to be a cross-reference, not
a stricter enum. Two options, cheapest first: (a) a short server-side check in `record_expense` that
rejects the call (or requires an explicit override reason, same pattern as self-approval elsewhere in this
codebase) when `p_description` contains a known worker's or profile's full name, pointing the user at
`record_commission_payment` instead; (b) a small reconciliation view/report comparing
`sum(commission_payments.amount)` against flagged-looking `expenses` rows for Main Admin to review
periodically. (a) is cheaper and catches the mistake before it's saved; (b) is a safety net for whatever
(a) can't pattern-match.

## 10. Do Main Admin/Management see Seller sales live?

**Yes, immediately, with no submission step.** `sales.status` defaults straight to `'completed'`
(`supabase/migrations/0051_sales.sql:17-19`) — there is no `draft`/`pending` status for a sale at all,
unlike purchases (`draft → submitted → waiting_u4/waiting_u5 → fully_approved`). `save_sale` is one atomic
RPC call; the moment it commits, the row exists. The `sales_select` RLS policy
(`0051_sales.sql:30-33`) lets any authenticated `seller`, `management`, or `main_admin` read **every** row,
with no `created_by` restriction and no status filter. So Management and Main Admin see a sale the instant
it's saved — there's nothing to "submit."

---

## Bugs found, ranked by severity

1. **[Medium] Deactivating a product has no functional effect.** `products.active` (set via
   `set_product_active`, `0133_products_controlled_model.sql:216`) is checked by zero RPCs
   (`save_sale`, `save_batch`, `send_transfer`, `propose_price`, `request_wastage`,
   `request_stock_adjustment`) and by only 1 of 28 product-listing pages
   (`app/(app)/formulas/nutrient-targets/page.tsx:19`). A "deactivated" product can still be sold,
   batched, transferred, priced, wasted, or adjusted exactly as before. See Q8.

2. **[Medium] No guard against a commission payout being recorded as a generic expense instead.**
   `record_expense` (`0111_expenses.sql:38`) has no awareness of `commission_accrual`/`commission_payments`
   at all, and a stray entry there doesn't just go untracked — it actively double-expenses the same payout
   (once via the mis-filed expense feeding overhead/COGS, once via the commission accrual that happens
   automatically regardless). See Q9 for the proposed guard.

3. **[Low] "Propose close delivery" has no enforcement tie to "Close delivery."**
   `close_purchase_delivery` (`0029_purchase_delivery_functions.sql:134`) never checks for a prior
   `propose_close_purchase_delivery` call; Main Admin can close a short delivery at any time, making the
   "propose" step purely advisory, not a real two-step approval the UI's layout suggests. See Q5.

4. **[Low] Closing a delivery doesn't stop further receipts against it.** `record_rm_receipt` never
   checks `delivery_closed_at` — Production can still record another receipt after a delivery was formally
   closed, as long as the running total stays under the original ordered quantity. See Q4/Q5.

5. **[Low, likely by design — confirm intent] No automatic notification when a request is decided.**
   Confirmed via `0084_notification_triggers.sql`'s own header: exactly 3 notification categories exist,
   none of them "your request was approved/rejected." A requester only finds out by reloading their own
   screen. True for void requests (Q6) and, by the same gap, for wastage/adjustment/resolution decisions
   too.
