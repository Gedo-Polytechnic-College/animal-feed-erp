"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { setLocale } from "@/lib/i18n/actions";
import { signOut } from "@/lib/auth/actions";
import { toEthiopian, formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { getAddisTodayLocalDate } from "@/lib/i18n/format-date";
import type { AppLanguage } from "@/lib/supabase/types";

export function Topbar({
  username,
  roleLabel,
  language,
  unreadNotificationCount,
}: {
  username: string;
  roleLabel: string;
  language: AppLanguage;
  unreadNotificationCount?: number;
}) {
  const router = useRouter();
  const t = useTranslations();
  const todayEthiopian = formatEthiopianDate(toEthiopian(getAddisTodayLocalDate()), language);

  async function handleSetLocale(next: AppLanguage) {
    if (next === language) return;
    await setLocale(next);
    router.refresh();
  }

  return (
    <header className="flex h-16 items-center justify-between gap-4 border-b border-border bg-surface px-4 md:px-6">
      <div className="text-sm text-foreground/60">
        <span className="hidden sm:inline">{t("app.todayInEthiopianCalendar")}: </span>
        {todayEthiopian}
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center overflow-hidden rounded-md border border-border text-sm">
          <button
            type="button"
            onClick={() => handleSetLocale("en")}
            className={`px-2 py-1 ${language === "en" ? "bg-primary text-primary-foreground" : ""}`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => handleSetLocale("om")}
            className={`px-2 py-1 ${language === "om" ? "bg-primary text-primary-foreground" : ""}`}
          >
            AO
          </button>
        </div>

        <Button variant="ghost" size="icon" asChild className="relative">
          <Link href="/notifications" aria-label={t("navigationGeneral.notifications")}>
            <Bell className="h-5 w-5" />
            {!!unreadNotificationCount && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-[10px] font-semibold text-white">
                {unreadNotificationCount}
              </span>
            )}
          </Link>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 rounded-md p-1 outline-none">
            <Avatar>
              <AvatarFallback>{username.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              {username}
              <div className="text-xs font-normal text-foreground/60">{roleLabel}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/profile">{t("navigationGeneral.profileLanguage")}</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => signOut()}>
              {t("navigationGeneral.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
