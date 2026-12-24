import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TransferDetailClient } from "./transfer-detail-client";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import type { Transfer, TransferLine, TransferCase, Product } from "@/lib/supabase/types";

const STATUS_BADGE = {
  in_transit: "pending",
  confirmed: "approved",
  count_mismatch: "error",
  cancelled: "neutral",
} as const;

/** P-13: transfer details, lines, and (for a count-mismatch transfer)
 * Production's findings and User 5's decision. */
export default async function TransferDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  const [{ data: transfer }, { data: lines }, { data: products }, { data: transferCase }] = await Promise.all([
    supabase.from("transfers").select("*").eq("id", id).single(),
    supabase.from("transfer_lines").select("*").eq("transfer_id", id),
    supabase.from("products").select("*"),
    supabase.from("transfer_cases").select("*").eq("transfer_id", id).maybeSingle(),
  ]);

  if (!transfer) notFound();
  const tr = transfer as Transfer;
  const lineList = (lines ?? []) as TransferLine[];
  const productById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{formatDocNumber("T", tr.transfer_no)}</h1>
          <p className="text-sm text-foreground/60"><EthiopianDateDisplay value={tr.dispatch_at} language={locale} /></p>
        </div>
        <Badge status={STATUS_BADGE[tr.status]}>{t(`app.transferStatus.${tr.status}`)}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("formLabels.bags")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.product")}</TableHead>
                <TableHead>{t("formLabels.bags")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lineList.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{productById.get(l.product_id)?.name ?? "—"}</TableCell>
                  <TableCell><FgQuantityDisplay bags={Number(l.bags_sent)} packKg={productById.get(l.product_id)?.pack_kg ?? 50} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {tr.vehicle_plate && <p className="mt-2 text-sm text-foreground/60">{t("formLabels.vehiclePlateNumber")}: {tr.vehicle_plate}</p>}
          {tr.note && <p className="text-sm text-foreground/60">{t("formLabels.notes")}: {tr.note}</p>}
        </CardContent>
      </Card>

      {transferCase && (
        <TransferDetailClient
          transferCase={transferCase as TransferCase}
          canAddFindings={profile?.role === "production" || profile?.role === "main_admin"}
          canDecide={profile?.role === "main_admin"}
        />
      )}
    </div>
  );
}
