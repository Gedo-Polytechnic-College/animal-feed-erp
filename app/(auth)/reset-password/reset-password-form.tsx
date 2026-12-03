"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { resetPassword } from "@/lib/auth/actions";
import { validatePassword, type PasswordPolicy } from "@/lib/auth/validators";

export function ResetPasswordForm({
  passwordPolicy,
  forced,
}: {
  passwordPolicy: PasswordPolicy;
  forced: boolean;
}) {
  const t = useTranslations();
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
      const result = await resetPassword({ password, confirmPassword });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("navigationGeneral.password")}</CardTitle>
      </CardHeader>
      <CardContent>
        {forced && (
          <p className="mb-4 text-sm text-foreground/60">{t("app.forcedPasswordChangeBody")}</p>
        )}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">{t("formLabels.newPassword")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              required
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
            <Label htmlFor="confirmPassword">{t("formLabels.confirmNewPassword")}</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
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
            disabled={isPending || policyErrors.length > 0 || mismatch || !password}
            className="w-full"
          >
            {t("buttonsAndActions.save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
