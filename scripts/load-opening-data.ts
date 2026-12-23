/**
 * One-time opening-data import (company opening-data workbook, counted
 * 22-23 Dec 2026): raw-material and finished-goods opening stock, the
 * six formula recipes (Pullet Feed reuses the Broiler/Grower recipe),
 * opening accounts (bank balance, a supplier payable, the Balance Sheet
 * plug), and standard selling prices.
 *
 * Connects directly to Postgres (same dual-mode connection as
 * scripts/run-prod-health-check.ts: SUPABASE_DB_URL for a local/CI
 * stack, or NEXT_PUBLIC_SUPABASE_URL + SUPABASE_DB_PASSWORD for a
 * hosted project), the same privilege level `supabase db push` runs
 * migrations as -- bypassing RLS *and* every table-level GRANT,
 * including the hardened "written only by a SECURITY DEFINER function,
 * never directly, not even by service_role" protection on
 * rm_cost_layers/fg_cost_layers/cost_snapshots (0090, 0093, 0103). A
 * service-role client cannot write those three tables at all; this can,
 * the same way a migration can.
 *
 * Deliberately not a migration file, for one reason only: the real
 * supplier name/phone must never enter a committed file. They are read
 * at runtime from an untracked .local/opening-data-input.json (same
 * pattern as scripts/seed-users.ts's prod-users-input.json) and used
 * only as bound query parameters -- never written to disk anywhere in
 * this repo.
 *
 * Every app-level event function this mirrors (record_opening_stock,
 * approve_version, record_capital_movement, record_opening_balance,
 * propose_price/decide_price_proposal, save_purchase_draft) gates on
 * current_user_role(), reachable only from a real authenticated
 * session -- attributing this import to any one staff account's
 * session (faji, girma, ...) would be dishonest, since it was
 * performed by the developer at the owner's explicit direction, never
 * entered or approved in-app by a real account. Every actor-like
 * column this script touches (created_by/approved_by/proposed_by/
 * decided_by) is a nullable FK to profiles; every row is left
 * attributed to nobody, with the real story recorded in its own
 * note/reason/approval_reason column and in a matching audit_log row
 * (user_id null, acted_as 'developer_import').
 *
 * Idempotent per item, and repair-aware: if an earlier partial run left
 * an rm_movements/fg_movements opening_stock row without its matching
 * cost layer (e.g. a connection drop between the two inserts), this
 * fills in just the missing layer rather than skipping the material
 * entirely or inserting a duplicate movement.
 *
 * Run: npx tsx --env-file=.env.local scripts/load-opening-data.ts
 *   (or --env-file=.env.production.local for production)
 */
import { existsSync, readFileSync } from "node:fs";
import { Client } from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // optional
}

const DB_URL = process.env.SUPABASE_DB_URL;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD;

