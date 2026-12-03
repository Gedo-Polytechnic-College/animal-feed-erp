import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

/** SH-09: invalid or old link. */
export default async function NotFound() {
  const t = await getTranslations();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-2xl font-semibold">{t("messagesAndValidation.pageNotFound")}</h1>
      <Button asChild>
        <Link href="/dashboard">{t("buttonsAndActions.backToDashboard")}</Link>
      </Button>
    </div>
  );
}
