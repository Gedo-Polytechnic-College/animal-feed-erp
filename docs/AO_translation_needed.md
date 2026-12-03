# Afaan Oromoo translation needed

57 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.adminOverrideNote` | You created this purchase — completing it yourself is recorded as an Admin override. | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.approvalsTitle` | Approvals | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.chooseApprovedResolution` | Choose an approved resolution | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `app.correctedCopyOfLabel` | Corrected copy of | `app/(app)/purchases/purchase-form.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.deliveryClosedNote` | Delivery closed — no more deliveries expected | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.deliveryClosedReasonLabel` | Closing reason | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.myPurchasesDraftsTab` | Drafts | `app/(app)/purchases/mine/my-purchases-client.tsx` |
| `app.myPurchasesRejectedTab` | Rejected | `app/(app)/purchases/mine/my-purchases-client.tsx` |
| `app.myPurchasesWaitingTab` | Waiting for User 5 | `app/(app)/purchases/mine/my-purchases-client.tsx` |
| `app.noApprovedResolutionYet` | No approved resolution yet | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `app.noMovementsInPeriod` | No movements in this period | `app/(app)/raw-materials/stock/[id]/page.tsx` |
| `app.noPayablesYet` | Nothing owed to suppliers yet | `app/(app)/main-management/purchases/payables/page.tsx` |
| `app.noPurchasesWaitingForYou` | Nothing is waiting for your approval | `app/(app)/dashboard/page.tsx`<br>`app/(app)/main-management/purchases/joint-approval/page.tsx`<br>`app/(app)/main-management/purchases/purchase-management-client.tsx`<br>`app/(app)/purchases/mine/my-purchases-client.tsx`<br>`app/(app)/purchases/purchases-list-client.tsx`<br>`app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `app.noRawMaterialStockYet` | No raw materials yet | `app/(app)/raw-materials/stock/raw-material-stock-client.tsx` |
| `app.noReceiptsYet` | No receipts recorded yet | `app/(app)/purchases/[id]/purchase-detail-client.tsx`<br>`app/(app)/raw-materials/receipts/page.tsx` |
| `app.noResolutionsYet` | No resolution proposed yet | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.payablesTitle` | Supplier Payables | `app/(app)/main-management/purchases/payables/page.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.paymentRecordedByMainManagement` | Payment is recorded by Main Management only. | `app/(app)/purchases/purchase-form.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.purchasesWaitingForYou` | Purchases waiting for you | `app/(app)/dashboard/page.tsx` |
| `app.receiptTab` | Receipt | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `app.receiptsTitle` | Receipts | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.resolutionAcceptUnderCorrected` | Accept under a corrected purchase | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.resolutionPartialReturnPartialAccept` | Partial return + partial acceptance | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.resolutionReturnToSupplier` | Return to supplier | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.resolutionWriteOffLoss` | Write off as a loss | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.resolutionsTitle` | Resolutions | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `app.returnToSupplierTab` | Return to supplier | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `app.selfApprovalBlockedNote` | Nobody may approve their own purchase. | `app/(app)/purchases/purchase-form.tsx` |
| `app.stockLedgerTitle` | Stock ledger | `app/(app)/raw-materials/stock/[id]/page.tsx` |
| `buttonsAndActions.closeDelivery` | Close delivery | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.createCorrectedCopy` | Create corrected copy | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.createPurchase` | Create purchase | `app/(app)/dashboard/page.tsx`<br>`app/(app)/purchases/page.tsx` |
| `buttonsAndActions.decide` | Decide | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.proposeCloseDelivery` | Propose closing delivery | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.proposeResolution` | Propose resolution | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.recordReceipt` | Record receipt | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx`<br>`app/(app)/raw-materials/receipts/page.tsx` |
| `buttonsAndActions.recordReturn` | Record return | `app/(app)/raw-materials/receipts/new/record-receipt-client.tsx` |
| `buttonsAndActions.recordSupplierPayment` | Record supplier payment | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `buttonsAndActions.saveDraft` | Save draft | `app/(app)/purchases/purchase-form.tsx` |
| `buttonsAndActions.submitAndApprove` | Submit and approve | `app/(app)/purchases/purchase-form.tsx` |
| `formLabels.acceptedQuantity` | Accepted quantity (kg) | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.amountOwed` | Amount owed | `app/(app)/main-management/purchases/payables/page.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.amountPaid` | Amount paid | `app/(app)/main-management/purchases/payables/page.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.approvalStatus` | Approval status | `app/(app)/main-management/purchases/purchase-management-client.tsx`<br>`app/(app)/purchases/mine/my-purchases-client.tsx`<br>`app/(app)/purchases/purchases-list-client.tsx`<br>`app/(app)/raw-materials/receipts/new/record-receipt-client.tsx`<br>`app/(app)/raw-materials/receipts/page.tsx`<br>`app/(app)/suppliers/[id]/page.tsx` |
| `formLabels.balanceOwed` | Balance owed | `app/(app)/main-management/purchases/payables/page.tsx`<br>`app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.bucket` | Bucket | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.correctedPurchase` | Corrected purchase | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.paymentReference` | Payment reference | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.proposedQuantity` | Proposed quantity (kg) | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.receivedQuantity` | Received quantity (kg) | `app/(app)/purchases/[id]/purchase-detail-client.tsx`<br>`app/(app)/raw-materials/receipts/new/record-receipt-client.tsx`<br>`app/(app)/raw-materials/receipts/page.tsx` |
| `formLabels.resolutionType` | Resolution type | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `formLabels.role` | Role | `app/(app)/purchases/[id]/purchase-detail-client.tsx` |
| `statusLabels.advance` | Supplier advance | — |
| `statusLabels.fullyReceived` | Fully received | — |
| `statusLabels.notReceived` | Not received | — |
| `statusLabels.partlyReceived` | Partly received | — |
| `statusLabels.refundDue` | Refund due from supplier | — |
