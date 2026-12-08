import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Profile, UserRole } from "@/lib/supabase/types";

const ROLE_LABEL_KEY: Record<UserRole, string> = {
  seller: "roles.seller",
  production: "roles.production",
  formula: "roles.formulaManager",
  management: "roles.management",
  main_admin: "roles.mainManagement",
  auditor: "roles.auditor",
};

/** MM-24: the five fixed accounts with email status. */
export default async function UserManagementPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("*")
    .order("user_no");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.userManagement")}</h1>
      <p className="text-sm text-foreground/60">{t("app.accountsTableCaption")}</p>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>#</TableHead>
            <TableHead>{t("formLabels.fullName")}</TableHead>
            <TableHead>{t("roles.user")}</TableHead>
            <TableHead>{t("app.contactUsername")}</TableHead>
            <TableHead>{t("formLabels.emailAddress")}</TableHead>
            <TableHead>{t("statusLabels.active")}</TableHead>
            <TableHead>{t("app.lastSignIn")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {((profiles ?? []) as Profile[]).map((profile) => (
            <TableRow key={profile.id}>
              <TableCell>{profile.user_no}</TableCell>
              <TableCell>{profile.full_name}</TableCell>
              <TableCell>{t(ROLE_LABEL_KEY[profile.role])}</TableCell>
              <TableCell>{profile.username}</TableCell>
              <TableCell>
                <div className="flex flex-col">
                  <span>{profile.email}</span>
                  <Badge status={profile.email_status === "real" ? "approved" : "pending"}>
                    {profile.email_status === "real"
                      ? t("app.emailStatusReal")
                      : t("app.emailStatusPlaceholder")}
                  </Badge>
                </div>
              </TableCell>
              <TableCell>
                <Badge status={profile.active ? "approved" : "neutral"}>
                  {profile.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                </Badge>
              </TableCell>
              <TableCell>
                {profile.last_sign_in_at
                  ? new Date(profile.last_sign_in_at).toLocaleString()
                  : t("app.never")}
              </TableCell>
              <TableCell>
                <Link
                  href={`/main-management/users/${profile.id}`}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  {t("buttonsAndActions.viewDetails")}
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
