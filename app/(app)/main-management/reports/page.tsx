import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getPeriodRange, isReportPeriod, REPORT_PERIODS, type ReportPeriod } from "@/lib/reports/period";
import { buildCompanyWideReportData } from "@/lib/main-admin/company-wide-report-data";
import type { PeriodComparison } from "@/lib/reports/company-wide";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantityNumber } from "@/lib/units/quantity";
import type { UserRole } from "@/lib/supabase/types";

/** "590 kg (= 11.80 bags)" for a bags figure that's a cross-product sum, so there's no single pack_kg to hand FgQuantityDisplay (docs/proposals/stages-and-kg.md, part 2). */
function bagsWithKg(bags: number, kg: number, t: Translator): string {
  return t("app.quantityEqualsLabel", {
    primary: formatQuantityNumber(kg),
    primaryUnit: t("app.unitKg"),
    secondary: bags.toLocaleString(),
    secondaryUnit: t("app.unitBags"),
  });
}

type Translator = Awaited<ReturnType<typeof getTranslations>>;

const PERIOD_LABEL_KEY: Record<ReportPeriod, string> = {
  day: "app.reportPeriodDay",
  week: "app.reportPeriodWeek",
  month: "app.reportPeriodMonth",
  year: "app.reportPeriodYear",
};

const ROLE_LABEL_KEY: Record<string, string> = {
  seller: "roles.seller",
  production: "roles.production",
  formula: "roles.formulaManager",
  management: "roles.management",
};

function PeriodSwitch({ period, t }: { period: ReportPeriod; t: Translator }) {
  return (
    <div className="flex items-center gap-2" data-no-print>
      <span className="text-sm text-foreground/60">{t("app.reportPeriodLabel")}:</span>
      {REPORT_PERIODS.map((p) => (
        <Link
          key={p}
          href={`/main-management/reports?period=${p}`}
          className={`rounded-md px-2 py-1 text-sm ${p === period ? "bg-primary text-primary-foreground" : "hover:bg-background"}`}
        >
          {t(PERIOD_LABEL_KEY[p])}
        </Link>
      ))}
    </div>
  );
}

/** "+12.3% vs previous period", coloured green/red by whether that direction is favourable for this metric, or a muted note when the previous period had nothing to compare against. */
function Trend({ comparison, favorable, t }: { comparison: PeriodComparison; favorable: "up" | "down"; t: Translator }) {
  if (comparison.pctChange === null) {
    return <p className="text-xs text-foreground/50">{t("app.noPriorPeriodDataLabel")}</p>;
  }
  const pct = comparison.pctChange;
  const arrow = pct > 0 ? "\u2191" : pct < 0 ? "\u2193" : "\u2192";
  const sign = pct > 0 ? "+" : "";
  const color = pct === 0 ? "text-foreground/50" : (pct > 0) === (favorable === "up") ? "text-green-600" : "text-red-600";
  return <p className={`text-xs ${color}`}>{t("app.vsPreviousPeriodLabel", { value: `${arrow} ${sign}${pct.toFixed(1)}%` })}</p>;
}

function KpiCard({
  label,
  value,
  valueText,
  comparison,
  favorable,
  t,
}: {
  label: string;
  value: number;
  /** Overrides the plain-number display, e.g. for a bags figure shown with its kg equivalent. */
  valueText?: string;
  comparison: PeriodComparison;
  favorable: "up" | "down";
  t: Translator;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold">{valueText ?? value.toLocaleString()}</p>
        <Trend comparison={comparison} favorable={favorable} t={t} />
      </CardContent>
    </Card>
  );
}

