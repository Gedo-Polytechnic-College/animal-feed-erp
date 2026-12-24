/**
 * Seeds realistic, obviously-fake demo data so tutorial videos 02-08
 * (production, seller, formula, management, main-admin, auditor) show
 * real records instead of empty dashboards. Must run after
 * `npm run seed` (SEED_FORMULA_DATA=true) AND after 01-login.ts, which
 * alone demonstrates the forced-password-change flow on the seller
 * account -- by the time this script runs, seller's real password is
 * already DEMO_PASSWORD (01-login.ts's own NEW_PASSWORD, the same
 * literal value), not its now-stale original temporary credential.
 * This script never itself touches seller's password or
 * must_change_password flag; every other role gets its password fixed
 * up here (step 7 below) precisely so videos 02-08 don't show that
 * screen again.
 *
 * Every RPC call signs in as the real role account via a plain anon-key
 * client (never a raw table insert for anything gated by a role check
 * inside a SECURITY DEFINER function -- the service-role client
 * bypasses RLS, but current_user_role() reads auth.uid(), which is null
 * for a service-role call, so every such RPC would reject it outright).
 * Plain operational tables with no RPC gate (customers, suppliers,
 * workers, worker_attendance) are written directly with the
 * service-role admin client instead, same as scripts/seed-users.ts and
 * e2e/production.spec.ts's own setup helpers do.
 *
 * record_opening_stock calls are idempotent (rejects a second call for
 * the same key, caught and ignored below) -- safe to re-run. Every
 * other RPC here (purchases, sales, transfers, price proposals) is NOT
 * idempotent; only run this once per fresh stack, same as every other
 * step in the CI job that calls it.
 *
 * Only ever runs against the disposable local/CI Supabase stack
 * (isLocalOnlyUrl guard, same as every other tutorials/e2e script).
 *
 * Run: npx tsx scripts/tutorials/seed-demo-data.ts
 */
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isLocalOnlyUrl } from "../../lib/shared/local-only-guard";
import { DEMO_PASSWORD } from "./demo-password";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional if the variables are already in the environment.
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
  throw new Error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_ANON_KEY first.",
  );
}
if (!isLocalOnlyUrl(SUPABASE_URL)) {
  throw new Error(
    `Refusing to seed demo data: NEXT_PUBLIC_SUPABASE_URL (${SUPABASE_URL}) is not the disposable local/CI stack.`,
  );
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

interface ProdUser {
  username: string;
  email: string;
  temporaryPassword: string;
}

function loadTempCredentials(): ProdUser[] {
  return JSON.parse(readFileSync(".local/prod-users.json", "utf8"));
}

/**
 * `password` defaults to the account's original temporary credential
 * from .local/prod-users.json. Pass it explicitly for "seller" --
 * 01-login.ts's own forced-password-change demo (which must run
 * before this script, so it alone shows that screen) already changes
 * that one account's real password to DEMO_PASSWORD, making its
 * stale temporary credential rejected by the time this script runs.
 */
async function signInAs(username: string, password?: string): Promise<SupabaseClient> {
  const creds = loadTempCredentials();
  const user = creds.find((u) => u.username === username);
  if (!user) {
    throw new Error(`No account "${username}" in .local/prod-users.json -- run scripts/seed-users.ts first.`);
  }
  const client = createClient(SUPABASE_URL!, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: password ?? user.temporaryPassword });
  if (error) throw new Error(`Sign-in as "${username}" failed: ${error.message}`);
  return client;
}

