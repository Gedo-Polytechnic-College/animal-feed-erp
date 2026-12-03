import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { EmptyState } from "@/components/states/empty-state";

/** SH-04 template: empty until a later phase wires up real alerts. */
export default async function NotificationsPage() {
  const t = await getTranslations();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.notifications")}</h1>
      <EmptyState
        icon={<Bell className="h-10 w-10" />}
        title={t("messagesAndValidation.youAreAllCaughtUp")}
        description={t("app.noNotificationsYet")}
      />
    </div>
  );
}
