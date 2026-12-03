import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** M-01 (partial): purchases waiting for the signed-in manager. The rest of the
 * dashboard (sales, stock, production) is a later phase. */
export default async function DashboardPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role, id").eq("id", auth.user.id).single()
    : { data: null };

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
