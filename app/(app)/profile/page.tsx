import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { ProfileTabs } from "./profile-tabs";
import type { UserRole } from "@/lib/supabase/types";

const ROLE_LABEL_KEY: Record<UserRole, string> = {
  seller: "roles.seller",
  production: "roles.production",
  formula: "roles.formulaManager",
  management: "roles.management",
  main_admin: "roles.mainManagement",
  auditor: "roles.auditor",
};

/** SH-05 to SH-07 templates, combined for every role (MM-28 for User 5). */
export default async function ProfilePage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/sign-in");

  const supabase = await createClient();
  const settings = await getAppSettings(supabase);
  const t = await getTranslations();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("navigationGeneral.profileLanguage")}</h1>
      <ProfileTabs
        profile={profile}
        roleLabel={t(ROLE_LABEL_KEY[profile.role])}
        passwordPolicy={settings.passwordPolicy}
      />
    </div>
  );
}
