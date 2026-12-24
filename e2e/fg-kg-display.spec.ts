/**
 * Spot-checks for docs/proposals/stages-and-kg.md part 2 (kg alongside
 * bags for finished goods) and docs/proposals/partial-bags.md (partial
 * bags allowed everywhere, with a confirm-before-submit dialog and a
 * 1 kg per-line minimum): fractional kg always resolves immediately
 * (no blocking), the confirm dialog appears for a non-whole-bag amount
 * and Cancel leaves the form untouched, a below-minimum amount is
 * rejected with a clear message, and the FG stock list shows both
 * units. Self-contained -- no new fixtures, and the confirm-dialog
 * test clicks Cancel rather than completing a real submission, so it
 * can't disturb business-day.spec.ts's shared state or commission
 * checkpoints.
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

// "Horii Foonii" has pack_kg = 50 (0010) and an existing approved
// formula (022_batches_and_variance.sql's own comment), so it's
// selectable on both the new-sale and new-batch forms.
const PRODUCT_NAME = "Horii Foonii";

test("new sale: a non-whole-bag kg entry resolves immediately, no blocking", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/sales/new");

  await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
  await page.locator("#sale-line-0-unit").selectOption("kg");
  await page.locator('input[type="number"]').first().fill("15");

  // 15 kg / 50 kg-per-bag = 0.3 bags -- a real partial bag, resolved
  // immediately (docs/proposals/partial-bags.md reverses the earlier
  // whole-bag-only block).
  await expect(page.getByText("15 kg (= 0.3 bags)")).toBeVisible();
});

test("new sale: a whole-bag-equivalent kg entry passes straight through, no dialog on submit", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/sales/new");

  await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
  await page.locator("#sale-line-0-unit").selectOption("kg");
  await page.locator('input[type="number"]').first().fill("250");

  // 250 kg / 50 kg-per-bag = 5 bags exactly -- no partial-bag dialog.
  await expect(page.getByText("250 kg (= 5 bags)")).toBeVisible();
  await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Partial bag")).not.toBeVisible();
});

test("new sale: a partial-bag line shows the confirm dialog before submit, and Cancel leaves the form open", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/sales/new");

  await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
  await page.locator('input[type="number"]').first().fill("1.5");
  await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);

  await page.getByRole("button", { name: "Submit" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Partial bag: 75 kg (1.5 bags). Continue?")).toBeVisible();

  // Cancel must leave the sale form open, not submit it.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/sales\/new$/);
});

test("new sale: a below-1kg line is rejected with a clear message", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/sales/new");

  await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
  await page.locator("#sale-line-0-unit").selectOption("kg");
  // 0.5 kg is under the 1 kg per-line minimum.
  await page.locator('input[type="number"]').first().fill("0.5");

  await expect(page.getByText("Minimum order is 1 kg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit" })).toBeDisabled();
});

test("new customer order: a partial-bag line shows the confirm dialog before submit, and Cancel leaves the form open", async ({ page }) => {
  const password = process.env.E2E_SELLER_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_seller", password, testPassword("seller"));
  await page.goto("/orders/new");

  await page.locator("#order-product").selectOption({ label: PRODUCT_NAME });
  await page.locator("#order-bags").fill("1.5");

  await page.getByRole("button", { name: "Submit" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Partial bag: 75 kg (1.5 bags). Continue?")).toBeVisible();

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/orders\/new$/);
});

test("send transfer: a partial-bag line shows the confirm dialog before submit, and Cancel leaves the form open", async ({ page }) => {
  const password = process.env.E2E_PRODUCTION_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_production", password, testPassword("production"));
  await page.goto("/transfers/new");

  await page.locator("select").first().selectOption({ label: PRODUCT_NAME });
  await page.locator("#transfer-line-0-quantity").fill("1.5");

  await page.getByRole("button", { name: "Submit" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Partial bag: 75 kg (1.5 bags). Continue?")).toBeVisible();

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/transfers\/new$/);
});

test("production batch output: a fractional-bag kg entry passes straight through (option C)", async ({ page }) => {
  const password = process.env.E2E_PRODUCTION_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_production", password, testPassword("production"));
  await page.goto("/production/batches/new");

  // Don't force a specific product here (unlike the sale tests below) --
  // which products have an approved formula varies by environment, and
  // this page (unlike /sales/new) only lists products that have one.
  // Same guard production.spec.ts's own batch tests use.
  const noFormula = page.getByText("No formula yet");
  if (await noFormula.isVisible().catch(() => false)) {
    test.skip(true, "No product has an approved formula version in this dev environment -- nothing to test the output field against.");
  }

  await page.locator("#batch-bags-produced-unit").selectOption("kg");
  // Every real pack_kg in this app is a whole number of kg, so a kg
  // figure with a non-zero fractional part (any entry, any product) can
  // never land on a whole bag count -- this is a real partial bag,
  // regardless of which product the page defaulted to, kept exactly
  // rather than blocked (batch output already has a recognized
  // partial-bag reality via the existing leftover-kg field). No
  // minimum applies here (unlike Sales/Orders/Transfers-send): a
  // total-loss batch can legitimately produce 0.
  await page.locator("#batch-bags-produced").fill("100.37");

  await expect(page.getByText(/100\.37 kg \(= [\d.]+ bags\)/)).toBeVisible();
  await expect(page.getByText("Minimum order")).not.toBeVisible();
});

test("finished-goods stock list shows kg alongside bags", async ({ page }) => {
  const password = process.env.E2E_MAINADMIN_PASSWORD!;
  await signInHandlingForcedChange(page, "e2e_mainadmin", password, testPassword("mainadmin"));
  await page.goto("/finished-goods");

  await expect(page.getByText(/kg \(= [\d.,]+ bags\)/).first()).toBeVisible();
});
