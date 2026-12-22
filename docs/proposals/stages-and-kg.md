# Product stages + finished-goods kg display, plan for approval

Status: **Approved — building to Stop 2.** Final decisions below (supersede the earlier drafts in this doc where they differ):

1. AO labels: `cattle_lactating` = **"Sa'a Aannan Kennitu"** ("Ree'ee" means goat — wrong for cattle, corrected). `cattle_fattening` / `sheep_goat_fattening` = **"Furdisuu"**. `chicken_pullet` = **"Lukkuu Dargaggoo"**.
2. Display order: renumber for lifecycle order — `starter` 1, `grower` 2, `pullet` 3, `layer` 4, `finisher` 5 (`display_order` only; codes/labels of the existing 4 rows are untouched).
3. Sales / Customer Orders / Transfers (send): **not** option A (silent rounding) — **option B with quick-pick**. A kg entry that doesn't convert to a whole number of bags blocks submit and shows "537 kg is not a whole number of bags" with two buttons, "10 bags (500 kg)" and "11 bags (550 kg)"; clicking one sets the quantity. A kg entry that already lands on a whole bag count (e.g. 250 kg = 5 bags) passes straight through. The resolved value is shown above Submit.
4. Production batch output / Opening stock: fractional allowed (option C), as proposed.
5. Display-only scope: as proposed, unchanged.

## Part 1 — Product stages

### 1.1 Investigation findings

Stages are **not** a DB enum or CHECK constraint — they're the existing admin-editable `animal_stages` lookup table (migration `0132`), scoped per `animal_category_code`:

