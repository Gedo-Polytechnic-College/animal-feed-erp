"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requestPasswordReset } from "@/lib/auth/actions";

export function ForgotPasswordForm({ resetLinkMinutes }: { resetLinkMinutes: number }) {
  const t = useTranslations();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await requestPasswordReset({ email });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setSent(true);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("buttonsAndActions.forgotPassword")}</CardTitle>
      </CardHeader>
      <CardContent>
        {sent ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm">{t("messagesAndValidation.resetLinkSent")}</p>
            <p className="text-sm text-foreground/60">
              {t("app.linkSentBody", { n: resetLinkMinutes })}
            </p>
            <p className="text-sm text-foreground/60">{t("app.noEmailExplanation")}</p>
            <Link href="/sign-in" className="text-sm text-primary underline-offset-4 hover:underline">
              {t("buttonsAndActions.backToSignIn")}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">{t("formLabels.emailAddress")}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {error && <p className="text-sm text-status-error">{error}</p>}
            <Button type="submit" disabled={isPending} className="w-full">
              {t("buttonsAndActions.sendResetLink")}
            </Button>
            <Link
              href="/sign-in"
              className="text-center text-sm text-primary underline-offset-4 hover:underline"
            >
              {t("buttonsAndActions.backToSignIn")}
            </Link>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
