import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { getThreadsForMainAdmin, getMyFeed } from "@/lib/messages/threads";
import { getMainAdminId } from "@/lib/messages/main-admin-id";
import { ThreadListClient } from "./thread-list-client";
import { FeedClient } from "./feed-client";

/** Phase 6B / C9. The auditor is never a sender or recipient and
 * defaults to no access (nav-config.ts already excludes /messages from
 * its menu, which is what route-guard.ts actually enforces) -- this
 * redirect only covers a direct hit on the URL. */
export default async function MessagesPage() {
  const t = await getTranslations();
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "auditor") redirect("/access-denied");

  const supabase = await createClient();

  if (profile.role === "main_admin") {
    const threads = await getThreadsForMainAdmin(supabase, profile.id);
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">{t("navigationGeneral.messages")}</h1>
        <ThreadListClient threads={threads} />
      </div>
    );
  }

  const [feed, mainAdminId] = await Promise.all([getMyFeed(supabase, profile.id), getMainAdminId()]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.messages")}</h1>
      <FeedClient messages={feed} mainAdminId={mainAdminId} />
    </div>
  );
}
