# Afaan Oromoo translation needed

9 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.locationHeldNotAvailable` | Held (not available) | `app/(app)/finished-goods/page.tsx` |
| `app.noOverLimitBatches` | No over-limit batches | `app/(app)/dashboard/page.tsx`<br>`app/(app)/reports/page.tsx` |
| `app.notificationBatchOverLimitBody` | A production batch was saved over the variance limit | — |
| `app.openingStockUnitCostLabel` | Unit cost (per kg) | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockUnitCostRequired` | A unit cost is required to record available opening stock (it seeds this material's first FIFO cost layer). | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.overLimitBatchesRecentTitle` | Over-limit batches (last 7 days) | `app/(app)/dashboard/page.tsx` |
| `app.overLimitBatchesTitle` | Over-limit batches | `app/(app)/reports/page.tsx` |
| `app.varianceOverLimitNote` | One or more ingredients are over the {n}% variance limit — the batch is saved and released immediately, flagged "Over limit". | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.varianceStatus.over_limit` | Over limit | `app/(app)/dashboard/page.tsx` |
