import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import {
  ETHIOPIAN_MONTH_NAMES_EN,
  ETHIOPIAN_MONTH_NAMES_OM,
} from "@/lib/ethiopian-calendar";
import {
  getCurrentEthiopianMonth,
  getEthiopianMonthRange,
  getFiscalYearRange,
  getFiscalYearStartYear,
} from "@/lib/reports/ethiopian-period";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  UserRole,
  BalanceSheetAsOf,
  IncomeStatement,
  CashFlowStatementLine,
  ProfitByProductLine,
  Expense,
} from "@/lib/supabase/types";

// Finding 2 (docs/audits/business-questions.md Q9): a commission or
// salary payout could be mis-filed through record_expense instead of
// record_commission_payment, double-expensing it. There's no schema
// link between the two ledgers to check automatically -- this is a
// read-only, keyword-based flag for Main Admin to review, not an
// enforced guard (the same keyword check also warns at entry time, see
// expenses-client.tsx).
const RECONCILIATION_KEYWORDS = ["commission", "salary", "bonus", "komishinii", "mindaa"];
const CATEGORY_LABEL_KEY: Record<string, string> = {
  electricity_water: "app.expenseCategoryElectricityWater",
  rent: "app.expenseCategoryRent",
  machine_maintenance: "app.expenseCategoryMachineMaintenance",
  fuel_transport: "app.expenseCategoryFuelTransport",
};

type Translator = Awaited<ReturnType<typeof getTranslations>>;
type Supabase = Awaited<ReturnType<typeof createClient>>;
type PeriodMode = "month" | "fiscal";

const CASH_FLOW_CATEGORY_KEY: Record<string, string> = {
  sale_payment: "app.cashBankCategorySalePayment",
  supplier_payment: "app.cashBankCategorySupplierPayment",
  transport_fee: "app.cashBankCategoryTransportFee",
  refund: "app.cashBankCategoryRefund",
  commission_payment: "app.cashBankCategoryCommissionPayment",
  expense: "app.cashBankCategoryExpense",
  capital_withdrawal: "app.cashBankCategoryCapitalWithdrawal",
  capital_inflow: "app.cashBankCategoryCapitalInflow",
};

function fmt(n: number): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** The [start, end) range for the selected Ethiopian month or fiscal year, plus a display label. */
function resolvePeriod(
  mode: PeriodMode,
  year: number,
  month: number,
  startMonth: number,
  startDay: number,
  locale: "en" | "om",
): { start: string; end: string; label: string; isCurrent: boolean; prevHref: string; nextHref: string | null } {
  const names = locale === "om" ? ETHIOPIAN_MONTH_NAMES_OM : ETHIOPIAN_MONTH_NAMES_EN;

  if (mode === "fiscal") {
    const { start, end } = getFiscalYearRange(year, startMonth, startDay);
    const currentStartYear = getFiscalYearStartYear(new Date(), startMonth, startDay);
    const prevHref = `/main-management/financial-reports?mode=fiscal&y=${year - 1}`;
    const nextHref = year < currentStartYear ? `/main-management/financial-reports?mode=fiscal&y=${year + 1}` : null;
    return { start, end, label: `${year}–${year + 1}`, isCurrent: year === currentStartYear, prevHref, nextHref };
  }

  const { start, end } = getEthiopianMonthRange(year, month);
  const current = getCurrentEthiopianMonth();
  const isCurrent = year === current.year && month === current.month;
  const prevMonth = month === 1 ? 13 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 13 ? 1 : month + 1;
  const nextYear = month === 13 ? year + 1 : year;
  const prevHref = `/main-management/financial-reports?mode=month&y=${prevYear}&m=${prevMonth}`;
  const nextHref = isCurrent ? null : `/main-management/financial-reports?mode=month&y=${nextYear}&m=${nextMonth}`;
  return { start, end, label: `${names[month - 1]} ${year}`, isCurrent, prevHref, nextHref };
}

