"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmEmailLink } from "@/lib/auth/actions";

export function ConfirmForm({
  tokenHash,
  type,
  next,
}: {
  tokenHash: string | null;
  type: string | null;
  next: string;
}) {
  const t = useTranslations();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const missingLink = !tokenHash || !type;

  function handleConfirm() {
    if (!tokenHash || !type) return;
    setError(null);
    startTransition(async () => {
      const result = await confirmEmailLink({ tokenHash, type, next });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <Card>
      <CardHeader className="items-center gap-3 text-center">
        <CardTitle>{t("app.confirmLinkTitle")}</CardTitle>
        {!missingLink && !error && <CardDescription>{t("app.confirmLinkBody")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {(missingLink || error) && (
          <p className="text-center text-sm text-status-error">
            {error ?? t("app.confirmLinkExpiredOrUsed")}
          </p>
        )}

        {!missingLink && !error && (
          <Button onClick={handleConfirm} disabled={isPending} className="w-full">
            {isPending ? t("messagesAndValidation.loading") : t("buttonsAndActions.confirm")}
          </Button>
        )}

        <Link
          href="/sign-in"
          className="text-center text-sm text-primary underline-offset-4 hover:underline"
        >
          {t("buttonsAndActions.backToSignIn")}
        </Link>
      </CardContent>
    </Card>
  );
}
