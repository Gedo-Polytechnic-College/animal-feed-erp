import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { getPeriodRange, isReportPeriod, REPORT_PERIODS, type ReportPeriod } from "@/lib/reports/period";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import { ComingSoon } from "@/components/states/coming-soon";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import { formatQuantityNumber } from "@/lib/units/quantity";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  Sale,
  CustomerBalance,
  Customer,
  Batch,
  Product,
  RawMaterial,
  RawMaterialWac,
  RmStockSummary,
  FgStockSummary,
  Purchase,
  Supplier,
  UserRole,
} from "@/lib/supabase/types";

const PERIOD_LABEL_KEY: Record<ReportPeriod, string> = {
  day: "app.reportPeriodDay",
  week: "app.reportPeriodWeek",
  month: "app.reportPeriodMonth",
  year: "app.reportPeriodYear",
};

type Translator = Awaited<ReturnType<typeof getTranslations>>;

function PeriodSwitch({ period, t }: { period: ReportPeriod; t: Translator }) {
  return (
    <div className="flex items-center gap-2" data-no-print>
      <span className="text-sm text-foreground/60">{t("app.reportPeriodLabel")}:</span>
      {REPORT_PERIODS.map((p) => (
        <Link
          key={p}
          href={`/reports?period=${p}`}
          className={`rounded-md px-2 py-1 text-sm ${p === period ? "bg-primary text-primary-foreground" : "hover:bg-background"}`}
        >
          {t(PERIOD_LABEL_KEY[p])}
        </Link>
      ))}
    </div>
  );
}

/** Seller's own sales (S-13), plus Management/Main Admin/Auditor's company-wide view. */
async function SalesSection({
  supabase,
  period,
  t,
  ownSalesOnly,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  period: ReportPeriod;
  t: Translator;
  ownSalesOnly: boolean;
}) {
  const { start, end } = getPeriodRange(period);
  const [{ data: sales }, { data: balances }, { data: customers }] = await Promise.all([
    supabase.from("sales").select("*").gte("sale_date", start).lt("sale_date", end).neq("status", "voided"),
    supabase.from("customer_balances").select("*"),
    supabase.from("customers").select("*"),
  ]);
  const list = (sales ?? []) as Sale[];
  const customerById = new Map(((customers ?? []) as Customer[]).map((c) => [c.id, c.name]));
  const totalOutstanding = ((balances ?? []) as CustomerBalance[]).reduce((sum, b) => sum + Number(b.balance), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.salesInPeriodLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{list.reduce((sum, s) => sum + Number(s.total_amount), 0).toLocaleString()}</p>
            <p className="text-sm text-foreground/60">{t("app.salesCountLabel", { n: list.length })}</p>
          </CardContent>
        </Card>
        {!ownSalesOnly && (
          <Card>
            <CardHeader><CardTitle className="text-sm">{t("app.totalOutstandingLabel")}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{totalOutstanding.toLocaleString()}</p>
            </CardContent>
          </Card>
        )}
        {ownSalesOnly && (
          <Card>
            <CardHeader><CardTitle className="text-sm">{t("app.totalOutstandingLabel")}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{totalOutstanding.toLocaleString()}</p>
            </CardContent>
          </Card>
        )}
      </div>
      <div className="flex items-center justify-between" data-no-print>
        <span className="text-sm text-foreground/60">{t("app.salesCountLabel", { n: list.length })}</span>
        <ExportCsvButton
          rows={list.map((s) => ({
            date: s.sale_date,
            customer: customerById.get(s.customer_id) ?? s.customer_id,
            total: s.total_amount,
            status: s.status,
          }))}
          filename={`sales-${period}.csv`}
          columns={[
            { key: "date", header: t("formLabels.date") },
            { key: "customer", header: t("formLabels.customer") },
            { key: "total", header: t("formLabels.total") },
            { key: "status", header: t("statusLabels.status") },
          ]}
        />
      </div>
    </div>
  );
}

