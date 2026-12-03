import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UserDetailActions } from "./user-detail-actions";
import type { Profile, UserRole } from "@/lib/supabase/types";

const ROLE_LABEL_KEY: Record<UserRole, string> = {
  seller: "roles.seller",
  production: "roles.production",
  formula: "roles.formulaManager",
  management: "roles.management",
  main_admin: "roles.mainManagement",
};

/** MM-25: account details, temporary-credential issuance, activate/deactivate. */
export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const caller = await getCurrentProfile();
  if (!caller) redirect("/sign-in");

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", id)
    .single<Profile>();

  if (!profile) notFound();

  const t = await getTranslations();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.userAccountDetails")}</h1>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <Field label={t("formLabels.fullName")} value={profile.full_name} />
          <Field label={t("roles.user")} value={t(ROLE_LABEL_KEY[profile.role])} />
          <Field label={t("app.contactUsername")} value={profile.username} />
          <Field label={t("formLabels.emailAddress")} value={profile.email} />
          <div className="flex flex-col gap-1">
            <span className="text-sm text-foreground/60">{t("statusLabels.active")}</span>
            <Badge status={profile.active ? "approved" : "neutral"}>
              {profile.active ? t("statusLabels.active") : t("statusLabels.inactive")}
            </Badge>
          </div>
          <Field
            label={t("app.lastSignIn")}
            value={
              profile.last_sign_in_at
                ? new Date(profile.last_sign_in_at).toLocaleString()
                : t("app.never")
            }
          />
        </CardContent>
      </Card>

      <UserDetailActions profile={profile} isOwnAccount={profile.id === caller.id} />
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-foreground/60">{label}</span>
      <span>{value}</span>
    </div>
  );
}
