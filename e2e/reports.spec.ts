/**
 * /reports: reachable by every role since Phase 6 item 1 (plus the
 * Auditor, item 7) -- app/(app)/reports/page.tsx renders a different
 * section per role rather than a single shared view:
 *  - seller: own Sales only (ownSalesOnly)
 *  - production: Stock and Output
 *  - formula: Formula Costs
 *  - management: Purchases in this period + Sales in this period
 *  - main_admin / auditor: all four sections
 * This supersedes the old "hidden until Phase 6" assumption that used to
 * live in e2e/management.spec.ts (deleted there) -- /reports now always
 * renders real content, never /access-denied, for any of the 6 roles.
 *
 * Each role's own spec file handles its own forced-password-change and
 * sign-in; this file re-signs-in per role the same way
 * e2e/cross-cutting.spec.ts does, since /reports itself is the subject
 * under test here, not any one role's other screens.
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

const ROLES = [
  { username: "e2e_seller", passwordKey: "seller", envVar: "E2E_SELLER_PASSWORD", heading: "Sales in this period" },
  // production and formula each render exactly one section with no page
  // title of its own (that "Stock and Output" / "Formula Costs" <h2> only
  // exists in the main_admin/auditor combined view below) -- match
  // content unique to that section instead: StockAndOutputSection's own
  // CardTitle, and FormulaCostsSection's own table header.
  { username: "e2e_production", passwordKey: "production", envVar: "E2E_PRODUCTION_PASSWORD", heading: "Batches in this period" },
  { username: "e2e_formula", passwordKey: "formula", envVar: "E2E_FORMULA_PASSWORD", heading: "Current WAC" },
  { username: "e2e_management", passwordKey: "management", envVar: "E2E_MANAGEMENT_PASSWORD", heading: "Purchases in this period" },
  { username: "e2e_mainadmin", passwordKey: "mainadmin", envVar: "E2E_MAINADMIN_PASSWORD", heading: "Formula Costs" },
];

for (const r of ROLES) {
  test(`${r.username}: /reports renders this role's own section`, async ({ page }) => {
    const password = process.env[r.envVar]!;
    await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
    await page.goto("/reports");
    await expect(page).toHaveURL(/\/reports/);
    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    // Management and main_admin render this heading via an <h2>, the
    // other 3 roles have it folded into their one section's own card
    // titles -- getByText (not getByRole heading) matches either shape.
    await expect(page.getByText(r.heading).first()).toBeVisible();
  });
}

test("management: does not see the other roles' report sections", async ({ page }) => {
  const password = process.env.E2E_MANAGEMENT_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_management", password, testPassword("management"));
  await page.goto("/reports");
  await expect(page.getByText("Stock and Output")).not.toBeVisible();
  await expect(page.getByText("Formula Costs")).not.toBeVisible();
});

test("seller: period filter switches between Day/Week/Month/Year and reloads with the selected period", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/reports$/); // no query param = defaults to "month" server-side

  await page.getByRole("link", { name: "Day", exact: true }).click();
  await expect(page).toHaveURL(/period=day/);
  await expect(page.getByRole("link", { name: "Day", exact: true })).toHaveClass(/bg-primary/);

  await page.getByRole("link", { name: "Year", exact: true }).click();
  await expect(page).toHaveURL(/period=year/);
  await expect(page.getByRole("link", { name: "Year", exact: true })).toHaveClass(/bg-primary/);
});

test("seller: can export the sales report as CSV", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/reports");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^sales-month\.csv$/);
});

test("seller: Print button triggers the browser print dialog", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/reports");

  // window.print() doesn't open anything Playwright can wait on directly
  // in headless Chromium -- spy on the function itself instead of trying
  // to catch a dialog/new window that never appears.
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
