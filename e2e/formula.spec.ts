/**
 * Formula role (e2e_formula) spec.
 *
 * Dev-only test account -- this file signs in only as "e2e_formula", never
 * the real "formula" account.
 *
 * The global config sets fullyParallel: true, which would otherwise let
 * Playwright run this file's tests concurrently across workers. These tests
 * share mutable state (currentPassword, productId, formulaVersionId) across
 * test() calls in file order, so they must run sequentially in one worker --
 * hence the explicit serial mode below (not test.describe.parallel, which
 * the brief asked us not to use; serial is the opposite of that).
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, submitSignIn, testPassword } from "./helpers";

// TEMPORARY, deliberately failing -- verifies that the "Run e2e suite"
// CI step's `set -o pipefail` (0141/36dd76a) now correctly propagates
// a real test failure through `| tee e2e-run.log` instead of always
// reporting tee's own exit code (0). Remove this test once that CI
// run has been observed failing.
test("TEMP pipefail verification -- deliberately fails, do not merge", async () => {
  expect(1).toBe(2);
});

test.describe("Formula", () => {
  test.describe.configure({ mode: "serial" });

  let currentPassword: string;
  // Captured from the "Continue editing draft" link's ?version= query param
  // on the product detail page -- this is the one formula_versions.id we
  // reuse across the version/approval/edit-lock tests below. Its row's
  // *state* changes (draft -> approved_latest) but the id itself does not.
  let productId: string;
  let formulaVersionId: string;
  let ingredientName: string;
  // "Approved v{n}" label captured right after approval, so the edit-lock
  // test can assert this exact label is still there afterwards (i.e. the
  // approved row itself was never touched).
  let approvedLabel: string;

  async function signInAsFormula(page: import("@playwright/test").Page, password: string) {
    await submitSignIn(page, "e2e_formula", password);
    await page.waitForURL(/\/dashboard/);
  }

  test("formula: sign in and complete forced password change", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_formula",
      process.env.E2E_FORMULA_PASSWORD!,
      testPassword("formula"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("formula: create an ingredient and see it in the Ingredient Library", async ({ page }) => {
    await signInAsFormula(page, currentPassword);

    // Free-text field for this flow: the ingredient name (lib/raw-materials
    // validators.ts has no other text field besides unit/notes). Unique
    // suffix so repeat runs don't collide on name.
    ingredientName = `E2E-Ingredient-${Date.now()}`;

    await page.goto("/ingredients/new");
    await page.locator("#ingredient-name").fill(ingredientName);
    await page.locator("#ingredient-unit").fill("kg");
    await page.locator("#ingredient-notes").fill("E2E-created by formula.spec.ts");
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await page.waitForURL(/\/ingredients$/);
    await expect(page.locator("main")).toContainText(ingredientName);
  });

  test("formula: build and save a new formula draft (new formula version)", async ({ page }) => {
    await signInAsFormula(page, currentPassword);

    // Formulas have no name field of their own to prefix -- they're tied to
    // one of the 7 fixed, read-only products seeded in
    // supabase/migrations/0010_products.sql (C2: "never inserted, updated or
    // deleted ... not even Main Management"). The E2E- marker for this flow
    // is the ingredient created above, used as the formula's one line.
    await page.goto("/formulas/builder");
    // Products are a fixed, immutable list of 7 (0010_products.sql), so the
    // first product button is deterministic across runs.
    await page.locator("main").getByRole("button").first().click();
    await page.waitForURL(/\/formulas\/[^/]+\/builder$/);
    productId = page.url().match(/\/formulas\/([^/]+)\/builder/)![1];

    // Idempotent across reruns: an earlier run may have left this
    // product's draft with pre-existing lines, since a product's draft
    // persists between runs (formula-builder-client.tsx seeds `rows`
    // from initialLines whenever any exist). The Remove button is
    // disabled once only one row remains (can't empty the table
    // entirely), so reduce to exactly that one row first, then
    // overwrite it below -- otherwise the new 100% row stacks on top of
    // whatever leftover rows were already there (found by running this
    // file: a rerun showed "Total: 152.100%" instead of 100%).
    let removeButton = page.locator("main").getByRole("button", { name: "Remove" }).first();
    while (await removeButton.isEnabled().catch(() => false)) {
      await removeButton.click();
    }

    await page.locator("main select").first().selectOption({ label: ingredientName });
    await page.locator("main input[type='number']").first().fill("100");
    await expect(page.locator("main")).toContainText("Total: 100.000%");

    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForURL(`**/formulas/${productId}`);
    await expect(page.locator("main")).toContainText("Draft v");

    const href = await page.getByRole("link", { name: "Continue editing draft" }).getAttribute("href");
    formulaVersionId = new URL(href!, page.url()).searchParams.get("version")!;
    expect(formulaVersionId).toBeTruthy();
  });

  /**
   * Approval flow -- formula role's own side.
   *
   * Finding from supabase/migrations/0041_approve_version_function.sql
   * (approve_version): the SAME role approves, not a different one. The
   * role check there is:
   *   - v_role = 'formula'    -> approves normally (C4: "the Formula
   *     Manager approves their own versions; normal path").
   *   - v_role = 'main_admin' -> allowed only as an Admin override, and
   *     only with a non-blank p_override_reason.
   *   - anything else         -> rejected.
   * So there is no separate "someone else approves" step for management/
   * main-admin specs to pick up here -- this test exercises the full,
   * real create-then-approve flow for the formula role.
   */
  test("formula: approve its own draft formula version", async ({ page }) => {
    await signInAsFormula(page, currentPassword);

    await page.goto(`/formulas/${productId}/builder?version=${formulaVersionId}`);
    await expect(page.locator("main")).toContainText("Total: 100.000%");

    await page.getByRole("button", { name: "Formula Approval", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Formula Approval", exact: true }).click();

    await page.waitForURL(`**/formulas/${productId}`);
    const approvedBadge = page.locator("main").getByText(/^Approved v\d+$/);
    await expect(approvedBadge).toBeVisible();
    approvedLabel = (await approvedBadge.textContent())!.trim();
  });

  /**
   * Edit lock, once a version is approved_latest.
   *
   * No service-role setup was needed: the formula role's own approval UI
   * (tested above) was enough to reach the approved/active state.
   *
   * Real rule, from code:
   *  - supabase/migrations/0038_formulas.sql: formula_versions has "No
   *    update/delete policy at all" (see its table comment) -- once a
   *    version leaves 'draft' it can never be altered by anyone, RLS or
   *    not. formula_lines insert/update/delete policies likewise require
   *    `fv.state = 'draft'`.
   *  - lib/formulas/actions.ts saveFormulaDraft: if an existing
   *    formula_version_id is passed and its state isn't 'draft', returns
   *    the error "Only a draft version can be edited."
   *  - app/(app)/formulas/[productId]/builder/page.tsx: the UI never
   *    actually reaches that action error for this case -- if the
   *    ?version= in the URL points at a non-draft version, the server
   *    component discards it before rendering ("not editable -- start a
   *    new draft instead") and the builder opens blank, as if no draft
   *    existed yet. That's the real, enforced behaviour this test checks:
   *    the approved version's data is never loaded for editing, and saving
   *    from this state creates a brand-new separate draft rather than
   *    mutating the approved one.
   */
  test("formula: cannot directly edit an approved/active formula version", async ({ page }) => {
    await signInAsFormula(page, currentPassword);

    // Attempt to edit the now-approved version directly via its URL.
    await page.goto(`/formulas/${productId}/builder?version=${formulaVersionId}`);
    // Blocked: the approved line was NOT loaded into the form -- total is
    // back to the blank-row default, not the approved 100.000%.
    await expect(page.locator("main")).toContainText("Total: 0.000%");

    // Saving from here must not touch the approved version -- it can only
    // create a new, separate draft.
    await page.locator("main select").first().selectOption({ label: ingredientName });
    await page.locator("main input[type='number']").first().fill("100");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForURL(`**/formulas/${productId}`);

    // The original approved version is unchanged (same "Approved vN" label
    // as right after approval) and a separate new draft now also exists.
    await expect(page.locator("main").getByText(approvedLabel, { exact: true })).toBeVisible();
    await expect(page.locator("main")).toContainText("Draft v");
  });
});
