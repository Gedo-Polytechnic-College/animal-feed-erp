# Wastage units: dual-unit entry (kg / bags), plan for approval

Status: **plan only, no code yet.** Investigation is read-only and already done (DEV only throughout). This doc is Stop 1 of 2; Stop 2 is before merge.

## 1. Investigation findings

**What each form stores today, and whether the unit is shown:**

- `wastage_records.quantity` (`numeric(14,3)`) stores **kg for `item_type = 'raw_material'`, bags for `item_type = 'finished_goods'`** — this is documented in the table's own comment (migration `0128`), but **no unit is ever shown to the user**: not in the request dialog (`app/(app)/wastage/request-wastage-dialog.tsx`, a bare "Quantity" number input), not in the wastage list, not in the decide dialog, not in Waiting for Me.
- `stock_adjustments.counted_quantity` (`numeric(14,3)`, migration `0054`) has the **exact same implicit kg/bags-by-item-type convention** — but unlike `wastage_records`, this isn't even stated in its own table comment, only recoverable by reading `approve_adjustment`'s use of `rm_movements`/`fg_movements`. Same complete absence of a shown unit anywhere (request dialog, list, decide dialog, Stock Resolution rows).
- Where the unit could be misread today: anywhere a quantity number appears for either table, a reader has no way to tell kg from bags except by already knowing the convention. For finished-goods rows specifically this is the real risk the factory described: "15" could be read as 15 bags (worth far more) when it was actually meant as 15 kg.

**Can finished-goods stock and FIFO cost layers already hold fractional bags?**

Yes, already, with no schema change needed:
- `fg_movements.quantity_bags`, `fg_cost_layers.remaining_qty_bags` / `original_qty_bags`, and `fg_layer_consumptions.quantity_bags` are all `numeric(14,3)` / `numeric(12,3)` — 3 decimal places, not integers.
- `consume_fg_fifo` (migration `0117`) does plain numeric subtraction/multiplication (`v_take := least(v_layer.remaining_qty_bags, v_remaining_to_consume)`, `v_total_cost := v_total_cost + v_take * v_layer.cost_per_bag`) — no rounding, no integer cast anywhere in the loop.
- No CHECK constraint anywhere requires a whole-number bag count.
- `batches.bags_produced` (production output, a different concept from wastage) is unaffected either way — wastage never touches that column.

So **nothing about fractional bags needs to change in the DB, FIFO, commission, or reporting layers.** The only things that actually need building are: a conversion factor per item, a place to enter either unit, and a place to display both.

**Conversion factors:**

- Finished goods: `products.pack_kg` already exists and is exactly the kg-per-bag figure needed (e.g. 50).
- Raw materials: **no bag-size field or convention stored anywhere** before this proposal — "100 kg per bag" exists only informally. **Resolved per your answer**: add `raw_materials.bag_weight_kg` (numeric, default 100), editable only by Main Admin, since different raw materials plausibly come in different bag sizes (premix/vitamins/salt in 25 or 50 kg bags, for example) — not a single fixed constant.

## 2. Recommended design (safest)

- **`quantity` stays the base-unit column** everything downstream already reads (kg for RM, bags for FG). Zero changes to FIFO, commission, the income statement, or any existing report — all of that code keeps reading exactly what it reads today.
- Add two new nullable columns to `wastage_records` (and to `stock_adjustments`, see section 4): `entered_quantity numeric(14,3)`, `entered_unit text check (entered_unit in ('kg', 'bags'))`. These record **what the user actually typed**, so the screen can always show "15 kg (≈ 0.30 bags)" using the real entry, not a number reverse-computed from the stored base unit after the fact.
- Add `raw_materials.bag_weight_kg numeric(10,2) not null default 100`, editable only by Main Admin.
- **Conversion happens server-side**, inside `request_wastage` (and the stock-adjustment equivalent) — never trust client-side math for a number that drives a real FIFO valuation. The function receives `p_entered_quantity` + `p_entered_unit`, looks up `products.pack_kg` or `raw_materials.bag_weight_kg`, computes the base-unit `quantity` itself, and stores both.
- `decide_wastage` is otherwise unchanged — it already only reads `quantity`, `item_type`, `raw_material_id`/`product_id`, `location`.

## 3. UI

