import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { PurchaseForm } from "../purchase-form";
import type { RawMaterial, Supplier } from "@/lib/supabase/types";

/** M-03: Create Raw-Material Purchase. Optional ?correctedFrom=<id> (Q1: a corrected
 * copy of a rejected purchase). */
export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ correctedFrom?: string }>;
}) {
  const { correctedFrom } = await searchParams;
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  // Phase 6 item 7: /purchases is in the Auditor's own menu for the read-only
  // list/detail, but canAccessPath grants the whole /purchases/* subtree --
  // this page is the one write screen under it, so it gates itself, same as
  // every event function already rejects this role at the database layer.
  if (profile?.role === "auditor") redirect("/access-denied");

  const [{ data: materials }, { data: suppliers }, { data: settingRows }] = await Promise.all([
    supabase.from("raw_materials").select("*").eq("active", true).order("name"),
    supabase.from("suppliers").select("*").eq("active", true).order("name"),
    supabase.from("settings").select("*").eq("key", "dates.max_backdate_days"),
  ]);
  const maxBackdateDays = Number(settingRows?.[0]?.value ?? 30);

  let correctedFromLabel: string | null = null;
  if (correctedFrom) {
    const { data: original } = await supabase.from("purchases").select("*").eq("id", correctedFrom).single();
    if (original) {
      const material = (materials as RawMaterial[] | null ?? []).find((m) => m.id === original.raw_material_id);
      const supplier = (suppliers as Supplier[] | null ?? []).find((s) => s.id === original.supplier_id);
      correctedFromLabel = `${material?.name ?? ""} — ${supplier?.name ?? ""} (${original.quantity_kg} kg)`;
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.createRawMaterialPurchase")}</h1>
      <PurchaseForm
        materials={(materials as RawMaterial[] | null) ?? []}
        suppliers={(suppliers as Supplier[] | null) ?? []}
        correctedFromPurchaseId={correctedFrom}
        correctedFromLabel={correctedFromLabel}
        viewerRole={profile?.role ?? "management"}
        maxBackdateDays={maxBackdateDays}
      />
    </div>
  );
}
