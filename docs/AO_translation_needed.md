# Afaan Oromoo translation needed

103 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.amountLabel` | Amount | `app/(app)/main-management/capital/capital-client.tsx`<br>`app/(app)/main-management/cash-bank/cash-bank-client.tsx`<br>`app/(app)/main-management/expenses/expenses-client.tsx`<br>`app/(app)/main-management/financial-reports/page.tsx`<br>`app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.balanceSheetAccountsPayable` | Accounts payable (suppliers) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetAssetsTitle` | Assets | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetCapitalEquity` | Capital (contributions, net of withdrawals) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetCashAndBank` | Cash and bank | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetCheckLabel` | Assets − (Liabilities + Equity) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetCommissionPayable` | Commission payable | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetCustomerReceivables` | Customer receivables | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetEquityTitle` | Equity | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetFinishedGoodsInventory` | Finished goods inventory | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetLiabilitiesTitle` | Liabilities | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetLoansOutstanding` | Loans outstanding | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetOpeningBalanceEquity` | Opening balance equity | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetOpeningBalancesNotSet` | No opening balances have been recorded yet -- figures before that point reflect only transactions recorded in this system. | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetRawMaterialInventory` | Raw material inventory | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetRetainedEarnings` | Retained earnings | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetTotalAssets` | Total assets | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetTotalEquity` | Total equity | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetTotalLiabilities` | Total liabilities | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.balanceSheetVatPayable` | VAT payable | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.capitalFormTitle` | Record a Capital Movement | `app/(app)/main-management/capital/capital-client.tsx` |
| `app.capitalHistoryTitle` | Capital Movement History | `app/(app)/main-management/capital/capital-client.tsx` |
| `app.capitalMovementRecorded` | Capital movement recorded | `app/(app)/main-management/capital/capital-client.tsx` |
| `app.capitalMovementTypeContribution` | Contribution | — |
| `app.capitalMovementTypeLabel` | Type | `app/(app)/main-management/capital/capital-client.tsx` |
| `app.capitalMovementTypeLoan` | Loan | — |
| `app.capitalMovementTypeWithdrawal` | Withdrawal | — |
| `app.cashBankCategoryCapitalInflow` | Capital contribution/loan | — |
| `app.cashBankCategoryCapitalWithdrawal` | Capital withdrawal | — |
| `app.cashBankCategoryCommissionPayment` | Commission payment | — |
| `app.cashBankCategoryExpense` | Expense | — |
| `app.cashBankCategoryRefund` | Refund | — |
| `app.cashBankCategorySalePayment` | Sale payment | — |
| `app.cashBankCategorySupplierPayment` | Supplier payment | — |
| `app.cashBankCategoryTransportFee` | Transport fee | — |
| `app.cashBankRunningBalanceLabel` | Balance | `app/(app)/main-management/cash-bank/cash-bank-client.tsx` |
| `app.cashFlowAmount` | Amount | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.cashFlowCategory` | Category | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.cashFlowFinancingTitle` | Financing activities | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.cashFlowNetChange` | Net change in cash | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.cashFlowOperatingTitle` | Operating activities | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.commissionAccruedLabel` | Accrued | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionBeneficiaryLabel` | Beneficiary | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionBeneficiaryTypeLabel` | Beneficiary type | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionBeneficiaryTypeProfile` | Formula Manager | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionBeneficiaryTypeWorker` | Worker | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionDeprecatedSalaryNote` | Commission only — there is no monthly salary. Amounts are computed from each batch's frozen commission rates and that day's attendance, and never change after the fact. | `app/(app)/main-management/salaries/page.tsx` |
| `app.commissionLedgerTitle` | Commission Owed | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionOwedLabel` | Owed | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPaidLabel` | Paid | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPaymentFormTitle` | Record a Commission Payment | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPaymentHistoryTitle` | Commission Payment History | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPaymentRecorded` | Commission payment recorded | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPeriodEndLabel` | Period end | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.commissionPeriodStartLabel` | Period start | `app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.expenseCategoryElectricityWater` | Electricity & Water | — |
| `app.expenseCategoryFuelTransport` | Fuel & Transport | — |
| `app.expenseCategoryLabel` | Category | `app/(app)/main-management/cash-bank/cash-bank-client.tsx`<br>`app/(app)/main-management/expenses/expenses-client.tsx` |
| `app.expenseCategoryMachineMaintenance` | Machine Maintenance | — |
| `app.expenseCategoryRent` | Rent | — |
| `app.expenseFormTitle` | Record an Expense | `app/(app)/main-management/expenses/expenses-client.tsx` |
| `app.expenseHistoryTitle` | Expense History | `app/(app)/main-management/expenses/expenses-client.tsx` |
| `app.expenseRecorded` | Expense recorded | `app/(app)/main-management/expenses/expenses-client.tsx` |
| `app.financialReportsAsOfLabel` | As of {date} | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsBalanceSheetTitle` | Balance Sheet | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsCashFlowTitle` | Cash Flow Statement | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsFiscalYearLabel` | Fiscal year {startYear}–{endYear} | — |
| `app.financialReportsGapNoticeBody` | VAT collected is never marked as remitted, so it always shows as fully payable. A loan is never marked repaid, so it always shows as fully outstanding. A supplier accidentally overpaid shows a payable of zero rather than a prepaid credit. | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsGapNoticeTitle` | Known limits | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsIncomeStatementTitle` | Income Statement | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsModeFiscal` | Fiscal year | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsModeMonth` | Monthly | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsNext` | Next | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsPeriodLabel` | Period | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsPrevious` | Previous | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.financialReportsProfitByProductTitle` | Profit by Product | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementCogsOverhead` | Cost of goods sold (overhead) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementCogsReversal` | Returned-goods cost reversal | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementCogsRmLabour` | Cost of goods sold (raw material & labour) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementLossOnDamaged` | Loss on damaged returns | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementNetIncome` | Net income | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementRefunds` | Refunds | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementRevenue` | Revenue | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementUnallocatedOverhead` | Unallocated overhead (no bags produced that month) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.incomeStatementVatCollected` | VAT collected | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.locationHeldNotAvailable` | Held (not available) | `app/(app)/finished-goods/page.tsx` |
| `app.noOverLimitBatches` | No over-limit batches | `app/(app)/dashboard/page.tsx`<br>`app/(app)/main-management/financial-reports/page.tsx`<br>`app/(app)/reports/page.tsx` |
| `app.notificationBatchOverLimitBody` | A production batch was saved over the variance limit | — |
| `app.openingStockUnitCostLabel` | Unit cost (per kg) | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.openingStockUnitCostRequired` | A unit cost is required to record available opening stock (it seeds this material's first FIFO cost layer). | `app/(app)/main-management/opening-stock/opening-stock-client.tsx` |
| `app.overLimitBatchesRecentTitle` | Over-limit batches (last 7 days) | `app/(app)/dashboard/page.tsx` |
| `app.overLimitBatchesTitle` | Over-limit batches | `app/(app)/reports/page.tsx` |
| `app.profitByProductCogsOverhead` | COGS (overhead) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.profitByProductCogsRmLabour` | COGS (raw material & labour) | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.profitByProductGrossProfit` | Gross profit | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.profitByProductNoProducts` | No product activity in this period. | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.profitByProductProduct` | Product | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.profitByProductRevenue` | Revenue | `app/(app)/main-management/financial-reports/page.tsx` |
| `app.recordButton` | Record | `app/(app)/main-management/capital/capital-client.tsx`<br>`app/(app)/main-management/expenses/expenses-client.tsx`<br>`app/(app)/main-management/salaries/salaries-client.tsx` |
| `app.varianceOverLimitNote` | One or more ingredients are over the {n}% variance limit — the batch is saved and released immediately, flagged "Over limit". | `app/(app)/production/batches/new/new-batch-client.tsx` |
| `app.varianceStatus.over_limit` | Over limit | `app/(app)/dashboard/page.tsx` |
| `formLabels.lineItem` | Line item | `app/(app)/main-management/financial-reports/page.tsx` |
| `formLabels.type` | Type | `app/(app)/main-management/financial-reports/page.tsx` |
