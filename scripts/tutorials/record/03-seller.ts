/**
 * Records 03-seller.mp4's raw footage: confirm a transfer receipt, a
 * new sale paid with kilograms rounded to a whole bag, cash vs. credit,
 * and receiving a debt payment.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (the in-transit transfer from 02-production, seller-warehouse stock,
 * an active price, and an existing customer debt) and its password
 * fixup, so this signs in through the UI directly with no forced-
 * password-change screen.
 *
 * Run: npx tsx scripts/tutorials/record/03-seller.ts
 */
import { recordVideo, signInThroughUI } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../seed-demo-data";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

recordVideo("03-seller", "en", async ({ page, admin, scene }) => {
  const { data: growerProduct } = await admin
    .from("products")
    .select("id")
    .eq("description_key", "poultryGrowerFeed")
    .single();
  if (!growerProduct) throw new Error("poultryGrowerFeed product not found -- did seed-demo-data.ts run?");

  const { data: customer } = await admin.from("customers").select("id").eq("name", "Demo Customer A").single();
  if (!customer) throw new Error("Demo customer not found -- did seed-demo-data.ts run?");

  await scene(1, async () => {
    await signInThroughUI(page, BASE_URL, "seller", DEMO_PASSWORD);
  });

  await scene(2, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Incoming Transfers", exact: true }));
    await page.waitForURL(/\/transfers\/incoming/);
  });

  await scene(3, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /confirm receipt/i }));
    const dialog = page.getByRole("dialog");
    await clickWithCursor(page, dialog.getByRole("button", { name: /^count matches$/i }));
    await clickWithCursor(page, dialog.getByRole("button", { name: /^submit$/i }));
    await page.getByText(/transfer confirmed/i).waitFor({ state: "visible" });
  });

  await scene(4, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "New Sale", exact: true }));
    await page.waitForURL(/\/sales\/new/);
    await page.locator("#sale-customer").selectOption({ value: customer.id });
    await typeWithCursor(page, page.locator("#sale-gov-receipt"), `TUTORIAL-${Date.now()}`);
    await page.locator("select").nth(1).selectOption({ value: growerProduct.id });
  });

  await scene(5, async () => {
    await page.locator("#sale-line-0-unit").selectOption({ value: "kg" });
    await typeWithCursor(page, page.locator("#sale-line-0-quantity"), "250");
  });

  await scene(6, async () => {
    await page.locator("#sale-line-0-quantity").fill("537");
    await page.getByText(/not a whole number of bags/i).waitFor({ state: "visible" });
  });

  await scene(7, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /bags \(/i }).first());
  });

  await scene(8, async () => {
    await page.locator("#sale-payment-type").selectOption({ value: "cash" });
  });

  await scene(9, async () => {
    await page.locator("#sale-payment-type").selectOption({ value: "credit" });
  });

  await scene(10, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /^submit$/i }));
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/);
  });

  await scene(11, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: "Customer Debts", exact: true }));
    await page.waitForURL(/\/customers\/debts/);
  });

  await scene(12, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: /view details/i }).first());
    await page.waitForURL(/\/customers\/[0-9a-f-]+$/);
    await clickWithCursor(page, page.getByRole("button", { name: /receive payment/i }).first());
    const dialog = page.getByRole("dialog");
    await typeWithCursor(page, dialog.locator("#rp-amount"), "100");
    await dialog.locator("#rp-method").selectOption({ value: "cash" });
    await clickWithCursor(page, dialog.getByRole("button", { name: /^submit$/i }));
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
