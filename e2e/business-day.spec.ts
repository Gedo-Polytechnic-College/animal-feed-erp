/**
 * Full business-day scenario (Feed_ERP manual checklist), end to end,
 * across all 6 roles, on one brand-new product/ingredient/customer/
 * supplier/worker set created by this file so it can never collide
 * with any other spec's data.
 *
 * Runs in its own Playwright project (see playwright.config.ts),
 * serialized as the last phase in scripts/run-e2e-main.ts -- after
 * cross-cutting.spec.ts's own auditor.spec.ts has already deactivated
 * e2e_auditor as its last test, so this file reactivates it itself
 * before signing in as that role.
 *
 * commission_owed/commission_accrual (0110/0136) and the financial
 * report RPCs (balance_sheet_as_of etc.) are gated by
 * current_user_role(), which resolves through auth.uid() -- a
 * service-role client has no session, so it would just see zero
 * rows. Every read of those is therefore done through a real signed-in
 * client (anonDb() + signInAnonAccountRaceSafe, same helper
 * main-admin.spec.ts already uses), never adminDb(). Plain tables
 * (batches, sales, workers, profiles, raw_materials...) are read via
 * adminDb() as usual.
 *
 * Commission beneficiary resolution: save_batch/save_sale each pick
 * "whichever profile holds role X" with no ORDER BY, which in
 * practice (and by design, per 0105/0136's own comments) resolves to
 * the real seeded account, not the e2e_* one -- so this file always
 * reads the authoritative frozen id/rate back off the batch/sale row
 * itself rather than assuming which profile won, and asserts
 * commission deltas (after minus before) rather than absolute owed
 * values, so a residual balance from another spec earlier in the same
 * CI job can never be mistaken for a bug here.
 *
 * Two formula/production demo batches (ingredient variance over
 * limit, output loss over limit) use bags_produced = 0 -- explicitly
 * allowed by save_batch, and commission_accrual's batch branches are
 * both gated on bags_produced > 0, so these two batches contribute
 * zero commission and cannot disturb the exact 750/750/500 checkpoint
 * taken right after the one canonical 10-bag batch.
 *
 * The Balance Sheet "check" (assets - (liabilities + equity)) is
 * asserted as a delta across this whole file's run, not as an
 * absolute zero -- the same reasoning as this session's own pgTAP
 * balance-sheet tests: another spec's residual state earlier in the
 * same CI job must never be mistaken for a bug this file introduced.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, signInAnonAccountRaceSafe, testPassword } from "./helpers";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import { formatDocNumber } from "@/lib/shared/doc-number";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* already loaded, or running somewhere that doesn't need it */
}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {
  /* already loaded by playwright.config.ts */
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function adminDb(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}
function anonDb(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}
/** A real signed-in client, for reading role-gated views/RPCs (commission, financial reports). */
async function signedInDb(username: string, roleKey: string, envVar: string): Promise<SupabaseClient> {
  const db = anonDb();
  await signInAnonAccountRaceSafe(db, username, roleKey, process.env[envVar]!);
  return db;
}

const enMessages: Record<string, unknown> = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../messages/en.json"), "utf8"),
);
function t(path2: string): string {
  const [ns, key] = path2.split(".");
  return (enMessages[ns] as Record<string, string>)[key];
}

const RUN_TAG = `e2e-business-day-${Date.now()}`;
const PRODUCT_NAME = "Horii Foonii";

const ACCOUNTS = {
  seller: { username: "e2e_seller", envVar: "E2E_SELLER_PASSWORD", roleKey: "seller" },
  production: { username: "e2e_production", envVar: "E2E_PRODUCTION_PASSWORD", roleKey: "production" },
  formula: { username: "e2e_formula", envVar: "E2E_FORMULA_PASSWORD", roleKey: "formula" },
  management: { username: "e2e_management", envVar: "E2E_MANAGEMENT_PASSWORD", roleKey: "management" },
  mainadmin: { username: "e2e_mainadmin", envVar: "E2E_MAINADMIN_PASSWORD", roleKey: "mainadmin" },
  auditor: { username: "e2e_auditor", envVar: "E2E_AUDITOR_PASSWORD", roleKey: "auditor" },
} as const;

async function signInAs(page: Page, role: keyof typeof ACCOUNTS): Promise<void> {
  // Unlike every other spec file, this one switches roles *within* a
  // single test on the same page (e.g. Management then Main Admin in
  // test 3) -- resolveRouteGuardRedirect bounces an already-authenticated
  // session straight from /sign-in to /dashboard, so #identifier never
  // appears unless the previous session's cookies are cleared first.
  await page.context().clearCookies();
  const a = ACCOUNTS[role];
  await signInHandlingForcedChange(page, a.username, process.env[a.envVar]!, testPassword(a.roleKey));
  await page.waitForURL(/\/dashboard/);
}

/** Reads the one ingredient row's "Expected kg" cell on the new-batch form. */
async function readExpectedKg(page: Page): Promise<number> {
  const cell = page.locator("main table tbody tr").first().locator("td").nth(1);
  const text = (await cell.textContent())!;
  return Number(text.replace(/[^0-9.]/g, ""));
}

