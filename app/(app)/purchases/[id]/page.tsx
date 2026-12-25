import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { PurchaseDetailClient } from "./purchase-detail-client";
import type {
  Purchase,
  PurchaseApproval,
  PurchaseResolution,
  PurchasePayable,
  RawMaterial,
  RmReceipt,
  Supplier,
  SupplierPayment,
  UserRole,
} from "@/lib/supabase/types";

/** M-04 / MM-03 / MM-04: one shared detail page -- the client component shows only
 * the actions the viewer's role and the purchase's current state actually allow. */
export default async function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: viewerProfile } = auth.user
    ? await supabase.from("profiles").select("role, id").eq("id", auth.user.id).single()
    : { data: null };

  const { data: purchase } = await supabase.from("purchases").select("*").eq("id", id).single();
  if (!purchase) notFound();
  const p = purchase as Purchase;

  const [
    { data: material },
    { data: supplier },
    { data: approvals },
    { data: receipts },
    { data: resolutions },
    { data: payable },
    { data: correctedTo },
  ] = await Promise.all([
    supabase.from("raw_materials").select("*").eq("id", p.raw_material_id).single(),
    supabase.from("suppliers").select("*").eq("id", p.supplier_id).single(),
    supabase.from("purchase_approvals").select("*").eq("purchase_id", id).order("created_at"),
    supabase.from("rm_receipts").select("*").eq("purchase_id", id).order("received_at").order("created_at"),
    supabase.from("purchase_resolutions").select("*").eq("purchase_id", id).order("proposed_at"),
    supabase.from("purchase_payables").select("*").eq("purchase_id", id).single(),
    supabase.from("purchases").select("*").eq("corrected_from_purchase_id", id),
  ]);

  let correctedFrom: Purchase | null = null;
  if (p.corrected_from_purchase_id) {
    const { data } = await supabase.from("purchases").select("*").eq("id", p.corrected_from_purchase_id).single();
    correctedFrom = data as Purchase | null;
  }

  const { data: paymentsRaw } = await supabase.from("supplier_payments").select("*").eq("purchase_id", id).order("paid_at");

  let proposedCloseByRole: string | null = null;
  if (p.delivery_close_proposed_by) {
    const { data } = await supabase.from("profiles").select("role").eq("id", p.delivery_close_proposed_by).single();
    proposedCloseByRole = data?.role ?? null;
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.purchaseDetails")}</h1>
      <PurchaseDetailClient
        purchase={p}
        material={material as RawMaterial}
        supplier={supplier as Supplier}
        approvals={(approvals as PurchaseApproval[] | null) ?? []}
        receipts={(receipts as RmReceipt[] | null) ?? []}
        resolutions={(resolutions as PurchaseResolution[] | null) ?? []}
        payable={payable as PurchasePayable | null}
        payments={(paymentsRaw as SupplierPayment[] | null) ?? []}
        correctedFrom={correctedFrom}
        correctedTo={(correctedTo as Purchase[] | null) ?? []}
        viewerRole={(viewerProfile?.role as UserRole) ?? null}
        viewerId={viewerProfile?.id ?? null}
        proposedCloseByRole={proposedCloseByRole}
      />
    </div>
  );
}
