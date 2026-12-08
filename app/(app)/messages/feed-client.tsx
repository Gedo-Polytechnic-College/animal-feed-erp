"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/i18n/format-date";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { sendMessage, markMessageRead } from "@/lib/messages/actions";
import type { FeedMessage } from "@/lib/messages/threads";

/** Users 1-4's one conversation, with Main Admin -- a flat chat feed,
 * not a thread list (only Main Admin has more than one conversation). */
export function FeedClient({
  messages,
  mainAdminId,
}: {
  messages: FeedMessage[];
  mainAdminId: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current) return;
    const unreadIds = messages.filter((m) => m.unread).map((m) => m.id);
    if (unreadIds.length === 0) return;
    markedRef.current = true;
    Promise.all(unreadIds.map((id) => markMessageRead({ message_id: id }))).then(() => router.refresh());
  }, [messages, router]);

  function handleSend() {
    if (!mainAdminId) return;
    setError(null);
    startTransition(async () => {
      const result = await sendMessage({ body, recipient_ids: [mainAdminId], parent_message_id: null });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setBody("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {messages.length === 0 ? (
        <EmptyState title={t("app.noMessagesYet")} description={t("app.messageMainAdminBody")} />
      ) : (
        <div className="flex flex-col gap-2">
          {messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                "flex flex-col gap-0.5 rounded-md border border-border px-3 py-2 text-sm",
                m.fromMe ? "ml-8 bg-primary/10" : "mr-8 bg-surface",
              )}
            >
              <span className="text-xs text-foreground/60">
                {m.fromMe ? t("app.you") : t("roles.mainManagement")} · {formatDate(m.created_at, locale)}
              </span>
              <span className="whitespace-pre-wrap">{m.body}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder={t("app.messageMainAdminPlaceholder")}
          className="rounded-md border border-border bg-surface p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          disabled={!mainAdminId}
        />
        {error && <p className="text-sm text-status-error">{error}</p>}
        {!mainAdminId && <p className="text-sm text-status-error">{t("app.noMainAdminConfigured")}</p>}
        <Button onClick={handleSend} disabled={isPending || !body.trim() || !mainAdminId} className="self-end">
          {t("buttonsAndActions.send")}
        </Button>
      </div>
    </div>
  );
}