- **Unit selector** (kg / bags) on the Wastage request dialog, and on Stock Adjustments if approved (section 4) — a simple two-option toggle or select, defaulting to whichever unit that item type is usually counted in (bags for finished goods, kg for raw materials), but always switchable.
- The item's **bag weight shown right next to the selector** ("1 bag = 50 kg" / "1 bag = 100 kg"), pulled from `products.pack_kg` or `raw_materials.bag_weight_kg` for whichever item is currently selected — so the user sees exactly what "1 bag" means before they commit to a number.
- **Live converted preview** below the quantity field, updating as the user types: "15 kg ≈ 0.30 bags" (or the reverse), computed client-side for the live preview only — the authoritative number is still computed server-side on submit, per the design above.
- **Everywhere the quantity is later shown** — the wastage list, the decide dialog, Waiting for Me, and (if approved) Stock Adjustments' list/decide dialog and Stock Resolution rows — show both numbers together, e.g. "15 kg (≈ 0.30 bags)", reading `entered_quantity`/`entered_unit` when present (new rows) and falling back to showing just the base-unit figure with its unit label for any pre-existing row that predates this change (`entered_unit is null`).

## 4. Should Stock Adjustments use the same unit choice?

**Recommend yes.** It has the exact same ambiguity (same kg/bags-by-item-type convention, same complete absence of a shown unit), the exact same fix shape applies cleanly, and doing both now avoids a third round-trip through plan → build → CI → review for what is mechanically the same change. This is the one place in this plan where scope is being deliberately widened beyond the literal ask, flagged here for your explicit sign-off alongside the rest.

**Everywhere else a quantity is entered** (receipts, batches, transfers, opening stock, minimum stock) is **not** included in the dual-unit/conversion treatment — none of those forms are genuinely mixed-unit the way Wastage and Stock Adjustments are. They keep the original, simpler ask from earlier in this conversation: just label the existing single unit next to the input and in lists/detail pages, no selector, no conversion. Included in the same branch since it's low-risk and already requested.

## 5. Tests

- **pgTAP**: conversion math and FIFO valuation together, specifically with a fractional-bag case — e.g. 15 kg of wastage against a 50 kg pack converts to exactly 0.300 bags consumed at the correct FIFO cost; a raw-material case converting bags → kg using a non-default `bag_weight_kg`; a rejection path leaves `entered_quantity`/`entered_unit` recorded but no stock/FIFO effect, same as today.
- **vitest**: a pure kg↔bags conversion helper, both directions, including rounding/precision behavior at the 3-decimal boundary, and the "which unit is this item's default" helper.
- **e2e**: enter kg and see the bags preview (and the reverse) on the Wastage request dialog; same on Stock Adjustments; the stored/approved record shows both units correctly on the list, decide dialog, and Waiting for Me; an older record with no `entered_unit` still renders sanely (base-unit figure + its label, no broken "≈" text).

## 6. i18n — new strings, AO wording for your approval

- `kg` (unit, EN already universal; AO: **"kg"**, kept as-is — already a borrowed/understood unit in context, not translated to a descriptive phrase).
- `bags` → AO **"kuntaala"**, per your note.
- A bag-weight display string, e.g. "1 {unit} = {kg} kg" → AO draft: **"Kuntaala 1 = {kg} kg"**.
- A converted-preview string, e.g. "{entered} {unit} (≈ {converted} {otherUnit})" → AO draft: **"{entered} {unit} (≈ {converted} {otherUnit})"** — numerals and unit words only vary, the shape stays the same in both languages.
- A unit-selector label, e.g. "Unit" → AO draft: **"Madaallii"** (reused from the Company-Wide Reports "Metric" column label, same word fits "unit of measure" too) — flagging this reuse for your review in case a more specific word is preferred.
- Bag-weight field label on the raw-materials screen, e.g. "Bag weight (kg)" → AO draft: **"Ulfaatina Kuntaalaa (kg)"**.

All of the above are drafts; the final list (with every exact key) comes back for your approval at Stop 2, before merge — same as every round this session.

## 7. Process

DEV only throughout. New branch, full local checks (tsc, lint, i18n:check, vitest), pgTAP via CI's migration replay, e2e via CI. **Stop 1 = this document** (awaiting your approval). **Stop 2 = before merge**, with the final AO string list and a summary. No stop in between — once approved here, the build runs straight through to Stop 2.
