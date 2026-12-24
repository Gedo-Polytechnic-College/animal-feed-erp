/**
 * Seller role (e2e_seller, dev-only test account -- never the real
 * "seller" account). One test() per item in the brief; see each
 * test's own comments for selector/setup notes and any business-rule
 * discrepancies found while writing it.
 *
 * Tests in this file run sequentially, in declaration order, in the
 * same worker (Playwright's default for a single file; this file does
 * NOT use test.describe.parallel). Each test still gets its own fresh
 * `page` (hence a fresh browser context/cookies), so every test that
 * needs to be signed in re-authenticates at its start using the
 * shared `currentPassword` set by the first test -- the env password
 * only works once per run (global-setup.ts rotates it fresh every
 * `npm run e2e`).
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, signInAnonAccountRaceSafe, testPassword } from "./helpers";

try {
  process.loadEnvFile(".env.local");
} catch {}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

/** Admin (service-role) client for pure test-setup reads/writes that
 * are not themselves the thing under test -- e.g. seeding a price or
 * opening stock that, in a real deployment, Management/Production
 * would already have set up long before a Seller ever touches the
 * app. Bypasses RLS; never used to perform the action being tested. */
function adminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** A plain anon-key client used to sign in as a non-seller dev-only
 * e2e_* account (e.g. e2e_production) purely to call a real RPC as
 * test setup -- never to drive the browser UI under that role, and
 * never the real "production" account. See the long comment in the
 * "receive incoming transfer" test for why this is necessary instead
 * of the service-role key alone. */
function anonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

let currentPassword: string;

// Resolved once in beforeAll and reused by every test that creates a sale.
let PRODUCT_ID: string;
let PRODUCT_NAME: string;
let CUSTOMER_NAME: string;
// A second, distinct product (never touched by main-admin.spec.ts's own
// products[0]-based setup) -- used only by the price-list tests at the
// end of this file, one of which changes its active price. Keeping that
// off PRODUCT_ID avoids silently invalidating every other test above
// that assumes PRODUCT_ID's price stays 100/bag all run.
let SECOND_PRODUCT_ID: string;
let SECOND_PRODUCT_NAME: string;