/** Production's stock (current, not period-bound) and output in the period (P-15 to P-18). */
async function StockAndOutputSection({
  supabase,
  period,
  t,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  period: ReportPeriod;
  t: Translator;
}) {
  const locale = await getLocale();
  const { start, end } = getPeriodRange(period);
  const [{ data: rmStock }, { data: fgStock }, { data: batches }, { data: products }] = await Promise.all([
    supabase.from("rm_stock_summary").select("*"),
    supabase.from("fg_stock_summary").select("*"),
    supabase.from("batches").select("*").gte("batch_date", start).lt("batch_date", end),
    supabase.from("products").select("*"),
  ]);
  const batchList = (batches ?? []) as Batch[];
  const rmStockList = (rmStock ?? []) as RmStockSummary[];
  const fgStockList = (fgStock ?? []) as FgStockSummary[];
  const productList = (products ?? []) as Product[];
  const productById = new Map(productList.map((p) => [p.id, p.name]));
  const packKgByProduct = new Map(productList.map((p) => [p.id, p.pack_kg]));
  const totalBags = batchList.reduce((sum, b) => sum + Number(b.bags_produced), 0);
  const totalKg = batchList.reduce((sum, b) => sum + Number(b.bags_produced) * (packKgByProduct.get(b.product_id) ?? 50), 0);
  const overLimitBatches = batchList.filter((b) => b.variance_status === "over_limit");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.batchesInPeriodLabel")}</CardTitle></CardHeader>
          <CardContent><p className="text-2xl font-semibold">{batchList.length}</p></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.bagsProducedInPeriodLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">
              {t("app.quantityEqualsLabel", {
                primary: formatQuantityNumber(totalKg),
                primaryUnit: t("app.unitKg"),
                secondary: totalBags.toLocaleString(),
                secondaryUnit: t("app.unitBags"),
              })}
            </p>
          </CardContent>
        </Card>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.rawMaterial")}</TableHead>
            <TableHead>{t("statusLabels.available")}</TableHead>
            <TableHead>{t("statusLabels.restricted")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rmStockList.map((r) => (
            <TableRow key={r.raw_material_id}>
              <TableCell>{r.raw_material_name}</TableCell>
              <TableCell>{Number(r.available_kg).toLocaleString()}</TableCell>
              <TableCell>{Number(r.restricted_kg).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.product")}</TableHead>
            <TableHead>{t("app.locationProductionArea")}</TableHead>
            <TableHead>{t("app.locationSellerWarehouse")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fgStockList.map((f) => (
            <TableRow key={f.product_id}>
              <TableCell>{f.product_name}</TableCell>
              <TableCell><FgQuantityDisplay bags={Number(f.production_area_bags)} packKg={f.pack_kg} /></TableCell>
              <TableCell><FgQuantityDisplay bags={Number(f.seller_warehouse_bags)} packKg={f.pack_kg} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.overLimitBatchesTitle")}</CardTitle></CardHeader>
        <CardContent>
          {overLimitBatches.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noOverLimitBatches")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.product")}</TableHead>
                  <TableHead>{t("dashboardAndReports.bagsProduced")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {overLimitBatches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell><EthiopianDateDisplay value={b.batch_date} language={locale} /></TableCell>
                    <TableCell>{productById.get(b.product_id) ?? "—"}</TableCell>
                    <TableCell><FgQuantityDisplay bags={Number(b.bags_produced)} packKg={packKgByProduct.get(b.product_id) ?? 50} /></TableCell>
                    <TableCell>
                      <Link href={`/production/batches/${b.id}`} className="text-primary underline-offset-4 hover:underline">
                        {t("buttonsAndActions.viewDetails")}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <div className="flex justify-end" data-no-print>
        <ExportCsvButton
          rows={batchList.map((b) => ({
            date: b.batch_date,
            product: productById.get(b.product_id) ?? "",
            bags_produced: b.bags_produced,
          }))}
          filename={`batches-${period}.csv`}
          columns={[
            { key: "date", header: t("formLabels.date") },
            { key: "product", header: t("formLabels.product") },
            { key: "bags_produced", header: t("dashboardAndReports.bagsProduced") },
          ]}
        />
      </div>
    </div>
  );
}

/** Formula Manager's cost view (F-17 to F-20): WAC and latest price, no period filter -- always current. */
async function FormulaCostsSection({
  supabase,
  t,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  t: Translator;
}) {
  const [{ data: wac }, { data: materials }] = await Promise.all([
    supabase.from("raw_material_wac").select("*"),
    supabase.from("raw_materials").select("*"),
  ]);
  const nameById = new Map(((materials ?? []) as RawMaterial[]).map((m) => [m.id, m.name]));
  const rows = (wac ?? []) as RawMaterialWac[];

  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.rawMaterial")}</TableHead>
            <TableHead>{t("app.currentWacLabel")}</TableHead>
            <TableHead>{t("app.latestPriceLabel")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.raw_material_id}>
              <TableCell>{nameById.get(r.raw_material_id) ?? "—"}</TableCell>
              <TableCell>{r.wac_per_kg === null ? t("app.pendingNoPurchasesYet") : Number(r.wac_per_kg).toLocaleString()}</TableCell>
              <TableCell>{r.latest_price_per_kg === null ? t("app.pendingNoPurchasesYet") : Number(r.latest_price_per_kg).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex justify-end" data-no-print>
        <ExportCsvButton
          rows={rows.map((r) => ({
            raw_material: nameById.get(r.raw_material_id) ?? "",
            current_wac: r.wac_per_kg,
            latest_price: r.latest_price_per_kg,
          }))}
          filename="formula-costs.csv"
          columns={[
            { key: "raw_material", header: t("formLabels.rawMaterial") },
            { key: "current_wac", header: t("app.currentWacLabel") },
            { key: "latest_price", header: t("app.latestPriceLabel") },
          ]}
        />
      </div>
    </div>
  );
}

/** Management/Main Admin/Auditor: purchases in the period (MM-01, MM-19 to MM-22). */
async function PurchasesSection({
  supabase,
  period,
  t,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  period: ReportPeriod;
  t: Translator;
}) {
  const { start, end } = getPeriodRange(period);
  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").gte("purchase_date", start).lt("purchase_date", end),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);
  const list = (purchases ?? []) as Purchase[];
  const materialById = new Map(((materials ?? []) as RawMaterial[]).map((m) => [m.id, m.name]));
  const supplierById = new Map(((suppliers ?? []) as Supplier[]).map((s) => [s.id, s.name]));
  const totalValue = list.reduce((sum, p) => sum + Number(p.quantity_kg) * Number(p.unit_price), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.purchasesInPeriodLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{totalValue.toLocaleString()}</p>
            <p className="text-sm text-foreground/60">{t("app.salesCountLabel", { n: list.length })}</p>
          </CardContent>
        </Card>
      </div>
      <div className="flex justify-end" data-no-print>
        <ExportCsvButton
          rows={list.map((p) => ({
            date: p.purchase_date,
            raw_material: materialById.get(p.raw_material_id) ?? "",
            supplier: supplierById.get(p.supplier_id) ?? "",
            kilograms: p.quantity_kg,
            status: p.status,
          }))}
          filename={`purchases-${period}.csv`}
          columns={[
            { key: "date", header: t("formLabels.date") },
            { key: "raw_material", header: t("formLabels.rawMaterial") },
            { key: "supplier", header: t("formLabels.supplier") },
            { key: "kilograms", header: t("formLabels.kilograms") },
            { key: "status", header: t("statusLabels.status") },
          ]}
        />
      </div>
    </div>
  );
}

/** S-13/P-15-18/F-17-20/M-11/MM-19-22: each role's own report view (section 11),
 * now reachable by every role (Phase 6 item 1), plus the Auditor (item 7). */
export default async function ReportsPage({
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

  const { period: rawPeriod } = await searchParams;
  const period: ReportPeriod = isReportPeriod(rawPeriod) ? rawPeriod : "month";

  const role = profile?.role as UserRole | undefined;
  if (!role) {
    return <ComingSoon label={t("navigationGeneral.reports")} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("navigationGeneral.reports")}</h1>
        <PrintButton />
      </div>
      <PeriodSwitch period={period} t={t} />

      {role === "seller" && <SalesSection supabase={supabase} period={period} t={t} ownSalesOnly />}
      {role === "production" && <StockAndOutputSection supabase={supabase} period={period} t={t} />}
      {role === "formula" && <FormulaCostsSection supabase={supabase} t={t} />}
      {role === "management" && (
        <>
          <h2 className="text-lg font-semibold">{t("app.purchasesInPeriodLabel")}</h2>
          <PurchasesSection supabase={supabase} period={period} t={t} />
          <h2 className="text-lg font-semibold">{t("app.salesInPeriodLabel")}</h2>
          <SalesSection supabase={supabase} period={period} t={t} ownSalesOnly={false} />
        </>
      )}
      {(role === "main_admin" || role === "auditor") && (
        <>
          <h2 className="text-lg font-semibold">{t("app.salesInPeriodLabel")}</h2>
          <SalesSection supabase={supabase} period={period} t={t} ownSalesOnly={false} />
          <h2 className="text-lg font-semibold">{t("app.purchasesInPeriodLabel")}</h2>
          <PurchasesSection supabase={supabase} period={period} t={t} />
          <h2 className="text-lg font-semibold">{t("app.stockAndOutputReportTitle")}</h2>
          <StockAndOutputSection supabase={supabase} period={period} t={t} />
          <h2 className="text-lg font-semibold">{t("app.formulaCostsReportTitle")}</h2>
          <FormulaCostsSection supabase={supabase} t={t} />
        </>
      )}
    </div>
  );
}
