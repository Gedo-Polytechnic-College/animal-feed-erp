import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/states/coming-soon";

export default async function DashboardPage() {
  const t = await getTranslations();
  return <ComingSoon label={t("navigationGeneral.dashboard")} />;
}
