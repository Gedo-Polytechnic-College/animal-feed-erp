"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";
import type { UserRole } from "@/lib/supabase/types";
import { MOBILE_PRIMARY_COUNT, ROLE_NAV_ITEMS } from "./nav-config";
import { cn } from "@/lib/utils";

/** Phase 4.2 item 8, your answer 3: desktop shows the same primary
 * items as mobile, plus "More" -- nothing removed, just moved. */
export function Sidebar({ role, unreadMessageCount }: { role: UserRole; unreadMessageCount?: number }) {
  const pathname = usePathname();
  const t = useTranslations();
  const items = ROLE_NAV_ITEMS[role];
  const primary = items.slice(0, MOBILE_PRIMARY_COUNT);
  const hasMore = items.length > MOBILE_PRIMARY_COUNT;

  return (
    <aside className="hidden w-64 shrink-0 border-r border-border bg-surface md:flex md:flex-col">
      <div className="flex h-16 items-center gap-2 border-b border-border px-6">
        <span className="h-6 w-6 rounded bg-primary" aria-hidden />
        <span className="font-semibold">Animal Feed ERP</span>
      </div>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
        {primary.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground/80 hover:bg-background",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{t(item.labelKey)}</span>
              {item.href === "/messages" && !!unreadMessageCount && (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-status-error px-1 text-xs font-semibold text-white">
                  {unreadMessageCount}
                </span>
              )}
            </Link>
          );
        })}
        {hasMore && (
          <Link
            href="/more"
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname === "/more" ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-background",
            )}
          >
            <MoreHorizontal className="h-4 w-4 shrink-0" />
            <span className="truncate">{t("navigationGeneral.more")}</span>
          </Link>
        )}
      </nav>
    </aside>
  );
}
