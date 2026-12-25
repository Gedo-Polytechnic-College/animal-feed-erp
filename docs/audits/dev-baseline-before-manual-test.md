# DEV baseline — before manual end-to-end test on feed-erp.onrender.com

Read-only snapshot of DEV (`ipycqsamyzfhtiwdcrfh`), taken 2026-12-25 via a one-off script using
the same connection pattern as `scripts/run-prod-health-check.ts` (`postgres.<ref>` over the
pooler), wrapped in `begin read only; ... rollback;`. No writes were made or attempted; the
script was deleted after use and never committed.

Two real-ids note: product and raw-material names in the request don't match the actual seeded
names (resolved against `0010`, `0152`, `0154`, `0156` and confirmed live) — **Layer Feed** =
`Lukkuu Killee (Hanqaaquu)`, **Pullet Feed** = `Lukkuu Dargaggoo` (renamed from `Lukkuu Foonii` in
`0154`); **"Meat bone"** = `Meat and bone meal`, **"Lysine"** = `L-Lysine HCl`, **"DL Methionine"**
= `DL-methionine`. All figures below use the real names; mapped for reference.

## 1. Baseline numbers

### Raw-material stock (kg, `available` bucket unless noted)

| Material (as named in the request) | Real name | Stock (kg) |
|---|---|---|
| Maize | Maize | 1130.000 (+ 0.000 restricted) |
| Wheat bran | Wheat bran | 70.000 |
| Groundnut cake | Groundnut cake | 56.000 |
| Soybean chicken | Soybean chicken | 1200.000 |
| Meat bone | Meat and bone meal | 150.000 |
| Limestone | Limestone | 32.000 |
| Layer premix | Layer premix | 17.000 |
| Lysine | L-Lysine HCl | 17.000 |
| DL Methionine | DL-methionine | 19.000 |
| Salt | Salt | 16.000 |

### Layer Feed (`Lukkuu Killee (Hanqaaquu)`)

- Finished Goods (production_area): **20.000 bags**
- Seller Store stock (seller_warehouse): **4.420 bags**
- In-transit: **0 bags** (no row — no movement in that location)

### Current active selling price (default, no customer override; `active_prices`, `superseded_at is null`, `customer_id is null`)

| Product | Per bag | Per kg (pack_kg = 50) |
|---|---|---|
| Layer Feed | 3750.00 | 75.00 |
| Pullet Feed | 3900.00 | 78.00 |

### Commission rates (System Settings)

| Key | Value (per bag) |
|---|---|
| `commission.production_per_bag` | 150 |
| `commission.formula_per_bag` | 50 |
| `commission.seller_per_bag_sold` | 25 |
| `commission.management_per_bag_sold` | 20 |

`dates.max_backdate_days` = **30**.

### Payables / debts / cash

- Total supplier payables (`sum(purchase_payables.balance)`): **225,000.00**
- Total customer debts (`sum(customer_balances.balance)` where positive): **0** (no outstanding
  customer balance right now)
- Cash & bank balance (`balance_sheet_as_of`, today): **89,854.00**

### Balance Sheet, as of today

| | |
|---|---|
| Cash & bank | 89,854.00 |
| Customer receivables | 0.00 |
| Raw-material inventory | 274,409.0000000 |
| Finished-goods inventory | 171,455.1210000 |
| **Total assets** | **535,718.1210000** |
| Accounts payable | 225,000.00000 |
| Commission payable | 516.60000 |
| Refund payable | 1,155.00 |
| Loans outstanding | 0 |
| VAT payable | 0 |
| **Total liabilities** | **226,671.60000** |
| Capital equity | 50,000.00 |
| Retained earnings | 56,614.6810000 |
| Opening balance equity | 227,431.84 |
| **Total equity** | **334,046.5210000** |

**Does it balance? No.** Total liabilities + equity = 226,671.60 + 334,046.521 =
**560,718.121** — this exceeds total assets (535,718.121) by **exactly 25,000.00**. This is a
pre-existing gap, not something today's query introduced — worth knowing before the manual test
so a pre-existing 25,000 imbalance isn't mistaken for something the test itself causes. Out of
scope for this read-only snapshot to diagnose; flagging only.

## 2. Preconditions

| # | Precondition | Status |
|---|---|---|
| a | Layer Feed has an approved formula; stock covers a 10-bag batch | **PROBLEM** — see below |
| b | ≥ 2 active workers for Today's Workers | OK — exactly 2 |
| c | user1–user6 active, expected roles, auditor not expired | OK |
| d | Pullet Feed exists and is active; "Test Supplier A"/"Test Farmer B" don't exist | OK |
| e | Pending queue items that could confuse the test | 1 found — see below |

### (a) Layer Feed formula & stock — PROBLEM, two parts

