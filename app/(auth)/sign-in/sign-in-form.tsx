"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocaleToggle } from "@/components/locale-toggle";
import { signIn } from "@/lib/auth/actions";
import Link from "next/link";
import type { AppLanguage } from "@/lib/supabase/types";

export function SignInForm({
  language,
  idle = false,
  idleTimeoutMinutes = null,
}: {
  language: AppLanguage;
  idle?: boolean;
  idleTimeoutMinutes?: number | null;
}) {
  const t = useTranslations();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await signIn({ identifier, password });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <Card>
      <CardHeader className="items-center gap-3 text-center">
        <LocaleToggle language={language} />
        <CardTitle>{t("app.welcomeBack")}</CardTitle>
        <CardDescription>{t("app.signInToContinue")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="identifier">{t("formLabels.usernameOrEmail")}</Label>
            <Input
              id="identifier"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">{t("navigationGeneral.password")}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {idle && (
            <p className="text-sm text-foreground/60">
              {idleTimeoutMinutes !== null
                ? t("app.sessionExpiredBody", { n: idleTimeoutMinutes })
                : t("messagesAndValidation.sessionExpired")}
            </p>
          )}

          {error && <p className="text-sm text-status-error">{error}</p>}

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? t("messagesAndValidation.loading") : t("navigationGeneral.signIn")}
          </Button>

          <Link
            href="/forgot-password"
            className="text-center text-sm text-primary underline-offset-4 hover:underline"
          >
            {t("buttonsAndActions.forgotPassword")}
          </Link>
        </form>
      </CardContent>
    </Card>
  );
}
