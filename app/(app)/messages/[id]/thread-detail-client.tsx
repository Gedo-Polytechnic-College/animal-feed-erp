"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { sendMessage, markMessageRead } from "@/lib/messages/actions";
import type { ThreadMessage } from "@/lib/messages/threads";

export function ThreadDetailClient({
  rootId,
  messages,
  myId,
  defaultReplyRecipientIds,
}: {
  rootId: string;
  messages: ThreadMessage[];
  myId: string;
  defaultReplyRecipientIds: string[];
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
    const myUnreadIds = messages.filter((m) => m.recipientIds.includes(myId)).map((m) => m.id);
    if (myUnreadIds.length === 0) return;
    markedRef.current = true;
    Promise.all(myUnreadIds.map((id) => markMessageRead({ message_id: id }))).then(() => router.refresh());
  }, [messages, myId, router]);

  function handleReply() {
    if (defaultReplyRecipientIds.length === 0) return;
    setError(null);
    startTransition(async () => {
      const result = await sendMessage({ body, recipient_ids: defaultReplyRecipientIds, parent_message_id: rootId });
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
      <div className="flex flex-col gap-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "flex flex-col gap-0.5 rounded-md border border-border px-3 py-2 text-sm",
              m.sender_id === myId ? "ml-8 bg-primary/10" : "mr-8 bg-surface",
            )}
          >
            <span className="text-xs text-foreground/60">
              {m.senderName} → {m.recipientNames.join(", ")} · {formatDate(m.created_at, locale)}
            </span>
            <span className="whitespace-pre-wrap">{m.body}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          placeholder={t("app.replyPlaceholder")}
          className="rounded-md border border-border bg-surface p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        {error && <p className="text-sm text-status-error">{error}</p>}
        <Button onClick={handleReply} disabled={isPending || !body.trim()} className="self-end">
          {t("buttonsAndActions.send")}
        </Button>
      </div>
    </div>
  );
}
