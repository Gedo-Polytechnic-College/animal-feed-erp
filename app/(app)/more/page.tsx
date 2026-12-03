import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { ROLE_NAV_ITEMS, MOBILE_PRIMARY_COUNT } from "@/components/app-shell/nav-config";

/** Mobile bottom navigation's "More" menu: the role's remaining menu items. */
export default async function MorePage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/sign-in");

  const t = await getTranslations();
  const items = ROLE_NAV_ITEMS[profile.role].slice(MOBILE_PRIMARY_COUNT);

  return (
    <div className="flex flex-col gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium hover:bg-background"
          >
            <Icon className="h-5 w-5 text-foreground/60" />
            {t(item.labelKey)}
          </Link>
        );
      })}
    </div>
  );
}
