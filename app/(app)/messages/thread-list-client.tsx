"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { EmptyState } from "@/components/states/empty-state";
import { cn } from "@/lib/utils";
import type { ThreadSummary } from "@/lib/messages/threads";

/** Main Admin sees every conversation (messages_select lets them read
 * every root, by design -- C9 makes Main Admin the messaging hub). */
export function ThreadListClient({ threads }: { threads: ThreadSummary[] }) {
  const t = useTranslations();
  const locale = useLocale();

  if (threads.length === 0) {
    return <EmptyState title={t("app.noMessagesYet")} />;
  }

  return (
    <div className="flex flex-col gap-2">
      {threads.map((thread) => (
        <Link
          key={thread.rootId}
          href={`/messages/${thread.rootId}`}
          className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm hover:bg-background"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className={cn("truncate", thread.unread && "font-semibold")}>
              {thread.senderName} {thread.recipientNames.length > 0 && `→ ${thread.recipientNames.join(", ")}`}
            </span>
            <span className="truncate text-foreground/60">{thread.preview}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {thread.unread && <span className="h-2 w-2 rounded-full bg-status-error" aria-hidden />}
            <span className="whitespace-nowrap text-xs text-foreground/60">{formatDate(thread.lastAt, locale)}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}
