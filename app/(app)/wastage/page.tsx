import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { WastageListClient } from "./wastage-list-client";
import type { WastageRecord, RawMaterialName, Product } from "@/lib/supabase/types";

/** Phase 7A item 4: Production requests a raw-material or
 * production-area write-off; the Seller requests a seller-warehouse
 * write-off. Only Main Admin approves. */
export default async function WastagePage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  const role = profile?.role;
  if (role !== "production" && role !== "seller" && role !== "main_admin") {
    return <ComingSoon label={t("menuProduction.wastage")} />;
  }
  const effectiveRole: "production" | "seller" = role === "seller" ? "seller" : "production";

  const [{ data: records }, { data: rawMaterials }, { data: products }, { data: settingRows }] = await Promise.all([
    supabase.from("wastage_records").select("*").order("requested_at", { ascending: false }),
    // Seller has wastage_records_select but no raw_materials_select --
    // this narrow view is id/name/active only, see 0138.
    supabase.from("raw_material_names").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("settings").select("*").eq("key", "dates.max_backdate_days"),
  ]);
  const maxBackdateDays = Number(settingRows?.[0]?.value ?? 30);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.wastage")}</h1>
      <WastageListClient
        role={effectiveRole}
        records={(records ?? []) as WastageRecord[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterialName[]}
        products={(products ?? []) as Product[]}
        maxBackdateDays={maxBackdateDays}
      />
    </div>
  );
}
