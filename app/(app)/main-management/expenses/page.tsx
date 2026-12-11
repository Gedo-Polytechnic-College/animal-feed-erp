import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ExpensesClient } from "./expenses-client";
import type { Expense } from "@/lib/supabase/types";

/** MM-13 to MM-15: Main Admin only. Approved 5B-1 plan, item 4 -- a
 * closed list of 4 expense categories; purchases are inventory, never
 * recorded here. */
export default async function ExpensesPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: expenses } = await supabase
    .from("expenses")
    .select("*")
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.expenses")}</h1>
      <ExpensesClient expenses={(expenses as Expense[] | null) ?? []} />
    </div>
  );
}
