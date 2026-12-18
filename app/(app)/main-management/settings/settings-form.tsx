"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { updateSettings, type SettingsFormValues } from "@/lib/admin/actions";
import { isValidVatConfig } from "@/lib/admin/validators";

export function SettingsForm({
  initial,
  overheadAllocationMethod,
}: {
  initial: SettingsFormValues;
  overheadAllocationMethod: string | null;
}) {
  const t = useTranslations();
  const { toast } = useToast();
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function field<K extends keyof SettingsFormValues>(key: K) {
    return (next: SettingsFormValues[K]) => setValues((v) => ({ ...v, [key]: next }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isValidVatConfig(values.vatEnabled, values.vatRatePercent)) {
      setError(t("app.vatRateRequiredWhenEnabled"));
      return;
    }
    startTransition(async () => {
      const result = await updateSettings(values);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.settingsSaved") });
      router.refresh();
    });
  }

  const overheadAllocationMethodLabel =
    overheadAllocationMethod === "monthly_expense_per_bag_produced"
      ? t("app.overheadAllocationMethodMonthlyExpensePerBag")
      : t("app.overheadAllocationMethodUnset");

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">{t("app.securitySettings")}</h2>
            <NumberField
              label={t("app.lockAttempts")}
              value={values.maxFailedAttempts}
              onChange={field("maxFailedAttempts")}
              min={1}
            />
            <NumberField
              label={t("app.lockMinutes")}
              value={values.lockoutMinutes}
              onChange={field("lockoutMinutes")}
              min={1}
            />
            <NumberField
              label={t("app.idleTimeoutMinutes")}
              value={values.idleTimeoutMinutes}
              onChange={field("idleTimeoutMinutes")}
              min={1}
            />
            <NumberField
              label={t("app.resetLinkMinutes")}
              value={values.passwordResetLinkValidMinutes}
              onChange={field("passwordResetLinkValidMinutes")}
              min={1}
            />
            <NumberField
              label={t("app.credentialExpiryMinutes")}
              value={values.temporaryCredentialExpiryMinutes}
              onChange={field("temporaryCredentialExpiryMinutes")}
              min={1}
            />
            <NumberField
              label={t("app.passwordMinLength")}
              value={values.passwordMinLength}
              onChange={field("passwordMinLength")}
              min={6}
            />
            <div className="flex items-center gap-2">
              <input
                id="requireNumber"
                type="checkbox"
                checked={values.passwordRequireNumber}
                onChange={(e) => field("passwordRequireNumber")(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="requireNumber">{t("app.passwordRequireNumber")}</Label>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">{t("app.auditorSettings")}</h2>
            <NumberField
              label={t("app.auditorAccessDaysLabel")}
              value={values.auditorAccessDays}
              onChange={field("auditorAccessDays")}
              min={1}
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">
              {t("app.fiscalYearStartMonth")} / {t("app.fiscalYearStartDay")}
            </h2>
            {values.fiscalYearStartMonth === null && (
              <p className="text-sm text-foreground/60 sm:col-span-2">{t("app.fiscalYearPendingQ28")}</p>
            )}
            <NullableNumberField
              label={t("app.fiscalYearStartMonth")}
              value={values.fiscalYearStartMonth}
              onChange={field("fiscalYearStartMonth")}
              min={1}
              max={13}
            />
            <NullableNumberField
              label={t("app.fiscalYearStartDay")}
              value={values.fiscalYearStartDay}
              onChange={field("fiscalYearStartDay")}
              min={1}
              max={30}
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">{t("app.productionSettings")}</h2>
            <NumberField
              label={t("app.varianceLimitPercentLabel")}
              value={values.varianceLimitPercent}
              onChange={field("varianceLimitPercent")}
              min={0}
            />
            <NumberField
              label={t("app.normalLossPercentLabel")}
              value={values.normalLossPercent}
              onChange={field("normalLossPercent")}
              min={0}
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">{t("app.salesCommissionSettings")}</h2>
            <NumberField
              label={t("app.commissionSellerPerBagSoldLabel")}
              value={values.commissionSellerPerBagSold}
              onChange={field("commissionSellerPerBagSold")}
              min={0}
            />
            <NumberField
              label={t("app.commissionManagementPerBagSoldLabel")}
              value={values.commissionManagementPerBagSold}
              onChange={field("commissionManagementPerBagSold")}
              min={0}
            />
            <NumberField
              label={t("app.commissionProductionPerBagLabel")}
              value={values.commissionProductionPerBag}
              onChange={field("commissionProductionPerBag")}
              min={0}
            />
            <NumberField
              label={t("app.commissionFormulaPerBagLabel")}
              value={values.commissionFormulaPerBag}
              onChange={field("commissionFormulaPerBag")}
              min={0}
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-sm font-semibold sm:col-span-2">{t("app.vatSettings")}</h2>
            <div className="flex items-center gap-2">
              <input
                id="vatEnabled"
                type="checkbox"
                checked={values.vatEnabled}
                onChange={(e) => field("vatEnabled")(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="vatEnabled">{t("app.vatEnabledLabel")}</Label>
            </div>
            <NullableNumberField
              label={t("app.vatRatePercentLabel")}
              value={values.vatRatePercent}
              onChange={field("vatRatePercent")}
              min={0}
              max={100}
              testId="vat-rate-percent"
            />
          </section>

          <section className="grid gap-4">
            <h2 className="text-sm font-semibold">{t("app.financeSettings")}</h2>
            <div className="flex flex-col gap-1.5">
              <Label>{t("app.overheadAllocationMethodLabel")}</Label>
              <p className="text-sm">{overheadAllocationMethodLabel}</p>
              <p className="text-xs text-foreground/60">{t("app.overheadAllocationMethodPendingNote")}</p>
            </div>
          </section>

          {error && <p className="text-sm text-status-error">{error}</p>}

          <Button type="submit" disabled={isPending} className="self-start">
            {t("buttonsAndActions.saveChanges")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <Input
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function NullableNumberField({
  label,
  value,
  onChange,
  min,
  max,
  testId,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  testId?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <Input
        type="number"
        min={min}
        max={max}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        data-testid={testId}
      />
    </div>
  );
}