**The approved formula doesn't match the recipe in the request.** Layer Feed's current approved
formula is version 2 (`state = 'approved_latest'`). Its real ingredient list and the per-10-bag
(500 kg) quantities it actually calls for:

| Raw material | Inclusion % | kg for 10 bags | Requested-recipe name/qty | Match? |
|---|---|---|---|---|
| Maize | 51.0% | 255.000 | Maize, 260 | qty differs (-5 kg) |
| Wheat bran | 14.0% | 70.000 | Wheat bran, 70 | matches |
| **Noug cake** | 13.0% | 65.000 | "Groundnut cake", 65 | **different material**, same qty |
| **Soybean meal** | 9.0% | 45.000 | "Soybean chicken", 50 | **different material**, qty differs |
| Limestone | 6.8% | 34.000 | Limestone, 18 | qty differs (+16 kg) |
| Meat and bone meal | 5.0% | 25.000 | Meat bone, 30 | qty differs (-5 kg) |
| Layer premix | 0.5% | 2.500 | Layer premix, 2.5 | matches |
| Salt | 0.3% | 1.500 | Salt, 2.5 | qty differs (-1 kg) |
| L-Lysine HCl | 0.3% | 1.500 | Lysine, 1.5 | matches |
| DL-methionine | 0.1% | 0.500 | DL Methionine, 0.5 | matches |

The rest of this section checks stock against the **real, approved** recipe (above), not the
requested one, since that's what `save_batch` will actually consume.

**Two of the real recipe's materials are marked inactive** (`raw_materials.active = false`) —
`Noug cake` and `Soybean meal` — a side effect of the raw-materials cleanup in `0155`. `save_batch`
itself has no `raw_materials.active` check (only `products.active`, added by `0161`), so a batch
can still be recorded against them at the database level; but several app pickers (the formula
builder, the ingredients list, `/purchases/new`, stock settings) filter to active raw materials
only, so **a new purchase/receipt for Noug cake can't be created through the normal UI while it's
inactive.**

**Stock vs. the real recipe's need:**

| Material | Need (10 bags) | Have (available) | Result |
|---|---|---|---|
| Maize | 255.000 | 1130.000 | OK |
| Wheat bran | 70.000 | 70.000 | OK, but **zero margin** |
| Noug cake | 65.000 | **0.000** | **SHORT by 65.000 kg** — and inactive |
| Soybean meal | 45.000 | 80.000 | OK (despite being inactive) |
| Limestone | 34.000 | 32.000 | **SHORT by 2.000 kg** |
| Meat and bone meal | 25.000 | 150.000 | OK |
| Layer premix | 2.500 | 17.000 | OK |
| Salt | 1.500 | 16.000 | OK |
| L-Lysine HCl | 1.500 | 17.000 | OK |
| DL-methionine | 0.500 | 19.000 | OK |

**Smallest fixes (not applied — pick one):**

- **Option A, keep the current formula:** reactivate `Noug cake` (toggle `active`), then purchase
  and receive ≥ 65 kg of it (recommend 70 kg for a small margin); separately purchase and receive
  ≥ 2 kg of `Limestone` (recommend 10 kg for margin). `Soybean meal` needs no stock top-up (80 kg
  on hand covers the 45 kg need) but stays invisible in pickers while inactive — reactivate it too
  if the test needs to see/select it directly rather than only consume it via the batch.
- **Option B, fix the formula instead:** the request's own recipe names exactly the two raw
  materials that are already active and in stock in roughly the right quantities — `Groundnut
  cake` (56 kg on hand, active) and `Soybean chicken` (1200 kg on hand, active) — which suggests
  the approved formula may be stale from before `0155`'s cleanup, and the intended fix is a new
  Formula Manager–approved version swapping `Noug cake` → `Groundnut cake` and `Soybean meal` →
  `Soybean chicken`, not a raw-material purchase at all. Whoever owns the recipe should confirm
  which is actually intended before either is applied.

Either way, `Wheat bran` has zero slack (70 kg need, 70 kg on hand) — fine for this one batch in
isolation, but worth a small top-up if anything else in the test session also touches wheat bran.

### (b)–(d): OK, no action needed

- 2 active workers exist (minimum met, no slack).
- All 6 profiles active with their expected roles (seller/production/formula/management/
  main_admin/auditor); the auditor's `access_until` is 2027-01-21, well past today — not expired.
- Pullet Feed (`Lukkuu Dargaggoo`) exists and is active. Neither "Test Supplier A" nor "Test Farmer
  B" exists yet.

### (e) One pending item already in queue

- **1 pending wastage request**: raw material `Dicalcium phosphate`, 10 kg, reason "expired",
  requested by Production, created 2026-12-22. No pending transfers, stock adjustments, void
  requests, or price proposals. If the manual test checks wastage queues/counts (e.g. a
  "waiting-for-me" badge), expect this one pre-existing row to already be there.
