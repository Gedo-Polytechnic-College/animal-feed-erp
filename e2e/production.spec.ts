import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { submitSignIn, signInHandlingForcedChange, signInAnonAccountRaceSafe, testPassword } from "./helpers";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";

try {
  process.loadEnvFile(".env.local");
} catch {}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function adminDb() {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}

/**
 * SETUP, not the thing under test: reads every ingredient row currently
 * shown on the open batch builder page and tops up each one's
 * "available" raw-material stock well past what the test is about to
 * enter as actual kg. Found by running the suite: the formula this page
 * builds against uses a brand-new raw material formula.spec.ts just
 * created with zero stock, so save_batch's own balance check ("Actual
 * kg exceeds Available stock") blocked the save outright -- this was
 * never a business-rule question, just a missing setup step. Goes
 * through the real record_opening_stock RPC (main_admin-only, and
 * rm_movements has no insert policy for any role -- see
 * supabase/migrations/0015_rm_movements.sql) under a real e2e_mainadmin
 * session, never a raw insert.
 *
 * Idempotent: record_opening_stock can only ever run once per
 * (raw_material_id, bucket) -- a second call raises "Opening stock
 * already recorded" (0064_opening_stock_once_and_formula_stock_read.sql).
 * Found running the suite: a retry re-runs this setup from scratch, so
 * without this check a retry after any attempt-1 failure (even one
 * unrelated to stock) fails immediately on that error instead of the
 * test's real assertion. The stock recorded by attempt 1 is still
 * there and still sufficient, so retries just skip straight past it.
 */
async function topUpRawMaterialStock(page: Page, multiplier: number) {
  const db = adminDb();
  const rows = page.locator("table tbody tr");
  const rowCount = await rows.count();
  const names: string[] = [];
  for (let i = 0; i < rowCount; i++) {
    names.push((await rows.nth(i).locator("td").nth(0).innerText()).trim());
  }

  const { data: materials, error } = await db.from("raw_materials").select("id, name").in("name", names);
  if (error || !materials) throw error ?? new Error("Could not look up raw materials by name.");

  const { data: alreadyRecorded, error: movementsError } = await db
    .from("rm_movements")
    .select("raw_material_id")
    .eq("bucket", "available")
    .eq("movement_type", "opening_stock")
    .in("raw_material_id", materials.map((m) => m.id));
  if (movementsError) throw movementsError;
  const alreadyRecordedIds = new Set((alreadyRecorded ?? []).map((m) => m.raw_material_id));

  const mainAdmin = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);

  for (let i = 0; i < rowCount; i++) {
    const expectedText = await rows.nth(i).locator("td").nth(1).innerText();
    const expectedKg = parseFloat(expectedText.replace(/[^0-9.]/g, "")) || 0;
    const material = materials.find((m) => m.name === names[i]);
    if (!material || expectedKg <= 0 || alreadyRecordedIds.has(material.id)) continue;

    const { error: stockError } = await mainAdmin.rpc("record_opening_stock", {
      p_ledger: "raw_material",
      p_raw_material_id: material.id,
      p_bucket: "available",
      p_quantity: Math.ceil(expectedKg * multiplier),
      p_note: "E2E-production-batch-stock-setup",
      p_unit_cost: 1,
    });
    if (stockError) throw stockError;
  }
  await mainAdmin.auth.signOut();
}

/**
 * SETUP, not the thing under test: workers are real operational data,
 * never migration- or e2e-seeded (like raw_materials/suppliers). The
 * batch builder's Save button is unconditionally disabled whenever
 * todaysWorkers is empty (new-batch-client.tsx), and with zero workers
 * the Workers card renders no checkboxes at all -- so on a fresh stack
 * Save stays disabled forever and the "first checkbox is always a
 * worker" assumption below is false (found by running the suite: the
 * 60s timeout was Save never becoming enabled, not a slow save).
 * Idempotent: reuses any existing active worker, and upserts today's
 * attendance row (worker_attendance's unique (attendance_date, worker_id)
 * would otherwise reject a second run's insert).
 */
async function ensureTodaysWorkerPresent() {
  const db = adminDb();
  const { data: existing } = await db.from("workers").select("id").eq("active", true).limit(1).maybeSingle();
  let workerId = existing?.id as string | undefined;
  if (!workerId) {
    const { data: created, error } = await db.from("workers").insert({ full_name: "E2E-Worker", active: true }).select("id").single();
    if (error || !created) throw error ?? new Error("Could not create a baseline worker.");
    workerId = created.id;
  }

  const today = getAddisTodayIsoDate();
  const { error: attendanceError } = await db
    .from("worker_attendance")
    .upsert({ attendance_date: today, worker_id: workerId }, { onConflict: "attendance_date,worker_id" });
  if (attendanceError) throw attendanceError;
}