test.describe("Seller", () => {
  // playwright.config.ts sets fullyParallel: true globally, which would
  // otherwise let Playwright shard this file's tests across separate
  // workers despite being declared sequentially -- breaking the shared
  // currentPassword/PRODUCT_ID variables below.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    const admin = adminClient();

    const { data: products, error: productsError } = await admin
      .from("products")
      .select("id, name")
      .order("display_order")
      .limit(2);
    if (productsError || !products || products.length < 2) {
      throw productsError ?? new Error("Fewer than 2 products found in the dev DB to run the Seller e2e tests against.");
    }
    PRODUCT_ID = products[0].id;
    PRODUCT_NAME = products[0].name;
    SECOND_PRODUCT_ID = products[1].id;
    SECOND_PRODUCT_NAME = products[1].name;

    // --- Setup, not under test: save_sale (0058) refuses to sell a
    // product with no active standard price ("No active price is set
    // for this product yet"), and the fresh dev DB has none at all
    // (confirmed empty active_prices table). A real deployment would
    // already have Management set this up via propose_price /
    // decide_price_proposal (0057) long before a Seller's first sale.
    // price_proposals/active_prices have no insert policy for any role
    // (only the SECURITY DEFINER functions may write them -- confirmed
    // by a "permission denied for table price_proposals" error when
    // this used to insert directly with the service-role key), so this
    // seeds the same end state the real way: sign in as the real
    // e2e_management/e2e_mainadmin test accounts (never driving any UI
    // as those roles here, just calling their RPCs under a real
    // session) and call propose_price then decide_price_proposal.
    // Idempotent -- skipped entirely if a standard price is already
    // active for this product, so re-running this file never trips the
    // unique "one active row per product" index.
    const { data: existingPrice } = await admin
      .from("active_prices")
      .select("price_per_bag")
      .eq("product_id", PRODUCT_ID)
      .is("customer_id", null)
      .is("superseded_at", null)
      .maybeSingle();

    if (!existingPrice) {
      const management = anonClient();
      await signInAnonAccountRaceSafe(management, "e2e_management", "management", process.env.E2E_MANAGEMENT_PASSWORD!);

      const { data: proposalId, error: proposeError } = await management.rpc("propose_price", {
        p_product_id: PRODUCT_ID,
        p_price_per_bag: 100,
        p_reason: "E2E- setup: standard price seeded for automated Seller tests",
      });
      await management.auth.signOut();
      if (proposeError || !proposalId) throw proposeError ?? new Error("propose_price did not return a proposal id.");

      const mainAdmin = anonClient();
      await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);

      const { error: decideError } = await mainAdmin.rpc("decide_price_proposal", {
        p_proposal_id: proposalId,
        p_approved: true,
        p_decision_reason: "E2E- setup: approved for automated Seller tests",
      });
      await mainAdmin.auth.signOut();
      if (decideError) throw decideError;
    }

    // --- Setup, not under test: a standard price for the *second*
    // product too, used only by the price-list tests at the end of this
    // file (docs/proposals/seller-price-list.md) -- same idempotent
    // propose/decide pattern as above, kept on a different product so
    // the price-changed-dialog test's own price change can't affect any
    // assertion above that assumes PRODUCT_ID stays at 100/bag.
    const { data: existingSecondPrice } = await admin
      .from("active_prices")
      .select("price_per_bag")
      .eq("product_id", SECOND_PRODUCT_ID)
      .is("customer_id", null)
      .is("superseded_at", null)
      .maybeSingle();

    if (!existingSecondPrice) {
      const management = anonClient();
      await signInAnonAccountRaceSafe(management, "e2e_management", "management", process.env.E2E_MANAGEMENT_PASSWORD!);

      const { data: proposalId, error: proposeError } = await management.rpc("propose_price", {
        p_product_id: SECOND_PRODUCT_ID,
        p_price_per_bag: 100,
        p_reason: "E2E- setup: standard price seeded for the price-list Seller tests",
      });
      await management.auth.signOut();
      if (proposeError || !proposalId) throw proposeError ?? new Error("propose_price did not return a proposal id.");

      const mainAdmin = anonClient();
      await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);

      const { error: decideError } = await mainAdmin.rpc("decide_price_proposal", {
        p_proposal_id: proposalId,
        p_approved: true,
        p_decision_reason: "E2E- setup: approved for the price-list Seller tests",
      });
      await mainAdmin.auth.signOut();
      if (decideError) throw decideError;
    }

    // --- Setup, not under test: give the seller warehouse some stock
    // of this product to sell. record_opening_stock (0106) does the
    // fg_movements row and its matching fg_cost_layer atomically, the
    // same way a real deployment's Main Admin would have bootstrapped
    // it -- unlike inserting each directly (the old approach here),
    // it can never leave fg_cost_layers.remaining_qty_bags out of sync
    // with fg_movements, and it gives this stock a real cost basis, so
    // the Balance Sheet invariant holds even with every other spec
    // running alongside this one. It needs a real main_admin session
    // (current_user_role()), not the service-role key. Guarded like
    // the price setup above: record_opening_stock itself refuses a
    // second "opening_stock" entry for the same product+location, so
    // this only ever runs once per product (stock no longer grows
    // across local reruns against a warm dev DB -- harmless, since CI
    // always starts from a fresh one).
    const { data: existingStock } = await admin
      .from("fg_movements")
      .select("id")
      .eq("product_id", PRODUCT_ID)
      .eq("location", "seller_warehouse")
      .eq("movement_type", "opening_stock")
      .maybeSingle();

    if (!existingStock) {
      const mainAdminStockSetup = anonClient();
      await signInAnonAccountRaceSafe(mainAdminStockSetup, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
      const { error: stockError } = await mainAdminStockSetup.rpc("record_opening_stock", {
        p_ledger: "finished_good",
        p_product_id: PRODUCT_ID,
        p_location: "seller_warehouse",
        p_quantity: 20,
        p_note: "E2E- setup: opening stock for automated Seller tests",
        p_fg_unit_cost: 1000,
      });
      await mainAdminStockSetup.auth.signOut();
      if (stockError) throw stockError;
    }

    // --- Setup, not under test: every sale-creation test below leaves
    // the customer <select> at its default (first) option, on the
    // reasoning that it "works regardless of which customers exist".
    // Found by running the suite: that stopped being true once
    // main-admin.spec.ts started creating a real customer with its own
    // approved special price (999.99/bag) as setup for its own price-
    // approval test -- whenever that customer sorted first, sales here
    // silently priced at 999.99 instead of the 100 standard price,
    // breaking exact-total assertions with no connection to anything
    // this file does. Seeding and explicitly selecting a customer of
    // this file's own (guaranteed to carry no special price) removes
    // the dependency on any other file's data or on `customers`'
    // result ordering.
    const { data: customer, error: customerError } = await admin
      .from("customers")
      .insert({ name: `E2E-Seller-Customer-${Date.now()}`, type: "individual", active: true })
      .select("name")
      .single();
    if (customerError || !customer) throw customerError ?? new Error("Could not create the Seller tests' own customer.");
    CUSTOMER_NAME = (customer as { name: string }).name;
  });

  test("Seller: sign in and complete forced password change", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_seller",
      process.env.E2E_SELLER_PASSWORD!,
      testPassword("seller"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("Seller: receive incoming transfer (exact count only)", async ({ page }) => {
    // --- Setup, not under test: send_transfer (0056) checks
    // current_user_role() via auth.uid(), so a bare service-role call
    // (no signed-in user, auth.uid() = null) is refused with "Only
    // Production may create a transfer" -- the service-role key alone
    // cannot call this RPC as asked. Instead: seed a little
    // production-area stock first (same record_opening_stock pattern
    // as beforeAll above, pure fixture), then sign in as the dev-only
    // e2e_production test account (never the real "production"
    // account, and never used to drive any UI) with a plain anon-key
    // client, and call the real send_transfer RPC under that session
    // so the transfer itself is created through real business logic.
    const admin = adminClient();
    const bagsSent = 10;

    // Same reasoning as the seller-warehouse seeding in beforeAll above:
    // record_opening_stock (0106), under a real main_admin session,
    // keeps fg_movements and fg_cost_layers in sync and gives this
    // stock a real cost basis, instead of a raw dual insert. Guarded
    // the same way -- only ever recorded once per product+location.
    const { data: existingProductionStock } = await admin
      .from("fg_movements")
      .select("id")
      .eq("product_id", PRODUCT_ID)
      .eq("location", "production_area")
      .eq("movement_type", "opening_stock")
      .maybeSingle();

    if (!existingProductionStock) {
      const mainAdminStockSetup = anonClient();
      await signInAnonAccountRaceSafe(mainAdminStockSetup, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
      const { error: seedError } = await mainAdminStockSetup.rpc("record_opening_stock", {
        p_ledger: "finished_good",
        p_product_id: PRODUCT_ID,
        p_location: "production_area",
        p_quantity: bagsSent,
        p_note: "E2E- setup: production-area stock so a transfer can be sent",
        p_fg_unit_cost: 1000,
      });
      await mainAdminStockSetup.auth.signOut();
      if (seedError) throw seedError;
    }

    const production = anonClient();
    await signInAnonAccountRaceSafe(production, "e2e_production", "production", process.env.E2E_PRODUCTION_PASSWORD!);

    const { data: transferId, error: sendError } = await production.rpc("send_transfer", {
      p_lines: [{ product_id: PRODUCT_ID, bags_sent: bagsSent }],
    });
    await production.auth.signOut();
    if (sendError || !transferId) throw sendError ?? new Error("send_transfer did not return a transfer id.");

    // --- Under test: the Seller confirms receipt in the UI.
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/transfers/incoming");

    // Transfers are listed newest-dispatch-first, so the transfer we
    // just sent (dispatch_at = now()) sorts above any stray in_transit
    // transfer left over from an earlier run -- its "Confirm receipt"
    // button is the first one on the page.
    await page.getByRole("button", { name: "Confirm receipt" }).first().click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // S-17/Q13: exact match or a flagged mismatch, never a partial or
    // edited count -- confirmed by the real UI, which has no quantity
    // field at all at this point, only the two attestation buttons.
    await expect(dialog.locator("input")).toHaveCount(0);

    await dialog.getByRole("button", { name: "Count matches", exact: true }).click();
    // Still no input appears for the "matches" path (only the
    // mismatch path reveals a notes field) -- there is genuinely no
    // free-text field to mark with E2E- in this flow.
    await expect(dialog.locator("input")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Submit" }).click();

    await expect(dialog).toBeHidden();

    const { data: after, error: afterError } = await admin
      .from("transfers")
      .select("status")
      .eq("id", transferId)
      .single();
    if (afterError) throw afterError;
    expect(after.status).toBe("confirmed");
  });

  // Flagged, not implemented: propose_price() (0057_price_functions.sql)
  // only allows current_user_role() in ('management', 'main_admin'), and
  // Seller has no price-related page anywhere in nav-config.ts. This
  // conflicts with the brief's "request a special price" item -- left
  // as a rule question for product/business owners, not decided here.
  test.fixme("Seller: request special price", () => {});

  test("Seller: sale is blocked above available stock", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");

    // The product <select> has no htmlFor/id pairing with its Label in
    // the real markup (unlike the customer and payment-type selects),
    // so it can't be reached via getByLabel -- it's the second <select>
    // on the page. The customer select is explicit, not left at its
    // default -- see the beforeAll comment on why (another file's
    // customer can otherwise carry a special price that silently
    // changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    // Found by running the suite: the Bags <Label> is a sibling of the
    // <Input>, not wrapped around it and with no htmlFor/id pairing
    // either (app/(app)/sales/new/new-sale-client.tsx) -- the same gap
    // as the product <select> noted above -- so getByLabel can never
    // find it. It's the first number input on the page (the only other
    // one, amount received, renders lower down for a non-credit sale).
    await page.locator('input[type="number"]').first().fill("999999");
    // Required since 0069_sale_gov_receipt_no.sql -- found running
    // this suite against a fresh stack for the first time.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);

    await page.getByRole("button", { name: "Submit" }).click();

    // save_sale (0058) raises "Bags (%) exceeds seller-warehouse stock
    // (%) for product %" -- the action surfaces error.message verbatim
    // as plain text on the page (no toast for this one).
    await expect(page.getByText(/exceeds seller-warehouse stock/i)).toBeVisible();
    await expect(page).toHaveURL(/\/sales\/new$/);
  });

  test("Seller: partial payment leaves the correct balance", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");

    // Explicit, not left at default -- see the beforeAll comment on why
    // (another file's customer can otherwise carry a special price that
    // silently changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("2");
    await page.getByLabel("Payment type").selectOption({ label: "Partial payment" });
    // Seeded standard price is 100/bag, so 2 bags = 200 total; paying 50
    // leaves a 150 balance -- asserted below from the rendered page.
    await page.getByLabel("Amount").fill("50");
    // Payment method defaults to Cash, which needs no reference.
    // Required since 0069_sale_gov_receipt_no.sql.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);

    await page.getByRole("button", { name: "Submit" }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/);

    await expect(page.locator('p:has-text("Total") + p')).toHaveText("200");
    await expect(page.locator('p:has-text("Balance") + p')).toHaveText("150");
  });

  test("Seller: bank transfer payment requires a reference", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");

    // Explicit, not left at default -- see the beforeAll comment on why
    // (another file's customer can otherwise carry a special price that
    // silently changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("1");
    // Required since 0069_sale_gov_receipt_no.sql -- filled before the
    // disabled check below, which is specifically about the missing
    // payment reference, not this field.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
    // Payment type stays "Cash (paid in full)" -- payment_method still
    // applies for cash/partial sales (saveSaleSchema only waives it for
    // payment_type "credit"), so this exercises the same rule the
    // brief asks about without needing a second sale for payment type.
    await page.getByLabel("Payment method").selectOption({ label: "Bank transfer" });

    const submit = page.getByRole("button", { name: "Submit" });
    // saveSaleSchema: payment_method === "bank_transfer" requires a
    // non-empty payment_reference -- enforced client-side here via the
    // form's canSubmit (checked again server-side in save_sale).
    await expect(submit).toBeDisabled();

    await page.getByLabel("Reference").fill("E2E-bank-ref-1");
    await expect(submit).toBeEnabled();
    await submit.click();

    await page.waitForURL(/\/sales\/[0-9a-f-]+$/);
    await expect(page.getByText("Bank transfer")).toBeVisible();
    await expect(page.getByText("E2E-bank-ref-1")).toBeVisible();
  });

  test("Seller: return -- request a void with bags handed over", async ({ page }) => {
    // Business-rule note (new discrepancy, not the propose_price one):
    // this app has no standalone "return request" action. The only
    // Seller-initiated step toward a return is request_void (0060)
    // with bags_handed_over = true; recordPhysicalReturn (the actual
    // "record a return" button) only appears after a main_admin has
    // approved that void request -- a different role's job, out of
    // scope here per the brief. So this test exercises the one request
    // step a Seller can actually reach: a void request flagged as
    // "bags were already handed over to the customer".
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");
    // Explicit, not left at default -- see the beforeAll comment on why
    // (another file's customer can otherwise carry a special price that
    // silently changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("1");
    // Required since 0069_sale_gov_receipt_no.sql.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
    await page.getByRole("button", { name: "Submit" }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/);

    await page.getByRole("button", { name: "Request void" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("E2E- customer returned the bags, requesting a void");
    await dialog.getByLabel("Bags were already handed over to the customer").check();
    await dialog.getByRole("button", { name: "Submit" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText("E2E- customer returned the bags, requesting a void")).toBeVisible();
    await expect(page.getByText("Pending")).toBeVisible();
  });

  test("Seller: records the physical return after the void is approved", async ({ page }) => {
    // This exercises the gap found when answering Q2 (the user's return
    // rule: "Seller records the return, User 5 verifies it"): the void
    // request alone does not record a return -- recordPhysicalReturn
    // (lib/sales/actions.ts) is a separate Seller-reachable step that
    // only appears once a main_admin has approved a void request with
    // bags_handed_over = true. The approval itself is main_admin's job
    // (tested in main-admin.spec.ts); here it's done as test setup only,
    // via a real signed-in e2e_mainadmin session calling decide_void --
    // never driving the UI as that role.
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");
    // Explicit, not left at default -- see the beforeAll comment on why
    // (another file's customer can otherwise carry a special price that
    // silently changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("1");
    // Required since 0069_sale_gov_receipt_no.sql.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
    await page.getByRole("button", { name: "Submit" }).click();
    await page.waitForURL(/\/sales\/([0-9a-f-]+)$/);
    const saleId = page.url().split("/").pop()!;

    await page.getByRole("button", { name: "Request void" }).click();
    const voidDialog = page.getByRole("dialog");
    await voidDialog.getByLabel("Reason").fill("E2E- customer returned the bags, full return flow test");
    await voidDialog.getByLabel("Bags were already handed over to the customer").check();
    await voidDialog.getByRole("button", { name: "Submit" }).click();
    await expect(voidDialog).toBeHidden();

    // --- Setup, not under test: approve the void as main_admin.
    const admin = adminClient();
    const { data: voidRow, error: voidLookupError } = await admin
      .from("void_requests")
      .select("id")
      .eq("sale_id", saleId)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    if (voidLookupError || !voidRow) throw voidLookupError ?? new Error("Could not find the void request just created.");

    const mainAdmin = anonClient();
    await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
    const { error: decideVoidError } = await mainAdmin.rpc("decide_void", {
      p_void_request_id: voidRow.id,
      p_approved: true,
      p_decision_reason: "E2E- setup: approved so the Seller's record-physical-return step can be tested",
    });
    await mainAdmin.auth.signOut();
    if (decideVoidError) throw decideVoidError;

    // --- Under test: the Seller records the physical return.
    await page.goto(`/sales/${saleId}`);
    await page.getByRole("button", { name: "Record physical return" }).click();
    const returnDialog = page.getByRole("dialog");
    await returnDialog.locator("#return-bags").fill("1");
    // Condition select defaults to "Fit for resale" -- left as-is.
    await returnDialog.getByRole("button", { name: "Submit" }).click();
    await expect(returnDialog).toBeHidden();

    // Toast is transient; assert the persistent page state instead --
    // router.refresh() re-renders the returns list with the new row.
    await expect(page.getByText("Pending verification")).toBeVisible();
  });

  test("Seller: void request", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");
    // Explicit, not left at default -- see the beforeAll comment on why
    // (another file's customer can otherwise carry a special price that
    // silently changes what this sale totals).
    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("1");
    // Required since 0069_sale_gov_receipt_no.sql.
    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
    await page.getByRole("button", { name: "Submit" }).click();
    await page.waitForURL(/\/sales\/[0-9a-f-]+$/);

    await page.getByRole("button", { name: "Request void" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("E2E- sale entered against the wrong customer");
    // Leave "bags were already handed over" unchecked -- this is a
    // void only, nothing to return.
    await dialog.getByRole("button", { name: "Submit" }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText("E2E- sale entered against the wrong customer")).toBeVisible();
    await expect(page.getByText("Pending")).toBeVisible();
  });

  // docs/proposals/seller-price-list.md. These three run last and in
  // this order deliberately: the first two only read state, but the
  // third changes SECOND_PRODUCT_ID's active price -- kept off
  // PRODUCT_ID (see the beforeAll comment) so nothing above this point
  // in the file is affected either way.

  test("Seller: can view the price list (read-only, no propose/decide controls)", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/prices");

    await expect(page.getByRole("heading", { name: "Selling Prices" })).toBeVisible();
    // .first(): another file's own setup (main-admin.spec.ts) may have
    // already added a second, customer-specific active_prices row for
    // this same product -- this only needs to prove the table rendered
    // for the Seller, not that there's exactly one row for it.
    await expect(page.getByRole("cell", { name: PRODUCT_NAME }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Propose price", exact: true })).not.toBeVisible();
    await expect(page.getByText("Pending price proposals")).not.toBeVisible();
  });

  test("Seller: sees the live price and running total on New Sale", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");

    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("2");

    // Seeded standard price is 100/bag (beforeAll) -- 2 bags = 200.
    // getByText does a case-insensitive substring match by default, and
    // "Line total: 200" itself contains "total: 200" -- exact: true on
    // the grand-total check keeps it from also matching that line.
    await expect(page.getByText(/Price: 100 \/ bag/)).toBeVisible();
    await expect(page.getByText("Line total: 200")).toBeVisible();
    await expect(page.getByText("Total: 200", { exact: true })).toBeVisible();
  });

  test("Seller: price changed between page-load and submit triggers the confirm dialog with the new number", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(page, "e2e_seller", currentPassword, testPassword("seller"));
    await page.goto("/sales/new");

    await page.locator("#sale-customer").selectOption({ label: CUSTOMER_NAME });
    await page.locator("select").nth(1).selectOption({ label: SECOND_PRODUCT_NAME });
    await page.locator('input[type="number"]').first().fill("1");
    await expect(page.getByText(/Price: 100 \/ bag/)).toBeVisible();

    // Change the active price server-side, mid-session -- simulates
    // Management proposing and Main Admin approving a new price for
    // this product while the Seller already has New Sale open. Same
    // real-RPC pattern as the beforeAll setup above.
    const management = anonClient();
    await signInAnonAccountRaceSafe(management, "e2e_management", "management", process.env.E2E_MANAGEMENT_PASSWORD!);
    const { data: proposalId, error: proposeError } = await management.rpc("propose_price", {
      p_product_id: SECOND_PRODUCT_ID,
      p_price_per_bag: 120,
      p_reason: "E2E- setup: price change mid-session for the price-changed-dialog test",
    });
    await management.auth.signOut();
    if (proposeError || !proposalId) throw proposeError ?? new Error("propose_price did not return a proposal id.");

    const mainAdmin = anonClient();
    await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
    const { error: decideError } = await mainAdmin.rpc("decide_price_proposal", {
      p_proposal_id: proposalId,
      p_approved: true,
      p_decision_reason: "E2E- setup: approved for the price-changed-dialog test",
    });
    await mainAdmin.auth.signOut();
    if (decideError) throw decideError;

    await page.locator("#sale-gov-receipt").fill(`E2E-${Date.now()}`);
    await page.getByRole("button", { name: "Submit" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`${SECOND_PRODUCT_NAME}: now 120 per bag (was 100). New total: 120.`)).toBeVisible();

    // Cancel -- this is the last test in the file, so leaving
    // SECOND_PRODUCT_ID's price at 120 (not reverting) is fine; nothing
    // in this file depends on it staying 100 after this point.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(/\/sales\/new$/);
  });
});
