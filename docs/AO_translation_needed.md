# Afaan Oromoo translation needed

106 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.activePricesTitle` | Active prices | `app/(app)/prices/price-management-client.tsx` |
| `app.adjustmentDecisionDialogBody` | Record this decision. Approving posts the adjustment against the live balance. | `app/(app)/stock-adjustments/decide-adjustment-dialog.tsx` |
| `app.adjustmentDecisionRecorded` | Decision recorded | `app/(app)/stock-adjustments/decide-adjustment-dialog.tsx` |
| `app.adjustmentRequestDialogBody` | Request a stock count adjustment for User 5 to approve. | `app/(app)/stock-adjustments/request-adjustment-dialog.tsx` |
| `app.adjustmentRequestSubmitted` | Adjustment request submitted | `app/(app)/stock-adjustments/request-adjustment-dialog.tsx` |
| `app.adjustmentRequestsTabLabel` | Adjustment requests | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.adminOverrideLabel` | Admin override | `app/(app)/prices/history/page.tsx`<br>`app/(app)/prices/price-management-client.tsx` |
| `app.adminOverrideReasonBody` | You proposed this price yourself. Give a reason to activate it as an Admin override. | `app/(app)/prices/decide-price-dialog.tsx` |
| `app.amountReceivedLabel` | Amount | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/receive-payment-dialog.tsx`<br>`app/(app)/sales/[id]/record-refund-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.amountRefundedLabel` | Refunded | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.bagsHandedOverLabel` | Bags were already handed over to the customer | `app/(app)/sales/[id]/request-void-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.bagsReturnedLabel` | Bags returned | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.cancelAndReturnConfirmBody` | This cancels the transfer and returns the full quantity to the production area. It never creates or removes a bag. | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.cancelAndReturnLabel` | Cancel and return | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.cancelAndReturnOnlyNote` | The only decision is to cancel the transfer and return the bags to the production area. A real shortage is fixed separately with a stock adjustment. | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.conditionDamaged` | Damaged | `app/(app)/sales/[id]/record-return-dialog.tsx` |
| `app.conditionFitForResale` | Fit for resale | `app/(app)/sales/[id]/record-return-dialog.tsx` |
| `app.confirmReceiptBody` | Confirm whether the bags received match the transfer exactly. | `app/(app)/transfers/confirm-receipt-dialog.tsx` |
| `app.confirmReceiptTitle` | Confirm receipt | `app/(app)/transfers/confirm-receipt-dialog.tsx`<br>`app/(app)/transfers/incoming/incoming-transfers-client.tsx` |
| `app.countDoesNotMatchLabel` | Count does not match | `app/(app)/transfers/confirm-receipt-dialog.tsx` |
| `app.countMatchesLabel` | Count matches | `app/(app)/transfers/confirm-receipt-dialog.tsx` |
| `app.countNoteLabel` | How it was counted | `app/(app)/stock-adjustments/request-adjustment-dialog.tsx` |
| `app.countedQuantityLabel` | Counted quantity | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx`<br>`app/(app)/stock-adjustments/request-adjustment-dialog.tsx`<br>`app/(app)/stock-adjustments/stock-adjustments-list-client.tsx` |
| `app.daysOutstandingLabel` | Days outstanding | `app/(app)/customers/debts/page.tsx`<br>`app/(app)/customers/[id]/page.tsx`<br>`app/(app)/customers/[id]/sales-ledger-client.tsx` |
| `app.decisionReasonLabel` | Decision reason | `app/(app)/sales/[id]/sale-detail-client.tsx`<br>`app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.deliveryTitle` | Delivery | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.destinationLabel` | Destination | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.directPaymentNoteLabel` | Note on the direct payment | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.driverNameLabel` | Driver name | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.driverPaidByCompany` | Company | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.driverPaidByCustomerDirect` | Customer paid driver directly | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.driverPaidByLabel` | Who pays the driver | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.driverPhoneLabel` | Driver phone | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.findingsLabel` | Findings | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.findingsRecorded` | Findings recorded | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.hasDeliveryLabel` | This sale includes a delivery | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.itemTypeLabel` | Item type | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx`<br>`app/(app)/stock-adjustments/request-adjustment-dialog.tsx`<br>`app/(app)/stock-adjustments/stock-adjustments-list-client.tsx` |
| `app.location.production_area` | Production area | — |
| `app.location.seller_warehouse` | Seller warehouse | — |
| `app.noActivePricesYet` | No active prices yet | `app/(app)/prices/price-management-client.tsx` |
| `app.noAdjustmentRequestsYet` | No adjustment requests yet | `app/(app)/stock-adjustments/stock-adjustments-list-client.tsx` |
| `app.noIncomingTransfers` | No incoming transfers | `app/(app)/dashboard/page.tsx`<br>`app/(app)/transfers/incoming/incoming-transfers-client.tsx` |
| `app.noOpenTransferCases` | No open transfer cases | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.noOutstandingDebts` | No outstanding debts | `app/(app)/customers/debts/page.tsx`<br>`app/(app)/dashboard/page.tsx` |
| `app.noPendingAdjustmentRequests` | No pending adjustment requests | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.noPendingPriceProposals` | No pending price proposals | `app/(app)/prices/price-management-client.tsx` |
| `app.noPriceHistoryYet` | No price history yet | `app/(app)/prices/history/page.tsx` |
| `app.noSalesYet` | No sales yet | `app/(app)/sales/page.tsx` |
| `app.noTransfersYet` | No transfers yet | `app/(app)/transfers/page.tsx` |
| `app.paymentMethodBankTransfer` | Bank transfer | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/receive-payment-dialog.tsx`<br>`app/(app)/sales/[id]/record-refund-dialog.tsx` |
| `app.paymentMethodCash` | Cash | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/receive-payment-dialog.tsx`<br>`app/(app)/sales/[id]/record-refund-dialog.tsx` |
| `app.paymentReceivedTitle` | Payment received | `app/(app)/sales/receive-payment-dialog.tsx` |
| `app.paymentTypeCash` | Cash (paid in full) | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.paymentTypeCredit` | Credit (nothing paid yet) | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.paymentTypeLabel` | Payment type | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.paymentTypePartial` | Partial payment | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.paymentsTitle` | Payments | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.pendingPriceProposalsTitle` | Pending price proposals | `app/(app)/prices/price-management-client.tsx` |
| `app.physicalReturnRecorded` | Physical return recorded | `app/(app)/sales/[id]/record-return-dialog.tsx` |
| `app.priceDecisionDialogBody` | Record this decision on the price proposal. | `app/(app)/prices/decide-price-dialog.tsx` |
| `app.priceDecisionRecorded` | Price decision recorded | `app/(app)/prices/decide-price-dialog.tsx` |
| `app.priceProposalSubmitted` | Price proposal submitted | `app/(app)/prices/propose-price-dialog.tsx` |
| `app.proposePriceDialogBody` | Propose a standard price, or choose a customer for a special price. | `app/(app)/prices/propose-price-dialog.tsx` |
| `app.receivePaymentTitle` | Receive payment | `app/(app)/customers/[id]/receive-payment-quick-button.tsx`<br>`app/(app)/customers/[id]/sales-ledger-client.tsx`<br>`app/(app)/sales/receive-payment-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.recordPhysicalReturnBody` | Up to {n} bags can still be returned. | `app/(app)/sales/[id]/record-return-dialog.tsx` |
| `app.recordPhysicalReturnTitle` | Record physical return | `app/(app)/sales/[id]/record-return-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.recordRefundBody` | Up to {n} can still be refunded. | `app/(app)/sales/[id]/record-refund-dialog.tsx` |
| `app.recordRefundTitle` | Record refund | `app/(app)/sales/[id]/record-refund-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.refundRecorded` | Refund recorded | `app/(app)/sales/[id]/record-refund-dialog.tsx` |
| `app.requestAdjustmentLabel` | Request adjustment | `app/(app)/stock-adjustments/stock-adjustments-list-client.tsx` |
| `app.requestVoidBody` | Request to void this sale. Only User 5 can approve it. | `app/(app)/sales/[id]/request-void-dialog.tsx` |
| `app.requestVoidTitle` | Request void | `app/(app)/sales/[id]/request-void-dialog.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.returnConditionLabel` | Condition | `app/(app)/sales/[id]/record-return-dialog.tsx` |
| `app.returnStatus.pending_verification` | Pending verification | — |
| `app.returnStatus.verified` | Verified | — |
| `app.returnVerified` | Return verified | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.saleStatus.completed` | Completed | — |
| `app.saleStatus.void_requested` | Void requested | — |
| `app.saleStatus.voided` | Voided | — |
| `app.salesCountLabel` | {n} sales | `app/(app)/reports/page.tsx` |
| `app.sellerNoteLabel` | Seller's note | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.specialPriceForCustomerLabel` | Special price for a customer (optional) | `app/(app)/prices/propose-price-dialog.tsx` |
| `app.standardOrCustomerLabel` | Standard / customer | `app/(app)/prices/history/page.tsx`<br>`app/(app)/prices/price-management-client.tsx` |
| `app.standardPriceOptionLabel` | Standard price | `app/(app)/prices/history/page.tsx`<br>`app/(app)/prices/price-management-client.tsx`<br>`app/(app)/prices/propose-price-dialog.tsx` |
| `app.systemQuantityLabel` | System quantity | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.thisMonthSalesLabel` | This month's sales | `app/(app)/reports/page.tsx` |
| `app.todaysSalesLabel` | Today's sales | `app/(app)/reports/page.tsx` |
| `app.totalOutstandingLabel` | Total outstanding | `app/(app)/reports/page.tsx` |
| `app.transferCaseDecided` | Transfer case decided | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.transferCaseTitle` | Count mismatch | `app/(app)/transfers/[id]/transfer-detail-client.tsx` |
| `app.transferCasesTabLabel` | Transfer cases | `app/(app)/main-management/stock-resolution/stock-resolution-client.tsx` |
| `app.transferConfirmedMatch` | Transfer confirmed | `app/(app)/transfers/confirm-receipt-dialog.tsx` |
| `app.transferCountMismatchRecorded` | Count mismatch recorded | `app/(app)/transfers/confirm-receipt-dialog.tsx` |
| `app.transferStatus.cancelled` | Cancelled | — |
| `app.transferStatus.confirmed` | Confirmed | — |
| `app.transferStatus.count_mismatch` | Count mismatch | — |
| `app.transferStatus.in_transit` | In transit | `app/(app)/dashboard/page.tsx` |
| `app.verifyLabel` | Verify | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.verifyReturnConfirmBody` | Confirm this return has been physically checked. | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `app.voidDecisionDialogBody` | Record this decision on the void request. | `app/(app)/sales/[id]/decide-void-dialog.tsx` |
| `app.voidDecisionRecorded` | Void decision recorded | `app/(app)/sales/[id]/decide-void-dialog.tsx` |
| `app.voidRequestSubmitted` | Void request submitted | `app/(app)/sales/[id]/request-void-dialog.tsx` |
| `app.voidRequestTitle` | Void request | `app/(app)/sales/[id]/sale-detail-client.tsx` |
| `menuManagement.proposePrice` | Propose price | `app/(app)/prices/price-management-client.tsx`<br>`app/(app)/prices/propose-price-dialog.tsx` |
| `menuSeller.stockAdjustments` | Stock Adjustments | — |
| `statusLabels.status` | Status | `app/(app)/customers/[id]/sales-ledger-client.tsx`<br>`app/(app)/prices/history/page.tsx`<br>`app/(app)/sales/page.tsx`<br>`app/(app)/stock-adjustments/stock-adjustments-list-client.tsx`<br>`app/(app)/transfers/incoming/incoming-transfers-client.tsx`<br>`app/(app)/transfers/page.tsx` |
