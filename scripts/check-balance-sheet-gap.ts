/**
 * Read-only diagnostic: does public.balance_sheet_as_of(current_date)
 * balance (total_assets = total_liabilities + total_equity)? If not,
 * look for the specific pattern found on DEV during the 2026-12-25
 * audit -- a purchase whose rm_movements show it was received and
 * released into the available bucket (so purchase_payables correctly
 * counts it as a liability), but which has no matching rm_cost_layers
 * row (so rm_inventory_value_as_of doesn't count it as an asset) --
 * the real approve_purchase RPC (0095) always inserts the movement and
 * the cost layer in the same transaction, so a purchase with the
 * movement but not the layer was written some other way (e.g. a
 * dev/test fixture inserted directly, bypassing the RPC), not a defect
 * in approve_purchase itself. (An opening-stock purchase is excluded by
 * construction here: load-opening-data.ts's opening-stock cost layers
 * carry source_reference_id = null, never a purchase id, by design --
 * not the same gap.)
 *
 * Wrapped in `begin read only; ... rollback;` throughout -- makes no
 * writes under any outcome. Same dual-mode connection as
 * run-prod-health-check.ts: SUPABASE_DB_URL for a local/CI stack, or
 * NEXT_PUBLIC_SUPABASE_URL + SUPABASE_DB_PASSWORD (from whichever
 * --env-file was loaded) for a hosted project.
 *
 * Run: npx tsx --env-file=.env.local scripts/check-balance-sheet-gap.ts
 *   (or --env-file=.env.production.local for production)
 */
import { Client } from "pg";

const DB_URL = process.env.SUPABASE_DB_URL;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD;

if (!DB_URL && (!SUPABASE_URL || !DB_PASSWORD)) {
  console.error(
    "Set SUPABASE_DB_URL (a local/CI stack), or NEXT_PUBLIC_SUPABASE_URL and SUPABASE_DB_PASSWORD " +
      "(a hosted project), first -- e.g. npx tsx --env-file=.env.local scripts/check-balance-sheet-gap.ts",
  );
  process.exit(1);
}

const projectRef = SUPABASE_URL ? new URL(SUPABASE_URL).hostname.split(".")[0] : "";
const DB_HOST = process.env.SUPABASE_DB_HOST ?? "aws-0-eu-west-1.pooler.supabase.com";
const DB_PORT = Number(process.env.SUPABASE_DB_PORT ?? 5432);
const DB_USER = process.env.SUPABASE_DB_USER ?? `postgres.${projectRef}`;

const client = DB_URL
  ? new Client({ connectionString: DB_URL })
  : new Client({
      host: DB_HOST,
      port: DB_PORT,
      user: DB_USER,
      password: DB_PASSWORD,
      database: "postgres",
      ssl: { rejectUnauthorized: false },
    });

async function main() {
  await client.connect();
  await client.query("begin read only");
  try {
    console.log(`Project: ${projectRef || "(SUPABASE_DB_URL, ref unknown)"}\n`);

    const { rows: adminRows } = await client.query(
      "select id from public.profiles where role = 'main_admin'",
    );
    if (adminRows.length === 0) throw new Error("No main_admin profile found -- can't impersonate for the role-gated balance sheet functions.");
    await client.query(
      `select set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
      [adminRows[0].id],
    );

    const { rows: bsRows } = await client.query("select * from public.balance_sheet_as_of(current_date)");
    const bs = bsRows[0];
    const totalLiabPlusEquity = Number(bs.total_liabilities) + Number(bs.total_equity);
    const gap = Number(bs.total_assets) - totalLiabPlusEquity;

    console.log("Balance Sheet, as of today:", JSON.stringify(bs, null, 2));
    console.log(`\ntotal_assets = ${bs.total_assets}`);
    console.log(`total_liabilities + total_equity = ${totalLiabPlusEquity}`);
    console.log(`gap (assets - (liabilities + equity)) = ${gap}`);
    console.log(Math.abs(gap) < 0.005 ? "BALANCES." : "DOES NOT BALANCE.");

    if (Math.abs(gap) >= 0.005) {
      console.log("\n--- Purchases with a release movement but no matching rm_cost_layers row ---");
      const { rows: missingLayers } = await client.query(`
        select p.id as purchase_id, rm.name as raw_material,
               recv.received_qty_kg, acc.accepted_qty_kg, p.unit_price,
               acc.accepted_qty_kg * p.unit_price as missing_asset_value
        from public.purchases p
        join public.raw_materials rm on rm.id = p.raw_material_id
        left join lateral (
          select sum(r.received_qty_kg) as received_qty_kg from public.rm_receipts r where r.purchase_id = p.id
        ) recv on true
        left join lateral (
          select sum(m.quantity_kg) as accepted_qty_kg from public.rm_movements m
          where m.reference_type = 'purchase' and m.reference_id = p.id::text
            and m.bucket = 'available' and m.movement_type in ('receipt_available', 'release')
        ) acc on true
        where coalesce(acc.accepted_qty_kg, 0) > 0
          and not exists (
            select 1 from public.rm_cost_layers l where l.source_reference_id = p.id::text
          )
        order by missing_asset_value desc
      `);
      console.log(JSON.stringify(missingLayers, null, 2));

      console.log("\n--- Overpaid purchases (cash out with no offsetting asset/liability line -- documented scope limit, 0120) ---");
      const { rows: overpaid } = await client.query(`
        select pp.purchase_id, rm.name as raw_material, pp.overpaid_amount, pp.overpaid_label
        from public.purchase_payables pp
        join public.raw_materials rm on rm.id = pp.raw_material_id
        where pp.overpaid_amount > 0
      `);
      console.log(JSON.stringify(overpaid, null, 2));
    }
  } finally {
    await client.query("rollback");
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
