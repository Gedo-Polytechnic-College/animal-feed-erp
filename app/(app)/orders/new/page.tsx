import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { NewOrderClient } from "./new-order-client";
import type { Customer, Product } from "@/lib/supabase/types";

export default async function NewOrderPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: customers }, { data: products }] = await Promise.all([
    supabase.from("customers").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuSeller.newOrder")}</h1>
      <NewOrderClient customers={(customers ?? []) as Customer[]} products={(products ?? []) as Product[]} />
    </div>
  );
}
