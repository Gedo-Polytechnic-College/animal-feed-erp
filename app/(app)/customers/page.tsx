import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { CustomersListClient } from "./customers-list-client";
import type { Customer } from "@/lib/supabase/types";

/** S-05: User 1 (seller) and User 5. */
export default async function CustomerListPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("*")
    .order("name");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuSeller.customers")}</h1>
      <CustomersListClient customers={(customers ?? []) as Customer[]} />
    </div>
  );
}
