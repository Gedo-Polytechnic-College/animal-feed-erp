# Afaan Oromoo translation needed

39 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.attendanceOnceDailyNote` | Pick everyone present today. Saving again replaces today's whole list. | `app/(app)/production/attendance/attendance-client.tsx` |
| `app.cancelOrderTitle` | Cancel order | `app/(app)/orders/orders-list-client.tsx` |
| `app.fulfillOrderPromptBody` | This sale may fulfill an open order for this customer and product. Link it? | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.fulfillOrderPromptTitle` | Link this sale to an order? | `app/(app)/sales/new/new-sale-client.tsx` |
| `app.mainAdminAutoApprovedNote` | This purchase is created and approved by you immediately — no separate approval step. | `app/(app)/purchases/purchase-form.tsx` |
| `app.minimumBagsLabel` | Minimum (bags) | `app/(app)/main-management/stock-settings/stock-settings-client.tsx` |
| `app.minimumKgLabel` | Minimum (kg) | `app/(app)/main-management/stock-settings/stock-settings-client.tsx` |
| `app.newPurchaseLabel` | New purchase | `app/(app)/dashboard/page.tsx` |
| `app.noAttendanceRecordedTodayNote` | No attendance recorded for today yet. | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.noCustomerOrdersYet` | No customer orders yet | `app/(app)/dashboard/page.tsx`<br>`app/(app)/orders/orders-list-client.tsx` |
| `app.noLowStockWarnings` | Nothing is running low | `app/(app)/dashboard/page.tsx` |
| `app.nothingWaitingTitle` | Nothing is waiting for your decision | `app/(app)/main-management/waiting-for-me/waiting-for-me-client.tsx` |
| `app.openOrdersCount` | {n} open order(s) | `app/(app)/dashboard/page.tsx` |
| `app.orderCancelledTitle` | Order cancelled | `app/(app)/orders/orders-list-client.tsx` |
| `app.orderStatus.cancelled` | Cancelled | `app/(app)/orders/orders-list-client.tsx` |
| `app.orderStatus.fulfilled` | Fulfilled | `app/(app)/orders/orders-list-client.tsx` |
| `app.orderStatus.open` | Open | `app/(app)/orders/orders-list-client.tsx` |
| `app.runningLowTitle` | Running low | `app/(app)/dashboard/page.tsx` |
| `app.todaysSalesSummary` | {n} sale(s), {total} total | `app/(app)/dashboard/page.tsx` |
| `app.todaysSalesTitle` | Today's sales | `app/(app)/dashboard/page.tsx` |
| `app.todaysWorkersCount` | {n} worker(s) present today | `app/(app)/dashboard/page.tsx` |
| `app.waitingCategory.held_batch` | Held batch (variance) | — |
| `app.waitingCategory.price_proposal` | Price proposal | — |
| `app.waitingCategory.purchase` | Purchase approval | — |
| `app.waitingCategory.return_to_verify` | Return to verify | — |
| `app.waitingCategory.stock_adjustment` | Stock adjustment | — |
| `app.waitingCategory.void_request` | Void request | — |
| `app.workersFromAttendanceNote` | Workers come from today's attendance, not picked per batch. | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `buttonsAndActions.no` | No | `app/(app)/sales/new/new-sale-client.tsx` |
| `buttonsAndActions.yes` | Yes | `app/(app)/sales/new/new-sale-client.tsx` |
| `formLabels.govReceiptNo` | Government receipt number | `app/(app)/sales/new/new-sale-client.tsx`<br>`app/(app)/sales/sales-history-client.tsx`<br>`app/(app)/sales/[id]/sale-detail-client.tsx` |
| `formLabels.neededByDate` | Needed by | `app/(app)/orders/new/new-order-client.tsx`<br>`app/(app)/orders/orders-list-client.tsx` |
| `menuFormulaManager.newVersion` | New Version | `app/(app)/dashboard/page.tsx` |
| `menuMainManagement.minimumStockLevels` | Minimum Stock Levels | `app/(app)/main-management/stock-settings/page.tsx`<br>`app/(app)/main-management/stock-settings/stock-settings-client.tsx` |
| `menuMainManagement.waitingForMe` | Waiting for Me | `app/(app)/dashboard/page.tsx`<br>`app/(app)/main-management/waiting-for-me/page.tsx` |
| `menuProduction.sendToSeller` | Send to Seller | `app/(app)/dashboard/page.tsx` |
| `menuProduction.todaysWorkers` | Today's Workers | `app/(app)/dashboard/page.tsx`<br>`app/(app)/main-management/workers/workers-client.tsx`<br>`app/(app)/production/attendance/attendance-client.tsx`<br>`app/(app)/production/attendance/page.tsx`<br>`app/(app)/production/batches/new/new-batch-client.tsx` |
| `menuSeller.customerOrders` | Customer Orders | `app/(app)/dashboard/page.tsx`<br>`app/(app)/orders/page.tsx` |
| `menuSeller.newOrder` | New Order | `app/(app)/dashboard/page.tsx`<br>`app/(app)/orders/new/new-order-client.tsx`<br>`app/(app)/orders/new/page.tsx`<br>`app/(app)/orders/page.tsx` |