test.describe("Business day", () => {
  test.describe.configure({ mode: "serial" });

  const db = adminDb();

  // Scopes the "Confirm receipt" click to the row for one specific
  // transfer, instead of `.first()` on the whole /transfers/incoming
  // page. `.first()` assumed the transfer this test just dispatched
  // would always sort newest-first (transfers.dispatch_at desc) -- true
  // for send_transfer's own default (now()), but /transfers/new submits
  // a bare civil date (today, via getAddisTodayIsoDate()), which a
  // timestamptz column stores as midnight in the (Addis-scoped) session
  // -- not "now". Every transfer dispatched through that form on the
  // same Addis calendar day therefore ties at the exact same dispatch_at,
  // so "first" among several pending transfers is whichever the query
  // happens to return first on a tie, not necessarily this test's own.
  // production.spec.ts's own "sends an outgoing transfer" test (role-
  // specs, an earlier phase) dispatches a 1-bag transfer to this same
  // product and never confirms it -- exactly the kind of stray pending
  // transfer `.first()` has no way to distinguish from this test's own.
  // Confirmed by reproducing business-day.spec.ts:507 on demand (not
  // waiting for a real occurrence) by faking the CI runner's clock to
  // 22:30 UTC and re-running the full e2e:main sequence: role-specs'
  // stray transfer and this file's own transfer tied, `.first()` picked
  // the stray one, and this file's own 10 bags never reached
  // seller_warehouse in time for its own sale.
  async function confirmReceiptForTransfer(page: Page, transferId: string): Promise<void> {
    const { data: transfer, error } = await db.from("transfers").select("transfer_no").eq("id", transferId).single();
    if (error || !transfer) throw error ?? new Error(`transfer ${transferId} not found`);
    const row = page.getByRole("row", { name: new RegExp(formatDocNumber("T", transfer.transfer_no as number)) });
    await row.getByRole("button", { name: t("app.confirmReceiptTitle"), exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: t("app.countMatchesLabel"), exact: true }).click();
    await dialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }

  // setLocale() (lib/i18n/actions.ts) persists profiles.language, read
  // back at the next sign-in to seed the NEXT_LOCALE cookie (lib/auth/
  // actions.ts) -- so if route-crawl.spec.ts (an earlier phase) left
  // any e2e_* account on "om" (its own cleanup should prevent this, but
  // this file's every locator below is in English and must not depend
  // on that other file's success), force every one of them back to
  // "en" before this file signs in as any of them.
  // One signed-in main_admin session, reused by every per-step balance
  // check below (and by tests 0/22's own reads) -- balance_sheet_as_of
  // is gated by current_user_role(), which resolves through auth.uid(),
  // so a plain service-role client cannot call it at all (confirmed:
  // "permission denied for function balance_sheet_as_of" -- it has no
  // execute grant, unlike authenticated). Signing in once here, instead
  // of once per check as the earlier diagnostic version of this file
  // did, removes ~25 redundant Auth sign-in/sign-out round trips from
  // this file's run -- found to be the cause of step 19's "Verify"
  // button timeout under CI load once the investigation that needed
  // per-sub-step granularity was finished and removed.
  let reportDb: SupabaseClient;

  test.beforeAll(async () => {
    const { error } = await db.from("profiles").update({ language: "en" }).like("username", "e2e_%");
    if (error) throw error;
    reportDb = await signedInDb(ACCOUNTS.mainadmin.username, ACCOUNTS.mainadmin.roleKey, ACCOUNTS.mainadmin.envVar);
  });

  test.afterAll(async () => {
    await reportDb.auth.signOut();
  });

  let ingredientName: string;
  let supplierName: string;
  let productId: string;
  let purchaseId: string;
  let formulaVersionId: string;
  let worker1Name: string;
  let worker1Id: string;
  let worker2Name: string;
  let worker2Id: string;
  let beforeProfileOwed: Map<string, number>;
  let batchAId: string;
  let batchBId: string;
  let batchCId: string;
  let customerId: string;
  let customerPhone: string;
  let priceProposalReason: string;
  let saleId: string;
  let saleTotal: number;
  let throwawaySaleId: string;
  let voidRequestId: string;
  let returnId: string;
  let rawMaterialId: string;
  let balanceSheetCheckBefore: number;

  // Logs the invariant and its change after every main step (not
  // within one), via the single shared reportDb session above -- so a
  // step that introduces a drift is visible directly in the CI log
  // instead of only showing up as a lump sum at step 22.
  //
  // "as of" must be Addis-today, same as this helper's own callers
  // (test 0's baseline and test 22's final check): every balance_sheet_as_of
  // sub-function filters a *business* date (sale_date, wastage_date,
  // movement_date...) against p_as_of_date, and those business dates
  // are now Addis-scoped (0159) on every row this file's own actions
  // write. During the 21:00-23:59 UTC window Addis is a calendar day
  // ahead of UTC -- a UTC-today p_as_of_date would exclude this run's
  // own same-(Addis)-day entries from the snapshot, showing up as a
  // spurious nonzero delta with no code bug behind it at all.
  let lastBalanceCheck: number | undefined;
  async function logBalanceCheck(label: string, status?: string): Promise<void> {
    const today = getAddisTodayIsoDate();
    const { data, error } = await reportDb.rpc("balance_sheet_as_of", { p_as_of_date: today });
    if (error) {
      console.log(`BALANCE_CHECK: step="${label}" ERROR=${error.message}`);
      return;
    }
    const bs = (data ?? [])[0];
    if (!bs) {
      console.log(`BALANCE_CHECK: step="${label}" ERROR=no row returned`);
      return;
    }
    const check = Number(bs.total_assets) - (Number(bs.total_liabilities) + Number(bs.total_equity));
    const delta = lastBalanceCheck === undefined ? 0 : check - lastBalanceCheck;
    console.log(
      `BALANCE_CHECK: step="${label}"${status ? ` status=${status}` : ""} check=${check.toFixed(4)} deltaFromPrevStep=${delta.toFixed(4)} assets=${bs.total_assets} liabilities=${bs.total_liabilities} equity=${bs.total_equity}`,
    );
    lastBalanceCheck = check;
  }
  test.afterEach(async ({}, testInfo) => {
    await logBalanceCheck(testInfo.title, testInfo.status);
  });

  test("0. baseline: capture the Balance Sheet check before this file does anything", async () => {
    const today = getAddisTodayIsoDate();
    const { data, error } = await reportDb.rpc("balance_sheet_as_of", { p_as_of_date: today });
    if (error) throw error;
    const bs = (data ?? [])[0];
    if (!bs) throw new Error("balance_sheet_as_of returned no row");
    balanceSheetCheckBefore = Number(bs.total_assets) - (Number(bs.total_liabilities) + Number(bs.total_equity));

    const { data: product, error: productError } = await db.from("products").select("id").eq("name", PRODUCT_NAME).single();
    if (productError || !product) throw productError ?? new Error(`Product "${PRODUCT_NAME}" not found`);
    productId = product.id as string;
  });

  test("1. Main Admin reviews settings before the day starts", async ({ page }) => {
    await signInAs(page, "mainadmin");
    await page.goto("/main-management/settings");
    await expect(page).toHaveURL(/\/main-management\/settings/);
    await expect(page.getByRole("main")).not.toContainText("Access denied");
  });

  test("2. Formula Manager creates today's ingredient", async ({ page }) => {
    await signInAs(page, "formula");
    ingredientName = `E2E-${RUN_TAG}-ingredient`;
    await page.goto("/ingredients/new");
    await page.locator("#ingredient-name").fill(ingredientName);
    await page.locator("#ingredient-unit").fill("kg");
    await page.locator("#ingredient-notes").fill(RUN_TAG);
    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await page.waitForURL(/\/ingredients$/);
    await expect(page.locator("main")).toContainText(ingredientName);

    const { data: rm, error } = await db.from("raw_materials").select("id").eq("name", ingredientName).single();
    if (error || !rm) throw error ?? new Error("ingredient not found after creation");
    rawMaterialId = rm.id as string;
  });

  test("3. Management creates a supplier and submits a purchase; Main Admin approves it", async ({ page }) => {
    await signInAs(page, "management");
    supplierName = `E2E-${RUN_TAG}-supplier`;
    await page.goto("/suppliers");
    // On a brand-new stack the suppliers table is empty, so the empty-state's
    // own "Add supplier" action renders alongside the toolbar's -- .first()
    // avoids a strict-mode violation over two controls with the same name.
    await page.getByRole("button", { name: t("app.addSupplier"), exact: true }).first().click();
    const supplierDialog = page.getByRole("dialog");
    await supplierDialog.locator("#supplier-name").fill(supplierName);
    await supplierDialog.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await expect(supplierDialog).not.toBeVisible();

    await page.goto("/purchases/new");
    await page.locator("#purchase-material").selectOption({ label: ingredientName });
    await page.locator("#purchase-supplier").selectOption({ label: supplierName });
    // 2600 kg, not just enough for batch A's own ~500 kg: steps 14-16 each
    // draw another ~500-520 kg from this same receipt (14 deliberately
    // over-uses by 4%), and save_batch hard-blocks a batch whose actual_kg
    // would exceed what's still in stock -- a separate, intentional check
    // from the "over variance limit" flag itself, which only warns.
    await page.locator("#purchase-qty").fill("2600");
    await page.locator("#purchase-price").fill("10");
    await page.locator("#purchase-note").fill(RUN_TAG);
    await page.getByRole("button", { name: t("buttonsAndActions.submitAndApprove"), exact: true }).click();
    const confirmDialog = page.getByRole("dialog");
    await confirmDialog.getByRole("button", { name: t("buttonsAndActions.submitAndApprove"), exact: true }).click();
    await page.waitForURL(/\/purchases\/[0-9a-f-]+$/);
    purchaseId = page.url().match(/\/purchases\/([0-9a-f-]+)/)![1];

    await signInAs(page, "mainadmin");
    await page.goto(`/purchases/${purchaseId}`);
    await page.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    await expect(page.getByText(t("statusLabels.fullyApproved"))).toBeVisible();

    const { data: purchase, error } = await db.from("purchases").select("status").eq("id", purchaseId).single();
    if (error || !purchase) throw error ?? new Error("purchase not found");
    expect(purchase.status).toBe("fully_approved");
  });

  test("4. Production records the receipt", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/raw-materials/receipts/new");
    await page.locator("#receipt-purchase").selectOption({ label: `${ingredientName} — ${supplierName} (2600 kg)` });
    await page.locator("#receipt-qty").fill("2600");
    await page.getByRole("button", { name: t("buttonsAndActions.recordReceipt"), exact: true }).click();
    await expect(page.getByText(t("buttonsAndActions.recordReceipt"))).toBeVisible();

    const { data: material, error } = await db.from("raw_materials").select("id").eq("id", rawMaterialId).single();
    if (error || !material) throw error ?? new Error("material not found");
  });

  test("5. Formula Manager sets a nutrient target and builds + approves the formula", async ({ page }) => {
    await signInAs(page, "formula");

    await page.goto("/formulas/nutrient-targets");
    await page.locator("#nutrient-target-product").selectOption({ label: PRODUCT_NAME });
    const minInput = page.getByPlaceholder(t("app.nutrientTargetMinLabel")).first();
    const maxInput = page.getByPlaceholder(t("app.nutrientTargetMaxLabel")).first();
    await minInput.fill("1");
    await maxInput.fill("99");
    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();

    await page.goto("/formulas/builder");
    await page.locator("main").getByRole("button", { name: PRODUCT_NAME, exact: true }).click();
    await page.waitForURL(/\/formulas\/[^/]+\/builder$/);
    expect(page.url()).toContain(productId);

    const removeButton = page.locator("main").getByRole("button", { name: t("buttonsAndActions.remove") }).first();
    while (await removeButton.isEnabled().catch(() => false)) {
      await removeButton.click();
    }
    await page.locator("main select").first().selectOption({ label: ingredientName });
    await page.locator("main input[type='number']").first().fill("100");
    await expect(page.locator("main")).toContainText("Total: 100.000%");

    await page.getByRole("button", { name: t("buttonsAndActions.saveDraft"), exact: true }).click();
    await page.waitForURL(`**/formulas/${productId}`);

    const href = await page.getByRole("link", { name: t("app.continueEditingDraft") ?? "Continue editing draft" }).getAttribute("href");
    formulaVersionId = new URL(href!, page.url()).searchParams.get("version")!;
    expect(formulaVersionId).toBeTruthy();

    await page.goto(`/formulas/${productId}/builder?version=${formulaVersionId}`);
    await expect(page.locator("main")).toContainText("Total: 100.000%");
    const approveLabel = t("menuFormulaManager.formulaApproval");
    await page.getByRole("button", { name: approveLabel, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: approveLabel, exact: true }).click();
    await page.waitForURL(`**/formulas/${productId}`);
    await expect(page.locator("main").getByText(/^Approved v\d+$/)).toBeVisible();
  });

  test("6. Main Admin adds two new production workers", async ({ page }) => {
    await signInAs(page, "mainadmin");
    worker1Name = `E2E-${RUN_TAG}-worker1`;
    worker2Name = `E2E-${RUN_TAG}-worker2`;

    for (const name of [worker1Name, worker2Name]) {
      await page.goto("/main-management/workers");
      // .first(): on the first iteration the list is still empty, so the
      // empty-state's own "Add worker" action renders alongside the
      // toolbar's (same dual-control pattern as /suppliers above).
      await page.getByRole("button", { name: t("app.addWorker"), exact: true }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("#worker-name").fill(name);
      await dialog.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
      await expect(dialog).not.toBeVisible();
    }

    const { data: w1, error: e1 } = await db.from("workers").select("id").eq("full_name", worker1Name).single();
    if (e1 || !w1) throw e1 ?? new Error("worker1 not found");
    worker1Id = w1.id as string;
    const { data: w2, error: e2 } = await db.from("workers").select("id").eq("full_name", worker2Name).single();
    if (e2 || !w2) throw e2 ?? new Error("worker2 not found");
    worker2Id = w2.id as string;
  });

  test("7. Production records today's attendance for exactly those two workers", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/production/attendance");

    for (const checkbox of await page.locator('main input[type="checkbox"]').all()) {
      if (await checkbox.isChecked()) await checkbox.uncheck();
    }
    await page.getByLabel(worker1Name, { exact: true }).check();
    await page.getByLabel(worker2Name, { exact: true }).check();
    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    // Wait for the save's own confirmation toast (a `status` live region, distinct
    // from the static "Today's Workers" heading already on the page) before reading
    // back the DB -- otherwise the query can race the pending server action.
    await expect(page.getByRole("status")).toContainText(t("menuProduction.todaysWorkers"));

    const { data: attendance, error } = await db
      .from("worker_attendance")
      .select("worker_id")
      .eq("attendance_date", getAddisTodayIsoDate());
    if (error) throw error;
    const ids = (attendance ?? []).map((a) => a.worker_id);
    expect(ids.sort()).toEqual([worker1Id, worker2Id].sort());
  });

  test("8. Snapshot commission owed before today's production and sales", async () => {
    const mainAdminDb = await signedInDb(ACCOUNTS.mainadmin.username, ACCOUNTS.mainadmin.roleKey, ACCOUNTS.mainadmin.envVar);
    const { data, error } = await mainAdminDb.from("commission_owed").select("beneficiary_type, beneficiary_id, owed").eq("beneficiary_type", "profile");
    if (error) throw error;
    beforeProfileOwed = new Map((data ?? []).map((r) => [r.beneficiary_id as string, Number(r.owed)]));

    const { data: workerRows, error: workerError } = await mainAdminDb
      .from("commission_owed")
      .select("beneficiary_id, owed")
      .eq("beneficiary_type", "worker")
      .in("beneficiary_id", [worker1Id, worker2Id]);
    if (workerError) throw workerError;
    for (const w of [worker1Id, worker2Id]) {
      const row = (workerRows ?? []).find((r) => r.beneficiary_id === w);
      beforeProfileOwed.set(w, Number(row?.owed ?? 0));
    }
    await mainAdminDb.auth.signOut();
  });

  test("9. Production saves the canonical 10-bag batch", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/production/batches/new");
    await page.locator("#batch-product").selectOption({ label: PRODUCT_NAME });

    const expectedKg = await readExpectedKg(page);
    await page.locator("main table tbody tr").first().locator("input").fill(String(expectedKg));
    await page.locator("#batch-bags-produced").fill("10");

    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);
    batchAId = page.url().match(/\/production\/batches\/([0-9a-f-]+)/)![1];

    const { data: batch, error } = await db
      .from("batches")
      .select("variance_status, bags_produced, commission_production_rate, commission_formula_rate, formula_manager_id")
      .eq("id", batchAId)
      .single();
    if (error || !batch) throw error ?? new Error("batch A not found");
    expect(batch.variance_status).toBe("ok");
    expect(Number(batch.bags_produced)).toBe(10);

    const mainAdminDb = await signedInDb(ACCOUNTS.mainadmin.username, ACCOUNTS.mainadmin.roleKey, ACCOUNTS.mainadmin.envVar);
    const expectedPerWorker = (10 * Number(batch.commission_production_rate)) / 2;
    const expectedFormulaManager = 10 * Number(batch.commission_formula_rate);

    for (const w of [worker1Id, worker2Id]) {
      const { data: owedRows, error: owedError } = await mainAdminDb
        .from("commission_owed")
        .select("owed")
        .eq("beneficiary_type", "worker")
        .eq("beneficiary_id", w)
        .maybeSingle();
      if (owedError) throw owedError;
      const delta = Number(owedRows?.owed ?? 0) - (beforeProfileOwed.get(w) ?? 0);
      expect(delta).toBeCloseTo(expectedPerWorker, 2);
      expect(delta).toBeCloseTo(750, 2);
    }

    const { data: fmOwed, error: fmError } = await mainAdminDb
      .from("commission_owed")
      .select("owed")
      .eq("beneficiary_type", "profile")
      .eq("beneficiary_id", batch.formula_manager_id)
      .maybeSingle();
    if (fmError) throw fmError;
    const fmDelta = Number(fmOwed?.owed ?? 0) - (beforeProfileOwed.get(batch.formula_manager_id as string) ?? 0);
    expect(fmDelta).toBeCloseTo(expectedFormulaManager, 2);
    expect(fmDelta).toBeCloseTo(500, 2);
    await mainAdminDb.auth.signOut();
  });

  test("10. Production transfers Batch A's 10 bags; Seller confirms receipt", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/transfers/new");
    await page.locator("main select").first().selectOption({ label: PRODUCT_NAME });
    await page.locator('main input[type="number"]').first().fill("10");
    await page.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await page.waitForURL(/\/transfers\/[0-9a-f-]+$/);
    const transferAId = page.url().match(/\/transfers\/([0-9a-f-]+)/)![1];

    await signInAs(page, "seller");
    await page.goto("/transfers/incoming");
    await confirmReceiptForTransfer(page, transferAId);
  });

  test("11. Seller creates the customer; Management proposes a price; Main Admin approves it", async ({ page }) => {
    await signInAs(page, "seller");
    customerPhone = `+2519${Date.now().toString().slice(-8)}`;
    await page.goto("/customers/new");
    await page.locator("#customer-name").fill(`E2E-${RUN_TAG}-customer`);
    await page.locator("#customer-phone").fill(customerPhone);
    await page.locator("#customer-town").fill("E2E Town");
    await page.getByRole("button", { name: t("buttonsAndActions.saveChanges"), exact: true }).click();
    await page.waitForURL(/\/customers$/);

    const { data: customer, error } = await db.from("customers").select("id").eq("phone", customerPhone).single();
    if (error || !customer) throw error ?? new Error("customer not found");
    customerId = customer.id as string;

    priceProposalReason = `E2E-${RUN_TAG}-price-proposal`;
    const managementDb = await signedInDb(ACCOUNTS.management.username, ACCOUNTS.management.roleKey, ACCOUNTS.management.envVar);
    const { data: proposalId, error: proposalError } = await managementDb.rpc("propose_price", {
      p_product_id: productId,
      p_customer_id: customerId,
      p_price_per_bag: 120,
      p_reason: priceProposalReason,
    });
    await managementDb.auth.signOut();
    if (proposalError || !proposalId) throw proposalError ?? new Error("propose_price returned no id");

    await signInAs(page, "mainadmin");
    await page.goto("/main-management/prices");
    const row = page.getByRole("row", { name: new RegExp(priceProposalReason) });
    await row.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    const priceDialog = page.getByRole("dialog");
    await priceDialog.locator("#price-decision-reason").fill(`E2E-${RUN_TAG}-price-decision`);
    await priceDialog.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    await expect(row).not.toBeVisible();
  });

  test("12. Seller records a credit sale of 10 bags with a government receipt number", async ({ page }) => {
    const beforeSellerMgmt = new Map(beforeProfileOwed);

    await signInAs(page, "seller");
    await page.goto("/sales/new");
    await page.locator("#sale-customer").selectOption({ label: `E2E-${RUN_TAG}-customer` });
    await page.locator("#sale-gov-receipt").fill(`E2E-${RUN_TAG}-receipt`);
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("10");
    await page.locator("#sale-payment-type").selectOption("credit");
    await page.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/, { timeout: 15000 });
    saleId = page.url().match(/\/sales\/([0-9a-f-]+)/)![1];

    const { data: sale, error } = await db
      .from("sales")
      .select("total_amount, commission_seller_rate, commission_management_rate, commission_seller_profile_id, commission_management_profile_id")
      .eq("id", saleId)
      .single();
    if (error || !sale) throw error ?? new Error("sale not found");
    saleTotal = Number(sale.total_amount);

    const mainAdminDb = await signedInDb(ACCOUNTS.mainadmin.username, ACCOUNTS.mainadmin.roleKey, ACCOUNTS.mainadmin.envVar);
    const expectedSellerDelta = 10 * Number(sale.commission_seller_rate);
    const expectedManagementDelta = 10 * Number(sale.commission_management_rate);

    const { data: sellerOwed, error: sellerErr } = await mainAdminDb
      .from("commission_owed").select("owed").eq("beneficiary_type", "profile").eq("beneficiary_id", sale.commission_seller_profile_id).maybeSingle();
    if (sellerErr) throw sellerErr;
    const sellerDelta = Number(sellerOwed?.owed ?? 0) - (beforeSellerMgmt.get(sale.commission_seller_profile_id as string) ?? 0);
    expect(sellerDelta).toBeCloseTo(expectedSellerDelta, 2);
    expect(sellerDelta).toBeCloseTo(250, 2);

    const { data: mgmtOwed, error: mgmtErr } = await mainAdminDb
      .from("commission_owed").select("owed").eq("beneficiary_type", "profile").eq("beneficiary_id", sale.commission_management_profile_id).maybeSingle();
    if (mgmtErr) throw mgmtErr;
    const mgmtDelta = Number(mgmtOwed?.owed ?? 0) - (beforeSellerMgmt.get(sale.commission_management_profile_id as string) ?? 0);
    expect(mgmtDelta).toBeCloseTo(expectedManagementDelta, 2);
    expect(mgmtDelta).toBeCloseTo(200, 2);
    await mainAdminDb.auth.signOut();
  });

  test("13. Seller receives full payment against the credit sale", async ({ page }) => {
    await signInAs(page, "seller");
    await page.goto(`/sales/${saleId}`);
    await page.getByRole("button", { name: t("app.receivePaymentTitle"), exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#rp-amount").fill(String(saleTotal));
    await dialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(dialog).not.toBeVisible();

    const { data: payments, error } = await db.from("sale_payments").select("amount").eq("sale_id", saleId);
    if (error) throw error;
    const totalPaid = (payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
    expect(totalPaid).toBeCloseTo(saleTotal, 2);
  });

  test("14. Production demo batch: ingredient +4% over the variance limit, flagged and notified", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/production/batches/new");
    await page.locator("#batch-product").selectOption({ label: PRODUCT_NAME });

    const expectedKg = await readExpectedKg(page);
    await page.locator("main table tbody tr").first().locator("input").fill(String(expectedKg * 1.04));
    await page.locator("#batch-bags-produced").fill("0");
    await page.locator("#batch-shortfall-reason").fill(`E2E-${RUN_TAG}-variance-demo`);

    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);
    batchBId = page.url().match(/\/production\/batches\/([0-9a-f-]+)/)![1];
    await expect(page.locator("main").getByText((enMessages.app as Record<string, Record<string, string>>).varianceStatus.over_limit)).toBeVisible();

    const { data: batch, error } = await db.from("batches").select("variance_status").eq("id", batchBId).single();
    if (error || !batch) throw error ?? new Error("batch B not found");
    expect(batch.variance_status).toBe("over_limit");

    const { data: notifications, error: notifError } = await db
      .from("notifications")
      .select("id")
      .eq("type", "batch_over_limit")
      .eq("reference_id", batchBId);
    if (notifError) throw notifError;
    expect((notifications ?? []).length).toBeGreaterThan(0);
  });

  test("15. Production demo batch: output loss over the normal-loss limit", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/production/batches/new");
    await page.locator("#batch-product").selectOption({ label: PRODUCT_NAME });

    const expectedKg = await readExpectedKg(page);
    await page.locator("main table tbody tr").first().locator("input").fill(String(expectedKg));
    await page.locator("#batch-bags-produced").fill("0");
    await page.locator("#batch-shortfall-reason").fill(`E2E-${RUN_TAG}-loss-demo`);

    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);
    batchCId = page.url().match(/\/production\/batches\/([0-9a-f-]+)/)![1];

    const { data: batch, error } = await db.from("batches").select("loss_over_limit").eq("id", batchCId).single();
    if (error || !batch) throw error ?? new Error("batch C not found");
    expect(batch.loss_over_limit).toBe(true);
  });

  test("16. Production saves a filler batch and transfers it; Seller confirms receipt", async ({ page }) => {
    await signInAs(page, "production");
    await page.goto("/production/batches/new");
    await page.locator("#batch-product").selectOption({ label: PRODUCT_NAME });
    const expectedKg = await readExpectedKg(page);
    await page.locator("main table tbody tr").first().locator("input").fill(String(expectedKg));
    await page.locator("#batch-bags-produced").fill("10");
    await page.getByRole("button", { name: t("buttonsAndActions.save"), exact: true }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);
    const batchDId = page.url().match(/\/production\/batches\/([0-9a-f-]+)/)![1];
    expect(batchDId).toBeTruthy();

    await page.goto("/transfers/new");
    await page.locator("main select").first().selectOption({ label: PRODUCT_NAME });
    await page.locator('main input[type="number"]').first().fill("10");
    await page.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await page.waitForURL(/\/transfers\/[0-9a-f-]+$/);
    const transferDId = page.url().match(/\/transfers\/([0-9a-f-]+)/)![1];

    await signInAs(page, "seller");
    await page.goto("/transfers/incoming");
    await confirmReceiptForTransfer(page, transferDId);
  });

  test("17. Seller requests wastage (torn bag); Main Admin approves it", async ({ page }) => {
    await signInAs(page, "seller");
    await page.goto("/wastage");
    await page.getByRole("button", { name: t("app.requestWastageLabel"), exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#wst-product").selectOption({ label: PRODUCT_NAME });
    await dialog.locator("#wst-quantity").fill("1");
    // docs/proposals/wastage-units.md: the unit selector defaults to
    // bags for finished goods, with a live converted preview (Horii
    // Foonii's pack_kg is 50) -- confirms the preview renders without
    // changing what actually gets submitted (still 1 bag).
    await expect(dialog.getByText(/1 bags.*50 kg/)).toBeVisible();
    await dialog.locator("#wst-reason").selectOption("torn_bag");
    await dialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(dialog).not.toBeVisible();

    await signInAs(page, "mainadmin");
    await page.goto("/main-management/stock-resolution");
    await page.getByRole("tab", { name: new RegExp(t("app.wastageRequestsTabLabel")) }).click();
    await page.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).first().click();
    const decideDialog = page.getByRole("dialog");
    await decideDialog.locator("#wst-decision-reason").fill(`E2E-${RUN_TAG}-wastage-approved`);
    await decideDialog.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    await expect(decideDialog).not.toBeVisible();
  });

  test("18. Seller requests a stock-count adjustment; Main Admin approves it", async ({ page }) => {
    await signInAs(page, "seller");
    await page.goto("/stock-adjustments");
    await page.getByRole("button", { name: t("app.requestAdjustmentLabel"), exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#adj-product").selectOption({ label: PRODUCT_NAME });
    await dialog.locator("#adj-counted").fill("8");
    // Same unit preview as the wastage dialog (Horii Foonii: pack_kg 50).
    await expect(dialog.getByText(/8 bags.*400 kg/)).toBeVisible();
    await dialog.locator("#adj-reason").fill(`E2E-${RUN_TAG}-adjustment`);
    await dialog.locator("#adj-count-note").fill(`E2E-${RUN_TAG}-count-note`);
    await dialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(dialog).not.toBeVisible();

    await signInAs(page, "mainadmin");
    await page.goto("/main-management/stock-resolution");
    await page.getByRole("tab", { name: new RegExp(t("app.adjustmentRequestsTabLabel")) }).click();
    await page.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).first().click();
    const decideDialog = page.getByRole("dialog");
    await decideDialog.locator("#adj-decision-reason").fill(`E2E-${RUN_TAG}-adjustment-approved`);
    await decideDialog.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    await expect(decideDialog).not.toBeVisible();
  });

  test("19. Seller sells, voids, is refunded, and the physical return is verified", async ({ page }) => {
    await signInAs(page, "seller");
    await page.goto("/sales/new");
    await page.locator("#sale-customer").selectOption({ label: `E2E-${RUN_TAG}-customer` });
    await page.locator("#sale-gov-receipt").fill(`E2E-${RUN_TAG}-receipt-2`);
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("2");
    await page.locator("#sale-payment-type").selectOption("cash");
    await page.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/, { timeout: 15000 });
    throwawaySaleId = page.url().match(/\/sales\/([0-9a-f-]+)/)![1];

    await page.getByRole("button", { name: t("app.requestVoidTitle"), exact: true }).click();
    const voidDialog = page.getByRole("dialog");
    await voidDialog.locator("#void-reason").fill(`E2E-${RUN_TAG}-void`);
    await voidDialog.locator('input[type="checkbox"]').check();
    await voidDialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(voidDialog).not.toBeVisible();

    const { data: vr, error: vrError } = await db.from("void_requests").select("id").eq("sale_id", throwawaySaleId).single();
    if (vrError || !vr) throw vrError ?? new Error("void request not found");
    voidRequestId = vr.id as string;

    await signInAs(page, "mainadmin");
    await page.goto(`/sales/${throwawaySaleId}`);
    await page.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    const decideDialog = page.getByRole("dialog");
    await decideDialog.locator("#void-decision-reason").fill(`E2E-${RUN_TAG}-void-approved`);
    await decideDialog.getByRole("button", { name: t("buttonsAndActions.approve"), exact: true }).click();
    await expect(decideDialog).not.toBeVisible();

    await page.getByRole("button", { name: t("app.recordRefundTitle") ?? "Record refund", exact: true }).click();
    const refundDialog = page.getByRole("dialog");
    await refundDialog.locator("#refund-amount").fill("50");
    await refundDialog.locator("#refund-note").fill(`E2E-${RUN_TAG}-refund`);
    await refundDialog.getByRole("button", { name: t("buttonsAndActions.submit"), exact: true }).click();
    await expect(refundDialog).not.toBeVisible();

    const sellerDb = await signedInDb(ACCOUNTS.seller.username, ACCOUNTS.seller.roleKey, ACCOUNTS.seller.envVar);
    const { data: returnData, error: returnError } = await sellerDb.rpc("record_physical_return", {
      p_void_request_id: voidRequestId,
      p_bags_returned: 2,
      p_condition: "fit_for_resale",
    });
    await sellerDb.auth.signOut();
    if (returnError || !returnData) throw returnError ?? new Error("record_physical_return returned no id");
    returnId = returnData as string;

    await page.reload();
    await page.getByRole("button", { name: t("app.verifyLabel") ?? "Verify", exact: true }).click();
    const verifyDialog = page.getByRole("dialog");
    await verifyDialog.getByRole("button", { name: t("app.verifyLabel") ?? "Verify", exact: true }).click();
    // Same fix as step 7: wait for the dialog's own close (as the void and
    // refund dialogs above already do) before reading the DB back, or the
    // query can race the pending verify action.
    await expect(verifyDialog).not.toBeVisible();

    const { data: ret, error } = await db.from("returns").select("status").eq("id", returnId).single();
    if (error || !ret) throw error ?? new Error("return not found");
    expect(ret.status).toBe("verified");
  });

  test("20. Low stock warning appears once the material drops below its minimum", async ({ page }) => {
    // 0066_minimum_stock_levels.sql's own trigger rejects any update to
    // min_stock_kg -- even from the service-role client -- unless
    // current_user_role() is main_admin; set_minimum_stock_level is the
    // only sanctioned way in, called here as a real signed-in Main Admin.
    const mainAdminSetupDb = await signedInDb(ACCOUNTS.mainadmin.username, ACCOUNTS.mainadmin.roleKey, ACCOUNTS.mainadmin.envVar);
    const { error } = await mainAdminSetupDb.rpc("set_minimum_stock_level", {
      p_entity_type: "raw_material",
      p_entity_id: rawMaterialId,
      p_minimum: 999999,
    });
    await mainAdminSetupDb.auth.signOut();
    if (error) throw error;

    await signInAs(page, "mainadmin");
    await page.goto("/raw-materials/stock");
    const row = page.getByRole("row", { name: new RegExp(ingredientName) });
    await expect(row.getByText(t("statusLabels.lowStock"))).toBeVisible();
  });

  test("21. Main Admin records a commission payment, an expense, and a capital movement", async ({ page }) => {
    await signInAs(page, "mainadmin");
    await page.goto("/main-management/salaries");
    await page.locator("#commission-beneficiary-type").selectOption("worker");
    await page.locator("#commission-beneficiary").selectOption({ label: worker1Name });
    await page.locator("#commission-amount").fill("100");
    await page.getByRole("button", { name: t("app.recordButton"), exact: true }).click();
    await expect(page.getByText(t("app.commissionPaymentRecorded") ?? "Commission payment recorded").first()).toBeVisible();

    await page.goto("/main-management/expenses");
    await page.locator("#expense-amount").fill("500");
    await page.locator("#expense-description").fill(`E2E-${RUN_TAG}-expense`);
    await page.getByRole("button", { name: t("app.recordButton"), exact: true }).click();
    await expect(page.getByText(t("app.expenseRecorded") ?? "Expense recorded").first()).toBeVisible();

    await page.goto("/main-management/capital");
    await page.locator("#capital-amount").fill("1000");
    await page.locator("#capital-note").fill(`E2E-${RUN_TAG}-capital`);
    await page.getByRole("button", { name: t("app.recordButton"), exact: true }).click();
    await expect(page.getByText(t("app.capitalMovementRecorded") ?? "Capital movement recorded").first()).toBeVisible();

    await page.goto("/main-management/cash-bank");
    await expect(page.locator("main")).not.toContainText("Access denied");
  });

  test("22. All 4 financial reports load; the Balance Sheet check delta is 0; CSV export downloads", async ({ page }) => {
    await signInAs(page, "mainadmin");
    await page.goto("/main-management/financial-reports");
    await expect(page.getByText(t("app.financialReportsBalanceSheetTitle"))).toBeVisible();
    await expect(page.getByText(t("app.financialReportsIncomeStatementTitle"))).toBeVisible();
    await expect(page.getByText(t("app.financialReportsCashFlowTitle"))).toBeVisible();
    await expect(page.getByText(t("app.financialReportsProfitByProductTitle"))).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: t("buttonsAndActions.exportCsv") ?? "Export CSV" }).first().click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/);

    const today = getAddisTodayIsoDate();
    const { data, error } = await reportDb.rpc("balance_sheet_as_of", { p_as_of_date: today });
    if (error) throw error;
    const bs = (data ?? [])[0];
    if (!bs) throw new Error("balance_sheet_as_of returned no row");
    const checkAfter = Number(bs.total_assets) - (Number(bs.total_liabilities) + Number(bs.total_equity));

    expect(checkAfter - balanceSheetCheckBefore).toBeCloseTo(0, 2);
  });

  test("23. Main Admin reactivates the Auditor, who gets read-only access", async ({ page }) => {
    const { data: auditorProfile, error } = await db.from("profiles").select("id").eq("username", "e2e_auditor").single();
    if (error || !auditorProfile) throw error ?? new Error("e2e_auditor profile not found");

    // route-crawl.spec.ts and access-matrix.spec.ts (earlier phases)
    // each reactivate the auditor themselves so their own auditor
    // sign-ins work regardless of what auditor.spec.ts left behind --
    // deactivate it once more here so the "Activate auditor access"
    // button (only shown while inactive) is guaranteed to render for
    // this file's own demonstration of that real UI flow.
    const { error: deactivateError } = await db.from("profiles").update({ active: false }).eq("id", auditorProfile.id);
    if (deactivateError) throw deactivateError;

    await signInAs(page, "mainadmin");
    await page.goto(`/main-management/users/${auditorProfile.id}`);
    await page.getByRole("button", { name: t("app.activateAuditorAccess"), exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: t("app.activateAuditorAccess"), exact: true }).click();
    await expect(dialog).not.toBeVisible();

    await signInAs(page, "auditor");
    await page.goto("/main-management/financial-reports");
    await expect(page.getByText(t("app.financialReportsBalanceSheetTitle"))).toBeVisible();
    const writeButtons = page.getByRole("main").getByRole("button", { name: /^(Save|Submit|Approve|Reject|Record|Request)/ });
    expect(await writeButtons.count()).toBe(0);
  });

  test("24. Seller messages Main Admin, who gets notified", async ({ browser }) => {
    const sellerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    await signInAs(sellerPage, "seller");

    const body = `E2E-${RUN_TAG}-message`;
    await sellerPage.goto("/messages");
    await sellerPage.getByPlaceholder("Write your message to Main Management...").fill(body);
    await sellerPage.getByRole("button", { name: t("buttonsAndActions.send") ?? "Send", exact: true }).click();
    await expect(sellerPage.getByText(body)).toBeVisible();

    const mainAdminContext = await browser.newContext();
    const mainAdminPage = await mainAdminContext.newPage();
    await signInAs(mainAdminPage, "mainadmin");
    await mainAdminPage.goto("/notifications");
    await expect(mainAdminPage.getByText("You have a new message").first()).toBeVisible();

    await sellerContext.close();
    await mainAdminContext.close();
  });

  test("25. A wrong password shows the generic incorrect-credentials message", async ({ page }) => {
    await page.goto("/sign-in");
    await page.locator("#identifier").fill(ACCOUNTS.seller.username);
    await page.locator("#password").fill("definitely-the-wrong-password");
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await expect(page.getByText(/incorrect username\/email or password/i)).toBeVisible();
  });
});
