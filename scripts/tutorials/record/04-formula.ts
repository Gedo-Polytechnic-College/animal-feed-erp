/**
 * Records 04-formula.mp4's raw footage: view an approved formula,
 * start a new version, watch the inclusion-percent total validate,
 * save a draft, then approve it.
 *
 * "Create new version" always starts the builder from one blank row,
 * never copying the current approved version's lines (confirmed by
 * reading app/(app)/formulas/[productId]/builder/page.tsx -- only an
 * existing *draft*'s lines are loaded) -- so scene 4 below rebuilds
 * the same ingredients and percentages the approved version already
 * has, read directly from the database, before scene 5's edit.
 *
 * Needs seed-demo-data.ts to have already run against the same stack
 * (its password fixup) so this signs in through the UI directly with
 * no forced-password-change screen. Uses layerFeed, a product no other
 * recording script's formula depends on, so changing its formula
 * version here can't affect anything already recorded.
 *
 * Run: npx tsx scripts/tutorials/record/04-formula.ts
 */
import { recordVideo, signInThroughUI, navTo } from "./record-session";
import { clickWithCursor, hoverWithCursor } from "./cursor";
import { DEMO_PASSWORD } from "../demo-password";

const BASE_URL = process.env.TUTORIAL_BASE_URL ?? "http://localhost:3200";

recordVideo("04-formula", "en", async ({ page, admin, scene }) => {
  const { data: layerProduct } = await admin
    .from("products")
    .select("id, name")
    .eq("description_key", "layerFeed")
    .single();
  if (!layerProduct) throw new Error("layerFeed product not found -- did SEED_FORMULA_DATA=true run?");

  const { data: layerFormula } = await admin.from("formulas").select("id").eq("product_id", layerProduct.id).single();
  const { data: layerVersion } = await admin
    .from("formula_versions")
    .select("id")
    .eq("formula_id", layerFormula!.id)
    .eq("state", "approved_latest")
    .single();
  const { data: rawLines } = await admin
    .from("formula_lines")
    .select("raw_material_id, inclusion_percent")
    .eq("formula_version_id", layerVersion!.id)
    .order("raw_material_id");
  if (!rawLines || rawLines.length === 0) throw new Error("layerFeed's approved formula has no ingredients.");

  /**
   * The builder's own ingredient dropdown only offers active raw
   * materials (app/(app)/formulas/[productId]/builder/page.tsx queries
   * .eq("active", true)) -- some of layerFeed's approved ingredients
   * (e.g. "Soybean meal", deactivated by migration 0155) are no longer
   * selectable at all (confirmed in CI: selectOption timed out finding
   * that option). Reconstructing the exact approved composition isn't
   * expressible through the UI anymore, so any deactivated ingredient's
   * percent is folded into the first still-active row instead --
   * mirroring the real choice a Formula Manager would have to make.
   */
  const { data: activeRm } = await admin.from("raw_materials").select("id").eq("active", true);
  const activeIds = new Set((activeRm ?? []).map((m) => m.id as string));
  const inactiveTotal = rawLines
    .filter((l) => !activeIds.has(l.raw_material_id as string))
    .reduce((sum, l) => sum + Number(l.inclusion_percent), 0);
  const layerLines = rawLines
    .filter((l) => activeIds.has(l.raw_material_id as string))
    .map((l) => ({ ...l, inclusion_percent: Number(l.inclusion_percent) }));
  if (layerLines.length === 0) throw new Error("layerFeed's approved formula has no active ingredients left.");
  layerLines[0].inclusion_percent += inactiveTotal;

  await scene(1, async () => {
    await signInThroughUI(page, BASE_URL, "formula", DEMO_PASSWORD);
  });

  await scene(2, async () => {
    await navTo(page, "Formulas");
    await page.waitForURL(/\/formulas$/);
  });

  await scene(3, async () => {
    await clickWithCursor(
      page,
      page.locator("tr", { hasText: layerProduct.name }).getByRole("link", { name: /view details/i }),
    );
    await page.waitForURL(new RegExp(`/formulas/${layerProduct.id}$`));
  });

  await scene(4, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: /create new version/i }));
    await page.waitForURL(/\/formulas\/.+\/builder/);
    for (let i = 0; i < layerLines.length; i++) {
      if (i > 0) await clickWithCursor(page, page.getByRole("button", { name: /add ingredient/i }));
      const row = page.locator("table tbody tr").nth(i);
      await row.locator("select").selectOption({ value: layerLines[i].raw_material_id });
      await row.locator("input").fill(String(layerLines[i].inclusion_percent));
    }
  });

  const firstRowOriginalPercent = String(layerLines[0].inclusion_percent);

  await scene(5, async () => {
    const firstRowInput = page.locator("table tbody tr").first().locator("input");
    await firstRowInput.fill(String(Number(firstRowOriginalPercent) + 5));
  });

  await scene(6, async () => {
    await hoverWithCursor(page, page.getByText(/total must be exactly 100/i));
  });

  await scene(7, async () => {
    const firstRowInput = page.locator("table tbody tr").first().locator("input");
    await firstRowInput.fill(firstRowOriginalPercent);
  });

  await scene(8, async () => {
    await clickWithCursor(page, page.getByRole("button", { name: /save draft/i }));
    await page.waitForURL(new RegExp(`/formulas/${layerProduct.id}$`));
  });

  await scene(9, async () => {
    await clickWithCursor(page, page.getByRole("link", { name: /continue editing draft/i }));
    await page.waitForURL(/\/formulas\/.+\/builder/);
    await clickWithCursor(page, page.getByRole("button", { name: /formula approval/i }));
    const dialog = page.getByRole("dialog");
    await clickWithCursor(page, dialog.getByRole("button", { name: /formula approval/i }));
  });

  await scene(10, async () => {
    await page.waitForURL(new RegExp(`/formulas/${layerProduct.id}$`));
  });
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
