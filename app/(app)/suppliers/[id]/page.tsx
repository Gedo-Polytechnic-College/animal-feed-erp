import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/states/empty-state";
import type { Supplier } from "@/lib/supabase/types";

/** M-07: "Open a supplier for history." Purchase history is empty until Phase 2. */
export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("*")
    .eq("id", id)
    .single();

  if (!supplier) notFound();
  const s = supplier as Supplier;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{s.name}</h1>
        <Badge status={s.active ? "approved" : "neutral"}>
          {s.active ? t("statusLabels.active") : t("statusLabels.inactive")}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("menuManagement.supplierInformation")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.phone")}</p>
            <p>{s.phone ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.townLocation")}</p>
            <p>{s.town ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.kebeleOrAddress")}</p>
            <p>{s.kebele ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("app.contactPerson")}</p>
            <p>{s.contact_person ?? "—"}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.purchaseHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState title={t("app.noPurchaseHistoryYet")} />
        </CardContent>
      </Card>
    </div>
  );
}