function PeriodSwitch({
  mode,
  period,
  t,
}: {
  mode: PeriodMode;
  period: ReturnType<typeof resolvePeriod>;
  t: Translator;
}) {
  const otherModeHref =
    mode === "month" ? "/main-management/financial-reports?mode=fiscal" : "/main-management/financial-reports?mode=month";
  return (
    <div className="flex flex-wrap items-center gap-3" data-no-print>
      <div className="flex items-center gap-2">
        <span className="text-sm text-foreground/60">{t("app.financialReportsPeriodLabel")}:</span>
        <Link
          href={mode === "month" ? "#" : otherModeHref}
          className={`rounded-md px-2 py-1 text-sm ${mode === "month" ? "bg-primary text-primary-foreground" : "hover:bg-background"}`}
        >
          {t("app.financialReportsModeMonth")}
        </Link>
        <Link
          href={mode === "fiscal" ? "#" : otherModeHref}
          className={`rounded-md px-2 py-1 text-sm ${mode === "fiscal" ? "bg-primary text-primary-foreground" : "hover:bg-background"}`}
        >
          {t("app.financialReportsModeFiscal")}
        </Link>
      </div>
      <div className="flex items-center gap-2">
        <Link href={period.prevHref} className="rounded-md px-2 py-1 text-sm hover:bg-background">
          &larr; {t("app.financialReportsPrevious")}
        </Link>
        <span className="text-sm font-medium">{period.label}</span>
        {period.nextHref ? (
          <Link href={period.nextHref} className="rounded-md px-2 py-1 text-sm hover:bg-background">
            {t("app.financialReportsNext")} &rarr;
          </Link>
        ) : (
          <span className="text-sm text-foreground/30">{t("app.financialReportsNext")} &rarr;</span>
        )}
      </div>
    </div>
  );
}