- `chicken`: 4 rows already (`starter`, `grower`, `layer`, `finisher`).
- `cattle`, `sheep_goat`, `fish`: **zero rows** — "stages pending", by design (migration `0132`'s own comment: "not a placeholder row ... until a future migration adds real stages").

The Products screen (`app/(app)/main-management/products/`) already reads this table dynamically (`stagesForCategory = stages.filter(s => s.animal_category_code === categoryCode && s.active)`) and nothing elsewhere in the app — no filter, no report — references `animal_stage_code` at all. So **this is a data-only migration**: insert new rows into the existing table. No schema change, no dropdown/filter/report code changes needed.

### 1.2 Proposed rows, per your answers

| code | animal_category_code | label_en | label_om (draft) | display_order |
|---|---|---|---|---|
| `chicken_pullet` | `chicken` | Pullet | "Lukkuu Hanqaaquu Hin Jalqabin" (draft: "hen not yet laying eggs" — lower confidence than the other three, since I don't have a single common husbandry term for this; please correct it) | 5 (appended after `finisher`; see note) |
| `cattle_lactating` | `cattle` | Lactating | "Ree'ee aannan kennu" | 1 |
| `cattle_fattening` | `cattle` | Fattening | "Furdisuu" | 2 |
| `sheep_goat_fattening` | `sheep_goat` | Fattening | "Furdisuu" | 1 |

**Display order note**: pullet sits between "grower" and "layer" in a layer bird's real lifecycle, but `starter`/`grower`/`layer`/`finisher` are already `display_order` 1–4. Appending pullet at 5 needs no renumbering of the 4 existing rows (safer); I can instead renumber (`layer`→4, `finisher`→5, `pullet`→3) if you want strict lifecycle order in the dropdown. Defaulting to **append at 5** unless you say otherwise.

### 1.3 label_om display gap — approved fix

Today, `products-list-client.tsx` (and `nutrition-client.tsx`'s nutrient-definitions screen, same underlying pattern) only ever renders `.label_en` for every category/breed-type/stage row — `label_om` is stored but **nothing reads it anywhere in the app**, for any existing row either. Per your answer, this branch will:

- Add a small shared `localizedLabel(row, locale)` helper (locale `om` → `row.label_om ?? row.label_en`; else `row.label_en`) in `lib/i18n/` or similar.
- Use it everywhere `products-list-client.tsx` currently reads `.label_en` for category/breed-type/stage (table cells and the dropdown options).
- **Also** use it in `nutrition-client.tsx` (nutrient definitions) — confirmed the identical pattern (`label_en`/`label_om` columns, only `.label_en` ever read) — per your latest answer, included in this branch too, not left for later.

## Part 2 — Finished-goods kg display

### 2.1 Investigation findings

Checked every bags-denominated column: `sale_lines.bags`, `customer_orders.bags`, `fg_movements.quantity_bags`, `fg_cost_layers.original_qty_bags`/`remaining_qty_bags`, `fg_layer_consumptions.quantity_bags` — **all already `numeric(_,3)`**, fractional-safe, same finding as the wastage work. `sale_lines.price_per_bag` and `commission.seller_per_bag_sold`/`commission.management_per_bag_sold` are both **per-bag rates**, not percentages — so a fractional bags value is always mathematically well-defined (no crash, no undefined rounding), but see 2.2 for why that's not the same as it being *sensible*.

Since you asked to keep bags as the stored/computed unit everywhere (commission, prices, FIFO, reports unchanged) and there's no request for an entered-value audit trail here (unlike wastage), **no migration and no RPC signature changes are needed for part 2.** kg becomes a client-side-only convenience: typed kg is converted to bags (via `products.pack_kg`, reusing `lib/units/quantity.ts` from the wastage work) *before* calling the existing `save_sale` / `create_customer_order` / `send_transfer` / `save_batch` / `record_opening_stock` — each still receives exactly the `bags` number it does today.

### 2.2 The risk you asked me to work through, with numbers

Worked example throughout: **Horii Foonii, `pack_kg = 50`. A seller types "15 kg".**

- **Conversion**: 15 ÷ 50 = **0.30 bags**. Not a rounding artifact — exact.
- **Price**: `line_total = round(bags * price_per_bag, 2)`. At, say, 800 ETB/bag: `round(0.30 * 800, 2) = 240.00`. Mathematically clean — the customer would be charged for 15 kg worth of feed, priced off the per-bag rate. No bug here.
- **Commission**: `commission.seller_per_bag_sold` is a flat rate per bag (e.g. 5 ETB/bag). The seller earns `0.30 * 5 = 1.50` ETB for this line. Also mathematically clean — but it means a commission scheme built around "paid per physical bag you handed over" now pays out for a fraction of one, on a sale that didn't actually move a fraction of a bag.
- **FIFO**: `consume_fg_fifo` already does plain numeric math with no rounding or int cast — consuming 0.30 bags from a layer works today with no code change, same as the wastage finding.
- **Receipts**: `sale_lines.bags` prints on the government receipt. "0.30 bags of Horii Foonii" is not something a customer can be physically handed, and reads as an error on an official document even though the system computed it correctly.
- **The real problem**: none of the above is a bug — it's that **a sealed bag can't be split**. Selling, ordering, or transferring 0.30 of a bag has no physical counterpart, unlike wastage (spillage from a torn bag can genuinely be any kg amount) or production/opening-stock (a partial bag of product on the floor, or an inexact physical count, are both real).

### 2.3 Options, and my recommendation

**A. Round to the nearest whole bag**, showing the *rounded* bag count and its exact kg equivalent prominently before the user confirms — e.g. typing "15 kg" shows "→ 0 bags (0 kg)" immediately (rounds down, likely surprising at this size) or, more realistically, typing "537 kg" shows "→ 11 bags (550 kg)", clearly different from the 537 kg typed, so the seller sees the mismatch and can switch to typing in bags directly if 537 kg wasn't meant to round. Simple, never produces a fractional bag in `sale_lines`/`fg_movements`, but the rounding can silently change what gets charged/transferred if the seller doesn't notice the preview.

**B. Reject non-whole results**, asking the seller to adjust the kg or switch to entering bags directly. Never silently changes the transacted amount, but adds friction for an input that will frequently not divide evenly (test: how often does a real order land on an exact multiple of 50 kg?).

**C. Allow true fractional bags through unchanged.** Already fully supported end-to-end (2.1) with no crash — but produces exactly the receipt/commission oddities in 2.2 for a real sale or transfer.

**Recommendation: A for Sales / Customer Orders / Transfers (send), C for Production batch output / Opening stock.** The latter two already have a recognized partial-bag reality (the existing "leftover kg (partial bag)" field on batch output; a physical stock count can be any number) — forcing a round there would throw away real information instead of preventing a nonsensical one. "Confirm receipt" (`transfers/incoming`) has **no quantity input at all** today — it's an exact-count-only dialog confirming the bags already sent — so it gets the display-only treatment (2.4), not an entry change.

Flagging for your explicit sign-off since this is a judgment call, not a technical constraint: **A with a visible preview, confirmed above the Submit button, not just the number field** — so the rounding is seen and not silently trusted.

### 2.4 Scope

**Inputs getting the kg/bags selector** (rounds to whole bags, per 2.3-A): `app/(app)/sales/new/new-sale-client.tsx` (per-line bags field), `app/(app)/orders/new/new-order-client.tsx`, `app/(app)/transfers/new/send-transfer-client.tsx`.

**Inputs getting the kg/bags selector, fractional allowed** (per 2.3-C): `app/(app)/production/batches/new/new-batch-client.tsx` ("Bags produced"), `app/(app)/main-management/opening-stock/opening-stock-client.tsx` (finished-goods quantity).

**Display-only — add kg alongside the existing bags figure**, reusing `QuantityWithUnit` from the wastage work: `app/(app)/finished-goods/page.tsx`, `app/(app)/stock/page.tsx`, `app/(app)/dashboard/page.tsx` (low-stock badge), `app/(app)/reports/page.tsx` (KPI tiles + batch table + FG stock table), `app/(app)/main-management/reports/page.tsx` (Company-Wide KPIs + tables), `app/(app)/main-management/stock-settings/` (min-stock-bags column), `app/(app)/orders/orders-list-client.tsx`, `app/(app)/transfers/transfers-list-client.tsx`, `app/(app)/transfers/[id]/page.tsx`, `app/(app)/transfers/incoming/incoming-transfers-client.tsx`, `app/(app)/sales/[id]/sale-detail-client.tsx`, `app/(app)/production/batches/[id]/batch-detail-client.tsx`, `app/(app)/production/batches/page.tsx`. Most of these need `pack_kg` added to an existing query (the product is usually already joined/selected; this is mechanical, just many small touches) — `lib/reports/company-wide.ts` and `lib/main-admin/company-wide-report-data.ts` specifically need `pack_kg` threaded through their existing per-product aggregates.

## 3. Tests

- **pgTAP**: one new assertion that the 4 proposed stage rows (`chicken_pullet`, `cattle_lactating`, `cattle_fattening`, `sheep_goat_fattening`) land under the correct `animal_category_code` and are active. No other pgTAP changes — part 2 has no schema/function changes.
- **vitest**: reuses `lib/units/quantity.ts` (no new conversion lib); new coverage for the round-to-whole-bag helper used by Sales/Orders/Transfers.
- **e2e**: a kg entry on the new-sale dialog shows the rounded-bags preview before submit; a kg entry on production batch output keeps its exact fractional result; the FG stock list shows both units.

## 4. Process

DEV only. New branch, full local checks (tsc, lint, i18n:check, vitest), CI (pgTAP + e2e). **Stop 1 = this document** (awaiting your approval, plus the display-order choice in 1.2 and confirmation/correction of the draft "pullet" AO wording, which I have lower confidence in than the other three). **Stop 2 = before merge**, with the final AO string list and a summary.
