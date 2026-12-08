import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ProductPickerClient } from "../product-picker-client";
import type { Product } from "@/lib/supabase/types";

/** Entry point for the Formula Builder nav item -- pick a product, then build. */
export default async function FormulaBuilderEntryPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  // Phase 6 item 7: this picker only ever leads to the write screen at
  // /formulas/:id/builder (which gates itself); gate here too so the
  // Auditor never lands on a dead end reachable only through /formulas's
  // menu-prefix grant.
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  if (profile?.role === "auditor") redirect("/access-denied");

  const { data: products } = await supabase.from("products").select("*").order("display_order");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.formulaBuilder")}</h1>
      <ProductPickerClient products={(products ?? []) as Product[]} hrefTemplate="/formulas/:id/builder" />
    </div>
  );
}
