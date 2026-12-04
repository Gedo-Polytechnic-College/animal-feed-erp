# Afaan Oromoo translation needed

62 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.actualKgLabel` | Actual kg | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.addNutrientTypeTitle` | Add a nutrient type | `app/(app)/formulas/nutrition/nutrition-client.tsx` |
| `app.adminOverrideApprovalNote` | Reason for approving as Main Management | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.approvedByOnLabel` | Approved by {who} on {when} | `app/(app)/formulas/[productId]/page.tsx` |
| `app.approvedByOnLabelShort` | Approved by / on | `app/(app)/formulas/versions/versions-client.tsx` |
| `app.approvedVersionLabel` | Approved v{n} | `app/(app)/formulas/formulas-list-client.tsx`<br>`app/(app)/formulas/[productId]/page.tsx` |
| `app.bagsExpectedLabel` | Bags expected | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.bagsLabel` | Bags | `app/(app)/finished-goods/page.tsx` |
| `app.bagsPlannedLabel` | Bags planned | `app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.bagsProducedLabel` | Bags produced | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/page.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.bagsShortfallReasonLabel` | Reason for fewer bags | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.chooseProductLabel` | Choose a product | `app/(app)/formulas/product-picker-client.tsx` |
| `app.continueEditingDraft` | Continue editing draft | `app/(app)/formulas/[productId]/page.tsx` |
| `app.costsPendingConfirmationNote` | Costing method pending confirmation — shown for comparison only. | `app/(app)/formulas/cost-analysis/page.tsx` |
| `app.createNewVersion` | Create new version | `app/(app)/formulas/[productId]/page.tsx` |
| `app.currentWacLabel` | Current WAC | `app/(app)/formulas/cost-analysis/cost-analysis-client.tsx` |
| `app.draftWaitingLabel` | Draft v{n} is waiting to be finished and approved. | `app/(app)/formulas/[productId]/page.tsx` |
| `app.draftsWaitingCount` | {n} draft(s) waiting | `app/(app)/dashboard/page.tsx` |
| `app.draftsWaitingLabel` | Drafts waiting on you | `app/(app)/dashboard/page.tsx` |
| `app.expectedKgLabel` | Expected kg | `app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.formulaApprovalConfirmBody` | Approving locks this version's percentages and freezes its cost snapshot. | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.formulaStatusLabel` | Formula status | `app/(app)/finished-goods/page.tsx`<br>`app/(app)/formulas/formulas-list-client.tsx`<br>`app/(app)/formulas/versions/versions-client.tsx`<br>`app/(app)/production/batches/page.tsx` |
| `app.formulaTotalMustBe100` | The total must be exactly 100% before this can be approved. | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.inclusionPercentLabel` | Inclusion % | `app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/formulas/cost-analysis/cost-analysis-client.tsx`<br>`app/(app)/formulas/[productId]/builder/formula-builder-client.tsx`<br>`app/(app)/formulas/[productId]/page.tsx` |
| `app.ingredientsUsedLabel` | Ingredients used | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.kanDaakuLabel` | Kan Daaku | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.kanWaliitiMakuLabel` | Kan Waliiti Maku | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.latestPriceAtApprovalLabel` | Latest price at approval | `app/(app)/formulas/cost-analysis/cost-analysis-client.tsx` |
| `app.leaveBlankUnknown` | Leave blank if unknown | `app/(app)/formulas/nutrition/nutrition-client.tsx`<br>`app/(app)/ingredients/ingredient-form.tsx` |
| `app.locationHeldNotAvailable` | Held (variance) | `app/(app)/finished-goods/page.tsx` |
| `app.locationProductionArea` | Production area | `app/(app)/finished-goods/page.tsx` |
| `app.locationSellerWarehouse` | Seller warehouse | `app/(app)/finished-goods/page.tsx` |
| `app.machinesUsedLabel` | Machines used | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.noBatchesYet` | No batches recorded yet | `app/(app)/production/batches/page.tsx` |
| `app.noDraftsWaiting` | No drafts waiting | `app/(app)/dashboard/page.tsx` |
| `app.noFinishedGoodsYet` | No finished goods yet | `app/(app)/finished-goods/page.tsx` |
| `app.noFormulaYet` | No formula yet | `app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/formulas/cost-analysis/cost-analysis-client.tsx`<br>`app/(app)/formulas/formulas-list-client.tsx`<br>`app/(app)/formulas/versions/versions-client.tsx`<br>`app/(app)/formulas/[productId]/page.tsx`<br>`app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.noLabel` | No | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.noVariancesPending` | No variances pending | `app/(app)/dashboard/page.tsx` |
| `app.nutrientCodeLabel` | Code | `app/(app)/formulas/nutrition/nutrition-client.tsx` |
| `app.nutrientLabelLabel` | Label | `app/(app)/formulas/nutrition/nutrition-client.tsx` |
| `app.nutrientTypeAdded` | Nutrient type added | `app/(app)/formulas/nutrition/nutrition-client.tsx` |
| `app.productLabel` | Product | `app/(app)/finished-goods/page.tsx`<br>`app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/formulas/formulas-list-client.tsx`<br>`app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/page.tsx` |
| `app.totalLabel` | Total | `app/(app)/finished-goods/page.tsx`<br>`app/(app)/formulas/batch-scaling/batch-scaling-client.tsx`<br>`app/(app)/formulas/[productId]/builder/formula-builder-client.tsx`<br>`app/(app)/formulas/[productId]/page.tsx` |
| `app.varianceCommentLabel` | Comment | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.varianceDecisionConfirmBody` | This records your decision. Approving releases the held bags; rejecting leaves them held until a separate documented resolution. | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.varianceDecisionRecorded` | Decision recorded | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.varianceDecisionTitle` | Variance decision | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.varianceHoldsTitle` | Held for variance | `app/(app)/dashboard/page.tsx`<br>`app/(app)/finished-goods/page.tsx` |
| `app.varianceLabel` | Variance | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.varianceOverLimitNote` | One or more ingredients are over the {n}% variance limit — bags will be held pending approval. | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.varianceStatus.ok` | OK | — |
| `app.varianceStatus.variance_approved` | Variance approved | — |
| `app.varianceStatus.variance_pending` | Variance pending | `app/(app)/dashboard/page.tsx` |
| `app.varianceStatus.variance_rejected` | Variance rejected — held | — |
| `app.versionLabel` | Version | `app/(app)/formulas/versions/versions-client.tsx` |
| `app.wacAtApprovalLabel` | WAC at approval | `app/(app)/formulas/cost-analysis/cost-analysis-client.tsx` |
| `app.workersOnThisBatchLabel` | Workers on this batch | `app/(app)/production/batches/new/new-batch-client.tsx`<br>`app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `app.yesLabel` | Yes | `app/(app)/production/batches/[id]/batch-detail-client.tsx` |
| `buttonsAndActions.add` | Add | `app/(app)/formulas/nutrition/nutrition-client.tsx` |
| `buttonsAndActions.remove` | Remove | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `statusLabels.draft` | Draft | `app/(app)/formulas/formulas-list-client.tsx`<br>`app/(app)/formulas/[productId]/page.tsx` |
