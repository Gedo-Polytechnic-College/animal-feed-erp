# Afaan Oromoo translation needed

13 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.locationInTransit` | In transit | — |
| `app.locationUnderInvestigation` | Under investigation | — |
| `app.openingStockAlreadyRecorded` | Opening stock already recorded | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockFinishedGoodTitle` | Finished good opening stock | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockOnceOnlyNote` | Each material/bucket and each product/location can receive opening stock only once. To correct it afterward, use a stock adjustment. | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockRawMaterialTitle` | Raw material opening stock | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockReasonRequired` | A reason is required. | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `formLabels.location` | Location | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `formLabels.purchaseNo` | Purchase No. | `app/(app)/purchases/mine/my-purchases-client.tsx`<br>`app/(app)/purchases/purchases-list-client.tsx` |
| `formLabels.saleNo` | Sale No. | `app/(app)/sales/sales-history-client.tsx` |
| `formLabels.transferNo` | Transfer No. | `app/(app)/transfers/incoming/incoming-transfers-client.tsx`<br>`app/(app)/transfers/transfers-list-client.tsx` |
| `menuMainManagement.openingStock` | Opening Stock | `app/(app)/main-management/opening-stock/opening-stock-client.tsx`<br>`app/(app)/main-management/opening-stock/page.tsx` |
| `menuSeller.stock` | Stock | `app/(app)/stock/page.tsx` |
