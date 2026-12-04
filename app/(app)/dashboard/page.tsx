import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Purchase, RawMaterial, Supplier, FormulaVersion, Batch, Product } from "@/lib/supabase/types";

/** F-01: drafts waiting on the Formula Manager's own attention. */
async function FormulaDashboard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: drafts } = await supabase.from("formula_versions").select("*").eq("state", "draft");
  const draftList = (drafts ?? []) as FormulaVersion[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">{t("app.draftsWaitingLabel")}</CardTitle>
          <Button asChild size="sm">
            <Link href="/formulas">{t("menuFormulaManager.formulas")}</Link>
          </Button>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-foreground/60">
            {draftList.length === 0 ? t("app.noDraftsWaiting") : t("app.draftsWaitingCount", { n: draftList.length })}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

/** P-01: batches with a variance still awaiting User 5's decision. */
async function ProductionDashboard() {
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: pending }, { data: products }] = await Promise.all([
    supabase.from("batches").select("*").eq("variance_status", "variance_pending").order("created_at"),
    supabase.from("products").select("*"),
  ]);
  const pendingList = (pending ?? []) as Batch[];
  const productById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">{t("app.varianceHoldsTitle")}</CardTitle>
          <Button asChild size="sm">
            <Link href="/production/batches/new">{t("menuProduction.newProductionBatch")}</Link>
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {pendingList.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noVariancesPending")}</p>
          ) : (
            pendingList.map((b) => (
              <Link
                key={b.id}
                href={`/production/batches/${b.id}`}
                className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
              >
                <span>{productById.get(b.product_id)?.name ?? "—"}</span>
                <Badge status="pending">{t("app.varianceStatus.variance_pending")}</Badge>
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** M-01 (partial): purchases waiting for the signed-in manager. The rest of the
 * dashboard (sales) is a later phase. */
export default async function DashboardPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role, id").eq("id", auth.user.id).single()
    : { data: null };

  if (profile?.role === "formula") return <FormulaDashboard />;
  if (profile?.role === "production") return <ProductionDashboard />;

  if (profile?.role !== "management" && profile?.role !== "main_admin") {
    return <ComingSoon label={t("navigationGeneral.dashboard")} />;
  }

  const waitingStatus = profile.role === "management" ? "waiting_u5" : "waiting_u4";
  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase
      .from("purchases")
      .select("*")
      .eq("status", waitingStatus)
      .neq("created_by", profile.id)
      .order("created_at")
      .limit(10),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);
  const list = (purchases as Purchase[] | null) ?? [];
  const materialsList = (materials as RawMaterial[] | null) ?? [];
  const suppliersList = (suppliers as Supplier[] | null) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.dashboard")}</h1>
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
