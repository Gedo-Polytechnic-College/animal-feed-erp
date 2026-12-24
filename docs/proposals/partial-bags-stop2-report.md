# Stop 2 report — Partial bags (Sales, Customer Orders, Transfers)

Branch: `feat/partial-bags` (DEV only; nothing pushed to Supabase DEV yet)
Spec: `docs/proposals/partial-bags.md`, approved per the user's answers to its section 5.
Status: **CI green twice in a row (pgTAP + full e2e + all 8 tutorial videos, including the updated 03-seller). Awaiting merge approval.**

## What shipped

- Deleted `FgQuantityBagsInput`'s `allowFractionalBags` prop — fractional bags now
  always resolve immediately everywhere (Sales, Customer Orders, Transfers-send,
  Production batch output, Opening stock). Added an optional `minKg` prop, applied
  only to Sales/Orders/Transfers-send, that rejects (with an inline message) any
  nonzero amount under 1 kg — not applied to batch output/opening stock, where 0 is
  a real value.
- One confirm-before-submit dialog per form ("Partial bag: {kg} kg ({bags} bags).
  Continue?"), listing every partial-bag line, reusing the `Dialog` pattern already
  in `new-sale-client.tsx`.
- **Migration `0157_partial_bags_minimum_1kg.sql`**: server-side 1 kg minimum in
  `save_sale`, `create_customer_order`, `send_transfer` — the same rule the client
  enforces, so a direct RPC call can't bypass it. New pgTAP coverage in each RPC's
  existing test file (`024`, `026`, `032`).
- Commission unchanged — `sale_commission_events()` already sums `bags * rate`, so
  it was already proportional to a fractional bag with no code change needed.
- Retired the dead `notWholeNumberOfBagsLabel`/`wholeBagsOptionLabel` i18n keys and
  the `wholeBagQuickPicks` helper; added `belowMinimumOrderLabel`/
  `partialBagConfirmTitle`/`partialBagConfirmLabel` (en + om, including overrides).
- Updated the `03-seller` tutorial (scenes 6/7/10, narration, docs) to show a 537 kg
  entry resolving immediately to 10.74 bags and the new confirm dialog, instead of
  the removed whole-bag quick-pick demo — regenerated via `npm run tutorials:audio`
  and `npm run tutorials:narration-docs`.

## New i18n strings

| key | en | om |
|---|---|---|
| `app.belowMinimumOrderLabel` | `Minimum order is {minKg} kg` | `Hangi gad aanaa kg {minKg} ta'uu qaba` |
| `app.partialBagConfirmTitle` | `Partial bag` | `Kuntaala Guutuu Hin Taane` |
| `app.partialBagConfirmLabel` | `Partial bag: {kg} kg ({bags} bags). Continue?` | `Kuntaala guutuu hin taane: kg {kg} (kuntaala {bags}). Itti fufuu?` |

Om strings are a reasonable draft, not yet reviewed by a native speaker — flagging
per this session's own standing practice, same as every other om string added this
session.

## CI history

Two full CI runs, both green, no bugs found in between (unlike the videos branch,
nothing needed fixing here):

1. `51519422084` — migration-replay + pgTAP (including the new minimum-1kg tests)
   and e2e (including the new partial-bag dialog/minimum-rejection tests) both
   green, before the tutorial-videos merge.
2. `51522435382` — after merging `main` (bringing in the now-merged tutorial-videos
   work) and updating `03-seller.ts`: migration-replay + pgTAP green again, **all 8
   tutorial videos recorded successfully including the updated 03-seller**, e2e
   green again.

## Local checks (all green)
`npx tsc --noEmit`, `npm run lint`, `npm run i18n:check`, `npx vitest run` (315/315).

## Not yet done (needs your explicit OK, per `CLAUDE.md`)
- Migration `0157` has **not** been pushed to the DEV Supabase project
  (`ipycqsamyzfhtiwdcrfh` — confirmed from `supabase/.temp/project-ref`). Will ask
  before any `db push`.
- Branch not yet merged to `main` — **Stop 2, waiting for your go-ahead.**

## Commits unique to this branch (excluding the merged-in tutorial-videos history)
```
d9a3e4b docs(proposals): add the approved partial-bags plan
b35d288 feat(partial-bags): allow partial bags in Sales, Customer Orders and Transfers
1d32998 Merge remote-tracking branch 'origin/main' into feat/partial-bags
7e7ab72 docs(tutorials): update 03-seller for partial bags, drop the whole-bag quick-pick demo
```
