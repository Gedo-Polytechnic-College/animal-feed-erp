# Seller price visibility: a read-only price list + live totals — plan for approval

Status: **Approved.** Auditor gets read-only `/prices` access too (section 5
resolved: yes). One addition (section 2a, new): confirmed server-side that
`propose_price`/`decide_price_proposal` already reject Seller and Auditor —
no RPC fix was needed — and a pgTAP test now proves it directly rather than
relying on the hidden UI. **Build order: after `feat/partial-bags` merges**
(builds on its confirm-dialog pattern), **before** the Ethiopian-calendar/
dates branch.

## 0. What's wrong today

The Seller records a sale or customer order with **zero price visibility** until
after it's saved. `save_sale`/`create_customer_order` resolve the price entirely
server-side; the price only becomes visible on the resulting sale/order detail page,
after the fact.

## 1. Investigation — is a price shown anywhere today?

Checked directly, not guessed:

- **`app/(app)/sales/new/page.tsx`** and **`app/(app)/orders/new/page.tsx`** (the
  server components behind New Sale / New Order): neither fetches `active_prices` at
  all. Only `customers`, `products`, and (for sales) `fg_stock_summary` are passed to
  the client. **No price reaches the Seller's screen before Submit, anywhere.**
- **RLS already allows it**, and has since `0050_prices.sql` — the policy comment
  literally says *"Readable by Seller too (S-02 shows the locked active price at sale
  time)"*: `active_prices_select` grants `select` to `seller`, `management`,
  `main_admin`. **This was a built, then never wired up, feature — not a
  restriction.** No RLS/grant change is needed for a Seller-visible price list.
- **No per-kg price is shown anywhere yet**, even on the existing Management/Main
  Admin price screens — only `price_per_bag`. Deriving per-kg (`price_per_bag ÷
  products.pack_kg`) is new, but trivial (both values already load together on every
  page that touches prices).
- **Nav/route access**: `/prices` (Management, full propose/decide UI) and
  `/main-management/prices` (Main Admin, same) are the only price screens that exist.
  Neither is in the Seller's (or Auditor's) `ROLE_NAV_ITEMS`, and the route guard
  (`lib/auth/route-guard.ts` → `canAccessPath`) derives allowed paths from exactly
  that list — so a Seller hitting `/prices` directly today is redirected away, not
  shown a price list.
- `app/(app)/prices/page.tsx` currently sets `canPropose` to a hardcoded `true`
  regardless of role — it was only ever rendered for Management, so this was never a
  bug until now; adding Seller to its audience requires fixing this to an explicit
  per-role check (below), not just a nav change.

## 2. Proposed design — reuse, don't duplicate

The existing `PriceManagementClient`'s "Active Prices" table already has almost the
exact shape asked for (product, standard-or-customer, price per bag, effective date)
— it's the propose/decide capability around it that must stay admin/management-only,
not the display itself.

1. **Make `app/(app)/prices/page.tsx` role-aware** instead of hardcoding
   `canPropose`: `canPropose = role in (management, main_admin)`, `canDecide = role
   === main_admin` (already so), and for `seller`/`auditor`, both `false` — the
   "Pending Price Proposals" card (irrelevant to them) is hidden, leaving just the
   read-only active-prices table.
