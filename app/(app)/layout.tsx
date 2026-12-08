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

  return (
    <AppShell
      role={profile.role}
      username={profile.username}
      roleLabel={t(ROLE_LABEL_KEY[profile.role])}
      language={profile.language}
      idleTimeoutMinutes={settings.idleTimeoutMinutes}
    >
      {children}
    </AppShell>
  );
}
