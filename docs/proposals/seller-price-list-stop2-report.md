# Seller price list: Stop 2 report (merged to main)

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

## Nav audit (2026-12-24)

Triggered by the Main Admin's own report that the owner couldn't find any
stock page from the menu. Method: enumerated every real route in the app
(73 `page.tsx` files under `app/(app)`) and cross-referenced it against
each of the 6 roles' `ROLE_NAV_ITEMS` / `EXTRA_STATIC_PATHS` /
`UUID_CHILD_ROUTES` / `UNIVERSAL_PATHS` (`components/app-shell/
nav-config.ts`, the same source the app itself uses for both the menu and
the route guard, `canAccessPath`) to find pages a role can reach but has
no link to; separately, every `requireRole([...])` allow-list across
`lib/*/actions.ts` was pulled and checked against each allowed role's own
nav, to find a server action a role may call with no UI path that leads
to it.

**The exact URL of the raw-material stock page: `/raw-materials/stock`.**

### Fixed (3 commits → 1, see below)

1. **Main Admin** had route access to Finished Goods, Raw-Material Stock
   and the Seller's Store Stock (`canAccessPath`'s `main_admin` branch
   returns `true` unconditionally — spec 3.2, "may act in any role") but
   no sidebar *link* to any of them, so the owner had no way to find them
   without already knowing the URL. Added all three to Main Admin's
   `ROLE_NAV_ITEMS`, reusing each page's existing labelKey verbatim
   (`menuProduction.finishedGoods`, `menuProduction.rawMaterialStock`,
   `menuSeller.stock`) — no new i18n.
2. **Seller** can create a customer order (`/orders/new`, reached from
   its own dashboard tile) and cancel one (`cancel_customer_order`'s
   `requireRole` already allows `seller`; RLS's `customer_orders_select`
   already allows it too — `0067`), but had no page to browse existing
   orders to find one to cancel. `/orders/page.tsx`'s own `canCancel`
   already covers this role; only the route guard was missing it. Added
   `/orders` to Seller's `ROLE_NAV_ITEMS` (reusing
   `menuSeller.customerOrders`, the same label/icon Production and
   Management already use for this href).
3. **Auditor** already has RLS read access to `customer_orders`
   (`customer_orders_select_auditor`, `0075`) — the same way it already
   reads Sales and Purchases — but no nav path to view them.
   `/orders/page.tsx`'s `canCreate`/`canCancel` are both `false` for this
   role, so it renders read-only with no write control, consistent with
   the Auditor's "read-only everything" design (decision section 17).
   Added `/orders` to Auditor's `ROLE_NAV_ITEMS` (same label/icon).

All three are nav-visibility fixes only — no `canAccessPath` logic
changed, no RLS or server-action change, no migration. Committed as
`a00cc02` (this branch), CI re-run after pushing.

### Noticed, not fixed — listed for a product call

- **Main Admin's own menu is a curated subset, not a mirror of
  `canAccessPath`.** Main Admin can already reach every other role's
  operational page by typing the URL (customers, formulas, ingredients,
  production batches, raw-material receipts, transfers, stock
  adjustments, wastage, sales, purchases, `/prices` [it has its own
  richer `/main-management/prices` instead], `/prices/history`,
  `/audit-log` [superseded by its own `/main-management/audit`],
  `/reports` [superseded by its own `/main-management/reports`],
  `/suppliers`) without a sidebar entry — by design, matching how its own
  menu is built around Main-Admin-specific duties (finance, approvals,
  settings) rather than duplicating every other role's day-to-day
  screen. One candidate looked similar in kind to the 3 just added:
  `/suppliers` (a plain view, same shape as the stock pages) — left out
  because the user named exactly 3 pages and adding more on our own
  judgment risks cluttering a menu that's deliberately kept short; flagged
  here for a decision instead.
- **The Auditor's menu is also a curated subset of what `0075`'s RLS
  grants it**, not a 1:1 mirror of every readable table. It already reads
  far more tables than it has pages for — e.g. `batches`/`batch_lines`/
  `batch_workers` (no `/production/batches` link), `transfers`/
  `transfer_lines`/`transfer_cases` (no `/transfers` link),
  `stock_adjustments` (no `/stock-adjustments` link), `worker_attendance`
  (no `/production/attendance` link), `workers`/`worker_pay` (no
  `/main-management/workers` link — this one holds salary data, so
  omitting it may well be deliberate). `/orders` was fixed above because
  an equivalent page already exists and the same table is already
  surfaced for two sibling transactional tables (Sales, Purchases); the
  rest are listed here rather than fixed, since judging which of them an
  auditor genuinely needs is a product decision, not something the code
  itself settles.

## Merge

PR #9 merged to `main` (merge commit `7135134`). No migration in this
branch, so the migration-before-merge standing rule
(`docs/DEPLOYMENT.md` section 4a) didn't apply to this merge, and there
is no production step to run for it.

## Commits on this branch (beyond the merged-in `main` history)

- `d9ffbe8` docs(proposals): add the approved seller-price-list plan
- `e87539a` feat: seller-visible price list, live sale/order totals, price-change confirm
- `a26ed7f` fix(e2e): price-list row lookup tolerates a second same-name row
- `021391d` fix(e2e): grand-total check needs exact:true against the line-total text
- `9ad9dbc` docs(proposals): seller-price-list Stop 2 report
- `a00cc02` fix(nav): add Main Admin stock-visibility links and seller/auditor orders access