/**
 * Production role (e2e_production) end-to-end coverage.
 *
 * Kept sequential in one worker (no test.describe.parallel) because
 * `currentPassword` is set by the first test (the forced password change
 * always happens fresh each run, per global-setup.ts) and every later
 * test signs in again with that same value -- the env var password is
 * only valid for the very first sign-in of the run.
 *
 * Code findings baked into this file (see final report for detail):
 *  - Production can never create/submit a purchase (lib/purchases/actions.ts
 *    gates saveDraftPurchase/submitPurchase to ["management", "main_admin"]).
 *    Production's only purchase-adjacent action is recordRmReceipt
 *    (requireRole(["production", "main_admin"])) -- receiving a physical
 *    delivery against a purchase management already created/approved. Test 2
 *    below exercises that receiving step instead of purchase creation.
 *  - The real variance threshold is 2% (supabase/migrations/0044_production_settings.sql,
 *    key "production.variance_limit_percent" = '2'; the save_batch function in
 *    0045_save_batch_function.sql falls back to the same 2 if the row were
 *    ever missing). This matches the task's "over 2%" assumption exactly --
 *    no discrepancy to flag.
 *  - /raw-materials/stock, /production/batches and /finished-goods never
 *    select any cost/price/WAC column from Supabase (their page.tsx server
 *    components only query rm_stock_summary, batches/products and
 *    fg_stock_summary) -- so for the production role there is no cost
 *    figure to hide; its absence from the DOM is structural, not just a
 *    client-side filter. Test 7 asserts both the hard redirect on the
 *    formula-manager-only cost page and the absence of cost-labelled text
 *    (e.g. "WAC", "Unit price") on production's own pages.
 */

