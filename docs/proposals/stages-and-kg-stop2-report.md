# Stop 2 report — Product stages + FG kg display

Branch: `feat/product-stages-and-fg-kg-display` (DEV only; nothing pushed to Supabase DEV yet)
Spec: `docs/proposals/stages-and-kg.md`, approved per the user's final message quoted at the top of that doc.
Status: **CI green (pgTAP + full e2e), all local checks green. Awaiting merge approval.**

## What shipped

**Part 1 — animal stages (migration `0152_animal_stage_additions.sql`, data-only):**
- Added `chicken_pullet` (display_order 3), `cattle_lactating` (1), `cattle_fattening` (2), `sheep_goat_fattening` (1).
- Renumbered chicken's existing stages for lifecycle order: starter 1, grower 2, pullet 3, layer 4, finisher 5 (display_order only — codes/labels/product references untouched).
- Fixed a `label_om` display gap in Products/Nutrition screens (new `lib/i18n/localized-label.ts` helper).

**Part 2 — kg alongside bags everywhere, with the approved Sales/Orders/Transfers quick-pick UX (migration `0153_fg_quantity_display_pack_kg.sql` + app code):**
- New `FgQuantityBagsInput` (entry) and `FgQuantityDisplay`/`FgQuantityDisplayClient` (display-only) components.
- Sales, Customer Orders, Transfers-send: kg entry that doesn't resolve to a whole number of bags blocks Submit and offers two whole-bag quick-pick buttons either side (never silently rounds) — option B, as approved.
- Production batch output, Opening stock: fractional bags allowed straight through — option C, as approved.
- `pack_kg` threaded through `fg_stock_summary`, low-stock, Company-Wide Reports, and ~13 display-only screens (dashboard, finished-goods, stock, reports, transfers lists/detail, sales detail, batches list/detail, stock-settings).

## Final AO strings

From `0152_animal_stage_additions.sql`:

| code | label_en | label_om |
|---|---|---|
| `chicken_pullet` | Pullet | Lukkuu Dargaggoo |
| `cattle_lactating` | Lactating | Sa'a Aannan Kennitu |
| `cattle_fattening` | Fattening | Furdisuu |
| `sheep_goat_fattening` | Fattening | Furdisuu |

From `messages/overrides.om.json` (new kg-display keys, mirrored in `en.json`):

| key | en | om |
|---|---|---|
| `app.quantityEqualsLabel` | `{primary} {primaryUnit} (= {secondary} {secondaryUnit})` | same shape |
| `app.notWholeNumberOfBagsLabel` | `{kg} kg is not a whole number of bags` | `Kg {kg} kuntaala guutuu hin taane` |
| `app.wholeBagsOptionLabel` | `{bags} bags ({kg} kg)` | `Kuntaala {bags} (kg {kg})` |

`npm run i18n:translation-doc` reports **0 pending AO translations**.

## CI history (this is the part worth reading closely)

Three bugs were found and fixed after the first green pgTAP run — all through CI, not guesswork:

1. **Migration order bug** (`1a19ec9`): `0153` first inserted `pack_kg` mid-list in `fg_stock_summary`'s `create or replace view`. Postgres only allows *appending* columns, not inserting — it read the insert as renaming every later column (`42P16`). Fixed by moving `pack_kg` to the end of the SELECT list.
2. **Render loop in `FgQuantityBagsInput`** (`d4632a3`) — the real one. Two consecutive full e2e runs failed the *same* cluster of tests (seller partial-payment, production batch/transfer-send, business-day's transfer step) — every one of them fills the bags field this component replaced. Cause: the component's "notify parent" effect depended on `onBagsChange`, and Sales/Transfers pass a fresh inline closure every render (`(bags) => updateLine(i, {...})`). That re-fired the effect on *every* render regardless of user action, each firing updated parent state, which produced a new closure, which fired again — an infinite render loop that pegged the tab and, under CI's 2 shared workers, starved sibling tests too. Fixed with a ref that always holds the latest callback outside the dependency array, so the effect only fires when the resolved value itself changes.
3. **Zero-value bug** (`1eb53ce`): `hasValue` required `parsed > 0`, so typing `"0"` — a real, legitimate production-batch output (a total-loss batch, exercised by `business-day.spec.ts`'s own variance/loss demo steps) — resolved to `null` and left Save disabled. Fixed to `>= 0`; Sales/Orders/Transfers already guard `bags > 0` in their own submit conditions, so this doesn't let a zero-bag sale through.
4. One of my own new e2e tests (`fg-kg-display.spec.ts`) hardcoded a product name assuming it always has an approved formula on the batch-output page — not guaranteed in every seeded environment. Fixed (`2fd5b1e`) to use whichever product the page defaults to, with the same "No formula yet" skip guard `production.spec.ts`'s own tests use, and a kg value whose fractional part can never land on a whole bag count for any real pack weight — so the test no longer needs to know which product that is.

Final CI run (`51117507007`, commit `1eb53ce`): **pgTAP 3m30s green, e2e 13m20s green** — 2 unrelated flakes (both passed on retry #1): the pre-existing, already-documented `cross-cutting.spec.ts:65` formula-role-check flake, and one one-off `messages.spec.ts:41` flake (neither file touched this branch).

## Local checks (all green)
`npx tsc --noEmit`, `npm run lint`, `npm run i18n:check`, `npx vitest run` (318/318), `npm run i18n:translation-doc` (0 pending).

## Not yet done (needs your explicit OK, per `CLAUDE.md`)
- Migrations `0152`/`0153` have **not** been pushed to the DEV Supabase project (`ipycqsamyzfhtiwdcrfh`). Will show the ref from `supabase/.temp/project-ref` and ask before any `db push`.
- Branch not yet merged to `main` — **Stop 2, waiting for your go-ahead.**

## Commits on this branch
```
72188df feat(products): add pullet/lactating/fattening stages; fix label_om display gap
5e4d418 feat(finished-goods): kg alongside bags, with a whole-bag quick-pick on entry
1a19ec9 fix(migrations): append pack_kg at the end of fg_stock_summary, not mid-list
2fd5b1e fix(e2e): don't hardcode a product with no guaranteed approved formula
d4632a3 fix(fg-quantity-bags-input): stop a render loop when the parent passes an inline onBagsChange
1eb53ce fix(fg-quantity-bags-input): accept 0 as a real entered value
```
