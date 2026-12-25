import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import { getLowStockWarnings } from "@/lib/stock/low-stock";
import { getWaitingForMainAdmin } from "@/lib/main-admin/waiting";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HomeActionButton } from "@/components/app-shell/home-action-button";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import {
  ShoppingCart,
  Wallet,
  Truck,
  ClipboardCheck,
  PackageCheck,
  CalendarCheck,
  Factory,
  ArrowLeftRight,
  FlaskConical,
  Beaker,
  Tag,
  BarChart3,
  Users,
  Inbox,
  Settings,
  ShieldCheck,
} from "lucide-react";
import type {
  Purchase,
  RawMaterial,
  Supplier,
  FormulaVersion,
  CustomerBalance,
} from "@/lib/supabase/types";

/** Phase 4.2 item 2: low-stock warnings, shown on Main Admin, Management
 * and Production dashboards. Your answer: Available-only for raw
 * materials, production_area + seller_warehouse (never Held) for
 * products. */
async function LowStockCard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { rawMaterials, products } = await getLowStockWarnings(supabase);

  if (rawMaterials.length === 0 && products.length === 0) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.runningLowTitle")}</CardTitle></CardHeader>
        <CardContent><p className="text-sm text-foreground/60">{t("app.noLowStockWarnings")}</p></CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">{t("app.runningLowTitle")}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-2">
        {rawMaterials.map((m) => (
          <div key={m.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
            <span>{m.name}</span>
            <Badge status="error">{m.available_kg.toLocaleString()} / {m.min_stock_kg.toLocaleString()} kg</Badge>
          </div>
        ))}
        {products.map((p) => (
          <div key={p.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
            <span>{p.name}</span>
            <Badge status="error">
              <FgQuantityDisplay bags={p.usable_bags} packKg={p.pack_kg} /> / <FgQuantityDisplay bags={p.min_stock_bags} packKg={p.pack_kg} />
            </Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Phase 4.2 item 3: open customer orders, shown on Production, Management
 * and Main Admin dashboards. */
async function OpenOrdersCard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: orders } = await supabase.from("customer_orders").select("id").eq("status", "open");
  const count = orders?.length ?? 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm">{t("menuSeller.customerOrders")}</CardTitle>
        <Button asChild size="sm" variant="outline">
          <Link href="/orders">{t("buttonsAndActions.viewDetails")}</Link>
        </Button>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-foreground/60">
          {count === 0 ? t("app.noCustomerOrdersYet") : t("app.openOrdersCount", { n: count })}
        </p>
      </CardContent>
    </Card>
  );
}

/** F-01: drafts waiting on the Formula Manager's own attention. */
async function FormulaDashboard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: drafts } = await supabase.from("formula_versions").select("*").eq("state", "draft");
  const draftList = (drafts ?? []) as FormulaVersion[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/formulas" label={t("menuFormulaManager.formulas")} icon={FlaskConical} />
        <HomeActionButton href="/formulas/builder" label={t("menuFormulaManager.newVersion")} icon={Beaker} />
      </div>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.draftsWaitingLabel")}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-foreground/60">
            {draftList.length === 0 ? t("app.noDraftsWaiting") : t("app.draftsWaitingCount", { n: draftList.length })}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("menuProduction.rawMaterialStock")}</CardTitle></CardHeader>
        <CardContent>
          <Button asChild size="sm" variant="outline">
            <Link href="/raw-materials/stock">{t("buttonsAndActions.viewDetails")}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/** P-01: batches saved over the variance limit in the last 7 days
 * (information only, 0091 -- never a decision to make), plus Phase 4.2
 * items 2/3/4: low-stock warnings, open orders, today's workers. */
async function ProductionDashboard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const today = getAddisTodayIsoDate();
  const sevenDaysAgo = getAddisTodayIsoDate(new Date(new Date().getTime() - 7 * 24 * 60 * 60 * 1000));
  const [{ data: overLimit }, { data: attendanceToday }] = await Promise.all([
    supabase
      .from("batches")
      .select("id, product_id, products ( name )")
      .eq("variance_status", "over_limit")
      .gte("batch_date", sevenDaysAgo)
      .order("batch_date", { ascending: false }),
    supabase.from("worker_attendance").select("worker_id").eq("attendance_date", today),
  ]);
  const overLimitList = (overLimit ?? []) as unknown as { id: string; products: { name: string } | null }[];
  const presentCount = attendanceToday?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/raw-materials/receipts/new" label={t("menuProduction.receipts")} icon={PackageCheck} />
        <HomeActionButton href="/production/attendance" label={t("menuProduction.todaysWorkers")} icon={CalendarCheck} badge={presentCount === 0 ? 1 : undefined} />
        <HomeActionButton href="/production/batches/new" label={t("menuProduction.newProductionBatch")} icon={Factory} />
        <HomeActionButton href="/transfers/new" label={t("menuProduction.sendToSeller")} icon={ArrowLeftRight} />
      </div>
      <LowStockCard />
      <OpenOrdersCard />
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.overLimitBatchesRecentTitle")}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {overLimitList.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noOverLimitBatches")}</p>
          ) : (
            overLimitList.map((b) => (
              <Link
                key={b.id}
                href={`/production/batches/${b.id}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
              >
                <span>{b.products?.name ?? "—"}</span>
                <Badge status="pending">{t("app.varianceStatus.over_limit")}</Badge>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** S-01: incoming transfers to confirm, top overdue debts, plus Phase 4.2
 * items 3/5: new order and today's sales total. */
async function SellerDashboard() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const today = getAddisTodayIsoDate();
  const [{ data: incoming }, { data: debts }, { data: customers }, { data: todaysSales }] = await Promise.all([
    supabase.from("transfers").select("*").eq("status", "in_transit").order("dispatch_at").order("created_at"),
    supabase.from("customer_balances").select("*").gt("balance", 0).order("max_days_outstanding", { ascending: false }).limit(5),
    supabase.from("customers").select("*"),
    supabase.from("sales").select("id, total_amount").eq("sale_date", today),
  ]);
  const incomingList = (incoming ?? []) as { id: string; dispatch_at: string }[];
  const debtList = (debts ?? []) as CustomerBalance[];
  const customerById = new Map((customers ?? []).map((c) => [c.id as string, c.name as string]));
  const todaysSalesTotal = (todaysSales ?? []).reduce((sum, s) => sum + Number(s.total_amount), 0);
  const todaysSalesCount = todaysSales?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/sales/new" label={t("menuSeller.newSale")} icon={ShoppingCart} />
        <HomeActionButton href="/customers/debts" label={t("app.receivePaymentTitle")} icon={Wallet} />
        <HomeActionButton href="/transfers/incoming" label={t("menuSeller.incomingTransfers")} icon={Truck} badge={incomingList.length} />
        <HomeActionButton href="/orders/new" label={t("menuSeller.newOrder")} icon={ClipboardCheck} />
      </div>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.todaysSalesTitle")}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-foreground/60">{t("app.todaysSalesSummary", { n: todaysSalesCount, total: todaysSalesTotal.toLocaleString() })}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("menuSeller.incomingTransfers")}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {incomingList.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noIncomingTransfers")}</p>
          ) : (
            incomingList.map((tr) => (
              <Link
                key={tr.id}
                href="/transfers/incoming"
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
              >
                <span><EthiopianDateDisplay value={tr.dispatch_at} language={locale} /></span>
                <Badge status="pending">{t("app.transferStatus.in_transit")}</Badge>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("menuSeller.customerDebts")}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {debtList.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noOutstandingDebts")}</p>
          ) : (
            debtList.map((b) => (
              <Link
                key={b.customer_id}
                href={`/customers/${b.customer_id}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
              >
                <span>{customerById.get(b.customer_id) ?? "—"}</span>
                <Badge status={b.max_days_outstanding !== null && b.max_days_outstanding > 30 ? "error" : "neutral"}>
                  {Number(b.balance).toLocaleString()}
                </Badge>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Management: Phase 4.2 item 8 buttons (propose price, reports, workers)
 * plus items 2/6: low-stock warnings and today's workers (read-only). */
async function ManagementDashboard({ profileId }: { profileId: string }) {
  const t = await getTranslations();
  const supabase = await createClient();
  const today = getAddisTodayIsoDate();
  const [{ data: purchases }, { data: materials }, { data: suppliers }, { data: attendanceToday }] = await Promise.all([
    supabase.from("purchases").select("*").eq("status", "waiting_u5").neq("created_by", profileId).order("created_at").limit(10),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
    supabase.from("worker_attendance").select("worker_id").eq("attendance_date", today),
  ]);
  const list = (purchases as Purchase[] | null) ?? [];
  const materialsList = (materials as RawMaterial[] | null) ?? [];
  const suppliersList = (suppliers as Supplier[] | null) ?? [];
  const presentCount = attendanceToday?.length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/prices" label={t("menuManagement.proposePrice")} icon={Tag} />
        <HomeActionButton href="/main-management/workers" label={t("menuMainManagement.workers")} icon={Users} />
      </div>
      <LowStockCard />
      <Card>
        <CardHeader><CardTitle className="text-sm">{t("menuProduction.todaysWorkers")}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-foreground/60">{t("app.todaysWorkersCount", { n: presentCount })}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">{t("app.purchasesWaitingForYou")}</CardTitle>
          <Button asChild size="sm">
            <Link href="/purchases/new">{t("buttonsAndActions.createPurchase")}</Link>
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {list.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noPurchasesWaitingForYou")}</p>
          ) : (
            list.map((p) => (
              <Link
                key={p.id}
                href={`/purchases/${p.id}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
              >
                <span>
                  {materialsList.find((m) => m.id === p.raw_material_id)?.name ?? "—"} —{" "}
                  {suppliersList.find((s) => s.id === p.supplier_id)?.name ?? "—"}
                </span>
                <span>{p.quantity_kg} kg</span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Main Admin: Phase 4.2 item 7's count on the "Waiting for me" button,
 * plus items 2/3: low-stock warnings and open orders. */
async function MainAdminDashboard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const waiting = await getWaitingForMainAdmin(supabase, t);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/main-management/waiting-for-me" label={t("menuMainManagement.waitingForMe")} icon={Inbox} badge={waiting.length} />
        <HomeActionButton href="/purchases/new" label={t("app.newPurchaseLabel")} icon={ClipboardCheck} />
        <HomeActionButton href="/main-management/reports" label={t("menuMainManagement.companyWideReports")} icon={BarChart3} />
        <HomeActionButton href="/main-management/settings" label={t("menuMainManagement.systemSettings")} icon={Settings} />
      </div>
      <LowStockCard />
      <OpenOrdersCard />
    </div>
  );
}

/** Phase 6 item 7: a minimal, link-only home screen -- the auditor reads
 * everything from its own menu (reports, audit log, purchases, etc.);
 * nothing here is computed specially for this role. */
async function AuditorDashboard() {
  const t = await getTranslations();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <HomeActionButton href="/reports" label={t("navigationGeneral.reports")} icon={BarChart3} />
        <HomeActionButton href="/main-management/audit" label={t("menuMainManagement.auditUserActivity")} icon={ShieldCheck} />
      </div>
      <p className="text-sm text-foreground/60">{t("app.auditorReadOnlyNote")}</p>
    </div>
  );
}

export default async function DashboardPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role, id").eq("id", auth.user.id).single()
    : { data: null };

  if (profile?.role === "formula") return <FormulaDashboard />;
  if (profile?.role === "production") return <ProductionDashboard />;
  if (profile?.role === "seller") return <SellerDashboard />;
  if (profile?.role === "management") return <ManagementDashboard profileId={profile.id} />;
  if (profile?.role === "main_admin") return <MainAdminDashboard />;
  if (profile?.role === "auditor") return <AuditorDashboard />;

  return <ComingSoon label={t("navigationGeneral.dashboard")} />;
}
