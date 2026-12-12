import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { NutrientTargetsClient } from "./nutrient-targets-client";
import type { Product, NutrientDefinition, ProductNutrientTarget } from "@/lib/supabase/types";

/** Phase 7B item 3: nutrient target ranges per product (min/max),
 * entered by the Formula Manager or Main Admin -- never invented. */
export default async function NutrientTargetsPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canEdit = profile?.role === "formula" || profile?.role === "main_admin";

  const [{ data: products }, { data: definitions }, { data: targets }] = await Promise.all([
    supabase.from("products").select("*").eq("active", true).order("display_order"),
    supabase.from("nutrient_definitions").select("*").eq("active", true).order("display_order"),
    supabase.from("product_nutrient_targets").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("app.nutrientTargetsTitle")}</h1>
      <NutrientTargetsClient
        products={(products ?? []) as Product[]}
        definitions={(definitions ?? []) as NutrientDefinition[]}
        targets={(targets ?? []) as ProductNutrientTarget[]}
        canEdit={canEdit}
      />
    </div>
  );
}
