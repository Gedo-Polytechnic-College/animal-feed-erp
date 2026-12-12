import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ProductsListClient } from "./products-list-client";
import type { Product, AnimalCategory, AnimalBreedType, AnimalStage } from "@/lib/supabase/types";

/** Phase 7B item 1: Main Admin's product management screen -- create,
 * edit and classify a product by animal; never delete (deactivate only). */
export default async function ProductsPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: products }, { data: categories }, { data: breedTypes }, { data: stages }, { data: batches }] =
    await Promise.all([
      supabase.from("products").select("*").order("display_order"),
      supabase.from("animal_categories").select("*").order("display_order"),
      supabase.from("animal_breed_types").select("*").order("display_order"),
      supabase.from("animal_stages").select("*").order("display_order"),
      supabase.from("batches").select("product_id"),
    ]);

  const productIdsWithBatches = [...new Set((batches ?? []).map((b) => b.product_id as string))];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.products")}</h1>
      <ProductsListClient
        products={(products ?? []) as Product[]}
        categories={(categories ?? []) as AnimalCategory[]}
        breedTypes={(breedTypes ?? []) as AnimalBreedType[]}
        stages={(stages ?? []) as AnimalStage[]}
        productIdsWithBatches={productIdsWithBatches}
      />
    </div>
  );
}
