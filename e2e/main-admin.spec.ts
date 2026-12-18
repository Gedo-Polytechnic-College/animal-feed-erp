import { test, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { submitSignIn, signInHandlingForcedChange, signInAnonAccountRaceSafe, testPassword } from "./helpers";

/**
 * Main Admin (e2e_mainadmin) role spec.
 *
 * Several items need a *pending* request (price proposal / void request /
 * physical return) to already exist before Main Admin can act on it. The
 * role that would normally create that request (management / seller) is
 * tested in its own spec file, run as a separate worker with no
 * guaranteed ordering relative to this one -- so every such precondition
 * is created here first, directly against the dev database with the
 * service-role key, clearly commented as SETUP rather than the thing
 * under test.
 *
 * Several of the real RPCs this app uses for that setup
 * (`propose_price`, `request_void`, `record_physical_return`,
 * `save_sale`) start with `if public.current_user_role() not in (...)`,
 * which resolves through `auth.uid()` -- a value only a real
 * authenticated session carries. A service-role call has no such
 * session, so calling those RPCs directly would just fail with "Only
 * the Seller may..." etc. Where that's the case, this file inserts the
 * underlying row directly instead (still service-role, still bypassing
 * RLS, but skipping the RPC's auth.uid() check rather than fighting it).
 *
 * Every free-text field filled below (reasons, notes) is prefixed
 * `E2E-`. Every row created as setup is attributable to e2e_* test
 * accounts (requested_by / proposed_by / recorded_by / created_by) or a
 * clearly-named e2e test customer, so it can be found and cleaned up
 * later. This spec only ever signs in as `e2e_mainadmin` and only ever
 * acts on e2e_* test accounts/data -- never `mainadmin` or any of the
 * other 4 real fixed accounts.
 */

try {
  process.loadEnvFile(".env.local");
} catch {
  /* already loaded, or running somewhere that doesn't need it */
}
try {
  process.loadEnvFile(".env.e2e.local");
} catch {
  /* already loaded by playwright.config.ts */
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function adminDb(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Plain anon-key client used to sign in as another e2e_* test account
 * purely to call a real RPC as setup under a real session (never to
 * drive any UI as that role). Found by running this file: price_proposals,
 * sales, sale_lines, sale_payments, void_requests, refunds and returns
 * all have NO insert grant for service_role (confirmed via
 * information_schema.role_table_grants) -- only their owning SECURITY
 * DEFINER RPCs may write them, by design (defense in depth), so a raw
 * service-role insert fails with "permission denied for table ...".
 * Every setup step below goes through the real RPC under a real e2e_*
 * session instead. */
function anonDb(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Unique per run, so setup rows (e.g. a price proposal) can be found
 * in a UI table that other specs/workers may also be writing to. */
const RUN_TAG = `e2e-main-admin-${Date.now()}`;

test.describe("Main Admin", () => {
  // Keep this file's tests running in order, in one worker: test 1
  // changes e2e_mainadmin's password and every later test needs the
  // currentPassword that resulted from it. Do NOT use
  // test.describe.parallel for this file. (The project config sets
  // fullyParallel: true globally, so this serial mode is set
  // explicitly here rather than relied on by default.)
  test.describe.configure({ mode: "serial" });

  let db: SupabaseClient;
  let currentPassword: string;

  let sellerId: string;
  let managementId: string;
  let productId: string;

  // Populated by setup steps inside the tests that need them, reused by
  // later tests in this file.
  let customerId: string;
  let saleId: string;
  let voidRequestId: string;

  async function signInAsMainAdmin(page: Page) {
    await submitSignIn(page, "e2e_mainadmin", currentPassword);
    await page.waitForURL("**/dashboard");
  }

  test.beforeAll(async () => {
    db = adminDb();

    const { data: profiles, error } = await db
      .from("profiles")
      .select("id, username")
      .in("username", ["e2e_seller", "e2e_management", "e2e_mainadmin"]);
    if (error || !profiles) throw error ?? new Error("e2e_* profiles not found -- run scripts/e2e-seed-accounts.ts first.");

    sellerId = (profiles.find((p) => p.username === "e2e_seller") as { id: string } | undefined)?.id ?? "";
    managementId = (profiles.find((p) => p.username === "e2e_management") as { id: string } | undefined)?.id ?? "";
    if (!sellerId || !managementId) throw new Error("e2e_seller or e2e_management profile missing.");

    const { data: products, error: productError } = await db
      .from("products")
      .select("id")
      .order("display_order")
      .limit(1);
    if (productError || !products?.length) throw productError ?? new Error("No products found (expected 7 seeded rows).");
    productId = (products[0] as { id: string }).id;

    // --- Setup, not under test: test 5 needs a real completed sale,
    // which needs an active standard price and seller-warehouse stock
    // for this product. Idempotent (skips if a price is already
    // active), and stock only ever grows across reruns -- same pattern
    // as seller.spec.ts's beforeAll, kept independent here since the
    // two files run in different workers with no shared state.
    const { data: existingPrice } = await db
      .from("active_prices")
      .select("price_per_bag")
      .eq("product_id", productId)
      .is("customer_id", null)
      .is("superseded_at", null)
      .maybeSingle();

    if (!existingPrice) {
      const management = anonDb();
      await signInAnonAccountRaceSafe(management, "e2e_management", "management", process.env.E2E_MANAGEMENT_PASSWORD!);
      const { data: proposalId, error: proposeError } = await management.rpc("propose_price", {
        p_product_id: productId,
        p_price_per_bag: 100,
        p_reason: `E2E-${RUN_TAG}-standard-price-setup`,
      });
      await management.auth.signOut();
      if (proposeError || !proposalId) throw proposeError ?? new Error("propose_price did not return a proposal id.");

      const mainAdmin = anonDb();
      await signInAnonAccountRaceSafe(mainAdmin, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
      const { error: decideError } = await mainAdmin.rpc("decide_price_proposal", {
        p_proposal_id: proposalId,
        p_approved: true,
        p_decision_reason: `E2E-${RUN_TAG}-standard-price-setup`,
      });
      await mainAdmin.auth.signOut();
      if (decideError) throw decideError;
    }

    // record_opening_stock (0106) does both the fg_movements row and its
    // matching fg_cost_layer atomically, through the app's own double-
    // entry-respecting path -- unlike a raw insert of each separately,
    // it can never leave fg_cost_layers.remaining_qty_bags out of sync
    // with fg_movements, and (being a real sale with a real cost basis)
    // it leaves no unexplained gap in the Balance Sheet invariant when
    // this spec runs alongside every other one. It needs a real
    // main_admin session (current_user_role()), not the service-role
    // client. Guarded the same way the price setup above is: this
    // product's seller-warehouse opening stock is recorded at most
    // once, since record_opening_stock itself rejects a second attempt.
    const { data: existingStock } = await db
      .from("fg_movements")
      .select("id")
      .eq("product_id", productId)
      .eq("location", "seller_warehouse")
      .eq("movement_type", "opening_stock")
      .maybeSingle();

    if (!existingStock) {
      const mainAdminStockSetup = anonDb();
      await signInAnonAccountRaceSafe(mainAdminStockSetup, "e2e_mainadmin", "mainadmin", process.env.E2E_MAINADMIN_PASSWORD!);
      const { error: stockError } = await mainAdminStockSetup.rpc("record_opening_stock", {
        p_ledger: "finished_good",
        p_product_id: productId,
        p_location: "seller_warehouse",
        p_quantity: 20,
        p_note: `E2E-${RUN_TAG}-opening-stock-setup`,
        p_fg_unit_cost: 1000,
      });
      await mainAdminStockSetup.auth.signOut();
      if (stockError) throw stockError;
    }

    // Test 5 needs a customer to sell to; created once here (not inside
    // that test) so test 4's customer-specific price proposal can use
    // the same customer. customers has an insert grant for service_role
    // (confirmed via information_schema.role_table_grants), unlike the
    // other tables this file writes to.
    const { data: customer, error: customerError } = await db
      .from("customers")
      .insert({
        name: `E2E Test Customer (${RUN_TAG})`,
        type: "individual",
        active: true,
        created_by: sellerId,
      })
      .select("id")
      .single();
    if (customerError) throw customerError;
    customerId = (customer as { id: string }).id;
  });

  test("1. Sign in and complete the forced password change", async ({ page }) => {
    currentPassword = await signInHandlingForcedChange(
      page,
      "e2e_mainadmin",
      process.env.E2E_MAINADMIN_PASSWORD!,
      testPassword("mainadmin"),
    );
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("2. User management lists users, including the e2e_* test accounts", async ({ page }) => {
    await signInAsMainAdmin(page);
    await page.goto("/main-management/users");

    await expect(page.getByRole("heading", { name: "User Management" })).toBeVisible();
    // The 5 real fixed accounts plus the e2e_* test accounts all live in
    // the same `profiles` table and this page lists every row.
    await expect(page.getByText("e2e_seller", { exact: true })).toBeVisible();
    await expect(page.getByText("e2e_management", { exact: true })).toBeVisible();
    await expect(page.getByText("e2e_mainadmin", { exact: true })).toBeVisible();
  });

  test("3. Issue a temporary credential for e2e_seller", async ({ page }) => {
    await signInAsMainAdmin(page);
    await page.goto(`/main-management/users/${sellerId}`);

    // Confirm we're on e2e_seller's own account page, never a real one.
    await expect(page.getByText("e2e_seller", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Issue temporary credential" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#void-reason").fill("E2E-issue-temporary-credential-for-seller");
    await dialog.getByRole("button", { name: "Issue temporary credential" }).click();

    // Success / "shown once" state -- deliberately never read the
    // generated password itself (no locator ever targets that value).
    await expect(page.getByText("Temporary credential issued")).toBeVisible();
    await expect(page.getByText(/shown once/i)).toBeVisible();

    // Cleanup, not part of the thing under test: the real feature just
    // exercised changes e2e_seller's password to a one-time value this
    // suite never learns (by design -- it's never shown to Main Admin
    // again either, let alone logged here), and flags it for a forced
    // change. Left alone, every later sign-in as e2e_seller -- in this
    // file, in seller.spec.ts, in cross-cutting.spec.ts -- would start
    // failing for a reason none of them caused or could detect. Reset
    // it back to the deterministic password every file already expects
    // for this account (see testPassword in e2e/helpers.ts), with the
    // forced-change flag cleared, as the same service-role client this
    // file already uses for setup elsewhere.
    const { error: restoreError } = await db
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", sellerId);
    if (restoreError) throw restoreError;
    const { error: restorePwError } = await db.auth.admin.updateUserById(sellerId, {
      password: testPassword("seller"),
    });
    if (restorePwError) throw restorePwError;
  });

  test("4. Approve a special price proposal", async ({ page }) => {
    // SETUP, not the thing under test: propose a real customer-specific
    // ("special", per spec Q6) price through propose_price, signed in
    // as e2e_management -- a real session, so Main Admin's decision
    // below is an ordinary approval of someone else's proposal, not a
    // self-approval admin override. Scoped to customerId (not
    // customer_id: null) so approving it supersedes only that
    // customer's special price, never the standard price test 5's sale
    // relies on.
    const reason = `E2E-${RUN_TAG}-price-proposal`;
    const management = anonDb();
    await signInAnonAccountRaceSafe(management, "e2e_management", "management", process.env.E2E_MANAGEMENT_PASSWORD!);
    const { data: priceProposalId, error: proposalError } = await management.rpc("propose_price", {
      p_product_id: productId,
      p_customer_id: customerId,
      p_price_per_bag: 999.99,
      p_reason: reason,
    });
    await management.auth.signOut();
    if (proposalError || !priceProposalId) throw proposalError ?? new Error("propose_price did not return a proposal id.");

    // Thing under test: e2e_mainadmin approves it through the real UI.
    await signInAsMainAdmin(page);
    await page.goto("/main-management/prices");

    const row = page.getByRole("row", { name: new RegExp(reason) });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Approve" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#price-decision-reason").fill("E2E-approve-price-proposal");
    await dialog.getByRole("button", { name: "Approve" }).click();

    // Found by running the suite: this text appears twice (a toast and
    // an inline confirmation inside the closing dialog) -- .first()
    // avoids a strict-mode violation; either one visible confirms it.
    await expect(page.getByText("Price decision recorded").first()).toBeVisible();
    await expect(row).not.toBeVisible();

    const { data: activePrice, error: activePriceError } = await db
      .from("active_prices")
      .select("price_per_bag, superseded_at")
      .eq("proposal_id", priceProposalId)
      .maybeSingle();
    if (activePriceError) throw activePriceError;
    expect(Number(activePrice?.price_per_bag)).toBe(999.99);
    expect(activePrice?.superseded_at).toBeNull();
  });

  test("5. Approve a void request", async ({ page }) => {
    // SETUP, not the thing under test: a completed sale has to exist
    // before a void can be requested against it. Both save_sale and
    // request_void check auth.uid(), so both go through their real RPC
    // under a real e2e_seller session (never driving the UI as that
    // role here -- seller.spec.ts already covers that). Test 4 just
    // approved a 999.99 special price for this exact customer+product,
    // which save_sale will use in preference to the standard price
    // (spec Q6) -- so the total is read back afterward rather than
    // assumed.
    const bags = 10;
    const seller = anonDb();
    await signInAnonAccountRaceSafe(seller, "e2e_seller", "seller", process.env.E2E_SELLER_PASSWORD!);

    const { data: newSaleId, error: saleError } = await seller.rpc("save_sale", {
      p_customer_id: customerId,
      p_lines: [{ product_id: productId, bags }],
      p_payment_type: "cash",
      p_payment_method: "cash",
      // Required since 0069_sale_gov_receipt_no.sql -- found running
      // this suite against a fresh stack for the first time; dev's
      // long-lived database never exposed this raw RPC call's missing
      // required param because the account doing the RPC call there
      // wasn't exercising it this way before either.
      p_gov_receipt_no: `E2E-${Date.now()}`,
    });
    if (saleError || !newSaleId) throw saleError ?? new Error("save_sale did not return a sale id.");
    saleId = newSaleId as string;

    const { data: voidRequestIdResult, error: voidError } = await seller.rpc("request_void", {
      p_sale_id: saleId,
      p_reason: "E2E-void-request-setup",
      p_bags_handed_over: true,
    });
    await seller.auth.signOut();
    if (voidError || !voidRequestIdResult) throw voidError ?? new Error("request_void did not return a void request id.");
    voidRequestId = voidRequestIdResult as string;

    // Thing under test: e2e_mainadmin approves the void through the
    // real sale-detail UI.
    await signInAsMainAdmin(page);
    await page.goto(`/sales/${saleId}`);

    // "Void request" also matches the "Void requested" status badge as
    // a substring -- found by running the suite (strict-mode
    // violation); the card's own heading is the real target.
    await expect(page.getByRole("heading", { name: "Void request" })).toBeVisible();
    await page.getByRole("button", { name: "Approve" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#void-decision-reason").fill("E2E-approve-void-request");
    await dialog.getByRole("button", { name: "Approve" }).click();

    await expect(page.getByText("Void decision recorded").first()).toBeVisible();
    await expect(page.getByText("Approved")).toBeVisible();

    const { data: decided, error: decidedError } = await db
      .from("void_requests")
      .select("status")
      .eq("id", voidRequestId)
      .single();
    if (decidedError) throw decidedError;
    expect(decided?.status).toBe("approved");
  });

  test("6. Record a refund against the approved void", async ({ page }) => {
    await signInAsMainAdmin(page);
    await page.goto(`/sales/${saleId}`);

    await page.getByRole("button", { name: "Record refund" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#refund-amount").fill("300");
    await dialog.locator("#refund-note").fill("E2E-record-refund");
    await dialog.getByRole("button", { name: "Submit" }).click();

    await expect(page.getByText("Refund recorded").first()).toBeVisible();

    const { data: refunds, error: refundsError } = await db
      .from("refunds")
      .select("amount")
      .eq("void_request_id", voidRequestId);
    if (refundsError) throw refundsError;
    expect(refunds?.some((r) => Number(r.amount) === 300)).toBe(true);
  });

  test("7. Verify a physical return", async ({ page }) => {
    // SETUP, not the thing under test: recording the physical return is
    // a Seller-facing UI action, and returns has no insert grant for
    // service_role (same reason as the other tables above) -- call the
    // real record_physical_return RPC under a real e2e_seller session,
    // leaving only the verification step -- Main Admin's actual job
    // here -- to go through the real UI.
    const seller = anonDb();
    await signInAnonAccountRaceSafe(seller, "e2e_seller", "seller", process.env.E2E_SELLER_PASSWORD!);
    const { data: returnId, error: returnError } = await seller.rpc("record_physical_return", {
      p_void_request_id: voidRequestId,
      p_bags_returned: 5,
      p_condition: "fit_for_resale",
    });
    await seller.auth.signOut();
    if (returnError || !returnId) throw returnError ?? new Error("record_physical_return did not return a return id.");

    await signInAsMainAdmin(page);
    await page.goto(`/sales/${saleId}`);

    await expect(page.getByText("Pending verification")).toBeVisible();
    await page.getByRole("button", { name: "Verify" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Verify" }).click();

    await expect(page.getByText("Return verified").first()).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();

    const { data: verified, error: verifiedError } = await db
      .from("returns")
      .select("status")
      .eq("id", returnId)
      .single();
    if (verifiedError) throw verifiedError;
    expect(verified?.status).toBe("verified");
  });

  // Stale since app/(app)/main-management/audit/page.tsx (MM-23 / Phase
  // 6 item 7) was actually built -- found running this suite against a
  // fresh stack: it no longer falls through to the "not built yet"
  // catch-all stub this test originally asserted (DISCREPANCY resolved
  // 2026-12-04, before that page existed). It's a real, unmasked audit
  // log now; by this point in the serial run plenty of other tests have
  // already generated audit_log rows, so assert on the real heading
  // plus a populated table rather than the stub text.
  test("8. Audit log shows the real unmasked audit log, not a 404 or stub", async ({ page }) => {
    await signInAsMainAdmin(page);
    await page.goto("/main-management/audit");
    await expect(page).toHaveURL(/\/main-management\/audit$/);
    await expect(page.getByRole("heading", { name: "Audit & User Activity" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Date" })).toBeVisible();
  });

  test("9. Settings page renders current values", async ({ page }) => {
    await signInAsMainAdmin(page);
    await page.goto("/main-management/settings");

    await expect(page.getByRole("heading", { name: "System Settings" })).toBeVisible();

    // Read-only check only: this spec never submits a settings change
    // here, since the lockout / idle-timeout / password-policy values
    // on this page are shared, live app behavior that every other
    // role's spec (running as a separate worker against the same dev
    // project) also depends on.
    await expect(page.getByText("Failed sign-in attempts before lock")).toBeVisible();
    await expect(page.getByText("Lockout duration (minutes)")).toBeVisible();
    await expect(page.getByText("Idle session timeout (minutes)")).toBeVisible();
    await expect(page.getByText("Minimum password length")).toBeVisible();
    // "Fiscal year start month" also matches a section heading that
    // includes it as a prefix -- found by running the suite
    // (strict-mode violation); the field's own label is exact.
    await expect(page.getByText("Fiscal year start month", { exact: true })).toBeVisible();

    // vat.rate_percent is excluded: it stays null (and so renders empty)
    // until the company actually registers for VAT -- unlike fiscal year's
    // start month/day, which are already answered (decision 52) by the
    // time this spec runs against a fully-migrated dev project.
    const numberInputs = page.locator('input[type="number"]:not([data-testid="vat-rate-percent"])');
    const count = await numberInputs.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const value = await numberInputs.nth(i).inputValue();
      expect(value).not.toBe("");
    }

    await expect(page.getByText("Auditor access length (days)")).toBeVisible();
    await expect(page.getByText("VAT enabled")).toBeVisible();
    await expect(page.getByText("Overhead allocation method")).toBeVisible();

    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  });
});
