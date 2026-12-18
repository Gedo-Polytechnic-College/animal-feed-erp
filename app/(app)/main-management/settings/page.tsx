import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { SettingsForm } from "./settings-form";
import type { SettingsFormValues } from "@/lib/admin/actions";

/** MM-26: company security values and the fiscal-year setting (Q28 still open). */
export default async function SystemSettingsPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const settings = await getAppSettings(supabase);

  const initial: SettingsFormValues = {
    maxFailedAttempts: settings.maxFailedAttempts,
    lockoutMinutes: settings.lockoutMinutes,
    idleTimeoutMinutes: settings.idleTimeoutMinutes,
    passwordResetLinkValidMinutes: settings.passwordResetLinkValidMinutes,
    temporaryCredentialExpiryMinutes: settings.temporaryCredentialExpiryMinutes,
    passwordMinLength: settings.passwordPolicy.minLength,
    passwordRequireNumber: settings.passwordPolicy.requireNumber,
    fiscalYearStartMonth: settings.fiscalYearStartMonth,
    fiscalYearStartDay: settings.fiscalYearStartDay,
    varianceLimitPercent: settings.varianceLimitPercent,
    normalLossPercent: settings.normalLossPercent,
    commissionSellerPerBagSold: settings.commissionSellerPerBagSold,
    commissionManagementPerBagSold: settings.commissionManagementPerBagSold,
    auditorAccessDays: settings.auditorAccessDays,
    commissionProductionPerBag: settings.commissionProductionPerBag,
    commissionFormulaPerBag: settings.commissionFormulaPerBag,
    vatEnabled: settings.vatEnabled,
    vatRatePercent: settings.vatRatePercent,
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.systemSettings")}</h1>
      <SettingsForm initial={initial} overheadAllocationMethod={settings.financeOverheadAllocationMethod} />
    </div>
  );
}
