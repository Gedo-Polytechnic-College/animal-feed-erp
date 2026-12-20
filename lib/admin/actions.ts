"use server";

import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppSettings } from "@/lib/settings";
import { generateTemporaryPassword } from "@/lib/auth/generate-password";
import { canDeactivateAccount, canIssueCredentialTo, isValidAuditorEndDate, isValidVatConfig } from "./validators";
import type { Profile } from "@/lib/supabase/types";

async function requireMainAdmin() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Not authenticated");

  const { data: callerProfile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", auth.user.id)
    .single();
  if (!callerProfile || callerProfile.role !== "main_admin") {
    throw new Error("Forbidden");
  }
  return { supabase, callerProfile: callerProfile as Profile };
}

/**
 * MM-25: issue a system-generated temporary credential. Server-only
 * (uses the service-role client), shown once to the caller, forces a
 * password change, and is audited without ever storing or logging the
 * credential itself (C42, C48).
 */
export async function issueTemporaryCredential(
  targetProfileId: string,
  reason: string,
): Promise<{ error: string } | { ok: true; temporaryPassword: string; expiresInMinutes: number }> {
  const { supabase, callerProfile } = await requireMainAdmin();
  const t = await getTranslations();

  // C42: Main Management can never issue a temporary credential to its
  // own account.
  if (!canIssueCredentialTo(callerProfile.id, targetProfileId)) {
    return { error: t("app.cannotIssueToOwnAccount") };
  }
  if (!reason.trim()) {
    return { error: t("app.reasonRequired") };
  }

  const { data: target } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", targetProfileId)
    .single();
  if (!target) {
    return { error: t("app.accountNotFound") };
  }

  const settings = await getAppSettings(supabase);
  const temporaryPassword = generateTemporaryPassword(settings.passwordPolicy);

  const admin = createAdminClient();
  const { error: updateError } = await admin.auth.admin.updateUserById(targetProfileId, {
    password: temporaryPassword,
  });
  if (updateError) {
    return { error: updateError.message };
  }

  // Supabase Auth revokes the user's existing refresh tokens when the
  // admin API changes their password, which is how existing sessions end.
  const expiresAt = new Date(Date.now() + settings.temporaryCredentialExpiryMinutes * 60_000);
  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: true, temporary_credential_expires_at: expiresAt.toISOString() })
    .eq("id", targetProfileId);
  if (flagError) {
    return { error: flagError.message };
  }

  await supabase.rpc("log_profile_audit", {
    p_action: "temporary_credential_issued",
    p_record_id: targetProfileId,
    p_reason: reason,
  });

  return {
    ok: true,
    temporaryPassword,
    expiresInMinutes: settings.temporaryCredentialExpiryMinutes,
  };
}

/** MM-24/MM-25: activate or deactivate one of the five fixed accounts. */
export async function setAccountActive(
  targetProfileId: string,
  active: boolean,
): Promise<{ error: string } | { ok: true }> {
  const { supabase, callerProfile } = await requireMainAdmin();
  const t = await getTranslations();

  if (!active && !canDeactivateAccount(callerProfile.id, targetProfileId)) {
    return { error: t("app.cannotDeactivateOwnAccount") };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ active })
    .eq("id", targetProfileId);
  if (error) {
    return { error: error.message };
  }

  await supabase.rpc("log_profile_audit", {
    p_action: active ? "account_activated" : "account_deactivated",
    p_record_id: targetProfileId,
  });

  return { ok: true };
}

/**
 * Phase 6 item 7: activates the auditor account with an end date (section
 * 17). Unlike the five real accounts' plain on/off toggle, this also sets
 * profiles.access_until -- expire_auditor_access (migration 0074) checks
 * it lazily at the next sign-in, main_admin's own or the auditor's.
 */
