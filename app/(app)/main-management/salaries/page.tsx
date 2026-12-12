import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { SalariesClient } from "./salaries-client";
import type { CommissionOwed, CommissionPayment, Worker, Profile } from "@/lib/supabase/types";

/**
 * MM-08 to MM-12 (repurposed -- decision 6: no salary, tax or pension,
 * commission only; worker_pay is deprecated, 0115). Main Admin only.
 * Each row's accrued/paid/owed comes from commission_owed (0110),
 * itself built from batches' own frozen commission_production_rate/
 * commission_formula_rate/formula_manager_id (0105) and, since 0136,
 * sales' own frozen commission_seller_rate/commission_management_rate
 * -- never live settings, so a later Settings change never changes a
 * past owed amount. The only three roles that can ever be a "profile"
 * beneficiary are Formula (batches), Seller and Management (sales).
 */
export default async function SalariesPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: owed }, { data: workers }, { data: profiles }, { data: payments }] = await Promise.all([
    supabase.from("commission_owed").select("*"),
    supabase.from("workers").select("*"),
    supabase.from("profiles").select("*").in("role", ["formula", "seller", "management"]),
    supabase.from("commission_payments").select("*").order("created_at", { ascending: false }),
  ]);

  const workerMap = new Map(((workers as Worker[] | null) ?? []).map((w) => [w.id, w.full_name]));
  const profileMap = new Map(((profiles as Profile[] | null) ?? []).map((p) => [p.id, p.full_name]));

  const owedRows = ((owed as CommissionOwed[] | null) ?? []).map((o) => ({
    ...o,
    name: o.beneficiary_type === "worker" ? (workerMap.get(o.beneficiary_id) ?? o.beneficiary_id) : (profileMap.get(o.beneficiary_id) ?? o.beneficiary_id),
  }));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.salaries")}</h1>
      <p className="text-sm text-foreground/60">{t("app.commissionDeprecatedSalaryNote")}</p>
      <SalariesClient
        owed={owedRows}
        workers={(workers as Worker[] | null) ?? []}
        profiles={(profiles as Profile[] | null) ?? []}
        payments={(payments as CommissionPayment[] | null) ?? []}
        workerNames={Object.fromEntries(workerMap)}
        profileNames={Object.fromEntries(profileMap)}
      />
    </div>
  );
}
