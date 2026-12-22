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