async function call(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn} failed: ${error.message}`);
  return data;
}

async function callIgnoringAlreadyRecorded(client: SupabaseClient, fn: string, args: Record<string, unknown>) {
  try {
    await call(client, fn, args);
  } catch (err) {
    if (!String(err).includes("already recorded")) throw err;
  }
}

async function findOrCreate(table: string, match: Record<string, unknown>, insert: Record<string, unknown>) {
  const { data: existing } = await admin.from(table).select("id").match(match).maybeSingle();
  if (existing) return existing.id as string;
  const { data: created, error } = await admin.from(table).insert(insert).select("id").single();
  if (error || !created) throw error ?? new Error(`Could not create a row in ${table}.`);
  return created.id as string;
}

async function main() {
  const { data: growerProduct } = await admin
    .from("products")
    .select("id, name")
    .eq("description_key", "poultryGrowerFeed")
    .single();
  const { data: layerProduct } = await admin
    .from("products")
    .select("id, name")
    .eq("description_key", "layerFeed")
    .single();
  if (!growerProduct || !layerProduct) {
    throw new Error("Expected products not found -- did SEED_FORMULA_DATA=true run first?");
  }

  const { data: growerFormula } = await admin.from("formulas").select("id").eq("product_id", growerProduct.id).single();
  if (!growerFormula) throw new Error("No formula row for poultryGrowerFeed -- did SEED_FORMULA_DATA=true run first?");
  const { data: growerVersion } = await admin
    .from("formula_versions")
    .select("id")
    .eq("formula_id", growerFormula.id)
    .eq("state", "approved_latest")
    .single();
  if (!growerVersion) throw new Error("No approved formula version for poultryGrowerFeed.");
  // Ordered (not just filtered) so 02-production.ts and
  // 06-main-admin.ts can independently re-derive the same "first
  // ingredient" this script picks below, for the purchase/receipt/
  // wastage/stock-settings scenes, without hardcoding a raw material
  // name or id here.
  const { data: growerLines } = await admin
    .from("formula_lines")
    .select("raw_material_id")
    .eq("formula_version_id", growerVersion.id)
    .order("raw_material_id");
  if (!growerLines || growerLines.length === 0) throw new Error("poultryGrowerFeed's approved formula has no ingredients.");

  // Some ingredients (e.g. "Soybean meal") are deactivated (migration
  // 0155) and so don't appear on the stock-settings or wastage pages'
  // own raw-material pickers (both query .eq("active", true)) --
  // confirmed in CI for the formula builder's own picker, the same
  // restriction. The "first ingredient" every script below agrees on
  // must be one still selectable there.
  const { data: activeRm } = await admin.from("raw_materials").select("id").eq("active", true);
  const activeIds = new Set((activeRm ?? []).map((m) => m.id as string));
  const activeGrowerLines = growerLines.filter((l) => activeIds.has(l.raw_material_id as string));
  if (activeGrowerLines.length === 0) throw new Error("poultryGrowerFeed's approved formula has no active ingredients left.");

  const mainAdmin = await signInAs("mainadmin");
  const management = await signInAs("management");

  // 1. Raw-material stock for every poultryGrowerFeed ingredient -- 02-production's
  //    new-batch scene needs enough "available" stock for each one.
  for (const line of growerLines) {
    await callIgnoringAlreadyRecorded(mainAdmin, "record_opening_stock", {
      p_ledger: "raw_material",
      p_raw_material_id: line.raw_material_id,
      p_bucket: "available",
      p_quantity: 5000,
      p_note: "Tutorial demo data",
      p_unit_cost: 10,
    });
  }
  console.log("1. Raw-material stock recorded for poultryGrowerFeed's ingredients.");

  // 2. Today's attendance -- the batch builder's Save button is disabled
  //    with zero workers present today.
  const workerId = await findOrCreate("workers", { full_name: "Demo Worker A" }, { full_name: "Demo Worker A", active: true });
  const today = new Date().toISOString().slice(0, 10);
  const { error: attendanceError } = await admin
    .from("worker_attendance")
    .upsert({ attendance_date: today, worker_id: workerId }, { onConflict: "attendance_date,worker_id" });
  if (attendanceError) throw attendanceError;
  console.log("2. Today's attendance recorded for the demo worker.");

  // 3. A supplier and one poultryGrowerFeed raw material, reused for both
  //    purchases below.
  const supplierId = await findOrCreate("suppliers", { name: "Demo Supplier A" }, { name: "Demo Supplier A", active: true });
  const rawMaterialId = activeGrowerLines[0].raw_material_id as string;

  // 4. A purchase submitted by Management, left at "Waiting for User 5"
  //    -- Production's Record-receipt scene (02) and Management's own
  //    Purchase List (05, which can never approve its own purchase).
  const pendingPurchaseId = await call(management, "save_purchase_draft", {
    p_raw_material_id: rawMaterialId,
    p_supplier_id: supplierId,
    p_quantity_kg: 1000,
    p_unit_price: 15,
    p_note: "Tutorial demo data",
  });
  await call(management, "submit_purchase", { p_purchase_id: pendingPurchaseId });
  console.log("4. Purchase submitted by Management, waiting for Main Admin.");

  // 5. A purchase submitted and received by Main Admin (auto-approved on
  //    submission, migration 0065) with the receipt left short of the
  //    full purchased value, leaving an outstanding payable -- 06's
  //    Record-supplier-payment scene.
  const payablePurchaseId = await call(mainAdmin, "save_purchase_draft", {
    p_raw_material_id: rawMaterialId,
    p_supplier_id: supplierId,
    p_quantity_kg: 500,
    p_unit_price: 15,
    p_note: "Tutorial demo data",
  });
  await call(mainAdmin, "submit_purchase", { p_purchase_id: payablePurchaseId });
  await call(mainAdmin, "record_rm_receipt", {
    p_purchase_id: payablePurchaseId,
    p_received_qty_kg: 500,
    p_note: "Tutorial demo data",
  });
  console.log("5. Purchase received in full by Main Admin, payable left outstanding.");

  // 6. Finished-goods stock in the seller warehouse, an active standard
  //    price, a customer, and a credit sale -- 03-seller's Customer
  //    Debts / Receive payment scenes.
  await callIgnoringAlreadyRecorded(mainAdmin, "record_opening_stock", {
    p_ledger: "finished_good",
    p_product_id: growerProduct.id,
    p_location: "seller_warehouse",
    p_quantity: 100,
    p_note: "Tutorial demo data",
    p_fg_unit_cost: 50,
  });
  const growerProposalId = await call(management, "propose_price", {
    p_product_id: growerProduct.id,
    p_price_per_bag: 2500,
    p_reason: "Tutorial demo data",
  });
  await call(mainAdmin, "decide_price_proposal", { p_proposal_id: growerProposalId, p_approved: true });
  const customerId = await findOrCreate(
    "customers",
    { name: "Demo Customer A" },
    { name: "Demo Customer A", type: "individual", active: true },
  );
  const seller = await signInAs("seller", DEMO_PASSWORD);
  await call(seller, "save_sale", {
    p_customer_id: customerId,
    p_lines: [{ product_id: growerProduct.id, bags: 4 }],
    p_payment_type: "credit",
    p_gov_receipt_no: `TUTORIAL-DEMO-${Date.now()}`,
  });
  await seller.auth.signOut();
  console.log("6. Seller-warehouse stock, an active price, a customer, and a credit sale recorded.");

  // 7. A second, still-pending price proposal (a different product, so
  //    it doesn't collide with #6's already-decided one) -- 06-main-
  //    admin's own Approve/Reject-a-proposal scene.
  await call(management, "propose_price", {
    p_product_id: layerProduct.id,
    p_price_per_bag: 2200,
    p_reason: "Tutorial demo data",
  });
  console.log("7. A pending price proposal left undecided for Main Admin.");

  await management.auth.signOut();
  await mainAdmin.auth.signOut();

  // 8. Fix up the 5 non-seller accounts: fixed demo password, no forced
  //    password change, and the Auditor's access window activated.
  const { data: profiles } = await admin
    .from("profiles")
    .select("id, username")
    .in("username", ["production", "formula", "management", "mainadmin", "auditor"]);
  if (!profiles || profiles.length !== 5) {
    throw new Error("Could not load all 5 non-seller profiles for the password fixup step.");
  }
  for (const profile of profiles) {
    const { error: authError } = await admin.auth.admin.updateUserById(profile.id, { password: DEMO_PASSWORD });
    if (authError) throw authError;
    const update: Record<string, unknown> = { must_change_password: false };
    if (profile.username === "auditor") {
      update.active = true;
      update.access_until = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    }
    const { error: profileError } = await admin.from("profiles").update(update).eq("id", profile.id);
    if (profileError) throw profileError;
  }
  console.log("8. production/formula/management/mainadmin/auditor passwords fixed, auditor activated.");

  console.log("\nDemo data seeded.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
