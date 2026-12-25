"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Bell, Inbox, AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { markNotificationRead } from "@/lib/notifications/actions";
import type { Notification, NotificationType } from "@/lib/supabase/types";

// Partial, not Record<NotificationType, ...>: the DB column is a plain
// `text` CHECK constraint, not an enum, so a migration can add a new type
// before this map (and a deploy) catches up. An unrecognized n.type must
// fall back, never crash the whole list.
const ICON_BY_TYPE: Partial<Record<NotificationType, typeof Bell>> = {
  message: Bell,
  waiting_for_me: Inbox,
  low_stock: AlertTriangle,
  batch_over_limit: AlertTriangle,
  request_decided: CheckCircle2,
};
const DEFAULT_ICON = Bell;

const BODY_KEY_BY_TYPE: Partial<Record<NotificationType, string>> = {
  message: "app.notificationMessageBody",
  waiting_for_me: "app.notificationWaitingBody",
  low_stock: "app.notificationLowStockBody",
  batch_over_limit: "app.notificationBatchOverLimitBody",
  request_decided: "app.notificationRequestDecidedBody",
};
const DEFAULT_BODY_KEY = "app.notificationGenericBody";

export function NotificationsClient({
  notifications,
  hrefByNotificationId,
}: {
  notifications: Notification[];
  hrefByNotificationId: Record<string, string>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();

  function handleOpen(n: Notification) {
    if (n.read_at === null) markNotificationRead({ notification_id: n.id }).then(() => router.refresh());
    router.push(hrefByNotificationId[n.id] ?? "/notifications");
  }

  function handleMarkAllRead() {
    Promise.all(
      notifications.filter((n) => n.read_at === null).map((n) => markNotificationRead({ notification_id: n.id })),
    ).then(() => router.refresh());
  }

  const hasUnread = notifications.some((n) => n.read_at === null);

  return (
    <div className="flex flex-col gap-3">
      {hasUnread && (
        <Button variant="outline" size="sm" className="self-end" onClick={handleMarkAllRead}>
          {t("app.markAllAsRead")}
        </Button>
      )}
      <div className="flex flex-col gap-2">
        {notifications.map((n) => {
          const Icon = ICON_BY_TYPE[n.type] ?? DEFAULT_ICON;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => handleOpen(n)}
              className={cn(
                "flex items-center gap-3 rounded-md border border-border px-3 py-2 text-left text-sm hover:bg-background",
                n.read_at === null && "bg-primary/5",
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", n.read_at === null ? "text-primary" : "text-foreground/40")} />
              <span className={cn("min-w-0 flex-1 truncate", n.read_at === null && "font-semibold")}>
                {t(BODY_KEY_BY_TYPE[n.type] ?? DEFAULT_BODY_KEY)}
              </span>
              <span className="shrink-0 whitespace-nowrap text-xs text-foreground/60">
                {formatDate(n.created_at, locale)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
