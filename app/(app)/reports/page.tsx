import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Sale, CustomerBalance } from "@/lib/supabase/types";

/** S-13: basic sales reports for the Seller -- today, this month, and
 * total outstanding. */
export default async function ReportsPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  if (profile?.role !== "seller" && profile?.role !== "main_admin") {
    return <ComingSoon label={t("navigationGeneral.reports")} />;
  }

  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [{ data: todaySales }, { data: monthSales }, { data: balances }] = await Promise.all([
    supabase.from("sales").select("*").eq("sale_date", today).neq("status", "voided"),
    supabase.from("sales").select("*").gte("sale_date", monthStart).neq("status", "voided"),
    supabase.from("customer_balances").select("*"),
  ]);

  const todayList = (todaySales ?? []) as Sale[];
  const monthList = (monthSales ?? []) as Sale[];
  const totalOutstanding = ((balances ?? []) as CustomerBalance[]).reduce((sum, b) => sum + Number(b.balance), 0);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.reports")}</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.todaysSalesLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{todayList.reduce((sum, s) => sum + Number(s.total_amount), 0).toLocaleString()}</p>
            <p className="text-sm text-foreground/60">{t("app.salesCountLabel", { n: todayList.length })}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.thisMonthSalesLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{monthList.reduce((sum, s) => sum + Number(s.total_amount), 0).toLocaleString()}</p>
            <p className="text-sm text-foreground/60">{t("app.salesCountLabel", { n: monthList.length })}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.totalOutstandingLabel")}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{totalOutstanding.toLocaleString()}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
