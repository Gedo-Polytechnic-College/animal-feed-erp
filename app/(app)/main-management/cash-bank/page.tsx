import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { CashBankClient } from "./cash-bank-client";
import type { CashBankMovement } from "@/lib/supabase/types";

/** MM-17: Main Admin and auditor (the view's own role gate, 0113).
 * Cash and bank are tracked together as one account (decision 8) --
 * a running balance is sum(amount) over every movement below, each
 * already signed (+in, -out). Read-only: every movement here is
 * written by its own real entry point (sales, purchases, transport,
 * refunds, commission, expenses, capital) -- never created here. */
export default async function CashBankPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: movements } = await supabase
    .from("cash_bank_movements")
    .select("*")
    .order("movement_date", { ascending: false })
    .order("created_at", { ascending: false });

  const rows = (movements as CashBankMovement[] | null) ?? [];
  const balance = rows.reduce((sum, m) => sum + m.amount, 0);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.cashAndBankOverview")}</h1>
      <CashBankClient movements={rows} balance={balance} />
    </div>
  );
}
