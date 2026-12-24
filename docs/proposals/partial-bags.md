# Allow partial bags in Sales, Customer Orders, Transfers — plan for approval

Status: **Draft — Stop 1, awaiting your approval.**

## 0. The decision being reversed

`docs/proposals/stages-and-kg.md` (merged to `main`, deployed) deliberately chose
**option B** for Sales / Customer Orders / Transfers (send): a kg entry that doesn't
resolve to a whole number of bags **blocks Submit** and offers two whole-bag
quick-pick buttons either side, because "a sealed bag can't be split." You've now
told me that's factually wrong for this business — bags are opened and sold/
transferred partially (e.g. 40 kg out of a 50 kg bag) — so that rule is being
replaced: any kg amount or decimal bag count is allowed, with a confirmation step
(never a silent round, never a block) when it's not a whole bag.

## 1. Investigation findings — this is almost entirely a UI change

I read every RPC and column this touches before planning anything, specifically
looking for a hidden whole-bag assumption. Found none:

- **Every bags-denominated column is already `numeric(_,3)`**, fractional-safe:
  `sale_lines.bags`, `customer_orders.bags`, `transfer_lines.bags_sent`,
  `fg_movements.quantity_bags`, `fg_cost_layers.{original,remaining}_qty_bags`,
  `fg_layer_consumptions.quantity_bags`.
- **`save_sale`** (`0136_sales_commission.sql`, current definition): only guard is
  `v_bags <= 0` → reject. Price (`round(bags * price_per_bag, 2)`), commission
  (`sale_commission_events()`: `sum(bags) * rate`), and stock-sufficiency checks are
  all plain numeric arithmetic — a 0.8-bag line prices and accrues commission
  correctly today, with zero code change.
- **`create_customer_order`**, **`send_transfer`**: same shape, only guard is
  `> 0`. No integer cast anywhere.
- **`confirm_transfer_receipt`**: has no quantity re-entry at all — it just re-posts
  whatever `bags_sent` `send_transfer` recorded. A fractional `bags_sent` flows
  through with no change needed.
- **`consume_fg_fifo`** (`0117_fifo_ordering_tiebreaker.sql`): `least(layer.remaining,
  remaining_to_consume)` — plain numeric, no rounding, no int cast. Already consumes
  fractional bags correctly (this is exactly how Production batch output and Opening
  Stock already work today, since those two screens were given the fractional-allowed
  path in the kg-display work).
- **`income_statement`** (`0136`) and the Balance Sheet chain (`0121`→`0141`→`0142`,
  read in full for this plan): no `::int`, `floor`, or `round(x, 0)` anywhere in the
  bags-valuation path. COGS, stock valuation and commission all read `fg_cost_layers`/
  `sale_lines`/`sale_commission_events()` as plain numerics.
- **Display**: `FgQuantityDisplay`/`FgQuantityDisplayClient` (built in the kg-display
  work) already render `"{kg} kg (= {bags} bags)"` everywhere, including
  `sale-detail-client.tsx` — the closest thing this app has to a printed receipt (no
  separate receipt/PDF template exists; confirmed by searching for a print-specific
  component). **This already satisfies "show both units, including the receipt/sale
  detail" — no change needed there.**

**Conclusion: no migration, no RPC signature change, no schema change.** The whole-
bag rule lives in exactly one place — the client-side `FgQuantityBagsInput` component
and its `allowFractionalBags` flag — because that's the only place it was ever
enforced. This also means **no DB push is needed for this change at all**: it ships
as an app-code-only deploy (Render), which is lower-risk than every other recent
change in this repo.

## 2. What changes

### 2.1 `components/shared/fg-quantity-bags-input.tsx`
Collapse to one behavior for every caller: resolve the typed value immediately
(fractional allowed), same as Production batch output / Opening Stock already do.
Remove the `blocked` state and the whole-bag quick-pick buttons entirely — they
become dead code once nothing sets `allowFractionalBags={false}`. Proposal: **delete
the `allowFractionalBags` prop** from the component and its 5 call sites
(`new-sale-client.tsx`, `new-order-client.tsx`, `send-transfer-client.tsx`,
`new-batch-client.tsx`, `opening-stock-client.tsx`) rather than leaving an always-true
flag around — it no longer distinguishes anything.

### 2.2 `lib/units/quantity.ts`
- Keep `isWholeBags` — now used to decide whether to show the confirmation step
  (never to block).
- Delete `wholeBagQuickPicks` — its only caller goes away with 2.1.

### 2.3 New confirm-before-submit step (Sales, Customer Orders, Transfers-send)
All three forms (`new-sale-client.tsx`, `new-order-client.tsx`,
`send-transfer-client.tsx`) already share one shape: an array of lines, a
`canSubmit` gate, a flat `handleSubmit`. `new-sale-client.tsx` already has a
`Dialog`-based confirm step for a different case (matching an open customer
order) — same pattern, reused:

- Submit always resolves and enables as soon as every line has `bags > 0` (fractional
  included) — never blocked.
