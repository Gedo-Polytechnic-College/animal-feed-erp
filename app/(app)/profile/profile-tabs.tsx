"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { UnsavedChangesDialog } from "@/components/states/unsaved-changes-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useToast } from "@/hooks/use-toast";
import { updateOwnContactDetails } from "@/lib/profile/actions";
import { changeOwnPassword } from "@/lib/auth/actions";
import { setLocale } from "@/lib/i18n/actions";
import { validatePassword, type PasswordPolicy } from "@/lib/auth/validators";
import type { AppLanguage, Profile } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

export function ProfileTabs({
  profile,
  roleLabel,
  passwordPolicy,
}: {
  profile: Profile;
  roleLabel: string;
  passwordPolicy: PasswordPolicy;
}) {
  const t = useTranslations();
  const { toast } = useToast();
  const router = useRouter();

  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [savingContact, startContactTransition] = useTransition();
  const [contactError, setContactError] = useState<string | null>(null);

  const emailChanged = email !== profile.email;
  const isDirty = emailChanged || phone !== (profile.phone ?? "");
  const { guardedAction, isPromptOpen, confirmLeave, cancelLeave } = useUnsavedChangesGuard(isDirty);

  function resetContactForm() {
    setEmail(profile.email);
    setPhone(profile.phone ?? "");
    setCurrentPassword("");
  }

  function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    setContactError(null);
    startContactTransition(async () => {
      const result = await updateOwnContactDetails({ email, phone, currentPassword });
      if ("error" in result) {
        setContactError(result.error);
        return;
      }
      setCurrentPassword("");
      toast({
        title: t("messagesAndValidation.profileSaved"),
        description: result.emailChangeRequested
          ? t("app.emailChangeConfirmationSent")
          : undefined,
      });
    });
  }

  return (
    <>
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">{t("navigationGeneral.profile")}</TabsTrigger>
          <TabsTrigger value="password">{t("navigationGeneral.password")}</TabsTrigger>
          <TabsTrigger value="language">{t("navigationGeneral.language")}</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardContent className="pt-6">
              <form onSubmit={handleSaveContact} className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>{t("formLabels.fullName")}</Label>
                  <Input value={profile.full_name} disabled />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{t("roles.user")}</Label>
                  <Input value={roleLabel} disabled />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{t("app.contactUsername")}</Label>
                  <Input value={profile.username} disabled />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{t("app.lastSignIn")}</Label>
                  <Input
                    value={
                      profile.last_sign_in_at
                        ? new Date(profile.last_sign_in_at).toLocaleString()
                        : t("app.never")
                    }
                    disabled
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email">{t("formLabels.emailAddress")}</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="phone">{t("formLabels.phone")}</Label>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>

                {emailChanged && (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="currentPasswordForEmail">{t("formLabels.currentPassword")}</Label>
                    <Input
                      id="currentPasswordForEmail"
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                    />
                  </div>
                )}

                {contactError && (
                  <p className="text-sm text-status-error sm:col-span-2">{contactError}</p>
                )}

                <div className="flex gap-2 sm:col-span-2">
                  <Button
                    type="submit"
                    disabled={!isDirty || savingContact || (emailChanged && !currentPassword)}
                  >
                    {t("buttonsAndActions.saveChanges")}
                  </Button>
                  {isDirty && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => guardedAction(resetContactForm)}
                    >
                      {t("buttonsAndActions.cancel")}
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="password">
          <PasswordTab passwordPolicy={passwordPolicy} />
        </TabsContent>

        <TabsContent value="language">
          <LanguageTab currentLanguage={profile.language} />
        </TabsContent>
      </Tabs>

      <UnsavedChangesDialog
        open={isPromptOpen}
        title={t("messagesAndValidation.leaveWithoutSaving")}
        description={t("app.unsavedChangesBody")}
        stayLabel={t("buttonsAndActions.stayOnPage")}
        leaveLabel={t("buttonsAndActions.leaveWithoutSaving")}
        onStay={cancelLeave}
        onLeave={() => {
          confirmLeave();
          router.refresh();
        }}
      />
    </>
  );
}

function PasswordTab({ passwordPolicy }: { passwordPolicy: PasswordPolicy }) {
  const t = useTranslations();
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const policyErrors = password ? validatePassword(password, passwordPolicy) : [];
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await changeOwnPassword({ currentPassword, password, confirmPassword });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
      toast({ title: t("buttonsAndActions.changePassword") });
    });
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="currentPassword">{t("formLabels.currentPassword")}</Label>
            <Input
              id="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="newPassword">{t("formLabels.newPassword")}</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {policyErrors.length > 0 && (
              <p className="text-sm text-status-error">
                {t("messagesAndValidation.useAtLeast8CharactersIncludingANumber")}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirmNewPassword">{t("formLabels.confirmNewPassword")}</Label>
            <Input
              id="confirmNewPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            {mismatch && (
              <p className="text-sm text-status-error">
                {t("messagesAndValidation.passwordsDoNotMatch")}
              </p>
            )}
          </div>
          {error && <p className="text-sm text-status-error">{error}</p>}
          <Button
            type="submit"
            disabled={isPending || !currentPassword || !password || policyErrors.length > 0 || mismatch}
          >
            {t("buttonsAndActions.changePassword")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function LanguageTab({ currentLanguage }: { currentLanguage: AppLanguage }) {
  const t = useTranslations();
  const { toast } = useToast();
  const router = useRouter();
  const [selected, setSelected] = useState<AppLanguage>(currentLanguage);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    startTransition(async () => {
      await setLocale(selected);
      toast({ title: t("navigationGeneral.language") });
      router.refresh();
    });
  }

  const options: { value: AppLanguage; label: string }[] = [
    { value: "en", label: "English" },
    { value: "om", label: "Afaan Oromoo" },
  ];

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setSelected(option.value)}
              className={cn(
                "rounded-lg border p-4 text-left",
                selected === option.value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-background",
              )}
            >
              <p className="font-medium">{option.label}</p>
            </button>
          ))}
        </div>
        <Button onClick={handleSave} disabled={isPending || selected === currentLanguage} className="self-start">
          {t("buttonsAndActions.save")}
        </Button>
      </CardContent>
    </Card>
  );
}
