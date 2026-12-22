"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { confirmEmailCode, confirmEmailLink } from "@/lib/auth/actions";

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
  const [showCodeForm, setShowCodeForm] = useState(false);

  const missingLink = !tokenHash || !type;
  const knownType = type === "recovery" || type === "email_change" ? type : null;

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
        {!missingLink && !error && !showCodeForm && <CardDescription>{t("app.confirmLinkBody")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {(missingLink || error) && !showCodeForm && (
          <p className="text-center text-sm text-status-error">
            {error ?? t("app.confirmLinkExpiredOrUsed")}
          </p>
        )}

        {!missingLink && !error && !showCodeForm && (
          <Button onClick={handleConfirm} disabled={isPending} className="w-full">
            {isPending ? t("messagesAndValidation.loading") : t("buttonsAndActions.confirm")}
          </Button>
        )}

        {!showCodeForm && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowCodeForm(true);
            }}
            className="text-center text-sm text-primary underline-offset-4 hover:underline"
          >
            {t("app.confirmCodeToggle")}
          </button>
        )}

        {showCodeForm && <ConfirmCodeForm initialType={knownType} next={next} onCancel={() => setShowCodeForm(false)} />}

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

function ConfirmCodeForm({
  initialType,
  next,
  onCancel,
}: {
  initialType: "recovery" | "email_change" | null;
  next: string;
  onCancel: () => void;
}) {
  const t = useTranslations();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [type, setType] = useState<"recovery" | "email_change">(initialType ?? "recovery");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await confirmEmailCode({ email, code, type, next });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-center text-sm text-foreground/60">{t("app.confirmCodeIntro")}</p>

      {!initialType && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="confirmCodeType">{t("app.confirmCodeTypeLabel")}</Label>
          <select
            id="confirmCodeType"
            value={type}
            onChange={(e) => setType(e.target.value as "recovery" | "email_change")}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="recovery">{t("app.confirmCodeTypeRecovery")}</option>
            <option value="email_change">{t("app.confirmCodeTypeEmailChange")}</option>
          </select>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmCodeEmail">{t("formLabels.emailAddress")}</Label>
        <Input
          id="confirmCodeEmail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmCodeValue">{t("app.confirmCodeLabel")}</Label>
        <Input
          id="confirmCodeValue"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </div>

      {error && <p className="text-center text-sm text-status-error">{error}</p>}

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? t("messagesAndValidation.loading") : t("buttonsAndActions.verifyCode")}
      </Button>
      <button
        type="button"
        onClick={onCancel}
        className="text-center text-sm text-primary underline-offset-4 hover:underline"
      >
        {t("buttonsAndActions.cancel")}
      </button>
    </form>
  );
}
