import { Construction } from "lucide-react";
import { getTranslations } from "next-intl/server";

/** Stub for a nav item listed in the role's menu (spec section 3) that isn't built in this phase. */
export async function ComingSoon({ label }: { label: string }) {
  const t = await getTranslations();
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-16 text-center">
      <Construction className="h-10 w-10 text-foreground/40" />
      <p className="text-sm text-foreground/60">{label}</p>
      <p className="font-medium">{t("app.comingSoonTitle")}</p>
      <p className="text-sm text-foreground/60">{t("app.comingSoonBody")}</p>
    </div>
  );
}