if (!DB_URL && (!SUPABASE_URL || !DB_PASSWORD)) {
  console.error(
    "Set SUPABASE_DB_URL (a local/CI stack), or NEXT_PUBLIC_SUPABASE_URL and SUPABASE_DB_PASSWORD " +
      "(a hosted project, in .env.local), first.",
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

const OPENING_DATE = "2026-12-22";
const ACTED_AS = "developer_import";

const NOTE_STOCK =
  "Opening data import performed by the developer, at the owner's explicit direction, from " +
  "the company's cleaned opening-data workbook (counted/confirmed 22 Dec 2026). Not entered " +
  "or approved in-app by any staff account.";

const NOTE_FORMULA =
  "Opening formula import performed by the developer, at the owner's explicit direction, " +
  "from faji's handwritten formula sheets (23 Dec 2026). Formal accountant sign-off on raw-" +
  "material cost-per-bag is tracked separately by the company as still pending as of this " +
  "import and is not asserted here -- faji will review/re-enter formulas in-app after go-live.";

const NOTE_PAYABLE =
  "Opening supplier-payable import performed by the developer, at the owner's explicit " +
  "direction. Represents maize already received and consumed in production before the 22 " +
  "Dec 2026 opening stock count -- recorded as a historical purchase immediately offset by " +
  "an equal consumption movement so it does not inflate the counted raw-material stock, " +
  "leaving only the unpaid balance. The quantity/unit-price split is a notional allocation " +
  "for bookkeeping; only the total (200,000 ETB) and the fact of the unpaid balance are from " +
  "the company's opening-data workbook.";

const NOTE_CAPITAL = "Opening bank balance. " + NOTE_STOCK;
const NOTE_PRICE = "Opening standard selling price. " + NOTE_STOCK;

type SupplierInput = { name: string; phone: string };
function loadSupplierInput(): SupplierInput {
  const path = ".local/opening-data-input.json";
  if (!existsSync(path)) {
    throw new Error(`Missing ${path} -- create it with {"supplier": {"name": "...", "phone": "..."}}`);
  }
  const data = JSON.parse(readFileSync(path, "utf8"));
  if (!data.supplier?.name || !data.supplier?.phone) {
    throw new Error(`${path} must have a supplier.name and supplier.phone`);
  }
  return data.supplier;
}

const RAW_MATERIAL_OPENING_STOCK: { name: string; qtyKg: number; priceKg: number }[] = [
  { name: "Maize", qtyKg: 200, priceKg: 60 },
  { name: "Raize (rice husk)", qtyKg: 1550, priceKg: 20 },
  { name: "Soybean chicken", qtyKg: 1200, priceKg: 97 },
  { name: "Soybean cattle", qtyKg: 300, priceKg: 67 },
  { name: "Groundnut cake", qtyKg: 400, priceKg: 67 },
  { name: "Limestone", qtyKg: 400, priceKg: 10 },
  { name: "Wheat bran", qtyKg: 150, priceKg: 46 },
  { name: "Wheat middling", qtyKg: 0, priceKg: 49 },
  { name: "Salt", qtyKg: 21, priceKg: 19 },
  { name: "Dicalcium phosphate", qtyKg: 0, priceKg: 360 },
  { name: "L-Lysine HCl", qtyKg: 26, priceKg: 450 },
  { name: "Layer premix", qtyKg: 17, priceKg: 460 },
  { name: "Grower premix", qtyKg: 0, priceKg: 460 },
  { name: "DL-methionine", qtyKg: 14, priceKg: 1000 },
  { name: "Meat and bone meal", qtyKg: 150, priceKg: 97 },
  { name: "Finisher premix", qtyKg: 19, priceKg: 460 },
  { name: "Starter premix", qtyKg: 0, priceKg: 460 },
];

const REACTIVATE_RAW_MATERIALS = ["Starter premix"];

const FG_OPENING_STOCK: { descriptionKey: string; qtyBags: number; costPerBag: number }[] = [
  { descriptionKey: "poultryStarterFeed", qtyBags: 11.8, costPerBag: 3681.6 },
  { descriptionKey: "poultryGrowerFeed", qtyBags: 0.5, costPerBag: 3356.2 },
  { descriptionKey: "pulletFeed", qtyBags: 0, costPerBag: 3356.2 },
  { descriptionKey: "layerFeed", qtyBags: 20, costPerBag: 3348.75 },
  { descriptionKey: "sheepAndGoatFeed", qtyBags: 0.3, costPerBag: 2537.2 },
  { descriptionKey: "dairyCattleFeed", qtyBags: 8.48, costPerBag: 2683.75 },
  { descriptionKey: "beefCattleFeed", qtyBags: 6.6, costPerBag: 2637.5 },
];

const BROILER_GROWER_LINES = [
  { name: "Maize", kgPer100: 57 },
  { name: "Soybean chicken", kgPer100: 12 },
  { name: "Wheat bran", kgPer100: 18 },
  { name: "Groundnut cake", kgPer100: 9.4 },
  { name: "Limestone", kgPer100: 1.8 },
  { name: "Grower premix", kgPer100: 0.5 },
  { name: "L-Lysine HCl", kgPer100: 0.3 },
  { name: "DL-methionine", kgPer100: 0.1 },
  { name: "Salt", kgPer100: 0.4 },
  { name: "Dicalcium phosphate", kgPer100: 0.5 },
];

const FORMULAS: { descriptionKey: string; lines: { name: string; kgPer100: number }[] }[] = [
  {
    descriptionKey: "poultryStarterFeed",
    lines: [
      { name: "Maize", kgPer100: 54 },
      { name: "Soybean chicken", kgPer100: 19 },
      { name: "Wheat bran", kgPer100: 7.4 },
      { name: "Groundnut cake", kgPer100: 14.4 },
      { name: "Meat and bone meal", kgPer100: 2.6 },
      { name: "Limestone", kgPer100: 1 },
      { name: "Starter premix", kgPer100: 0.5 },
      { name: "L-Lysine HCl", kgPer100: 0.3 },
      { name: "DL-methionine", kgPer100: 0.2 },
      { name: "Salt", kgPer100: 0.2 },
      { name: "Dicalcium phosphate", kgPer100: 0.4 },
    ],
  },
  { descriptionKey: "poultryGrowerFeed", lines: BROILER_GROWER_LINES },
  { descriptionKey: "pulletFeed", lines: BROILER_GROWER_LINES },
  {
    descriptionKey: "layerFeed",
    lines: [
      { name: "Maize", kgPer100: 52 },
      { name: "Meat and bone meal", kgPer100: 6 },
      { name: "Wheat bran", kgPer100: 14 },
      { name: "Soybean chicken", kgPer100: 10 },
      { name: "Groundnut cake", kgPer100: 13 },
      { name: "Layer premix", kgPer100: 0.5 },
      { name: "DL-methionine", kgPer100: 0.1 },
      { name: "L-Lysine HCl", kgPer100: 0.3 },
      { name: "Salt", kgPer100: 0.5 },
      { name: "Limestone", kgPer100: 3.6 },
    ],
  },
  {
    descriptionKey: "beefCattleFeed",
    lines: [
      { name: "Maize", kgPer100: 51 },
      { name: "Wheat bran", kgPer100: 14 },
      { name: "Soybean cattle", kgPer100: 8 },
      { name: "Raize (rice husk)", kgPer100: 16 },
      { name: "Groundnut cake", kgPer100: 8 },
      { name: "Limestone", kgPer100: 1.6 },
      { name: "Salt", kgPer100: 1 },
      { name: "Dicalcium phosphate", kgPer100: 0.4 },
    ],
  },
  {
    descriptionKey: "dairyCattleFeed",
    lines: [
      { name: "Maize", kgPer100: 47.5 },
      { name: "Wheat bran", kgPer100: 13 },
      { name: "Soybean cattle", kgPer100: 13 },
      { name: "Raize (rice husk)", kgPer100: 15 },
      { name: "Groundnut cake", kgPer100: 8.5 },
      { name: "Limestone", kgPer100: 1.6 },
      { name: "Salt", kgPer100: 1 },
      { name: "Dicalcium phosphate", kgPer100: 0.4 },
    ],
  },
  {
    descriptionKey: "sheepAndGoatFeed",
    lines: [
      { name: "Maize", kgPer100: 45 },
      { name: "Wheat bran", kgPer100: 14 },
      { name: "Soybean cattle", kgPer100: 8 },
      { name: "Raize (rice husk)", kgPer100: 16 },
      { name: "Wheat middling", kgPer100: 6 },
      { name: "Groundnut cake", kgPer100: 8 },
      { name: "Limestone", kgPer100: 1.4 },
      { name: "Salt", kgPer100: 1.6 },
    ],
  },
];

const SELLING_PRICES: { descriptionKey: string; pricePerBag: number }[] = [
  { descriptionKey: "poultryStarterFeed", pricePerBag: 3950 },
  { descriptionKey: "poultryGrowerFeed", pricePerBag: 3900 },
  { descriptionKey: "pulletFeed", pricePerBag: 3900 },
  { descriptionKey: "layerFeed", pricePerBag: 3750 },
  { descriptionKey: "sheepAndGoatFeed", pricePerBag: 3150 },
  { descriptionKey: "dairyCattleFeed", pricePerBag: 3200 },
  { descriptionKey: "beefCattleFeed", pricePerBag: 3200 },
];

const CAPITAL_CONTRIBUTION_AMOUNT = 50000;
const SUPPLIER_PAYABLE_AMOUNT = 200000;
const SUPPLIER_PAYABLE_QTY_KG = 2000;
const SUPPLIER_PAYABLE_UNIT_PRICE = 100;

async function rawMaterialId(name: string): Promise<string> {
  const { rows } = await client.query("select id from public.raw_materials where name = $1", [name]);
  if (rows.length === 0) throw new Error(`Raw material not found: ${name}`);
  return rows[0].id;
}

async function productId(descriptionKey: string): Promise<string> {
  const { rows } = await client.query("select id from public.products where description_key = $1", [descriptionKey]);
  if (rows.length === 0) throw new Error(`Product not found: ${descriptionKey}`);
  return rows[0].id;
}

async function writeAuditLog(action: string, recordType: string, recordId: string, after: unknown, reason: string) {
  await client.query(
    `insert into public.audit_log (user_id, acted_as, action, record_type, record_id, after, reason)
     values (null, $1, $2, $3, $4, $5, $6)`,
    [ACTED_AS, action, recordType, recordId, JSON.stringify(after), reason],
  );
}

async function reactivateRawMaterials() {
  for (const name of REACTIVATE_RAW_MATERIALS) {
    const { rows } = await client.query("select id, active from public.raw_materials where name = $1", [name]);
    if (rows.length === 0) throw new Error(`Raw material not found: ${name}`);
    if (rows[0].active) {
      console.log(`Skip reactivate ${name}: already active.`);
      continue;
    }
    await client.query("update public.raw_materials set active = true where id = $1", [rows[0].id]);
    console.log(`Reactivated raw material: ${name}`);
  }
}

async function loadRawMaterialOpeningStock() {
  for (const rm of RAW_MATERIAL_OPENING_STOCK) {
    const id = await rawMaterialId(rm.name);
    const { rows: existingMovement } = await client.query(
      `select id from public.rm_movements where raw_material_id = $1 and bucket = 'available' and movement_type = 'opening_stock'`,
      [id],
    );

    let movementId: string;
    if (existingMovement.length > 0) {
      movementId = existingMovement[0].id;
      console.log(`RM opening stock ${rm.name}: movement already recorded.`);
    } else {
      const { rows: inserted } = await client.query(
        `insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, note, created_by)
         values ($1, 'available', 'opening_stock', $2, $3, null) returning id`,
        [id, rm.qtyKg, NOTE_STOCK],
      );
      movementId = inserted[0].id;
      await writeAuditLog(
        "record_opening_stock",
        "rm_movements",
        movementId,
        { raw_material_id: id, bucket: "available", quantity_kg: rm.qtyKg, unit_cost: rm.priceKg },
        NOTE_STOCK,
      );
      console.log(`Loaded RM opening stock: ${rm.name} = ${rm.qtyKg} kg @ ${rm.priceKg} ETB/kg`);
    }

    if (rm.qtyKg > 0) {
      const { rows: existingLayer } = await client.query(
        `select id from public.rm_cost_layers where raw_material_id = $1 and source_type = 'opening_stock' and source_reference_id is null`,
        [id],
      );
      if (existingLayer.length === 0) {
        await client.query(
          `insert into public.rm_cost_layers
             (raw_material_id, source_type, source_reference_id, original_qty_kg, remaining_qty_kg, unit_cost_per_kg, created_by)
           values ($1, 'opening_stock', null, $2, $2, $3, null)`,
          [id, rm.qtyKg, rm.priceKg],
        );
        console.log(`  + repaired/created matching cost layer for ${rm.name}`);
      }
    }
  }
}

async function loadFgOpeningStock() {
  for (const fg of FG_OPENING_STOCK) {
    const id = await productId(fg.descriptionKey);
    const { rows: existingMovement } = await client.query(
      `select id from public.fg_movements where product_id = $1 and location = 'production_area' and movement_type = 'opening_stock'`,
      [id],
    );

    let movementId: string;
    if (existingMovement.length > 0) {
      movementId = existingMovement[0].id;
      console.log(`FG opening stock ${fg.descriptionKey}: movement already recorded.`);
    } else {
      const { rows: inserted } = await client.query(
        `insert into public.fg_movements (product_id, location, movement_type, quantity_bags, note, created_by)
         values ($1, 'production_area', 'opening_stock', $2, $3, null) returning id`,
        [id, fg.qtyBags, NOTE_STOCK],
      );
      movementId = inserted[0].id;
      await writeAuditLog(
        "record_opening_stock",
        "fg_movements",
        movementId,
        { product_id: id, location: "production_area", quantity_bags: fg.qtyBags, unit_cost: fg.costPerBag },
        NOTE_STOCK,
      );
      console.log(`Loaded FG opening stock: ${fg.descriptionKey} = ${fg.qtyBags} bags @ ${fg.costPerBag} ETB/bag`);
    }

    if (fg.qtyBags > 0) {
      const { rows: existingLayer } = await client.query(
        `select id from public.fg_cost_layers where product_id = $1 and source_type = 'opening_stock' and source_reference_id is null`,
        [id],
      );
      if (existingLayer.length === 0) {
        await client.query(
          `insert into public.fg_cost_layers
             (product_id, source_type, source_reference_id, original_qty_bags, remaining_qty_bags, cost_per_bag, created_by)
           values ($1, 'opening_stock', null, $2, $2, $3, null)`,
          [id, fg.qtyBags, fg.costPerBag],
        );
        console.log(`  + repaired/created matching cost layer for ${fg.descriptionKey}`);
      }
    }
  }
}

async function loadFormulas() {
  for (const f of FORMULAS) {
    const productIdVal = await productId(f.descriptionKey);

    const { rows: existingFormula } = await client.query("select id from public.formulas where product_id = $1", [
      productIdVal,
    ]);
    if (existingFormula.length > 0) {
      console.log(`Skip formula ${f.descriptionKey}: already exists.`);
      continue;
    }

    const { rows: formulaRows } = await client.query(
      "insert into public.formulas (product_id, created_by) values ($1, null) returning id",
      [productIdVal],
    );
    const formulaId = formulaRows[0].id;

    const { rows: versionRows } = await client.query(
      `insert into public.formula_versions
         (formula_id, version_no, state, approved_at, approved_by, approval_reason, created_by)
       values ($1, 1, 'approved_latest', now(), null, $2, null) returning id`,
      [formulaId, NOTE_FORMULA],
    );
    const versionId = versionRows[0].id;

    let totalCost = 0;
    for (const line of f.lines) {
      const rawMaterialIdVal = await rawMaterialId(line.name);
      await client.query(
        `insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent, created_by)
         values ($1, $2, $3, null)`,
        [versionId, rawMaterialIdVal, line.kgPer100],
      );

      const rm = RAW_MATERIAL_OPENING_STOCK.find((r) => r.name === line.name);
      if (!rm) throw new Error(`No price known for ${line.name} in formula ${f.descriptionKey}`);
      totalCost += line.kgPer100 * rm.priceKg;

      await client.query(
        `insert into public.cost_snapshots
           (formula_version_id, raw_material_id, inclusion_percent, wac_per_kg, latest_price_per_kg)
         values ($1, $2, $3, $4, $4)`,
        [versionId, rawMaterialIdVal, line.kgPer100, rm.priceKg],
      );
    }

    await writeAuditLog(
      "formula_version_approved",
      "formula_versions",
      versionId,
      { product_id: productIdVal, version_no: 1, cost_per_100kg: totalCost },
      NOTE_FORMULA,
    );
    console.log(`Loaded formula: ${f.descriptionKey}, cost per 100kg = ${totalCost.toFixed(2)} ETB`);
  }
}

async function loadSellingPrices() {
  for (const p of SELLING_PRICES) {
    const id = await productId(p.descriptionKey);
    const { rows: existing } = await client.query(
      `select id from public.active_prices where product_id = $1 and customer_id is null and superseded_at is null`,
      [id],
    );
    if (existing.length > 0) {
      console.log(`Skip selling price ${p.descriptionKey}: already active.`);
      continue;
    }

    const { rows: proposalRows } = await client.query(
      `insert into public.price_proposals
         (customer_id, product_id, price_per_bag, reason, proposed_by, status, decided_by, decided_at, decision_reason)
       values (null, $1, $2, $3, null, 'approved', null, now(), $3) returning id`,
      [id, p.pricePerBag, NOTE_PRICE],
    );
    const proposalId = proposalRows[0].id;

    const { rows: activeRows } = await client.query(
      `insert into public.active_prices (customer_id, product_id, price_per_bag, proposal_id)
       values (null, $1, $2, $3) returning id`,
      [id, p.pricePerBag, proposalId],
    );
    const activeId = activeRows[0].id;

    await writeAuditLog("price_activated", "active_prices", activeId, { product_id: id, price_per_bag: p.pricePerBag }, NOTE_PRICE);
    console.log(`Loaded selling price: ${p.descriptionKey} = ${p.pricePerBag} ETB/50kg bag`);
  }
}

async function loadCapitalContribution() {
  const { rows: existing } = await client.query(
    `select id from public.capital_movements where movement_type = 'contribution' and movement_date = $1`,
    [OPENING_DATE],
  );
  if (existing.length > 0) {
    console.log("Skip capital contribution: already recorded.");
    return;
  }

  const { rows: noRows } = await client.query("select public.next_document_number('capital_movement') as n");
  const movementNo = noRows[0].n;

  const { rows: inserted } = await client.query(
    `insert into public.capital_movements (movement_type, amount, movement_date, note, movement_no, created_by)
     values ('contribution', $1, $2, $3, $4, null) returning id`,
    [CAPITAL_CONTRIBUTION_AMOUNT, OPENING_DATE, NOTE_CAPITAL, movementNo],
  );

  await writeAuditLog(
    "capital_movement_recorded",
    "capital_movements",
    inserted[0].id,
    { movement_type: "contribution", amount: CAPITAL_CONTRIBUTION_AMOUNT },
    NOTE_CAPITAL,
  );
  console.log(`Loaded capital contribution: ${CAPITAL_CONTRIBUTION_AMOUNT} ETB (opening bank balance)`);
}

async function loadSupplierPayable(supplier: SupplierInput) {
  const { rows: existingSupplier } = await client.query("select id from public.suppliers where name = $1", [supplier.name]);
  let supplierId: string;
  if (existingSupplier.length > 0) {
    supplierId = existingSupplier[0].id;
    console.log(`Supplier ${supplier.name} already exists, reusing.`);
  } else {
    const { rows: created } = await client.query(
      `insert into public.suppliers (name, phone, notes, active, created_by)
       values ($1, $2, $3, true, null) returning id`,
      [supplier.name, supplier.phone, NOTE_PAYABLE],
    );
    supplierId = created[0].id;
    console.log(`Created supplier record for the opening payable.`);
  }

  const { rows: existingPurchase } = await client.query(
    `select id from public.purchases where supplier_id = $1 and note = $2`,
    [supplierId, NOTE_PAYABLE],
  );
  if (existingPurchase.length > 0) {
    console.log("Skip supplier payable: already recorded.");
    return;
  }

  const maizeId = await rawMaterialId("Maize");

  const { rows: noRows } = await client.query("select public.next_document_number('purchase') as n");
  const purchaseNo = noRows[0].n;

  const { rows: purchaseRows } = await client.query(
    `insert into public.purchases
       (raw_material_id, supplier_id, quantity_kg, unit_price, purchase_date, note, status, purchase_no, created_by)
     values ($1, $2, $3, $4, $5, $6, 'fully_approved', $7, null) returning id`,
    [maizeId, supplierId, SUPPLIER_PAYABLE_QTY_KG, SUPPLIER_PAYABLE_UNIT_PRICE, OPENING_DATE, NOTE_PAYABLE, purchaseNo],
  );
  const purchaseId = purchaseRows[0].id;

  await client.query(
    `insert into public.rm_movements
       (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
     values ($1, 'available', 'receipt_available', $2, 'purchase', $3, $4, null)`,
    [maizeId, SUPPLIER_PAYABLE_QTY_KG, purchaseId, NOTE_PAYABLE],
  );

  await client.query(
    `insert into public.rm_movements
       (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
     values ($1, 'available', 'consumption', $2, 'opening_data_import', $3, $4, null)`,
    [maizeId, -SUPPLIER_PAYABLE_QTY_KG, purchaseId, NOTE_PAYABLE],
  );

  await writeAuditLog(
    "opening_supplier_payable_recorded",
    "purchases",
    purchaseId,
    { supplier_id: supplierId, amount: SUPPLIER_PAYABLE_AMOUNT },
    NOTE_PAYABLE,
  );
  console.log(`Loaded supplier payable: ${SUPPLIER_PAYABLE_AMOUNT} ETB (maize, consumed before the opening count)`);
}

async function loadOpeningBalancePlug(amount: number) {
  const lineItem = "opening_balance_equity";
  const { rows: existing } = await client.query("select id from public.opening_balances where line_item = $1", [lineItem]);
  if (existing.length > 0) {
    console.log("Skip opening_balance_equity: already recorded.");
    return;
  }

  const note =
    NOTE_STOCK +
    ` Balancing figure so the Balance Sheet holds on ${OPENING_DATE}: total assets (bank + raw-material ` +
    "stock + finished-goods stock) minus total liabilities (the supplier payable) minus the capital " +
    "contribution already recorded separately.";

  const { rows: inserted } = await client.query(
    `insert into public.opening_balances (line_item, amount, as_of_date, note, created_by)
     values ($1, $2, $3, $4, null) returning id`,
    [lineItem, amount, OPENING_DATE, note],
  );

  await writeAuditLog("opening_balance_recorded", "opening_balances", inserted[0].id, { line_item: lineItem, amount }, note);
  console.log(`Loaded opening_balance_equity plug: ${amount.toFixed(2)} ETB`);
}

async function main() {
  const supplier = loadSupplierInput();
  await client.connect();
  try {
    await reactivateRawMaterials();
    await loadRawMaterialOpeningStock();
    await loadFgOpeningStock();
    await loadFormulas();
    await loadSellingPrices();
    await loadCapitalContribution();
    await loadSupplierPayable(supplier);

    // The opening_balance_equity plug depends on the exact RM/FG inventory
    // value actually recorded above (computed here, not hand-typed), so a
    // rounding difference between this script's RAW_MATERIAL_OPENING_STOCK/
    // FG_OPENING_STOCK totals and the real inserted rows can never happen.
    const { rows: rmLayers } = await client.query("select remaining_qty_kg, unit_cost_per_kg from public.rm_cost_layers");
    const rmValue = rmLayers.reduce((sum, l) => sum + Number(l.remaining_qty_kg) * Number(l.unit_cost_per_kg), 0);

    const { rows: fgLayers } = await client.query("select remaining_qty_bags, cost_per_bag from public.fg_cost_layers");
    const fgValue = fgLayers.reduce((sum, l) => sum + Number(l.remaining_qty_bags) * Number(l.cost_per_bag), 0);

    // Assets (cash + rm + fg) = Liabilities (payable) + Equity (capital + plug).
    // cash and capital are the same recorded contribution, so they cancel,
    // leaving: plug = rm + fg - payable.
    const plug = rmValue + fgValue - SUPPLIER_PAYABLE_AMOUNT;
    await loadOpeningBalancePlug(plug);

    console.log("\nDone. Opening data import finished (or was already loaded).");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
