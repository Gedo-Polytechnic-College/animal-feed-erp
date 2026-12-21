"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";
import type { UserRole } from "@/lib/supabase/types";
import { MOBILE_PRIMARY_COUNT, ROLE_NAV_ITEMS } from "./nav-config";
import { cn } from "@/lib/utils";

export function BottomNav({ role, unreadMessageCount }: { role: UserRole; unreadMessageCount?: number }) {
  const pathname = usePathname();
  const t = useTranslations();
  const items = ROLE_NAV_ITEMS[role];
  const primary = items.slice(0, MOBILE_PRIMARY_COUNT);
  const hasMore = items.length > MOBILE_PRIMARY_COUNT;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface md:hidden">
      {primary.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-xs",
              active ? "text-primary" : "text-foreground/60",
            )}
          >
            {item.href === "/messages" && !!unreadMessageCount && (
              <span className="absolute right-3 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-[10px] font-semibold text-white">
                {unreadMessageCount}
              </span>
            )}
            <Icon className="h-5 w-5" />
            <span className="w-full truncate px-1 text-center">{t(item.labelKey)}</span>
          </Link>
        );
      })}
      {hasMore && (
        <Link
          href="/more"
          className={cn(
            "flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-xs",
            pathname === "/more" ? "text-primary" : "text-foreground/60",
          )}
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="w-full truncate px-1 text-center">{t("navigationGeneral.more")}</span>
        </Link>
      )}
    </nav>
  );
}