- If any line's `bags` is not whole (`!isWholeBags(bags)`), clicking Submit opens a
  confirmation dialog instead of submitting immediately: **"Partial bag: {kg} kg
  ({bags} bags). Continue?"** per affected line (reusing the existing
  `quantityEqualsLabel`-style kg/bags formatting). Cancel closes the dialog, nothing
  is saved. Continue runs the existing submit logic unchanged.
- A whole-bag amount submits with no dialog at all, exactly like today.

### 2.4 i18n
- Retire `app.notWholeNumberOfBagsLabel` / `app.wholeBagsOptionLabel` (unreachable
  once 2.1 ships).
- Add `app.partialBagConfirmLabel` ("Partial bag: {kg} kg ({bags} bags). Continue?")
  — en + om, reusing existing `buttonsAndActions.yes`/`no` (or a dedicated
  Continue/Cancel pair if you'd rather) for the dialog's buttons.
- `npm run i18n:translation-doc` must report 0 pending before merge, same as every
  prior branch.

### 2.5 Commission — flagging for your explicit sign-off, not a code change
`sale_commission_events()` already prorates correctly: a flat per-bag rate ×
possibly-fractional bags (e.g. `25 ETB/bag × 0.80 = 20.00`). The arithmetic is
already right **if** that's the policy you want. This is exactly the business-rule
confirmation you asked me to flag: **do you want the Seller/Management commission to
scale down proportionally on a partial-bag sale, with no floor?** If not (e.g. "no
commission below a full bag," or "round down to the nearest whole bag for commission
only, even though the sale itself is priced on the exact fraction"), that's a small,
separate change to `sale_commission_events()` — tell me which and I'll scope it.
Defaulting to **proportional, no floor** (the already-correct arithmetic) unless you
say otherwise.

## 3. Tests

- **vitest** (`lib/units/quantity.test.ts`): delete the `wholeBagQuickPicks` describe
  block; `isWholeBags` coverage stays as-is (still used).
- **e2e** (`e2e/fg-kg-display.spec.ts`): rewrite the two Sales tests —
  - "a non-whole-bag kg entry blocks submit..." → becomes "...resolves immediately
    and shows a confirm dialog before submit, not a block."
  - "a whole-bag-equivalent kg entry passes straight through" → stays, plus asserts
    no confirm dialog appears.
  - New coverage: Cancel on the confirm dialog leaves the form open, nothing saved;
    Continue submits and the resulting sale/order/transfer carries the exact
    fractional bags value; a partial-bag sale's `line_total` = `price_per_bag ×
    bags` exactly (e.g. 0.80 × 3,750 = 3,000.00, per your own example).
  - Same coverage shape for Customer Orders and Transfers-send (currently untested
    for the blocking behavior at all — new tests, not rewrites).
- **pgTAP**: none expected (no schema/function change) — confirmed by 1, re-confirmed
  once the branch exists by actually running the suite before Stop 2.

## 4. Tutorial scripts affected

`scripts/tutorials/record/03-seller.ts` scenes 6–7 **specifically demonstrate the
rule being removed**: scene 6 types "537" kg and waits for "not a whole number of
bags"; scene 7 clicks the whole-bag quick-pick button. Both go away. Needs:
- Rewritten scenes: type a partial-bag kg amount, show the new confirm dialog, click
  Continue (or whatever the final dialog copy/role turns out to be).
- Matching updates to the narration script (`scripts/tutorials/narration/
  03-seller.en.json`) and `docs/tutorials/scripts/03-seller.en.md`, which both
  currently narrate "not a whole number of bags, pick a whole-bag option" to the
  viewer — needs to narrate the new confirm-and-continue flow instead.
- This only matters once `feat/tutorial-videos` is merged (it isn't yet) — if that
  merges first, this branch rebases past it; if this merges first, that branch picks
  up the new UI and needs the same script fix. Either order works; flagging so the
  dependency isn't missed.

## 5. Open questions / explicit confirmations needed

1. **Commission proration** (2.5 above) — proportional with no floor, or something
   else?
2. **Confirm-dialog wording/shape** — one dialog listing every partial-bag line in a
   multi-line sale, or one dialog per line? Plan assumes one dialog, all affected
   lines listed.
3. **Minimum sellable amount** — no floor is proposed (matches the input's existing
   `min="0"`), so e.g. "0.01 bags" would be allowed through with a confirm. Say so if
   you want a floor (e.g. "no sale under 1 kg").

## 6. Process

DEV only. New branch off `main` (`feat/partial-bags` or similar). Full local checks
(`tsc`, `lint`, `i18n:check`, `vitest`) before pushing; CI (pgTAP + e2e) after.
**No Supabase migration, so no `db push` step for this change at all** — production
gets it only via the normal `main` → Render deploy, after merge. **Stop 1 = this
document** (awaiting your approval, plus answers to section 5). **Stop 2 = before
merge**, CI green, with a summary same as every prior branch.
