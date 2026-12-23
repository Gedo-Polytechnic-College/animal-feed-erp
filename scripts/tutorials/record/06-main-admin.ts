/**
 * Records 06-main-admin.mp4's raw footage: decide a price proposal,
 * propose and admin-override-approve a price on your own, edit a raw
 * material's bag weight, record a supplier payment, Company-Wide
 * Reports, and Audit & User Activity.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (the pending layerFeed proposal, the purchase with an outstanding
 * payable, and its password fixup) so this signs in through the UI
 * directly with no forced-password-change screen. Uses broilerFeed
 * for the self-propose/admin-override scenes, a product nothing else
 * in this pipeline touches.
 *
 * Run: npx tsx scripts/tutorials/record/06-main-admin.ts
 */
import { recordVideo, signInThroughUI, navTo } from "./record-session";
import { clickWithCursor, typeWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../demo-password";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

/**
 * A handful of this script's own startup queries against the local
 * stack have intermittently come back with no row and no visible
 * cause after 5 prior videos' worth of recording/rendering load
 * (confirmed once in CI: a product lookup that always otherwise
 * succeeds, including earlier in that very run, returned null data
 * with the query's own .error silently left unchecked) -- retrying a
 * few times, logging whatever PostgREST actually said, turns a
 * one-off hiccup into a pass and a real failure into a clear error
 * instead of a misleading "not found".
 */
async function retrySingle<T>(label: string, run: () => PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  let lastError: string | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { data, error } = await run();
    if (data) return data;
    lastError = error?.message ?? "no row returned";
    if (attempt < 3) await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label}: ${lastError}`);
}

recordVideo("06-main-admin", "en", async ({ page, admin, scene }) => {
  const layerProduct = await retrySingle<{ id: string; name: string }>("layerFeed product not found", () =>
    admin.from("products").select("id, name").eq("description_key", "layerFeed").single(),
  );
  const broilerProduct = await retrySingle<{ id: string; name: string }>("broilerFeed product not found", () =>
    admin.from("products").select("id, name").eq("description_key", "broilerFeed").single(),
  );

  const { data: growerProduct } = await admin.from("products").select("id").eq("description_key", "poultryGrowerFeed").single();
  const { data: growerFormula } = await admin.from("formulas").select("id").eq("product_id", growerProduct!.id).single();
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
  // Must agree with seed-demo-data.ts's own "first active ingredient"
  // pick (the Minimum Stock Levels page's raw-material list is
  // active-only too).
  const { data: activeRm } = await admin.from("raw_materials").select("id").eq("active", true);
  const activeIds = new Set((activeRm ?? []).map((m) => m.id as string));
  const activeGrowerLines = growerLines!.filter((l) => activeIds.has(l.raw_material_id as string));
  const rawMaterialId = activeGrowerLines[0].raw_material_id as string;
  const { data: rawMaterial } = await admin.from("raw_materials").select("name, bag_weight_kg").eq("id", rawMaterialId).single();
  if (!rawMaterial) throw new Error("Raw material not found -- did seed-demo-data.ts run?");

  const { data: payablePurchase } = await admin
    .from("purchases")
    .select("id")
    .eq("raw_material_id", rawMaterialId)
    .eq("status", "fully_approved")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  if (!payablePurchase) throw new Error("No fully_approved purchase found -- did seed-demo-data.ts run?");

  await scene(1, async () => {
    await signInThroughUI(page, BASE_URL, "mainadmin", DEMO_PASSWORD);
  });

  await scene(2, async () => {
    await navTo(page, "Selling Price Control");
    await page.waitForURL(/\/main-management\/prices/);
  });

  await scene(3, async () => {
    const row = page.locator("tr", { hasText: layerProduct.name });
    await clickWithCursor(page, row.getByRole("button", { name: /^approve$/i }));
    const dialog = page.getByRole("dialog");
    await clickWithCursor(page, dialog.getByRole("button", { name: /^approve$/i }));
  });

  await scene(4, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /propose price/i }));
    const dialog = page.getByRole("dialog");
    await dialog.locator("#price-product").selectOption({ value: broilerProduct.id });
    await typeWithCursor(page, dialog.locator("#price-amount"), "2000");
    await typeWithCursor(page, dialog.locator("#price-reason"), "Tutorial demo data");
    await clickWithCursor(page, dialog.getByRole("button", { name: /^submit$/i }));
  });

  await scene(5, async () => {
    const row = page.locator("tr", { hasText: broilerProduct.name });
    await clickWithCursor(page, row.getByRole("button", { name: /admin override/i }));
    const dialog = page.getByRole("dialog");
    await typeWithCursor(page, dialog.locator("#price-decision-reason"), "Tutorial demo data override");
    await clickWithCursor(page, dialog.getByRole("button", { name: /^approve$/i }));
  });

  await scene(6, async () => {
    await navTo(page, "Minimum Stock Levels");
    await page.waitForURL(/\/main-management\/stock-settings/);
  });

  await scene(7, async () => {
    const row = page.locator("table").first().locator("tbody tr", { hasText: rawMaterial.name });
    await typeWithCursor(page, row.locator("input").nth(1), String(Number(rawMaterial.bag_weight_kg) + 1));
    await clickWithCursor(page, row.getByRole("button", { name: /^save$/i }).nth(1));
  });

  await scene(8, async () => {
    await navTo(page, "Purchase Management");
    await page.waitForURL(/\/main-management\/purchases$/);
    await clickWithCursor(page, page.getByRole("tab", { name: "Completed", exact: true }));
    await clickWithCursor(
      page,
      page.locator("tr", { hasText: rawMaterial.name }).getByRole("link", { name: /view details/i }),
    );
    await page.waitForURL(new RegExp(`/purchases/${payablePurchase.id}$`));
  });

  await scene(9, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /record supplier payment/i }));
    const dialog = page.getByRole("dialog");
    await typeWithCursor(page, dialog.locator("#payment-amount"), "5000");
    await typeWithCursor(page, dialog.locator("#payment-reference"), "TUTORIAL-DEMO");
    await clickWithCursor(page, dialog.getByRole("button", { name: /^save$/i }));
  });

  await scene(10, async () => {
    await navTo(page, "Company-Wide Reports");
    await page.waitForURL(/\/main-management\/reports/);
  });

  await scene(11, async () => {
    await navTo(page, "Audit & User Activity");
    await page.waitForURL(/\/main-management\/audit/);
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
