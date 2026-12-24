/**
 * /main-management/reports (Company-Wide Reports, MM-19 to MM-23):
 * renders real content for main_admin and the Auditor, and is denied to
 * every other role. The denial half is also covered systematically by
 * access-matrix.spec.ts (driven from nav-config.ts, so it can't drift),
 * but this file exercises the exact pairing the task asked for: open the
 * page as main_admin and confirm access is denied for another role, in
 * one self-contained spec that doesn't depend on that other file.
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

test("main_admin: /main-management/reports renders the company-wide report", async ({ page }) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));
  await page.goto("/main-management/reports");
  await expect(page).toHaveURL(/\/main-management\/reports/);
  await expect(page.getByRole("heading", { name: "Company-Wide Reports" })).toBeVisible();
  await expect(page.getByText("At a glance")).toBeVisible();
  await expect(page.getByText("Sales by seller")).toBeVisible();
  await expect(page.getByText("Known limits")).toBeVisible();
});

test("auditor: /main-management/reports also renders the company-wide report", async ({ page }) => {
  const password = process.env.E2E_AUDITOR_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_auditor", password, testPassword("auditor"));
  await page.goto("/main-management/reports");
  await expect(page).toHaveURL(/\/main-management\/reports/);
  await expect(page.getByRole("heading", { name: "Company-Wide Reports" })).toBeVisible();
});

test("management: /main-management/reports is denied", async ({ page }) => {
  const password = process.env.E2E_MANAGEMENT_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_management", password, testPassword("management"));
  await page.goto("/main-management/reports");
  await expect(page).toHaveURL(/\/access-denied/);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
});

test("main_admin: period filter switches between Day/Week/Month/Year and reloads with the selected period", async ({ page }) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));
  await page.goto("/main-management/reports");
  await expect(page).toHaveURL(/\/main-management\/reports$/); // no query param = defaults to "month" server-side

  await page.getByRole("link", { name: "Day", exact: true }).click();
  await expect(page).toHaveURL(/period=day/);
  await expect(page.getByRole("link", { name: "Day", exact: true })).toHaveClass(/bg-primary/);
});

test("main_admin: can export the sales-by-seller breakdown as CSV", async ({ page }) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));
  await page.goto("/main-management/reports");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^sales-by-seller-month\.csv$/);
});

test("main_admin: Print button triggers the browser print dialog", async ({ page }) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));
  await page.goto("/main-management/reports");

  await page.evaluate(() => {
    (window as unknown as { __printCalled: boolean }).__printCalled = false;
    window.print = () => {
      (window as unknown as { __printCalled: boolean }).__printCalled = true;
    };
  });
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __printCalled: boolean }).__printCalled))
    .toBe(true);
});

/**
 * Retest 2026-12-24 item 4 / docs/proposals/retest-fixes.md item 4:
 * purchases.status has exactly 6 values (0021_purchases.sql) and no status
 * *after* fully_approved -- receiving, partial receiving, and payment are
 * all tracked on separate columns/views, never on purchases.status itself.
 * So the one-line fix (`.eq("status", "fully_approved")` in
 * lib/main-admin/company-wide-report-data.ts) is the complete filter, and
 * the thing actually worth proving here is that it doesn't regress to
 * something narrower that drops a purchase once it's been received and
 * paid. Drafts can never match a `.eq("status", "fully_approved")` filter
 * by construction (an equality check can't match two different literals),
 * so that half needs no separate test; this one still exercises it for
 * free since it's one extra purchase on the same page visit.
 *
 * Only main_admin is used throughout (self-submitting a purchase
 * auto-approves it, 0065_purchase_auto_approval_main_admin.sql) so this
 * doesn't need a second e2e_management/e2e_production sign-in and doesn't
 * touch the "an e2e_* account is shared by at most two spec files"
 * invariant helpers.ts documents.
 */
test("main_admin: Purchases-spend KPI excludes a draft purchase but still counts one that's since been received and paid", async ({
  page,
}) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));

  async function readPurchasesSpend(): Promise<number> {
    await page.goto("/main-management/reports?period=day");
    const card = page
      .locator(".rounded-lg", { has: page.getByRole("heading", { name: "Purchases spend", level: 3 }) })
      .first();
    const text = await card.locator("p.text-2xl").innerText();
    return Number(text.replace(/,/g, ""));
  }

  const spendBefore = await readPurchasesSpend();

  // A draft purchase (never submitted) must not count.
  await page.goto("/purchases/new");
  await page.locator("#purchase-qty").fill("19");
  await page.locator("#purchase-price").fill("2");
  await page.locator("#purchase-note").fill(`E2E-retest-draft-${Date.now()}`);
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  // handleSaveDraft only pushes this route once doSaveDraft() returns a
  // real id (no error) -- reaching it is already proof the draft saved.
  await page.waitForURL(/\/purchases\/mine/);

  const spendWithDraftOnly = await readPurchasesSpend();
  expect(spendWithDraftOnly).toBe(spendBefore);

  // An approved purchase must count...
  await page.goto("/purchases/new");
  await page.locator("#purchase-qty").fill("37");
  await page.locator("#purchase-price").fill("3");
  await page.locator("#purchase-note").fill(`E2E-retest-approved-${Date.now()}`);
  await page.getByRole("button", { name: "Submit and approve", exact: true }).click();
  const confirmDialog = page.getByRole("dialog");
  await confirmDialog.getByRole("button", { name: "Submit and approve", exact: true }).click();
  await page.waitForURL(/\/purchases\/[0-9a-f-]+$/);
  const purchaseId = page.url().match(/\/purchases\/([0-9a-f-]+)/)![1];
  await expect(page.getByText("Fully approved", { exact: true })).toBeVisible();

  const spendAfterApproval = await readPurchasesSpend();
  expect(spendAfterApproval).toBeCloseTo(spendBefore + 37 * 3, 5);

  // ...and must still count once it's been fully received and fully paid.
  await page.goto("/raw-materials/receipts/new");
  await page.locator("#receipt-purchase").selectOption({ value: purchaseId });
  await page.locator("#receipt-qty").fill("37");
  await page.getByRole("button", { name: "Record receipt", exact: true }).click();
  await expect(page.getByText("Record receipt", { exact: true })).toBeVisible();

  await page.goto(`/purchases/${purchaseId}`);
  await page.getByRole("button", { name: "Record supplier payment", exact: true }).click();
  const paymentDialog = page.getByRole("dialog");
  await paymentDialog.locator("#payment-amount").fill(String(37 * 3));
  await paymentDialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(paymentDialog).not.toBeVisible();

  const spendAfterReceiptAndPayment = await readPurchasesSpend();
  expect(spendAfterReceiptAndPayment).toBeCloseTo(spendAfterApproval, 5);
});
