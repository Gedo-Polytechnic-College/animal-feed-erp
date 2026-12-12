# Afaan Oromoo translation needed

26 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.incomeStatementStockAdjustmentNet` | Stock adjustment gains/losses | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementWastageLoss` | Wastage loss | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.leftoverKgLabel` | Leftover kg (partial bag) | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.lossOverLimitLabel` | Over normal loss | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.lossOverLimitNote` | Output loss is over the {n}% normal-loss limit — the batch is saved normally, flagged "Over normal loss". | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.noPendingWastageRequests` | No pending wastage requests | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.noWastageRecordsYet` | No wastage records yet | `app/(app)/wastage/wastage-list-client.tsx` |
| `app.normalLossPercentLabel` | Normal production loss limit (%) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.outputKgLabel` | Output kg | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.outputLossLabel` | Output loss | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.productionSettings` | Production | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.quantityLabel` | Quantity | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx`<br>`app/(app)/wastage/request-wastage-dialog.tsx`<br>`app/(app)/wastage/wastage-list-client.tsx` |
| `app.requestWastageLabel` | Record wastage | `app/(app)/wastage/wastage-list-client.tsx` |
| `app.varianceLimitPercentLabel` | Ingredient variance warning limit (%) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.wastageDecisionDialogBody` | Record this decision. Approving writes off the quantity at FIFO cost. | `app/(app)/wastage/decide-wastage-dialog.tsx` |
| `app.wastageDecisionRecorded` | Decision recorded | `app/(app)/wastage/decide-wastage-dialog.tsx` |
| `app.wastageReason.expired` | Expired | — |
| `app.wastageReason.moisture_mould` | Moisture / mould | — |
| `app.wastageReason.other` | Other | — |
| `app.wastageReason.rodents_pests` | Rodents / pests | — |
| `app.wastageReason.torn_bag` | Torn bag | — |
| `app.wastageRequestDialogBody` | Record a wastage write-off for User 5 to approve. | `app/(app)/wastage/request-wastage-dialog.tsx` |
| `app.wastageRequestSubmitted` | Wastage request submitted | `app/(app)/wastage/request-wastage-dialog.tsx` |
| `app.wastageRequestsTabLabel` | Wastage requests | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `menuProduction.wastage` | Wastage | `app/(app)/wastage/page.tsx`<br>`app/(app)/wastage/request-wastage-dialog.tsx` |
| `menuSeller.wastage` | Wastage | — |
