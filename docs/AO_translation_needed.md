# Afaan Oromoo translation needed

23 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.activateProductLabel` | Activate product | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.addProductLabel` | Add product | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.animalBreedTypeLabel` | Breed / type | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.animalCategoryLabel` | Animal category | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.animalStageLabel` | Stage | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.animalStageNoneNote` | This animal category has no growth stages. | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.bagWeightKgLabel` | Bag weight (kg) | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.bagWeightLockedNote` | Bag weight cannot change: this product already has recorded batches. | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.commissionManagementPerBagSoldLabel` | Management commission (ETB per bag sold) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.commissionSellerPerBagSoldLabel` | Seller commission (ETB per bag sold) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.deactivateProductLabel` | Deactivate product | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.descriptionKeyLabel` | Description key | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.editProductLabel` | Edit product | `app/(app)/main-management/products/products-list-client.tsx` |
| `app.incomeStatementSalesCommission` | Sales commission | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.nutrientAboveMaxLabel` | Above maximum | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.nutrientAdvisoryNote` | Advisory only -- a nutrient outside its target range never blocks saving or approving. | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.nutrientBelowMinLabel` | Below minimum | `app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.nutrientTargetMaxLabel` | Max | `app/(app)/formulas/nutrient-targets/nutrient-targets-client.tsx` |
| `app.nutrientTargetMinLabel` | Min | `app/(app)/formulas/nutrient-targets/nutrient-targets-client.tsx` |
| `app.nutrientTargetsTitle` | Nutrient targets | `app/(app)/formulas/nutrient-targets/nutrient-targets-client.tsx`<br>`app/(app)/formulas/nutrient-targets/page.tsx`<br>`app/(app)/formulas/[productId]/builder/formula-builder-client.tsx` |
| `app.salesCommissionSettings` | Sales commission | `app/(app)/main-management/settings/settings-form.tsx` |
| `formLabels.productName` | Product name | `app/(app)/main-management/products/products-list-client.tsx` |
| `menuMainManagement.products` | Products | `app/(app)/main-management/products/page.tsx` |
