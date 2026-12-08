"use client";

import { useTranslations } from "next-intl";
import { Sidebar } from "./sidebar";
import { BottomNav } from "./bottom-nav";
import { Topbar } from "./topbar";
import { SessionExpiredDialog } from "@/components/states/session-expired-dialog";
import { Toaster } from "@/components/ui/toaster";
import { ToastContextProvider } from "@/hooks/use-toast";
import { useIdleTimer } from "@/hooks/use-idle-timer";
import { signOut } from "@/lib/auth/actions";
import type { AppLanguage, UserRole } from "@/lib/supabase/types";

export function AppShell({
  role,
  username,
  roleLabel,
  language,
  idleTimeoutMinutes,
  unreadMessageCount,
  unreadNotificationCount,
  children,
}: {
  role: UserRole;
  username: string;
  roleLabel: string;
  language: AppLanguage;
  idleTimeoutMinutes: number;
  unreadMessageCount: number;
  unreadNotificationCount: number;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const isIdle = useIdleTimer(idleTimeoutMinutes);

  return (
    <ToastContextProvider>
      <div className="flex min-h-screen">
        <div data-no-print>
          <Sidebar role={role} unreadMessageCount={unreadMessageCount} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div data-no-print>
            <Topbar
              username={username}
              roleLabel={roleLabel}
              language={language}
              unreadNotificationCount={unreadNotificationCount}
            />
          </div>
          <main className="flex-1 overflow-x-hidden p-4 pb-20 md:p-6 md:pb-6">{children}</main>
        </div>
        <div data-no-print>
          <BottomNav role={role} unreadMessageCount={unreadMessageCount} />
        </div>
      </div>

      <SessionExpiredDialog
        open={isIdle}
        title={t("messagesAndValidation.sessionExpired")}
        description={t("app.sessionExpiredBody", { n: idleTimeoutMinutes })}
        signInAgainLabel={t("buttonsAndActions.signInAgain")}
        onSignInAgain={() => signOut()}
      />

      <Toaster />
    </ToastContextProvider>
  );
}