export async function activateAuditor(
  targetProfileId: string,
  endDateIso: string,
): Promise<{ error: string } | { ok: true }> {
  const { supabase, callerProfile } = await requireMainAdmin();
  const t = await getTranslations();

  if (!isValidAuditorEndDate(endDateIso, new Date())) {
    return { error: t("app.auditorAccessEndDateInvalid") };
  }

  const { data: target } = await supabase.from("profiles").select("id, role").eq("id", targetProfileId).single();
  if (!target || target.role !== "auditor") {
    return { error: t("app.accountNotFound") };
  }

  const accessUntil = new Date(endDateIso).toISOString();
  const { error } = await supabase
    .from("profiles")
    .update({ active: true, access_until: accessUntil })
    .eq("id", targetProfileId);
  if (error) {
    return { error: error.message };
  }

  await supabase.rpc("log_profile_audit", {
    p_action: "account_activated",
    p_record_id: targetProfileId,
    p_after: { access_until: accessUntil },
    p_reason: `auditor activated by ${callerProfile.full_name} until ${accessUntil}`,
  });

  return { ok: true };
}

export interface SettingsFormValues {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  idleTimeoutMinutes: number;
  passwordResetLinkValidMinutes: number;
  temporaryCredentialExpiryMinutes: number;
  passwordMinLength: number;
  passwordRequireNumber: boolean;
  fiscalYearStartMonth: number | null;
  fiscalYearStartDay: number | null;
  varianceLimitPercent: number;
  normalLossPercent: number;
  commissionSellerPerBagSold: number;
  commissionManagementPerBagSold: number;
  auditorAccessDays: number;
  commissionProductionPerBag: number;
  commissionFormulaPerBag: number;
  vatEnabled: boolean;
  vatRatePercent: number | null;
}

/** MM-26: edit the approved/pending settings (never a hard-coded value). */
export async function updateSettings(
  values: SettingsFormValues,
): Promise<{ error: string } | { ok: true }> {
  const { supabase, callerProfile } = await requireMainAdmin();
  const t = await getTranslations();

  if (!isValidVatConfig(values.vatEnabled, values.vatRatePercent)) {
    return { error: t("app.vatRateRequiredWhenEnabled") };
  }

  const rows: { key: string; value: unknown }[] = [
    { key: "sign_in.max_failed_attempts", value: values.maxFailedAttempts },
    { key: "sign_in.lockout_minutes", value: values.lockoutMinutes },
    { key: "session.idle_timeout_minutes", value: values.idleTimeoutMinutes },
    { key: "password_reset.link_valid_minutes", value: values.passwordResetLinkValidMinutes },
    { key: "temporary_credential.expiry_minutes", value: values.temporaryCredentialExpiryMinutes },
    { key: "password.min_length", value: values.passwordMinLength },
    { key: "password.require_number", value: values.passwordRequireNumber },
    { key: "fiscal_year.start_month", value: values.fiscalYearStartMonth },
    { key: "fiscal_year.start_day", value: values.fiscalYearStartDay },
    { key: "production.variance_limit_percent", value: values.varianceLimitPercent },
    { key: "production.normal_loss_percent", value: values.normalLossPercent },
    { key: "commission.seller_per_bag_sold", value: values.commissionSellerPerBagSold },
    { key: "commission.management_per_bag_sold", value: values.commissionManagementPerBagSold },
    { key: "auditor.access_days", value: values.auditorAccessDays },
    { key: "commission.production_per_bag", value: values.commissionProductionPerBag },
    { key: "commission.formula_per_bag", value: values.commissionFormulaPerBag },
    { key: "vat.enabled", value: values.vatEnabled },
    { key: "vat.rate_percent", value: values.vatRatePercent },
  ];

  for (const row of rows) {
    const { error } = await supabase
      .from("settings")
      .update({ value: row.value, updated_by: callerProfile.id })
      .eq("key", row.key);
    if (error) {
      return { error: error.message };
    }
  }

  await supabase.rpc("log_settings_audit", {
    p_after: values,
  });

  return { ok: true };
}
