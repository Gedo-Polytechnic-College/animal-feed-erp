"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DeleteVoidDialog } from "@/components/states/delete-void-dialog";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  activateAuditor,
  issueTemporaryCredential,
  requestStaffEmailChange,
  setAccountActive,
} from "@/lib/admin/actions";
import type { Profile } from "@/lib/supabase/types";

export function UserDetailActions({
  profile,
  isOwnAccount,
  defaultAccessDays,
}: {
  profile: Profile;
  isOwnAccount: boolean;
  /** Phase 6 item 7: settings' auditor.access_days, to prefill the end-date field. */
  defaultAccessDays: number;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();

  const [issueOpen, setIssueOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailChangeReason, setEmailChangeReason] = useState("");
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + defaultAccessDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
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

  function handleActivateAuditor() {
    startTransition(async () => {
      const result = await activateAuditor(profile.id, endDate);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setActivateOpen(false);
      setError(null);
      toast({ title: t("buttonsAndActions.save") });
      router.refresh();
    });
  }

  function handleRequestEmailChange() {
    startTransition(async () => {
      const result = await requestStaffEmailChange(profile.id, newEmail, emailChangeReason);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setEmailChangeOpen(false);
      setNewEmail("");
      setEmailChangeReason("");
      setError(null);
      toast({ title: t("app.emailChangeRequestSent") });
      router.refresh();
    });
  }

  const isAuditor = profile.role === "auditor";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {!isOwnAccount && (
          <Button onClick={() => setIssueOpen(true)}>{t("app.issueTemporaryCredential")}</Button>
        )}
        {!isOwnAccount && (
          <Button variant="outline" onClick={() => setEmailChangeOpen(true)}>
            {t("app.requestEmailChange")}
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => (isAuditor && !profile.active ? setActivateOpen(true) : setToggleOpen(true))}
          disabled={isOwnAccount && profile.active}
        >
          {profile.active
            ? t("app.deactivateAccount")
            : isAuditor
              ? t("app.activateAuditorAccess")
              : t("app.activateAccount")}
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

      <Dialog open={activateOpen} onOpenChange={setActivateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.activateAuditorAccess")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="auditor-end-date">{t("app.auditorAccessEndDateLabel")}</Label>
            <Input
              id="auditor-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActivateOpen(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={handleActivateAuditor} disabled={isPending}>
              {t("app.activateAuditorAccess")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={emailChangeOpen} onOpenChange={setEmailChangeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.requestEmailChange")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-foreground/60">{t("app.requestEmailChangeExplanation")}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-email">{t("formLabels.emailAddress")}</Label>
            <Input
              id="new-email"
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email-change-reason">{t("app.overrideReason")}</Label>
            <Input
              id="email-change-reason"
              value={emailChangeReason}
              onChange={(e) => setEmailChangeReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailChangeOpen(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button
              onClick={handleRequestEmailChange}
              disabled={isPending || !newEmail.trim() || !emailChangeReason.trim()}
            >
              {t("app.requestEmailChange")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
