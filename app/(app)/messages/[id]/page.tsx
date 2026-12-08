import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { getThreadDetail } from "@/lib/messages/threads";
import { ThreadDetailClient } from "./thread-detail-client";

/** Only Main Admin has more than one conversation (C9), so only Main
 * Admin needs per-thread drill-down -- every other role's whole
 * conversation is already the flat feed at /messages. */
export default async function MessageThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations();
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "auditor") redirect("/access-denied");
  if (profile.role !== "main_admin") redirect("/messages");

  const supabase = await createClient();
  const thread = await getThreadDetail(supabase, id);
  if (!thread) notFound();

  const root = thread[0];
  // Reply box default: whoever isn't me in this thread -- the sender if
  // Main Admin didn't start it, otherwise the root's own recipients.
  const defaultReplyRecipientIds = root.sender_id === profile.id ? root.recipientIds : [root.sender_id];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.messages")}</h1>
      <ThreadDetailClient
        rootId={id}
        messages={thread}
        myId={profile.id}
        defaultReplyRecipientIds={defaultReplyRecipientIds}
      />
    </div>
  );
}