test.describe("Production", () => {
  // playwright.config.ts sets fullyParallel: true globally, which would
  // otherwise let Playwright shard this file's tests across separate
  // workers despite being declared sequentially -- breaking the shared
  // currentPassword variable below.
  test.describe.configure({ mode: "serial" });

  let currentPassword: string;

  test("signs in and completes the forced password change", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_production",
      process.env.E2E_PRODUCTION_PASSWORD!,
      testPassword("production"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("receives a physical delivery against an existing purchase (production cannot create purchases)", async ({ page }) => {
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    await page.goto("/raw-materials/receipts/new");

    const noPurchasesWaiting = page.getByText("Nothing is waiting for your approval");
    if (await noPurchasesWaiting.isVisible().catch(() => false)) {
      test.skip(true, "No purchase is currently waiting to be received in this dev environment -- recordRmReceipt has nothing to act on.");
    }

    const purchaseSelect = page.locator("#receipt-purchase");
    await expect(purchaseSelect).toBeVisible();

    const vehiclePlate = `E2E-RECV-${Date.now()}`;
    await page.locator("#receipt-qty").fill("1");
    await page.locator("#receipt-vehicle").fill(vehiclePlate);
    await page.locator("#receipt-note").fill("E2E-production-receiving-test");

    await page.getByRole("button", { name: "Record receipt" }).click();

    // The client clears the qty field and router.refresh()es on success, with
    // no navigation -- so confirm the receipt actually landed via the history
    // page instead of relying on a transient toast.
    await expect(page.locator("#receipt-qty")).toHaveValue("");

    await page.goto("/raw-materials/receipts");
    await expect(page.getByRole("cell", { name: vehiclePlate })).toBeVisible();
  });

  test("views raw-material stock and movements", async ({ page }) => {
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    await page.goto("/raw-materials/stock");
    await expect(page.getByRole("heading", { name: "Raw-Material Stock" })).toBeVisible();

    const rows = page.locator("table tbody tr");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(0);
  });

  test("creates a production batch within variance (not held)", async ({ page }) => {
    // Found by running the suite: save_batch does an advisory-lock
    // balance check that can queue behind other concurrently-running
    // specs' writes to the same product/location; a generous margin
    // here is cheaper than guessing at exact contention timing.
    test.setTimeout(60_000);
    await ensureTodaysWorkerPresent();
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    await page.goto("/production/batches/new");

    const noFormula = page.getByText("No formula yet");
    if (await noFormula.isVisible().catch(() => false)) {
      test.skip(true, "No product has an approved formula version in this dev environment -- save_batch has nothing to record against.");
    }

    const rows = page.locator("table tbody tr");
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);

    await topUpRawMaterialStock(page, 3);

    // Match every ingredient's actual kg exactly to the formula's expected
    // kg, so variance stays at 0% and the batch is not held.
    for (let i = 0; i < rowCount; i++) {
      const row = rows.nth(i);
      const expectedText = await row.locator("td").nth(1).innerText();
      const expectedKg = parseFloat(expectedText.replace(/[^0-9.]/g, "")) || 0;
      await row.locator("input").fill(String(expectedKg));
    }

    const bagsExpectedText = await page.getByText(/Bags expected:/).innerText();
    const bagsExpected = parseFloat(bagsExpectedText.replace(/[^0-9.]/g, "")) || 0;
    await page.locator("#batch-bags-produced").fill(String(Math.ceil(bagsExpected)));

    // At least one worker is required -- the first checkbox on this page is
    // always a worker (Workers card renders before the Machines card).
    await page.locator('input[type="checkbox"]').first().check();

    await page.locator("#batch-machine-note").fill("E2E-production-batch-in-variance");

    await expect(page.getByText(/variance limit/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);

    await expect(page.getByText("Variance pending")).toHaveCount(0);
  });

  test("saves a production batch whose variance exceeds the 2% limit as 'Over limit', released immediately", async ({ page }) => {
    test.setTimeout(60_000);
    await ensureTodaysWorkerPresent();
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    await page.goto("/production/batches/new");

    const noFormula = page.getByText("No formula yet");
    if (await noFormula.isVisible().catch(() => false)) {
      test.skip(true, "No product has an approved formula version in this dev environment -- save_batch has nothing to record against.");
    }

    const rows = page.locator("table tbody tr");
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);

    await topUpRawMaterialStock(page, 3);

    // Real threshold (supabase/migrations/0044_production_settings.sql,
    // "production.variance_limit_percent" = 2): inflate every ingredient by
    // 50% of its formula-expected kg, comfortably over the 2% limit. Under
    // the variance-warning-only rule (0091), this no longer holds the
    // batch's bags -- it saves and flags "Over limit" instead.
    for (let i = 0; i < rowCount; i++) {
      const row = rows.nth(i);
      const expectedText = await row.locator("td").nth(1).innerText();
      const expectedKg = parseFloat(expectedText.replace(/[^0-9.]/g, "")) || 0;
      const inflated = expectedKg > 0 ? expectedKg * 1.5 : 10;
      await row.locator("input").fill(String(inflated));
    }

    await expect(page.getByText(/variance limit/i)).toBeVisible();

    const bagsExpectedText = await page.getByText(/Bags expected:/).innerText();
    const bagsExpected = parseFloat(bagsExpectedText.replace(/[^0-9.]/g, "")) || 0;
    // Produce at least as many bags as expected so the shortfall-reason
    // field (a separate, unrelated validation) never appears.
    await page.locator("#batch-bags-produced").fill(String(Math.ceil(bagsExpected) + 1));

    await page.locator('input[type="checkbox"]').first().check();
    await page.locator("#batch-machine-note").fill("E2E-production-batch-over-variance");

    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);

    await expect(page.getByText("Over limit")).toBeVisible();
    await expect(page.getByText("Variance pending")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  });

  test("sends an outgoing transfer to the seller warehouse", async ({ page }) => {
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    await page.goto("/transfers/new");

    const productSelect = page.locator("select").first();
    await expect(productSelect).toBeVisible();

    const bagsInput = page.locator('input[type="number"]').first();
    await bagsInput.fill("1");

    const vehiclePlate = `E2E-XFER-${Date.now()}`;
    await page.locator("#transfer-vehicle").fill(vehiclePlate);
    await page.locator("#transfer-note").fill("E2E-production-transfer-to-seller");

    await page.getByRole("button", { name: "Submit" }).click();
    await page.waitForURL(/\/transfers\/[0-9a-f-]+$/);
  });

  test("cannot see any cost figures", async ({ page }) => {
    await submitSignIn(page, "e2e_production", currentPassword);
    await page.waitForURL("**/dashboard");

    // Not in production's nav (that's formula/management/main_admin only);
    // canAccessPath (components/app-shell/nav-config.ts) must bounce it.
    await page.goto("/formulas/cost-analysis");
    await page.waitForURL("**/access-denied");
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

    // Production's own pages never fetch a cost/price/WAC column in the
    // first place (confirmed by reading their page.tsx server components),
    // so there is nothing to render -- assert none of the app's cost
    // vocabulary leaks onto them.
    for (const path of ["/raw-materials/stock", "/production/batches", "/finished-goods"]) {
      await page.goto(path);
      await expect(page.getByText(/\bWAC\b/i)).toHaveCount(0);
      await expect(page.getByText(/unit price/i)).toHaveCount(0);
      await expect(page.getByText(/cost analysis/i)).toHaveCount(0);
    }
  });
});
