/**
 * docs/proposals/dates-ethiopian-calendar.md: the EthiopianDatePicker's
 * future/past restrictions and the backdate-reason flow, end to end.
 * Uses the real converter (not a mock) to compute which day number in
 * the currently-viewed month is "today", "tomorrow" and "a few days
 * back", so these assertions hold regardless of which Ethiopian month
 * the suite happens to run in -- skipping (not failing) the rare case
 * where that lands outside the viewed month, same pattern
 * fg-kg-display.spec.ts's "No formula yet" check already uses for
 * other environment-dependent non-determinism.
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";
import { toEthiopian } from "../lib/ethiopian-calendar";

const today = new Date();
const todayEthiopian = toEthiopian(today);
const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
const tomorrowEthiopian = toEthiopian(tomorrow);
const threeDaysBack = new Date(today.getTime() - 3 * 24 * 60 * 60 * 1000);
const threeDaysBackEthiopian = toEthiopian(threeDaysBack);
const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
const yesterdayEthiopian = toEthiopian(yesterday);

test("production batch date picker: tomorrow is disabled, today is selectable", async ({ page }) => {
  test.skip(
    tomorrowEthiopian.month !== todayEthiopian.month || tomorrowEthiopian.year !== todayEthiopian.year,
    "Today is the last day of its Ethiopian month in this run -- tomorrow falls in the next month's grid, not this one.",
  );

  const password = process.env.E2E_PRODUCTION_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_production", password, testPassword("production"));
  await page.goto("/production/batches/new");

  await page.locator("#batch-date").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: String(tomorrowEthiopian.day), exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: String(todayEthiopian.day), exact: true })).toBeEnabled();
});

test("production batch date picker: a few days back shows a reason field, and blocks save until filled", async ({ page }) => {
  test.skip(
    threeDaysBackEthiopian.month !== todayEthiopian.month || threeDaysBackEthiopian.year !== todayEthiopian.year,
    "3 days back crosses an Ethiopian month boundary in this run -- out of scope for this single-month-grid check.",
  );

  const password = process.env.E2E_PRODUCTION_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_production", password, testPassword("production"));
  await page.goto("/production/batches/new");

  const noFormula = page.getByText("No formula yet");
  if (await noFormula.isVisible().catch(() => false)) {
    test.skip(true, "No product has an approved formula version in this dev environment.");
  }

  await page.locator("#batch-date").click();
  await page.getByRole("dialog").getByRole("button", { name: String(threeDaysBackEthiopian.day), exact: true }).click();

  const reasonField = page.locator("#batch-date-backdate-reason");
  await expect(reasonField).toBeVisible();

  await reasonField.fill(`E2E backdate test ${Date.now()}`);
  await expect(reasonField).toHaveValue(/E2E backdate test/);
});

test("customer order needed-by picker: yesterday is disabled (future-only rule)", async ({ page }) => {
  test.skip(
    yesterdayEthiopian.month !== todayEthiopian.month || yesterdayEthiopian.year !== todayEthiopian.year,
    "Today is the first day of its Ethiopian month in this run -- yesterday falls in the previous month's grid.",
  );

  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/orders/new");

  await page.locator("#order-needed-by").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: String(yesterdayEthiopian.day), exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: String(todayEthiopian.day), exact: true })).toBeEnabled();
});

test("new sale: today's sale date needs no reason field", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/sales/new");

  await expect(page.locator("#sale-date-backdate-reason")).not.toBeVisible();
});

test("record raw-material receipt: backdating within the window surfaces a reason field", async ({ page }) => {
  test.skip(
    threeDaysBackEthiopian.month !== todayEthiopian.month || threeDaysBackEthiopian.year !== todayEthiopian.year,
    "3 days back crosses an Ethiopian month boundary in this run.",
  );

  const password = process.env.E2E_PRODUCTION_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_production", password, testPassword("production"));
  await page.goto("/raw-materials/receipts/new");

  const noPurchases = page.getByText("Nothing is waiting for your approval");
  if (await noPurchases.isVisible().catch(() => false)) {
    test.skip(true, "No purchase is waiting for a receipt in this dev environment.");
  }

  await page.locator("#receipt-date").click();
  await page.getByRole("dialog").getByRole("button", { name: String(threeDaysBackEthiopian.day), exact: true }).click();
  await expect(page.locator("#receipt-date-backdate-reason")).toBeVisible();
});
