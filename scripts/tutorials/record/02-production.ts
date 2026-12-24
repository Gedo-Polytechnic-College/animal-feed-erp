/**
 * Records 02-production.mp4's raw footage: record a raw-material
 * receipt, start and save a production batch, send a transfer to the
 * seller, and record a wastage request.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (the pending purchase, raw-material stock, and today's attendance it
 * creates) and its password fixup, so this signs in through the UI
 * directly with no forced-password-change screen.
 *
 * Run: npx tsx scripts/tutorials/record/02-production.ts
 */
import { recordVideo, signInThroughUI, navTo } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../demo-password";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

recordVideo("02-production", "en", async ({ page, admin, scene }) => {
  const { data: growerProduct } = await admin
    .from("products")
    .select("id")
    .eq("description_key", "poultryGrowerFeed")
    .single();
  if (!growerProduct) throw new Error("poultryGrowerFeed product not found -- did seed-demo-data.ts run?");

  const { data: growerFormula } = await admin.from("formulas").select("id").eq("product_id", growerProduct.id).single();
  const { data: growerVersion } = await admin
    .from("formula_versions")
    .select("id")
    .eq("formula_id", growerFormula!.id)
    .eq("state", "approved_latest")
    .single();
  const { data: growerLines } = await admin
    .from("formula_lines")
    .select("raw_material_id")
    .eq("formula_version_id", growerVersion!.id)
    .order("raw_material_id");
  if (!growerLines || growerLines.length === 0) throw new Error("poultryGrowerFeed's approved formula has no ingredients.");
  // Must agree with seed-demo-data.ts's own "first active ingredient"
  // pick (the Wastage page's raw-material select is active-only too).
  const { data: activeRm } = await admin.from("raw_materials").select("id").eq("active", true);
  const activeIds = new Set((activeRm ?? []).map((m) => m.id as string));
  const activeGrowerLines = growerLines.filter((l) => activeIds.has(l.raw_material_id as string));
  const rawMaterialId = activeGrowerLines[0].raw_material_id as string;

  const { data: pendingPurchase } = await admin
    .from("purchases")
    .select("id")
    .eq("raw_material_id", rawMaterialId)
    .eq("status", "waiting_u5")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  if (!pendingPurchase) throw new Error("No waiting_u5 purchase found -- did seed-demo-data.ts run?");

  await scene(1, async () => {
    await signInThroughUI(page, BASE_URL, "production", DEMO_PASSWORD);
  });

  await scene(2, async () => {
    await navTo(page, "Receipts");
    await page.waitForURL(/\/raw-materials\/receipts$/);
    await clickWithCursor(page, page.getByRole("link", { name: /record receipt/i }));
    await page.waitForURL(/\/raw-materials\/receipts\/new/);
  });

  await scene(3, async () => {
    await page.locator("#receipt-purchase").selectOption({ value: pendingPurchase.id });
    await typeWithCursor(page, page.locator("#receipt-qty"), "1000");
  });

  await scene(4, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /record receipt/i }));
    await page.getByText(/record receipt/i).first().waitFor({ state: "visible" });
  });

  await scene(5, async () => {
    await navTo(page, "Production Batches");
    await page.waitForURL(/\/production\/batches$/);
    await clickWithCursor(page, page.getByRole("link", { name: /new production batch/i }));
    await page.waitForURL(/\/production\/batches\/new/);
  });

  await scene(6, async () => {
    await page.locator("#batch-product").selectOption({ value: growerProduct.id });
    await typeWithCursor(page, page.locator("#batch-bags-planned"), "20");
  });

  await scene(7, async () => {
    const rows = page.locator("table tbody tr");
    const rowCount = await rows.count();
    for (let i = 0; i < rowCount; i++) {
      const expectedText = await rows.nth(i).locator("td").nth(1).innerText();
      const expectedKg = parseFloat(expectedText.replace(/[^0-9.]/g, "")) || 0;
      await rows.nth(i).locator("input").fill(String(expectedKg));
    }
    const expectedBagsText = await page.getByText(/bags expected/i).innerText();
    const expectedBags = parseFloat(expectedBagsText.replace(/[^0-9.]/g, "")) || 20;
    await typeWithCursor(page, page.locator("#batch-bags-produced"), String(expectedBags));
  });

  await scene(8, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /^save$/i }));
    await page.waitForURL(/\/production\/batches\/[0-9a-f-]+$/);
  });

  await scene(9, async () => {
    await navTo(page, "Transfers");
    await page.waitForURL(/\/transfers$/);
    await clickWithCursor(page, page.getByRole("link", { name: /create transfer/i }));
    await page.waitForURL(/\/transfers\/new/);
  });

  await scene(10, async () => {
    await page.locator("select").first().selectOption({ value: growerProduct.id });
    await typeWithCursor(page, page.locator("#transfer-line-0-quantity"), "3");
  });

  await scene(11, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /^submit$/i }));
    await page.waitForURL(/\/transfers\/[0-9a-f-]+$/);
  });

  await scene(12, async () => {
    await navTo(page, "Wastage");
    await page.waitForURL(/\/wastage$/);
  });

  await scene(13, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /record wastage/i }));
    const dialog = page.getByRole("dialog");
    await dialog.locator("#wst-item-type").selectOption({ value: "raw_material" });
    await dialog.locator("#wst-rm").selectOption({ value: rawMaterialId });
    await typeWithCursor(page, dialog.locator("#wst-quantity"), "5");
    await dialog.locator("#wst-reason").selectOption({ value: "torn_bag" });
    await clickWithCursor(page, dialog.getByRole("button", { name: /^submit$/i }));
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
