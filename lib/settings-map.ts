import type { PasswordPolicy } from "./auth/validators";

export interface AppSettings {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  idleTimeoutMinutes: number;
  passwordResetLinkValidMinutes: number;
  temporaryCredentialExpiryMinutes: number;
  passwordPolicy: PasswordPolicy;
  fiscalYearStartMonth: number | null;
  fiscalYearStartDay: number | null;
  purchaseTransportCostMode: "unit_cost" | "separate_expense" | null;
  wacRestrictedTiming: "at_receipt" | "at_release" | null;
  varianceLimitPercent: number;
  normalLossPercent: number;
  auditorAccessDays: number;
  commissionSellerPerBagSold: number;
  commissionManagementPerBagSold: number;
  commissionProductionPerBag: number;
  commissionFormulaPerBag: number;
  vatEnabled: boolean;
  vatRatePercent: number | null;
  financeOverheadAllocationMethod: string | null;
  maxBackdateDays: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

/**
 * Shapes raw settings rows into the approved values (section 16). Pulled
 * out of lib/settings.ts so it's unit-testable: that file imports
 * `server-only`, which throws unconditionally when loaded outside
 * Next.js's bundler (including a plain Vitest/Node run).
 */
export function mapSettingsRows(rows: SettingRow[]): AppSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const num = (key: string, fallback: number) => {
    const v = byKey.get(key);
    return typeof v === "number" ? v : fallback;
  };
  const bool = (key: string, fallback: boolean) => {
    const v = byKey.get(key);
    return typeof v === "boolean" ? v : fallback;
  };
  const str = (key: string, fallback: string | null) => {
    const v = byKey.get(key);
    return typeof v === "string" ? v : fallback;
  };

  return {
    maxFailedAttempts: num("sign_in.max_failed_attempts", 3),
    lockoutMinutes: num("sign_in.lockout_minutes", 30),
    idleTimeoutMinutes: num("session.idle_timeout_minutes", 15),
    passwordResetLinkValidMinutes: num("password_reset.link_valid_minutes", 15),
    temporaryCredentialExpiryMinutes: num("temporary_credential.expiry_minutes", 60),
    passwordPolicy: {
      minLength: num("password.min_length", 8),
      requireNumber: bool("password.require_number", true),
    },
    fiscalYearStartMonth: (byKey.get("fiscal_year.start_month") as number | null) ?? null,
    fiscalYearStartDay: (byKey.get("fiscal_year.start_day") as number | null) ?? null,
    purchaseTransportCostMode:
      (byKey.get("purchase.transport_cost_mode") as "unit_cost" | "separate_expense" | null) ?? null,
    wacRestrictedTiming: (byKey.get("wac_restricted_timing") as "at_receipt" | "at_release" | null) ?? null,
    varianceLimitPercent: num("production.variance_limit_percent", 2),
    normalLossPercent: num("production.normal_loss_percent", 2),
    auditorAccessDays: num("auditor.access_days", 30),
    commissionSellerPerBagSold: num("commission.seller_per_bag_sold", 25),
    commissionManagementPerBagSold: num("commission.management_per_bag_sold", 20),
    commissionProductionPerBag: num("commission.production_per_bag", 150),
    commissionFormulaPerBag: num("commission.formula_per_bag", 50),
    vatEnabled: bool("vat.enabled", false),
    vatRatePercent: (byKey.get("vat.rate_percent") as number | null) ?? null,
    financeOverheadAllocationMethod: str("finance.overhead_allocation_method", null),
    maxBackdateDays: num("dates.max_backdate_days", 30),
  };
}
