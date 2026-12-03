"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DeleteVoidDialog } from "@/components/states/delete-void-dialog";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { issueTemporaryCredential, setAccountActive } from "@/lib/admin/actions";
import type { Profile } from "@/lib/supabase/types";

export function UserDetailActions({
  profile,
  isOwnAccount,
}: {
  profile: Profile;
  isOwnAccount: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();

  const [issueOpen, setIssueOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [issuedCredential, setIssuedCredential] = useState<{
    password: string;
    expiresInMinutes: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleIssue(reason: string) {
    startTransition(async () => {
      const result = await issueTemporaryCredential(profile.id, reason);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setIssueOpen(false);
      setIssuedCredential({
        password: result.temporaryPassword,
        expiresInMinutes: result.expiresInMinutes,
      });
      router.refresh();
    });
  }

  function handleToggleActive() {
    startTransition(async () => {
      const result = await setAccountActive(profile.id, !profile.active);
      setToggleOpen(false);
      if ("error" in result) {
        toast({ title: result.error, variant: "destructive" });
        return;
      }
      toast({ title: t("buttonsAndActions.save") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {!isOwnAccount && (
          <Button onClick={() => setIssueOpen(true)}>{t("app.issueTemporaryCredential")}</Button>
        )}
        <Button variant="outline" onClick={() => setToggleOpen(true)} disabled={isOwnAccount && profile.active}>
          {profile.active ? t("app.deactivateAccount") : t("app.activateAccount")}
        </Button>
      </div>

      {isOwnAccount && (
        <p className="text-sm text-foreground/60">{t("app.cannotIssueToOwnAccount")}</p>
      )}

      {issuedCredential && (
        <Card>
          <CardContent className="flex flex-col gap-2 pt-6">
            <p className="font-medium text-status-restricted">
              {t("app.temporaryCredentialIssued")}
            </p>
            <p className="text-sm text-foreground/60">{t("app.temporaryCredentialShownOnce")}</p>
            <p className="rounded-md bg-background px-3 py-2 font-mono text-lg tracking-wide">
              {issuedCredential.password}
            </p>
            <p className="text-sm text-foreground/60">
              {t("app.temporaryCredentialExpiresIn", { n: issuedCredential.expiresInMinutes })}
            </p>
          </CardContent>
        </Card>
      )}

      <DeleteVoidDialog
        open={issueOpen}
        onOpenChange={setIssueOpen}
        title={t("app.issueTemporaryCredential")}
        description={t("app.temporaryCredentialShownOnce")}
        reasonLabel={t("app.overrideReason")}
        cancelLabel={t("buttonsAndActions.cancel")}
        confirmLabel={t("app.issueTemporaryCredential")}
        reasonRequiredMessage={t("app.reasonRequired")}
        onConfirm={handleIssue}
        confirming={isPending}
      />

      <ConfirmationDialog
        open={toggleOpen}
        onOpenChange={setToggleOpen}
        title={profile.active ? t("app.deactivateAccount") : t("app.activateAccount")}
        description={profile.full_name}
        confirmLabel={t("buttonsAndActions.confirm")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleToggleActive}
        confirming={isPending}
      />

      {error && <p className="text-sm text-status-error">{error}</p>}
    </div>
  );
}
