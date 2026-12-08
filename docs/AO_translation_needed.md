# Afaan Oromoo translation needed

20 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.activateAuditorAccess` | Activate auditor access | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.auditorAccessEndDateInvalid` | Enter a future date for the auditor's access window. | `lib/admin/actions.ts` |
| `app.auditorAccessEndDateLabel` | Access until | `app/(app)/main-management/users/[id]/page.tsx`<br>`app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.auditorAccessUntilNote` | Access until {date}. Deactivates automatically after that, or close it early below. | `app/(app)/main-management/users/[id]/page.tsx` |
| `app.auditorNeverActivatedNote` | This account has never been activated. | `app/(app)/main-management/users/[id]/page.tsx` |
| `app.auditorReadOnlyNote` | Read-only: the Auditor can view and export everything, but can never create, edit, approve, or delete anything. | `app/(app)/dashboard/page.tsx`<br>`app/(app)/main-management/users/[id]/page.tsx` |
| `app.bagsProducedInPeriodLabel` | Bags produced in this period | `app/(app)/reports/page.tsx` |
| `app.batchesInPeriodLabel` | Batches in this period | `app/(app)/reports/page.tsx` |
| `app.formulaCostsReportTitle` | Formula Costs | `app/(app)/reports/page.tsx` |
| `app.noAuditLogRows` | No audit log entries yet. | `app/(app)/main-management/audit/page.tsx` |
| `app.purchasesInPeriodLabel` | Purchases in this period | `app/(app)/reports/page.tsx` |
| `app.reportPeriodDay` | Day | — |
| `app.reportPeriodLabel` | Period | `app/(app)/reports/page.tsx` |
| `app.reportPeriodMonth` | Month | — |
| `app.reportPeriodWeek` | Week | — |
| `app.reportPeriodYear` | Year | — |
| `app.salesInPeriodLabel` | Sales in this period | `app/(app)/reports/page.tsx` |
| `app.stockAndOutputReportTitle` | Stock and Output | `app/(app)/reports/page.tsx` |
| `buttonsAndActions.exportCsv` | Export CSV | `components/export/export-csv-button.tsx` |
| `roles.auditor` | Auditor | — |
