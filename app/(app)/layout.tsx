import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { AppShell } from "@/components/app-shell/app-shell";
import type { UserRole } from "@/lib/supabase/types";

const ROLE_LABEL_KEY: Record<UserRole, string> = {
  seller: "roles.seller",
  production: "roles.production",
  formula: "roles.formulaManager",
  management: "roles.management",
  main_admin: "roles.mainManagement",
  auditor: "roles.auditor",
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) {
    redirect("/sign-in");
  }

  const supabase = await createClient();
  const settings = await getAppSettings(supabase);
  const t = await getTranslations();

  // Phase 6B: unread counts for the sidebar's Messages badge and the
  // topbar bell -- two different counts, since a message you haven't
  // read and a notification you haven't dismissed aren't the same thing
  // (mark_message_read and mark_notification_read are separate RPCs).
  const [{ count: unreadMessageCount }, { count: unreadNotificationCount }] = await Promise.all([
    supabase.from("message_recipients").select("*", { count: "exact", head: true }).eq("recipient_id", profile.id).is("read_at", null),
    supabase.from("notifications").select("*", { count: "exact", head: true }).eq("recipient_id", profile.id).is("read_at", null),
  ]);

  return (
    <AppShell
      role={profile.role}
      username={profile.username}
      roleLabel={t(ROLE_LABEL_KEY[profile.role])}
      language={profile.language}
      idleTimeoutMinutes={settings.idleTimeoutMinutes}
      unreadMessageCount={unreadMessageCount ?? 0}
      unreadNotificationCount={unreadNotificationCount ?? 0}
    >
      {children}
    </AppShell>
  );
}
