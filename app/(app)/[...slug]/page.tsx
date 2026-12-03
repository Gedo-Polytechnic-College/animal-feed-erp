import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { NAV_LABEL_BY_HREF } from "@/components/app-shell/nav-config";

/**
 * Catch-all for every menu item (spec section 3) that isn't built in this
 * phase yet. A real page file for a given path always takes precedence
 * over this one, so this only ever renders for genuinely unbuilt routes.
 */
export default async function ComingSoonRoute({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const pathname = `/${slug.join("/")}`;
  const labelKey = NAV_LABEL_BY_HREF[pathname];
  if (!labelKey) notFound();

  const t = await getTranslations();
  return <ComingSoon label={t(labelKey)} />;
}
