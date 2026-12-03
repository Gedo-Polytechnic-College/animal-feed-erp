import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

/** SH-08: shown when a role opens a page outside its permissions (enforced on the server, not only hidden in the menu). */
export default async function AccessDeniedPage() {
  const t = await getTranslations();
  return (
    <div className="flex flex-col items-center justify-center gap-4 p-10 text-center">
      <h1 className="text-2xl font-semibold">{t("messagesAndValidation.accessDenied")}</h1>
      <p className="text-foreground/60">{t("messagesAndValidation.yourRoleCannotOpenThisPage")}</p>
      <div className="flex gap-2">
        <Button asChild>
          <Link href="/dashboard">{t("buttonsAndActions.backToDashboard")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/messages">{t("navigationGeneral.messages")}</Link>
        </Button>
      </div>
    </div>
  );
}
