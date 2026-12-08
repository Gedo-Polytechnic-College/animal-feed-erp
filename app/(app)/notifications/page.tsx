import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { resolveNotificationHrefs } from "@/lib/notifications/resolve-links";
import { EmptyState } from "@/components/states/empty-state";
import { NotificationsClient } from "./notifications-client";
import type { Notification } from "@/lib/supabase/types";

/** SH-04. A universal page (nav-config.ts) -- every role, including the
 * auditor, sees only their own rows (notifications_select, 0082). */
export default async function NotificationsPage() {
  const t = await getTranslations();
  const profile = await getCurrentProfile();
  if (!profile) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">{t("navigationGeneral.notifications")}</h1>
      </div>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  const notifications = (data ?? []) as Notification[];
  const hrefByNotificationId = await resolveNotificationHrefs(supabase, notifications, profile.role);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.notifications")}</h1>
      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-10 w-10" />}
          title={t("messagesAndValidation.youAreAllCaughtUp")}
          description={t("app.noNotificationsYet")}
        />
      ) : (
        <NotificationsClient
          notifications={notifications}
          hrefByNotificationId={Object.fromEntries(hrefByNotificationId)}
        />
      )}
    </div>
  );
}