2. **Add a per-kg column** to that table (`price_per_bag / productById.get(id).pack_kg`,
   formatted like the existing `.toLocaleString()` calls — no new currency helper
   needed, matching the file's own convention).
3. **Grant route access**: add `{ href: "/prices", labelKey: "menuSeller.priceList",
   icon: Tag }` to both Seller's and Auditor's `ROLE_NAV_ITEMS` (grants both the nav
   link and, via `canAccessPath`, the route itself) — **approved for Auditor too**,
   read-only, alongside their existing `/prices/history`.
4. **New Sale / Customer Order forms — live price and totals**: thread `active_prices`
   (already RLS-permitted) into `app/(app)/sales/new/page.tsx` and
   `app/(app)/orders/new/page.tsx`'s server components, pass down alongside
   `products`/`customers`. Client-side, once both customer and product are chosen
   for a line (customer-specific price if one exists for that pair, else the
   standard price, mirroring `save_sale`'s own fallback order exactly): show "Price:
   {price_per_bag} / bag ({price_per_kg} / kg)" beside the line, and as bags/kg is
   typed, a live line total (`price_per_bag × bags`) and a grand total above Submit
   — the same formula the server uses, so the two numbers can never legitimately
   disagree.
5. **Price-changed-between-view-and-save handling**: reusing the same
   confirm-before-submit mechanism `docs/proposals/partial-bags.md` already adds
   (one generalized pattern, not two bespoke ones) — immediately before calling
   `saveSale`/`createCustomerOrder`, re-fetch the current `active_prices` for every
   line's exact (product, customer) pair and compare to what was shown while typing.
   If anything changed: show a dialog — "Price changed: {product} is now {new price}
   per bag (was {old price}). New total: {total}. Continue?" — Continue re-submits
   with the fresh numbers (still resolved and priced server-side regardless, so this
   is purely about not surprising the Seller), Cancel leaves the form open, nothing
   saved. If nothing changed, Submit proceeds exactly as today (no extra dialog).

## 2a. Confirmed server-side: hiding the propose/decide UI is not the only guard

Checked directly rather than assumed: every `create or replace function
public.propose_price`/`public.decide_price_proposal` ever defined
(`0057`, `0080`, `0081` — `0080` is the latest for both) already starts with
`if ... current_user_role() not in ('management', 'main_admin') then raise
exception`. **Both RPCs already reject Seller and Auditor server-side,
unconditionally, before touching any table.** No `price`-named RPC exists
besides these two (checked every `create or replace function
public.*price*` across every migration). So nothing needs fixing — but
`supabase/tests/025_prices.sql` had no test actually proving this (its
existing coverage is about self-approval/override-reason logic between
Management and Main Admin, never about Seller/Auditor being blocked at
all). Added four `throws_ok` assertions there: Seller calling
`propose_price` and `decide_price_proposal` directly, and the same for
Auditor — all four must still raise "Only Management or Main Management
may propose/decide a price" with no UI involved. If hiding the Seller's/
Auditor's UI controls were ever the *only* protection, this test would
catch it failing immediately.

## 3. Scope / files

- `app/(app)/prices/page.tsx` — role-aware `canPropose`/`canDecide`; pass the
  current role's permissions down instead of hardcoding.
- `app/(app)/prices/price-management-client.tsx` — per-kg column on the active-prices
  table; hide the pending-proposals card when `!canPropose && !canDecide`.
- `components/app-shell/nav-config.ts` — add `/prices` to both Seller's and
  Auditor's `ROLE_NAV_ITEMS`.
- `app/(app)/sales/new/page.tsx`, `app/(app)/sales/new/new-sale-client.tsx` — fetch
  and thread `active_prices`; live per-line price, line total, grand total; the
  price-changed confirm dialog.
- `app/(app)/orders/new/page.tsx`, `app/(app)/orders/new/new-order-client.tsx` —
  same, single-line version.
- i18n: `menuSeller.priceList` (nav label), live-total labels, the price-changed
  confirmation copy — en + om.

## 4. Tests

- **pgTAP** (`supabase/tests/025_prices.sql`): four new `throws_ok` assertions —
  Seller and Auditor each calling `propose_price` and `decide_price_proposal`
  directly are rejected server-side, exact message asserted, no UI involved
  (section 2a).
- **vitest**: a small pure function for "resolve the applicable price for
  (product, customer, active_prices[])" (customer-specific first, else standard,
  else none) — currently inlined only in SQL; worth a shared TS helper so the client
  preview and the price-changed check use the exact same logic, with unit coverage
  for both branches and the "no price set yet" case.
- **e2e**: Seller and Auditor can both reach `/prices` and see prices with no
  propose/decide controls; Management/Main Admin's existing propose/decide e2e
  coverage is unaffected (still their own role-gated UI); New Sale shows the live
  price/line total/grand total as a product and quantity are chosen; a price changed
  server-side between page-load and submit triggers the confirm dialog with the
  correct new number (test changes the active price via the admin client mid-test,
  then submits).

## 5. Decisions (previously open — answered)

Auditor access to `/prices` — **yes**, read-only, alongside their existing
`/prices/history`.

## 6. Process

**Approved.** DEV only. Builds on top of `feat/partial-bags` (reuses its
confirm-dialog pattern and its `FgQuantityBagsInput`) — **starts once that branch
merges to `main`** (order: partial-bags → price list → Ethiopian calendar/dates, per
your instruction), not before. No schema change (RLS already permits the read).
Stop 2 = before merge, CI green, summary printed in full in `docs/`.