export default async function CompanyWideReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const role = profile?.role as UserRole | undefined;

  if (role !== "main_admin" && role !== "auditor") {
    return <ComingSoon label={t("menuMainManagement.companyWideReports")} />;
  }

  const { period: rawPeriod } = await searchParams;
  const period: ReportPeriod = isReportPeriod(rawPeriod) ? rawPeriod : "month";
  const { start, end } = getPeriodRange(period);

  const data = await buildCompanyWideReportData(supabase, period);
  const { kpi, sales, purchases, production, commission, customerDebts, stock, productNameById, sellerNameById } = data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuMainManagement.companyWideReports")}</h1>
        <PrintButton />
      </div>
      <PeriodSwitch period={period} t={t} />

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.companyWideReportsKpiTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <KpiCard label={t("app.kpiSalesRevenueLabel")} value={kpi.salesRevenue.current} comparison={kpi.salesRevenue} favorable="up" t={t} />
          <KpiCard label={t("app.kpiPurchasesSpendLabel")} value={kpi.purchasesSpend.current} comparison={kpi.purchasesSpend} favorable="down" t={t} />
          <KpiCard
            label={t("app.kpiBagsProducedLabel")}
            value={kpi.bagsProduced.current}
            valueText={bagsWithKg(kpi.bagsProduced.current, kpi.bagsProducedKg.current, t)}
            comparison={kpi.bagsProduced}
            favorable="up"
            t={t}
          />
          <KpiCard label={t("app.kpiWastageLossLabel")} value={kpi.wastageLoss.current} comparison={kpi.wastageLoss} favorable="down" t={t} />
          <KpiCard
            label={t("app.kpiCustomerReceivablesLabel")}
            value={kpi.customerReceivables.current}
            comparison={kpi.customerReceivables}
            favorable="down"
            t={t}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.salesSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label={t("app.kpiSalesRevenueLabel")} value={sales.revenue.current} comparison={sales.revenue} favorable="up" t={t} />
          <KpiCard
            label={t("app.bagsColumnLabel")}
            value={sales.bagsSold.current}
            valueText={bagsWithKg(sales.bagsSold.current, sales.kgSold.current, t)}
            comparison={sales.bagsSold}
            favorable="up"
            t={t}
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("app.voidedSalesCountLabel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{sales.voidCount.toLocaleString()}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("app.verifiedReturnsCountLabel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{sales.returnCount.toLocaleString()}</p>
            </CardContent>
          </Card>
        </div>

        <h3 className="text-sm font-semibold text-foreground/70">{t("app.salesByProductTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("app.revenueColumnLabel")}</TableHead>
              <TableHead>{t("app.bagsColumnLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.byProduct.map((row) => (
              <TableRow key={row.productId}>
                <TableCell>{productNameById.get(row.productId) ?? row.productId}</TableCell>
                <TableCell>{row.revenue.toLocaleString()}</TableCell>
                <TableCell>{bagsWithKg(row.bags, row.kg, t)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <h3 className="text-sm font-semibold text-foreground/70">{t("app.salesBySellerTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("app.sellerColumnLabel")}</TableHead>
              <TableHead>{t("app.revenueColumnLabel")}</TableHead>
              <TableHead>{t("app.bagsColumnLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.bySeller.map((row) => (
              <TableRow key={row.sellerId}>
                <TableCell>{sellerNameById.get(row.sellerId) ?? t("app.unknownUser")}</TableCell>
                <TableCell>{row.revenue.toLocaleString()}</TableCell>
                <TableCell>{bagsWithKg(row.bags, row.kg, t)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex items-center justify-end" data-no-print>
          <ExportCsvButton
            rows={sales.bySeller.map((row) => ({
              seller: sellerNameById.get(row.sellerId) ?? row.sellerId,
              revenue: row.revenue,
              bags: row.bags,
              kg: row.kg,
            }))}
            filename={`sales-by-seller-${period}.csv`}
            columns={[
              { key: "seller", header: t("app.sellerColumnLabel") },
              { key: "revenue", header: t("app.revenueColumnLabel") },
              { key: "bags", header: t("app.bagsColumnLabel") },
              { key: "kg", header: t("app.unitKg") },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.purchasesSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard label={t("app.kpiPurchasesSpendLabel")} value={purchases.spend.current} comparison={purchases.spend} favorable="down" t={t} />
          <KpiCard label={t("app.deliveryCountLabel")} value={purchases.deliveryCount.current} comparison={purchases.deliveryCount} favorable="up" t={t} />
          <KpiCard
            label={t("app.payablesOutstandingLabel")}
            value={purchases.payablesOutstanding.current}
            comparison={purchases.payablesOutstanding}
            favorable="down"
            t={t}
          />
        </div>
        <div className="flex items-center justify-end" data-no-print>
          <ExportCsvButton
            rows={[
              { metric: t("app.kpiPurchasesSpendLabel"), current: purchases.spend.current, previous: purchases.spend.previous },
              { metric: t("app.deliveryCountLabel"), current: purchases.deliveryCount.current, previous: purchases.deliveryCount.previous },
              {
                metric: t("app.payablesOutstandingLabel"),
                current: purchases.payablesOutstanding.current,
                previous: purchases.payablesOutstanding.previous,
              },
            ]}
            filename={`purchases-${period}.csv`}
            columns={[
              { key: "metric", header: t("app.metricColumnLabel") },
              { key: "current", header: t("app.reportPeriodLabel") },
              { key: "previous", header: t("app.previousPeriodColumnLabel") },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.productionWastageSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label={t("app.batchCountLabel")} value={production.batchCount.current} comparison={production.batchCount} favorable="up" t={t} />
          <KpiCard
            label={t("app.kpiBagsProducedLabel")}
            value={production.bagsProduced.current}
            valueText={bagsWithKg(production.bagsProduced.current, production.kgProduced.current, t)}
            comparison={production.bagsProduced}
            favorable="up"
            t={t}
          />
          <KpiCard
            label={t("app.overLimitBatchCountLabel")}
            value={production.overLimitCount.current}
            comparison={production.overLimitCount}
            favorable="down"
            t={t}
          />
          <KpiCard label={t("app.kpiWastageLossLabel")} value={production.wastageLoss.current} comparison={production.wastageLoss} favorable="down" t={t} />
        </div>

        <h3 className="text-sm font-semibold text-foreground/70">{t("app.wastageByReasonTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.reason")}</TableHead>
              <TableHead>{t("app.kpiWastageLossLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {production.wastageByReason.map((row) => (
              <TableRow key={row.reason}>
                <TableCell>{t(`app.wastageReason.${row.reason}`)}</TableCell>
                <TableCell>{row.amount.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <h3 className="text-sm font-semibold text-foreground/70">{t("app.wastageByLocationTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.location")}</TableHead>
              <TableHead>{t("app.kpiWastageLossLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {production.wastageByLocation.map((row) => (
              <TableRow key={row.location}>
                <TableCell>{row.location === "unknown" ? "\u2014" : t(`app.location.${row.location}`)}</TableCell>
                <TableCell>{row.amount.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex items-center justify-end" data-no-print>
          <ExportCsvButton
            rows={production.wastageByReason.map((row) => ({ reason: t(`app.wastageReason.${row.reason}`), amount: row.amount }))}
            filename={`wastage-by-reason-${period}.csv`}
            columns={[
              { key: "reason", header: t("formLabels.reason") },
              { key: "amount", header: t("app.kpiWastageLossLabel") },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.commissionSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard label={t("app.commissionAccruedLabel")} value={commission.accrued.current} comparison={commission.accrued} favorable="down" t={t} />
          <KpiCard label={t("app.commissionPaidLabel")} value={commission.paid.current} comparison={commission.paid} favorable="up" t={t} />
          <KpiCard label={t("app.commissionOwedLabel")} value={commission.owed.current} comparison={commission.owed} favorable="down" t={t} />
        </div>

        <h3 className="text-sm font-semibold text-foreground/70">{t("app.commissionByRoleTitle")}</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.role")}</TableHead>
              <TableHead>{t("app.commissionAccruedLabel")}</TableHead>
              <TableHead>{t("app.commissionPaidLabel")}</TableHead>
              <TableHead>{t("app.commissionOwedLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {commission.byRole.map((row) => (
              <TableRow key={row.role}>
                <TableCell>{t(ROLE_LABEL_KEY[row.role])}</TableCell>
                <TableCell>{row.accrued.toLocaleString()}</TableCell>
                <TableCell>{row.paid.toLocaleString()}</TableCell>
                <TableCell>{row.owed.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex items-center justify-end" data-no-print>
          <ExportCsvButton
            rows={commission.byRole.map((row) => ({
              role: t(ROLE_LABEL_KEY[row.role]),
              accrued: row.accrued,
              paid: row.paid,
              owed: row.owed,
            }))}
            filename={`commission-by-role-${period}.csv`}
            columns={[
              { key: "role", header: t("formLabels.role") },
              { key: "accrued", header: t("app.commissionAccruedLabel") },
              { key: "paid", header: t("app.commissionPaidLabel") },
              { key: "owed", header: t("app.commissionOwedLabel") },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.customerDebtsSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard
            label={t("app.kpiCustomerReceivablesLabel")}
            value={customerDebts.totalOutstanding.current}
            comparison={customerDebts.totalOutstanding}
            favorable="down"
            t={t}
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("app.stockSnapshotSectionTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard
            label={t("app.rawMaterialValueLabel")}
            value={stock.rawMaterialValue.current}
            comparison={stock.rawMaterialValue}
            favorable="up"
            t={t}
          />
          <KpiCard
            label={t("app.finishedGoodsValueLabel")}
            value={stock.finishedGoodsValue.current}
            comparison={stock.finishedGoodsValue}
            favorable="up"
            t={t}
          />
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("app.belowMinimumStockCountLabel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{stock.belowMinimumCount.toLocaleString()}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="rounded-md border border-dashed border-border p-3 text-sm text-foreground/60" data-no-print>
        <span className="font-medium">{t("app.companyWideReportsKnownLimitsTitle")}: </span>
        {t("app.companyWideReportsKnownLimitsBody")}
      </p>
      <p className="text-xs text-foreground/40" data-no-print>
        {start} &ndash; {end}
      </p>
    </div>
  );
}
