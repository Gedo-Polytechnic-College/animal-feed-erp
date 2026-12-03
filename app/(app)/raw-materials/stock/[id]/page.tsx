import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { RawMaterial, RmMovement, RmStockSummary } from "@/lib/supabase/types";

/** P-03: ledger of one raw material -- receipts, releases, consumption, adjustments. */
export default async function RawMaterialStockDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: material } = await supabase.from("raw_materials").select("*").eq("id", id).single();
  if (!material) notFound();
  const m = material as RawMaterial;

  const { data: summary } = await supabase.from("rm_stock_summary").select("*").eq("raw_material_id", id).single();
  const s = summary as RmStockSummary | null;

  const { data: movements } = await supabase
    .from("rm_movements")
    .select("*")
    .eq("raw_material_id", id)
    .order("occurred_at", { ascending: false });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{m.name}</h1>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("statusLabels.available")}</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{(s?.available_kg ?? 0).toLocaleString()} kg</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("statusLabels.restricted")}</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{(s?.restricted_kg ?? 0).toLocaleString()} kg</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("formLabels.kilograms")}</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{(s?.total_kg ?? 0).toLocaleString()} kg</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.stockLedgerTitle")}</CardTitle></CardHeader>
        <CardContent>
          {!movements || movements.length === 0 ? (
            <EmptyState title={t("app.noMovementsInPeriod")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.reference")}</TableHead>
                  <TableHead>{t("statusLabels.available")} / {t("statusLabels.restricted")}</TableHead>
                  <TableHead>{t("formLabels.quantity")}</TableHead>
                  <TableHead>{t("formLabels.notes")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(movements as RmMovement[]).map((mv) => (
                  <TableRow key={mv.id}>
                    <TableCell>{new Date(mv.occurred_at).toLocaleString()}</TableCell>
                    <TableCell>{mv.movement_type}{mv.reference_id ? ` (${mv.reference_type} ${mv.reference_id.slice(0, 8)})` : ""}</TableCell>
                    <TableCell>{t(mv.bucket === "available" ? "statusLabels.available" : "statusLabels.restricted")}</TableCell>
                    <TableCell className={mv.quantity_kg < 0 ? "text-status-error" : undefined}>
                      {mv.quantity_kg.toLocaleString()}
                    </TableCell>
                    <TableCell className="max-w-xs truncate">{mv.note ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
