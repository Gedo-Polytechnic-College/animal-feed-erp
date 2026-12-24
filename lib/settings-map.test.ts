import { describe, expect, it } from "vitest";
import { mapSettingsRows } from "./settings-map";

describe("mapSettingsRows", () => {
  it("reads session.idle_timeout_minutes into idleTimeoutMinutes", () => {
    const settings = mapSettingsRows([
      { key: "session.idle_timeout_minutes", value: 15 },
    ]);
    expect(settings.idleTimeoutMinutes).toBe(15);
  });

  it("reflects a changed idle-timeout value rather than a hard-coded one", () => {
    const settings = mapSettingsRows([
      { key: "session.idle_timeout_minutes", value: 45 },
    ]);
    expect(settings.idleTimeoutMinutes).toBe(45);
  });

  it("falls back to the approved default (15) when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.idleTimeoutMinutes).toBe(15);
  });

  it("maps every other approved setting too", () => {
    const settings = mapSettingsRows([
      { key: "sign_in.max_failed_attempts", value: 3 },
      { key: "sign_in.lockout_minutes", value: 30 },
      { key: "password_reset.link_valid_minutes", value: 15 },
      { key: "temporary_credential.expiry_minutes", value: 60 },
      { key: "password.min_length", value: 8 },
      { key: "password.require_number", value: true },
      { key: "fiscal_year.start_month", value: null },
      { key: "fiscal_year.start_day", value: null },
      { key: "purchase.transport_cost_mode", value: null },
      { key: "wac_restricted_timing", value: null },
      { key: "production.variance_limit_percent", value: 2 },
      { key: "production.normal_loss_percent", value: 2 },
      { key: "auditor.access_days", value: 30 },
      { key: "commission.seller_per_bag_sold", value: 25 },
      { key: "commission.management_per_bag_sold", value: 20 },
      { key: "commission.production_per_bag", value: 150 },
      { key: "commission.formula_per_bag", value: 50 },
      { key: "vat.enabled", value: false },
      { key: "vat.rate_percent", value: null },
      { key: "finance.overhead_allocation_method", value: "monthly_expense_per_bag_produced" },
      { key: "dates.max_backdate_days", value: 30 },
    ]);

    expect(settings).toEqual({
      maxFailedAttempts: 3,
      lockoutMinutes: 30,
      idleTimeoutMinutes: 15,
      passwordResetLinkValidMinutes: 15,
      temporaryCredentialExpiryMinutes: 60,
      passwordPolicy: { minLength: 8, requireNumber: true },
      fiscalYearStartMonth: null,
      fiscalYearStartDay: null,
      purchaseTransportCostMode: null,
      wacRestrictedTiming: null,
      varianceLimitPercent: 2,
      normalLossPercent: 2,
      auditorAccessDays: 30,
      commissionSellerPerBagSold: 25,
      commissionManagementPerBagSold: 20,
      commissionProductionPerBag: 150,
      commissionFormulaPerBag: 50,
      vatEnabled: false,
      vatRatePercent: null,
      financeOverheadAllocationMethod: "monthly_expense_per_bag_produced",
      maxBackdateDays: 30,
    });
  });

  it("commission-per-bag-produced rates default to the approved 150 (production) and 50 (formula) when the rows are missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.commissionProductionPerBag).toBe(150);
    expect(settings.commissionFormulaPerBag).toBe(50);
  });

  it("VAT defaults to off with no rate when the rows are missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.vatEnabled).toBe(false);
    expect(settings.vatRatePercent).toBeNull();
  });

  it("reflects vat.enabled/vat.rate_percent once the company registers for VAT", () => {
    const settings = mapSettingsRows([
      { key: "vat.enabled", value: true },
      { key: "vat.rate_percent", value: 15 },
    ]);
    expect(settings.vatEnabled).toBe(true);
    expect(settings.vatRatePercent).toBe(15);
  });

  it("finance.overhead_allocation_method is null (not a guessed value) when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.financeOverheadAllocationMethod).toBeNull();
  });

  it("Phase 6 item 7: auditor.access_days defaults to the approved 30 when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.auditorAccessDays).toBe(30);
  });

  it("Q20/Q23 (Phase 2): transport cost mode and WAC-restricted timing have no guessed default", () => {
    const settings = mapSettingsRows([]);
    expect(settings.purchaseTransportCostMode).toBeNull();
    expect(settings.wacRestrictedTiming).toBeNull();
  });

  it("Q14 (Phase 3, decided): variance limit defaults to the approved 2% even when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.varianceLimitPercent).toBe(2);
  });

  it("Phase 7A item 2: normal production loss limit defaults to 2% even when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.normalLossPercent).toBe(2);
  });

  it("sales commission rates default to the approved 25 (Seller) and 20 (Management) when the rows are missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.commissionSellerPerBagSold).toBe(25);
    expect(settings.commissionManagementPerBagSold).toBe(20);
  });

  it("dates.max_backdate_days defaults to the approved 30 when the row is missing", () => {
    const settings = mapSettingsRows([]);
    expect(settings.maxBackdateDays).toBe(30);
  });
});
