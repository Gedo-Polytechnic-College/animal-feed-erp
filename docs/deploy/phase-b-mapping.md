# Phase B mapping — read-only report

Queried production (`ijpdskojvjrmsvujudqn`) directly via the service-role key, read-only
(`select` only — no row was written, updated, or deleted on production by this report).
CLI is now re-linked to DEV (`ipycqsamyzfhtiwdcrfh`), confirmed via
`cat supabase/.temp/project-ref`.

## 1. The 7 products vs. your 7-item list

| Production name | EN caption | OM caption | Category | Stage | pack_kg | Approved formula? |
|---|---|---|---|---|---|---|
| Horii Aannii | Dairy cattle feed | Nyaata Sa'a Aannan | Cattle | — | 50 | **No** (draft only) |
| Horii Foonii | Beef cattle feed | Nyaata Sa'a Foonii | Cattle | — | 50 | **No** |
| Hoolaa fi Re'ee | Sheep and goat feed | Nyaata Hoolaa fi Re'ee | Sheep & goat | — | 50 | **No** |
| Lukkuu Jalqabdootaa | Poultry starter feed | Nyaata Lukkuu Jalqabaa | Chicken | Starter | 50 | Yes |
| Lukkuu Guddattootaa | Poultry grower feed | Nyaata Lukkuu Guddachaa Jiru | Chicken | Grower | 50 | Yes |
| Lukkuu Killee (Hanqaaquu) | Layer feed | Nyaata Lukkuu Hanqaaquu | Chicken | Layer | 50 | Yes |
| Lukkuu Foonii | Broiler feed | Nyaata Lukkuu Foonii | Chicken | Finisher | 50 | Yes |

Mapped against your 7-item list:

| Your name | Matches | Flag |
|---|---|---|
| Starter Feed | Lukkuu Jalqabdootaa | — |
| Pullet Feed | **none** | **Gap.** `animal_stages` has a `chicken_pullet` row (added this session), but no *product* uses it — `products` is a hardcoded, exactly-7-row table (migration `0010`, enforced by a trigger that blocks insert/update/delete of the table itself beyond those 7). Adding an 8th product for Pullet Feed is a schema/business decision, not something this report should do — flagging it, not fixing it. |
| Broiler/Grower Feed | **two** candidates, not one | Production tracks these as two separate SKUs: Lukkuu Guddattootaa (stage Grower) and Lukkuu Foonii (stage Finisher, captioned "Broiler feed"). If your company treats "Broiler/Grower" as a single feed, this is a naming/grouping mismatch worth resolving explicitly — which one (or both) did you mean? |
| Layer Feed | Lukkuu Killee (Hanqaaquu) | — |
| Sheep & Goat Feed | Hoolaa fi Re'ee | matches by category, but has no approved formula yet |
| Dairy Feed | Horii Aannii | matches by category, but formula is still a **draft** (per `0089`'s own comment: "premix to be decided by the Formula Manager") |
| Beef Fattening Feed | Horii Foonii | matches by category, but its `animal_stage_code` is still **unset** — the `cattle_fattening` stage added this session (migration `0152`) was never assigned to this product, and it has no approved formula either |

## 2. Raw materials: production vs. your opening list

**Exact or clear-rename matches (11):** Maize, Groundnut cake, Limestone, Wheat bran,
Wheat middling, Salt, DC Phosphate ↔ `Dicalcium phosphate`, Lysine ↔ `L-Lysine HCl`,
Layer premix, DL Methionine ↔ `DL-methionine`, Meat bone ↔ `Meat and bone meal`.

**On your list, missing from production (3, plus one split):**
- **Raize/rice husk** — no equivalent raw material exists on production at all.
- **Grower premix** — not present (production only has `Starter premix` and `Layer premix`).
- **Finisher premix** — not present either.
- **Soybean chicken / Soybean cattle** — your list splits soybean meal by use; production has
  one undifferentiated `Soybean meal` raw material, used by every chicken formula with no
  chicken/cattle distinction.

**On production, not on your list (2):**
- **Starter premix** — used in 3 of the 4 approved formulas (see section 3).
- **Noug cake** — used in the Layer formula (13% of it — not a small amount).

## 3. Formula cost per kg / per 50 kg bag

Using your prices (ETB/kg): Maize 60, Groundnut cake 67, Limestone 10, Wheat bran 46,
Wheat middling 49, Salt 19, DC Phosphate 360, Lysine 450, Layer premix 460, DL Methionine
1000, Meat bone 97. **Soybean meal priced at 97 (your "Soybean chicken" figure)** — every
approved formula using it is a chicken feed, none use it for cattle, so this is the
correct one of your two soybean prices to apply here; flagging the choice rather than
silently picking one.

**Only 4 of the 7 products have an approved formula to cost** (Horii Aannii, Horii
Foonii, and Hoolaa fi Re'ee have none — see section 1):

| Product | Priced-ingredients subtotal (ETB/kg) | Per 50 kg bag (ETB) | Unpriced ingredient | % of formula with no price |
|---|---|---|---|---|
| Lukkuu Jalqabdootaa (Starter) | 72.91 | 3,645.50 | Starter premix | 0.5% |
| Lukkuu Guddattootaa (Grower) | 64.82 | 3,241.20 | Starter premix | 0.5% |
| Lukkuu Killee (Layer) | 56.01 | 2,800.35 | **Noug cake** | **13.0%** |
| Lukkuu Foonii (Finisher/Broiler) | 72.91 | 3,645.50 | Starter premix | 0.5% |

**Every single approved formula has at least one ingredient your price list doesn't
cover** — these subtotals are real but incomplete, not the true cost per kg. The Layer
formula is the one to resolve first: 13% of it (Noug cake) is unpriced, which is too large
a share to treat as a rounding gap. The other three only need a price for "Starter
premix" (0.5% each) to be complete.

## Not done by this report

No row was inserted, updated, or deleted on production. No decision was made on your
behalf — the Pullet Feed gap, the Broiler/Grower ambiguity, the soybean price choice, and
the two unpriced ingredients are all flagged for you to resolve, not resolved here.
