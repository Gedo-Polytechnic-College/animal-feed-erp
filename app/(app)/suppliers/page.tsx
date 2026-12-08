import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { SuppliersClient } from "./suppliers-client";
import type { Supplier } from "@/lib/supabase/types";

/** M-07: User 4 (management) and User 5. */
export default async function SuppliersPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreateSupplier = profile?.role !== "auditor";

  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("*")
    .order("name");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.supplierInformation")}</h1>
      <SuppliersClient suppliers={(suppliers ?? []) as Supplier[]} canCreateSupplier={canCreateSupplier} />
    </div>
  );
}
