# Afaan Oromoo translation needed

20 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.addSupplier` | Add supplier | `app/(app)/suppliers/suppliers-client.tsx` |
| `app.addWorker` | Add worker | `app/(app)/main-management/workers/workers-client.tsx` |
| `app.contactPerson` | Contact person | `app/(app)/suppliers/suppliers-client.tsx`<br>`app/(app)/suppliers/[id]/page.tsx` |
| `app.customerTypeBusiness` | Business | `app/(app)/customers/customer-form.tsx` |
| `app.customerTypeIndividual` | Individual | `app/(app)/customers/customer-form.tsx` |
| `app.duplicatePhoneBody` | Already used by: {names}. Save anyway? | `app/(app)/customers/customer-form.tsx` |
| `app.duplicatePhoneTitle` | This phone number is already in use | `app/(app)/customers/customer-form.tsx` |
| `app.editIngredient` | Edit ingredient | `app/(app)/ingredients/ingredient-form.tsx` |
| `app.editWorker` | Edit worker | `app/(app)/main-management/workers/workers-client.tsx` |
| `app.latestPriceLabel` | Latest price | `app/(app)/ingredients/ingredient-form.tsx`<br>`app/(app)/ingredients/ingredients-list-client.tsx` |
| `app.noIngredientsYet` | No ingredients yet | `app/(app)/ingredients/ingredients-list-client.tsx` |
| `app.noPurchaseHistoryYet` | No purchase history yet | `app/(app)/suppliers/[id]/page.tsx` |
| `app.noSuppliersYet` | No suppliers yet | `app/(app)/suppliers/suppliers-client.tsx` |
| `app.noTransactionsYet` | No transactions yet | `app/(app)/customers/[id]/page.tsx` |
| `app.noWorkersYet` | No workers yet | `app/(app)/main-management/workers/workers-client.tsx` |
| `app.pendingNoPurchasesYet` | Pending — no purchases yet | `app/(app)/ingredients/ingredient-form.tsx`<br>`app/(app)/ingredients/ingredients-list-client.tsx` |
| `app.priceSummaryTitle` | Price summary | `app/(app)/ingredients/ingredient-form.tsx` |
| `app.purchaseHistoryTitle` | Purchase history | `app/(app)/suppliers/[id]/page.tsx` |
| `app.unit` | Unit | `app/(app)/ingredients/ingredient-form.tsx`<br>`app/(app)/ingredients/ingredients-list-client.tsx` |
| `app.wacLabel` | WAC | `app/(app)/ingredients/ingredient-form.tsx`<br>`app/(app)/ingredients/ingredients-list-client.tsx` |
