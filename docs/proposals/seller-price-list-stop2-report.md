# Seller price list: Stop 2 report (CI green, awaiting merge approval)

Branch: `feat/seller-price-list`. Plan: `docs/proposals/seller-price-list.md`
(approved, including section 2a's server-side confirmation).

## What shipped

- **`/prices` is now role-aware** (`app/(app)/prices/page.tsx`,
  `price-management-client.tsx`): `canPropose` = Management or Main Admin,
  `canDecide` = Main Admin only (unchanged from before — previously
  hardcoded `true`/`isMainAdmin`). For Seller and Auditor (both `false`),
  the "Pending Price Proposals" card is hidden entirely, not just its
  buttons, and the pending-proposals query is skipped server-side for
  them too.
- **A per-kg column** added to the Active Prices table
  (`price_per_bag / products.pack_kg`), visible to every role that reaches
  the page.
- **Nav**: `/prices` added to both Seller's and Auditor's `ROLE_NAV_ITEMS`
  (`components/app-shell/nav-config.ts`) — Auditor's sits next to its
  existing `/prices/history`. RLS already permitted the read for both
  roles (`0050`, `0075`); no migration needed.
- **Server-side confirmation (plan section 2a)**: `propose_price` and
  `decide_price_proposal` (latest definitions in `0080`) already reject
  Seller and Auditor unconditionally, before touching any table — found
  by reading every version of both functions across every migration, not
  assumed. No RPC fix was needed. `supabase/tests/025_prices.sql` had no
  test actually proving this; four `throws_ok` assertions were added
  (Seller/Auditor × propose/decide) — already committed and CI-verified
  in the previous Stop 1 push.
- **Live price + totals on New Sale and New Customer Order**
  (`lib/prices/resolve-price.ts`, shared and unit-tested): both forms now
  thread `active_prices` from their server components and show, per line,
  the resolved price ("Price: X / bag (Y / kg)" or "No price set for this
  product yet") and a running line total, plus a grand total on Sales —
  using the exact same (product, customer) fallback order `save_sale`/
  `create_customer_order` themselves use, so the preview can never
  legitimately disagree with what the server will charge.
- **Price-changed confirmation**: immediately before submit, both forms
  call a new server action (`lib/prices/actions.ts`'s
  `getCurrentActivePrices`) to re-check prices against what was shown
  while typing. Any change, plus any partial-bag line, now surfaces in
  one generalized confirm dialog (`app.confirmBeforeSubmitTitle`,
  "Please confirm") rather than two separate ones — reusing
  `docs/proposals/partial-bags.md`'s own dialog pattern, exactly as the
  plan asked. Transfers' own partial-bag-only dialog is untouched (still
  titled "Partial bag" — it has no price concept).
- **i18n**: `menuSeller.priceList`, `app.pricePerKgLabel`,
  `app.confirmBeforeSubmitTitle`, `app.linePriceLabel`,
  `app.noActivePriceLabel`, `app.lineTotalLabel`, `app.grandTotalLabel`,
  `app.priceChangedLineLabel` — en + om (om drafts, not yet
  native-speaker-reviewed, consistent with every other om string added
  this phase).

| Key | en | om (draft) |
|---|---|---|
| `menuSeller.priceList` | Price List | Tarree Gatii |
| `app.pricePerKgLabel` | Price per kg | Gatii kg tokkoo |
| `app.confirmBeforeSubmitTitle` | Please confirm | Mirkaneessaa |
| `app.linePriceLabel` | Price: {pricePerBag} / bag ({pricePerKg} / kg) | Gatiin: {pricePerBag} / kuntaala ({pricePerKg} / kg) |
| `app.noActivePriceLabel` | No price set for this product yet | Oomishaa kanaaf gatiin hanga ammaatti hin murtoofne |
| `app.lineTotalLabel` | Line total: {total} | Waliigala sarara kanaa: {total} |
| `app.grandTotalLabel` | Total: {total} | Waliigala: {total} |
| `app.priceChangedLineLabel` | {product}: now {newPrice} per bag (was {oldPrice}). New total: {total}. | {product}: amma {newPrice} kuntaalaan (duraan {oldPrice}). Waliigala haaraa: {total}. |

## Tests

- **pgTAP** (`supabase/tests/025_prices.sql`, `plan(15)` → `plan(19)`):
  the 4 Seller/Auditor-rejected assertions from Stop 1 — unchanged this
  push.
- **vitest** (`lib/prices/resolve-price.test.ts`, 6 new tests):
  customer-specific price wins when set; falls back to standard when not;
  falls back to standard when no customer is chosen; `null` when no price
  exists at all; a superseded customer price is ignored, falling through
  to standard; a price for a different product is ignored. 321/321 total,
  all passing locally and in CI.
- **e2e** (`e2e/seller.spec.ts`, `e2e/auditor.spec.ts`): Seller and
  Auditor can both reach `/prices` and see the table, with no "Propose
  price" button and no "Pending price proposals" card; Seller sees the
  live price and running total on New Sale (2 bags × 100/bag = 200,
  against the file's existing seeded standard price); and — using a
  *second* product, seeded independently so the change can't affect any
  assertion elsewhere in the file or in `main-admin.spec.ts` (which uses
  the same first product) — a real mid-session price change via
  `propose_price`/`decide_price_proposal` triggers the confirm dialog
  with the correct old/new price and new total, Cancel leaves the sale
  unsaved. Management's existing propose/decide e2e coverage
  (`management.spec.ts`) is unaffected — re-ran clean.

## CI history

- Run `51535132304`: pgTAP green; e2e failed — one real bug, two more
  surfaced by the fix attempts, all in the new e2e assertions themselves,
  not the app:
  1. `getByRole("cell", { name: PRODUCT_NAME })` hit a strict-mode
     violation — `main-admin.spec.ts`'s own setup had already added a
     second, customer-specific `active_prices` row for the same product
     (both files pick `products[0]`). Fixed with `.first()`.
  2. `getByText("Total: 200")` hit a strict-mode violation against the
     per-line text "Line total: 200" (case-insensitive substring match).
     Fixed with `{ exact: true }`.
- Run `51537404983`: pgTAP green; e2e failed on bug 2 above (bug 1 fixed,
  revealed bug 2 since the test got further). One unrelated flake
  (`cross-cutting.spec.ts`'s formula role-redirect test) passed on retry —
  pre-existing, not touched by this branch.
- Run `51539517139`: **pgTAP green, e2e green.** Both new price-list
  Seller tests ran and passed, along with every other role spec.

## Local checks (all green)

`tsc --noEmit`, `eslint .`, `npm run check:i18n`, `vitest run` (321/321).

## Not yet done

- Branch not yet merged to `main`.
- No migration in this branch — the migration-before-merge standing rule
  (`docs/DEPLOYMENT.md` section 4a) doesn't bind this merge.

## Commits on this branch (beyond the merged-in `main` history)

- `d9ffbe8` docs(proposals): add the approved seller-price-list plan
- `e87539a` feat: seller-visible price list, live sale/order totals, price-change confirm
- `a26ed7f` fix(e2e): price-list row lookup tolerates a second same-name row
- `021391d` fix(e2e): grand-total check needs exact:true against the line-total text
