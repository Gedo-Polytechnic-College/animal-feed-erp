# DEV Balance Sheet gap — root cause, and the production check

Follow-up to `docs/audits/dev-baseline-before-manual-test.md`, which flagged that DEV's Balance
Sheet doesn't balance (total assets short of total liabilities + equity by exactly 25,000.00).
Read-only investigation on DEV (`ipycqsamyzfhtiwdcrfh`); see "Production" below for why the same
check on real production (`ijpdskojvjrmsvujudqn`) isn't run here.

## Root cause, confirmed on DEV

**One purchase's inventory was never given a cost layer, even though it was received and
released into stock.** Purchase `f686d3f1-b0c1-4cef-828f-8cdc73f70df4` — Maize, 1000 kg at 25.00
ETB/kg, `status = 'fully_approved'`:

- `rm_movements` shows the full lifecycle: `receipt_restricted` (+1000 kg), then `release`
  (-1000 kg restricted, +1000 kg available) — so `purchase_payables` correctly counts it as
  **25,000.00 of accounts payable** (the liability is real and correctly recorded).
- `rm_cost_layers` has **no row** with `source_reference_id` matching this purchase — so
  `rm_inventory_value_as_of` (which sums only from `rm_cost_layers`) never counts this 1000 kg as
  **inventory asset value**.

The math is exact: DEV's raw-material inventory is 274,409.00; adding the missing 25,000.00 layer
would make it 299,409.00, bringing total assets to 560,718.121 — precisely equal to total
liabilities + equity (560,718.121). This fully and exactly explains the gap; nothing else is
involved.

**This is not a defect in `approve_purchase`.** `0095_fifo_layers_on_release.sql` inserts the
`release` movement and the matching `rm_cost_layers` row in the same statement block, in the same
transaction — there's no code path in that function where one happens without the other. A
purchase with the movement but not the layer was written some other way: directly against the
tables, bypassing the RPC (a dev/test fixture, not something the app itself can produce through
normal use). I didn't find who/when; the movement's `created_at` is 2026-12-05, well before this
investigation.

One more purchase (`07683bd2...`, the original 200,000 opening supplier payable) also has no
`rm_cost_layers` row keyed to its own purchase id — **not the same issue**. Its
matching inventory value comes from a separate `opening_stock`-type cost layer inserted by
`load-opening-data.ts`, which deliberately carries `source_reference_id = null` (opening stock and
the opening payable are two independent inserts in that script, never cross-referenced). That gap
was already accounted for in the `opening_balance_equity` plug computed at import time (2026-12-23)
and contributes nothing to today's 25,000 — confirmed by the math above already closing exactly
with only that one purchase's layer added back.

## New tool: `scripts/check-balance-sheet-gap.ts`

Read-only (`begin read only; ... rollback;`, no writes under any outcome), same dual-mode
connection as `run-prod-health-check.ts`. Calls `balance_sheet_as_of(current_date)`, reports
whether it balances, and if not, lists any purchase with a release movement but no matching cost
layer, plus any overpaid-supplier case (the other documented scope limit in `0120`). Verified
against DEV — reproduces the finding above exactly.

```
npx tsx --env-file=.env.local scripts/check-balance-sheet-gap.ts         # DEV
npx tsx --env-file=.env.production.local scripts/check-balance-sheet-gap.ts   # production
```

## Production — I didn't run this myself

Per the standing rule, I never run any command against production (`ijpdskojvjrmsvujudqn`) myself
— not even a read-only one — regardless of in-session approval. Please run the command above
yourself:

```bash
npx tsx --env-file=.env.production.local scripts/check-balance-sheet-gap.ts
```

Tell me the output (balances or not, and if not, what it lists) and I'll take it from there:

- **If production balances**, that's reasonably strong evidence this is exactly what it looks like
  on DEV — a bypassed-RPC test fixture that only ever existed on DEV — and there's nothing to fix
  in the app.
- **If production doesn't balance**, especially with the same "movement but no cost layer"
  pattern, that would mean some *legitimate* path through the real app can produce this (I
  confirmed `approve_purchase`'s own release path can't, but didn't exhaustively audit every other
  path that touches `rm_movements`/`rm_cost_layers`, e.g. a purchase resolution/correction flow) —
  a real bug, worth a full plan before any fix (STOP, per your instruction).

## Separately: DEV's 7 approved formulas reconciled to match production

Unrelated to the gap above, but done in the same session: DEV's approved formula for each of the
7 products has been superseded with a new approved version matching the canonical recipe in
`load-opening-data.ts`'s `FORMULAS` constant (the data already loaded onto production) — DEV-only,
new script `scripts/reconcile-dev-formulas.ts`, no stock touched. 4 of the 7 actually differed from
canonical (poultryStarterFeed, poultryGrowerFeed, pulletFeed, layerFeed); 2 already matched and
were left alone (beefCattleFeed, sheepAndGoatFeed); dairyCattleFeed had no approved version at all
(an abandoned draft) and now has one. Same `developer_import` attribution as
`load-opening-data.ts`: `created_by`/`approved_by` stay null, the real story is in
`approval_reason` and a matching `audit_log` row, never attributed to the Formula Manager's own
session.

**Layer Feed, kg per 10-bag (500 kg) batch, after reconciliation:**

| Raw material | Inclusion % | kg |
|---|---|---|
| Maize | 52.0% | 260.000 |
| Wheat bran | 14.0% | 70.000 |
| Groundnut cake | 13.0% | 65.000 |
| Soybean chicken | 10.0% | 50.000 |
| Meat and bone meal | 6.0% | 30.000 |
| Limestone | 3.6% | 18.000 |
| Salt | 0.5% | 2.500 |
| Layer premix | 0.5% | 2.500 |
| L-Lysine HCl | 0.3% | 1.500 |
| DL-methionine | 0.1% | 0.500 |

This now exactly matches the recipe quantities from the original manual-test request — the
earlier baseline audit's "PROBLEM" (precondition a) is resolved on the formula side (the approved
formula itself is no longer the issue; it no longer references the two inactive raw materials at
all). Stock was deliberately left untouched, so re-checking the baseline audit's own numbers
against this corrected recipe's real needs:

| Material | Need (10 bags) | Have (from the baseline audit) | Result |
|---|---|---|---|
| Maize | 260.000 | 1130.000 | OK |
| Wheat bran | 70.000 | 70.000 | OK, zero margin |
| Groundnut cake | 65.000 | 56.000 | **SHORT by 9.000 kg** |
| Soybean chicken | 50.000 | 1200.000 | OK |
| Meat and bone meal | 30.000 | 150.000 | OK |
| Limestone | 18.000 | 32.000 | OK (was short against the old, wrong recipe's 34 kg need — not against this one) |
| Salt | 2.500 | 16.000 | OK |
| Layer premix | 2.500 | 17.000 | OK |
| L-Lysine HCl | 1.500 | 17.000 | OK |
| DL-methionine | 0.500 | 19.000 | OK |

So the formula fix alone doesn't fully clear precondition (a): **Groundnut cake is short by 9 kg**
(need 65, have 56) — purchase and receive at least 9 kg (recommend 15-20 kg for margin) before the
batch test. Everything else, including Limestone and Wheat bran, is fine against this corrected
recipe (Limestone's earlier shortfall was only against the old, wrong formula's 34 kg need).