async function BalanceSheetSection({
  supabase,
  asOfDate,
  locale,
  t,
}: {
  supabase: Supabase;
  asOfDate: string;
  locale: string;
  t: Translator;
}) {
  const { data } = await supabase.rpc("balance_sheet_as_of", { p_as_of_date: asOfDate });
  const bs = ((data ?? [])[0] ?? null) as BalanceSheetAsOf | null;
  if (!bs) return null;

  const check = bs.total_assets - (bs.total_liabilities + bs.total_equity);
  const csvRows = [
    { line_item: t("app.balanceSheetCashAndBank"), amount: bs.cash_and_bank },
    { line_item: t("app.balanceSheetCustomerReceivables"), amount: bs.customer_receivables },
    { line_item: t("app.balanceSheetRawMaterialInventory"), amount: bs.raw_material_inventory },
    { line_item: t("app.balanceSheetFinishedGoodsInventory"), amount: bs.finished_goods_inventory },
    { line_item: t("app.balanceSheetTotalAssets"), amount: bs.total_assets },
    { line_item: t("app.balanceSheetAccountsPayable"), amount: bs.accounts_payable },
    { line_item: t("app.balanceSheetCommissionPayable"), amount: bs.commission_payable },
    { line_item: t("app.balanceSheetRefundPayable"), amount: bs.refund_payable },
    { line_item: t("app.balanceSheetLoansOutstanding"), amount: bs.loans_outstanding },
    { line_item: t("app.balanceSheetVatPayable"), amount: bs.vat_payable },
    { line_item: t("app.balanceSheetTotalLiabilities"), amount: bs.total_liabilities },
    { line_item: t("app.balanceSheetCapitalEquity"), amount: bs.capital_equity },
    { line_item: t("app.balanceSheetRetainedEarnings"), amount: bs.retained_earnings },
    { line_item: t("app.balanceSheetOpeningBalanceEquity"), amount: bs.opening_balance_equity },
    { line_item: t("app.balanceSheetTotalEquity"), amount: bs.total_equity },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t("app.financialReportsBalanceSheetTitle")}</CardTitle>
        <span className="text-sm text-foreground/60">{t("app.financialReportsAsOfLabel", { date: formatDate(asOfDate, locale) })}</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!bs.opening_balances_set && (
          <p className="rounded-md border border-dashed border-border p-3 text-sm text-foreground/60">
            {t("app.balanceSheetOpeningBalancesNotSet")}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("app.balanceSheetAssetsTitle")}</h3>
            <dl className="flex flex-col gap-1 text-sm">
              <Row label={t("app.balanceSheetCashAndBank")} value={bs.cash_and_bank} />
              <Row label={t("app.balanceSheetCustomerReceivables")} value={bs.customer_receivables} />
              <Row label={t("app.balanceSheetRawMaterialInventory")} value={bs.raw_material_inventory} />
              <Row label={t("app.balanceSheetFinishedGoodsInventory")} value={bs.finished_goods_inventory} />
              <Row label={t("app.balanceSheetTotalAssets")} value={bs.total_assets} bold />
            </dl>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("app.balanceSheetLiabilitiesTitle")}</h3>
            <dl className="flex flex-col gap-1 text-sm">
              <Row label={t("app.balanceSheetAccountsPayable")} value={bs.accounts_payable} />
              <Row label={t("app.balanceSheetCommissionPayable")} value={bs.commission_payable} />
              <Row label={t("app.balanceSheetRefundPayable")} value={bs.refund_payable} />
              <Row label={t("app.balanceSheetLoansOutstanding")} value={bs.loans_outstanding} />
              <Row label={t("app.balanceSheetVatPayable")} value={bs.vat_payable} />
              <Row label={t("app.balanceSheetTotalLiabilities")} value={bs.total_liabilities} bold />
            </dl>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("app.balanceSheetEquityTitle")}</h3>
            <dl className="flex flex-col gap-1 text-sm">
              <Row label={t("app.balanceSheetCapitalEquity")} value={bs.capital_equity} />
              <Row label={t("app.balanceSheetRetainedEarnings")} value={bs.retained_earnings} />
              <Row label={t("app.balanceSheetOpeningBalanceEquity")} value={bs.opening_balance_equity} />
              <Row label={t("app.balanceSheetTotalEquity")} value={bs.total_equity} bold />
            </dl>
          </div>
        </div>
        <p className="text-sm text-foreground/60">
          {t("app.balanceSheetCheckLabel")}: <span className="font-mono">{fmt(check)}</span>
        </p>
        <div className="flex justify-end" data-no-print>
          <ExportCsvButton
            rows={csvRows}
            filename={`balance-sheet-${asOfDate}.csv`}
            columns={[
              { key: "line_item", header: t("formLabels.lineItem") },
              { key: "amount", header: t("app.amountLabel") },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex items-center justify-between ${bold ? "border-t border-border pt-1 font-semibold" : ""}`}>
      <dt className="text-foreground/70">{label}</dt>
      <dd className="font-mono">{fmt(value)}</dd>
    </div>
  );
}

async function IncomeStatementSection({
  supabase,
  periodStart,
  periodEnd,
  t,
}: {
  supabase: Supabase;
  periodStart: string;
  periodEnd: string;
  t: Translator;
}) {
  const { data } = await supabase.rpc("income_statement", { p_period_start: periodStart, p_period_end: periodEnd });
  const stmt = ((data ?? [])[0] ?? null) as IncomeStatement | null;
  if (!stmt) return null;

  const rows: { label: string; value: number; bold?: boolean }[] = [
    { label: t("app.incomeStatementRevenue"), value: stmt.revenue },
    { label: t("app.incomeStatementVatCollected"), value: stmt.vat_collected },
    { label: t("app.incomeStatementCogsRmLabour"), value: -stmt.cogs_rm_labour },
    { label: t("app.incomeStatementCogsOverhead"), value: -stmt.cogs_overhead },
    { label: t("app.incomeStatementUnallocatedOverhead"), value: -stmt.unallocated_overhead },
    { label: t("app.incomeStatementCogsReversal"), value: stmt.cogs_reversal },
    { label: t("app.incomeStatementLossOnDamaged"), value: -stmt.loss_on_damaged_returns },
    { label: t("app.incomeStatementStockAdjustmentNet"), value: stmt.stock_adjustment_net },
    { label: t("app.incomeStatementWastageLoss"), value: -stmt.wastage_loss },
    { label: t("app.incomeStatementProductionLossUnabsorbed"), value: -stmt.production_loss_unabsorbed },
    { label: t("app.incomeStatementSalesCommission"), value: -stmt.sales_commission },
    { label: t("app.incomeStatementNetIncome"), value: stmt.net_income, bold: true },
  ];

  return (
    <Card>
      <CardHeader><CardTitle>{t("app.financialReportsIncomeStatementTitle")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="flex max-w-md flex-col gap-1 text-sm">
          {rows.map((r) => <Row key={r.label} label={r.label} value={r.value} bold={r.bold} />)}
        </dl>
        <div className="flex justify-end" data-no-print>
          <ExportCsvButton
            rows={rows.map((r) => ({ line_item: r.label, amount: r.value }))}
            filename={`income-statement-${periodStart}-${periodEnd}.csv`}
            columns={[
              { key: "line_item", header: t("formLabels.lineItem") },
              { key: "amount", header: t("app.amountLabel") },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

async function CashFlowSection({
  supabase,
  periodStart,
  periodEnd,
  t,
}: {
  supabase: Supabase;
  periodStart: string;
  periodEnd: string;
  t: Translator;
}) {
  const { data } = await supabase.rpc("cash_flow_statement", { p_period_start: periodStart, p_period_end: periodEnd });
  const lines = (data ?? []) as CashFlowStatementLine[];
  const operating = lines.filter((l) => l.activity_type === "operating");
  const financing = lines.filter((l) => l.activity_type === "financing");
  const netChange = lines.reduce((sum, l) => sum + l.total_amount, 0);

  return (
    <Card>
      <CardHeader><CardTitle>{t("app.financialReportsCashFlowTitle")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t("app.cashFlowOperatingTitle")}</h3>
          <CashFlowTable lines={operating} t={t} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t("app.cashFlowFinancingTitle")}</h3>
          <CashFlowTable lines={financing} t={t} />
        </div>
        <Row label={t("app.cashFlowNetChange")} value={netChange} bold />
        <div className="flex justify-end" data-no-print>
          <ExportCsvButton
            rows={lines.map((l) => ({
              category: t(CASH_FLOW_CATEGORY_KEY[l.category] ?? l.category),
              activity_type: l.activity_type,
              amount: l.total_amount,
            }))}
            filename={`cash-flow-${periodStart}-${periodEnd}.csv`}
            columns={[
              { key: "category", header: t("app.cashFlowCategory") },
              { key: "activity_type", header: t("formLabels.type") },
              { key: "amount", header: t("app.cashFlowAmount") },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function CashFlowTable({ lines, t }: { lines: CashFlowStatementLine[]; t: Translator }) {
  if (lines.length === 0) return <p className="text-sm text-foreground/60">{t("app.noOverLimitBatches")}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("app.cashFlowCategory")}</TableHead>
          <TableHead>{t("app.cashFlowAmount")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((l) => (
          <TableRow key={l.category}>
            <TableCell>{t(CASH_FLOW_CATEGORY_KEY[l.category] ?? l.category)}</TableCell>
            <TableCell className="font-mono">{fmt(l.total_amount)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

async function ExpenseReconciliationSection({
  supabase,
  periodStart,
  periodEnd,
  t,
}: {
  supabase: Supabase;
  periodStart: string;
  periodEnd: string;
  t: Translator;
}) {
  const { data } = await supabase
    .from("expenses")
    .select("*")
    .gte("expense_date", periodStart)
    .lt("expense_date", periodEnd);
  const flagged = ((data ?? []) as Expense[]).filter((e) =>
    RECONCILIATION_KEYWORDS.some((kw) => (e.description ?? "").toLowerCase().includes(kw)),
  );

  if (flagged.length === 0) return null;

  return (
    <Card>
      <CardHeader><CardTitle>{t("app.expenseReconciliationTitle")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-foreground/60">{t("app.expenseReconciliationBody")}</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("app.expenseCategoryLabel")}</TableHead>
              <TableHead>{t("app.amountLabel")}</TableHead>
              <TableHead>{t("formLabels.notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {flagged.map((e) => (
              <TableRow key={e.id}>
                <TableCell>{e.expense_date}</TableCell>
                <TableCell>{t(CATEGORY_LABEL_KEY[e.category] ?? e.category)}</TableCell>
                <TableCell className="font-mono">{fmt(e.amount)}</TableCell>
                <TableCell>{e.description}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

async function ProfitByProductSection({
  supabase,
  periodStart,
  periodEnd,
  t,
}: {
  supabase: Supabase;
  periodStart: string;
  periodEnd: string;
  t: Translator;
}) {
  const { data } = await supabase.rpc("profit_by_product", { p_period_start: periodStart, p_period_end: periodEnd });
  const rows = (data ?? []) as ProfitByProductLine[];

  return (
    <Card>
      <CardHeader><CardTitle>{t("app.financialReportsProfitByProductTitle")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rows.length === 0 ? (
          <p className="text-sm text-foreground/60">{t("app.profitByProductNoProducts")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("app.profitByProductProduct")}</TableHead>
                <TableHead>{t("app.profitByProductRevenue")}</TableHead>
                <TableHead>{t("app.profitByProductCogsRmLabour")}</TableHead>
                <TableHead>{t("app.profitByProductCogsOverhead")}</TableHead>
                <TableHead>{t("app.profitByProductGrossProfit")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.product_id}>
                  <TableCell>{r.product_name}</TableCell>
                  <TableCell className="font-mono">{fmt(r.revenue)}</TableCell>
                  <TableCell className="font-mono">{fmt(r.cogs_rm_labour)}</TableCell>
                  <TableCell className="font-mono">{fmt(r.cogs_overhead)}</TableCell>
                  <TableCell className="font-mono">{fmt(r.gross_profit)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="flex justify-end" data-no-print>
          <ExportCsvButton
            rows={rows.map((r) => ({
              product: r.product_name,
              revenue: r.revenue,
              cogs_rm_labour: r.cogs_rm_labour,
              cogs_overhead: r.cogs_overhead,
              gross_profit: r.gross_profit,
            }))}
            filename={`profit-by-product-${periodStart}-${periodEnd}.csv`}
            columns={[
              { key: "product", header: t("app.profitByProductProduct") },
              { key: "revenue", header: t("app.profitByProductRevenue") },
              { key: "cogs_rm_labour", header: t("app.profitByProductCogsRmLabour") },
              { key: "cogs_overhead", header: t("app.profitByProductCogsOverhead") },
              { key: "gross_profit", header: t("app.profitByProductGrossProfit") },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/** Phase 5B-2: Balance Sheet, Income Statement, Cash Flow, Profit by
 * Product -- Main Admin and Auditor only (approved plan), Ethiopian
 * months and the Hamle 1 - Sene 30 fiscal year (Q28), CSV export and
 * print (Phase 6 items 4/6) reusing the same components every other
 * report screen uses. */
export default async function FinancialReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; y?: string; m?: string }>;
}) {
  const t = await getTranslations();
  const locale = (await getLocale()) as "en" | "om";
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const role = profile?.role as UserRole | undefined;

  if (role !== "main_admin" && role !== "auditor") {
    return <ComingSoon label={t("menuMainManagement.financialReports")} />;
  }

  const [{ data: startMonthSetting }, { data: startDaySetting }] = await Promise.all([
    supabase.from("settings").select("value").eq("key", "fiscal_year.start_month").single(),
    supabase.from("settings").select("value").eq("key", "fiscal_year.start_day").single(),
  ]);
  const startMonth = Number(startMonthSetting?.value ?? 11);
  const startDay = Number(startDaySetting?.value ?? 1);

  const { mode: rawMode, y: rawYear, m: rawMonth } = await searchParams;
  const mode: PeriodMode = rawMode === "fiscal" ? "fiscal" : "month";
  const current = getCurrentEthiopianMonth();
  const year = rawYear ? Number(rawYear) : mode === "fiscal" ? getFiscalYearStartYear(new Date(), startMonth, startDay) : current.year;
  const month = rawMonth ? Number(rawMonth) : current.month;

  const period = resolvePeriod(mode, year, month, startMonth, startDay, locale);
  const asOfDate = new Date(period.end + "T00:00:00Z");
  asOfDate.setUTCDate(asOfDate.getUTCDate() - 1);
  const asOfIso = asOfDate.toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuMainManagement.financialReports")}</h1>
        <PrintButton />
      </div>
      <PeriodSwitch mode={mode} period={period} t={t} />
      <p className="rounded-md border border-dashed border-border p-3 text-sm text-foreground/60" data-no-print>
        <span className="font-medium">{t("app.financialReportsGapNoticeTitle")}: </span>
        {t("app.financialReportsGapNoticeBody")}
      </p>

      <BalanceSheetSection supabase={supabase} asOfDate={asOfIso} locale={locale} t={t} />
      <IncomeStatementSection supabase={supabase} periodStart={period.start} periodEnd={period.end} t={t} />
      <ExpenseReconciliationSection supabase={supabase} periodStart={period.start} periodEnd={period.end} t={t} />
      <CashFlowSection supabase={supabase} periodStart={period.start} periodEnd={period.end} t={t} />
      <ProfitByProductSection supabase={supabase} periodStart={period.start} periodEnd={period.end} t={t} />
    </div>
  );
}
