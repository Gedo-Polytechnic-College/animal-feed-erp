/**
 * One-time opening-data import (company opening-data workbook, counted
 * 22-23 Dec 2026): raw-material and finished-goods opening stock, the
 * six formula recipes (Pullet Feed reuses the Broiler/Grower recipe),
 * opening accounts (bank balance, a supplier payable, the Balance Sheet
 * plug), and standard selling prices.
 *
 * Writes directly to base tables with a service-role client, bypassing
 * RLS and every app-level event function (record_opening_stock,
 * approve_version, record_capital_movement, record_opening_balance,
 * propose_price/decide_price_proposal, save_purchase_draft). Those
 * functions all gate on current_user_role(), which resolves through
 * auth.uid() -- null for a service-role caller, so they are not
 * reachable here at all. That is also the point: attributing this
 * import to any one staff account's session (faji, girma, ...) would be
 * dishonest -- it was performed by the developer at the owner's
 * explicit direction, never entered or approved in-app by a real
 * account. Every actor-like column this script touches
 * (created_by/approved_by/proposed_by/decided_by) is a nullable FK to
 * profiles; every row is left attributed to nobody, with the real story
 * recorded in its own note/reason/approval_reason field and in a
 * matching audit_log row (user_id null, acted_as 'developer_import').
 *
 * The supplier's real name/phone are never in this file or committed
 * anywhere: they are read from an untracked .local/opening-data-input.json
 * (same pattern as scripts/seed-users.ts's prod-users-input.json).
 *
 * Idempotent per item: every insert is preceded by an existence check
 * against the same uniqueness rule the real event function would have
 * enforced (opening stock once per material/bucket or product/location,
 * one opening_balances row per line_item, one formula per product), so
 * re-running this script against an already-loaded target is a safe
 * no-op that only logs what it skipped.
 *
 * Run: npx tsx --env-file=.env.local scripts/load-opening-data.ts
 *   (or --env-file=.env.production.local for production)
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}
const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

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
  const { data, error } = await admin.from("raw_materials").select("id").eq("name", name).single();
  if (error || !data) throw new Error(`Raw material not found: ${name}`);
  return data.id;
}

async function productId(descriptionKey: string): Promise<string> {
  const { data, error } = await admin.from("products").select("id").eq("description_key", descriptionKey).single();
  if (error || !data) throw new Error(`Product not found: ${descriptionKey}`);
  return data.id;
}

async function writeAuditLog(action: string, recordType: string, recordId: string, after: unknown, reason: string) {
  const { error } = await admin
    .from("audit_log")
    .insert({ user_id: null, acted_as: ACTED_AS, action, record_type: recordType, record_id: recordId, after, reason });
  if (error) throw new Error(`audit_log insert failed (${action}): ${error.message}`);
}

async function reactivateRawMaterials() {
  for (const name of REACTIVATE_RAW_MATERIALS) {
    const { data, error } = await admin.from("raw_materials").select("id, active").eq("name", name).single();
    if (error || !data) throw new Error(`Raw material not found: ${name}`);
    if (data.active) {
      console.log(`Skip reactivate ${name}: already active.`);
      continue;
    }
    const { error: updErr } = await admin.from("raw_materials").update({ active: true }).eq("id", data.id);
    if (updErr) throw new Error(updErr.message);
    console.log(`Reactivated raw material: ${name}`);
  }
}

async function loadRawMaterialOpeningStock() {
  for (const rm of RAW_MATERIAL_OPENING_STOCK) {
    const id = await rawMaterialId(rm.name);
    const { data: existing } = await admin
      .from("rm_movements")
      .select("id")
      .eq("raw_material_id", id)
      .eq("bucket", "available")
      .eq("movement_type", "opening_stock")
      .maybeSingle();
    if (existing) {
      console.log(`Skip RM opening stock ${rm.name}: already recorded.`);
      continue;
    }

    const { data: movement, error: movErr } = await admin
      .from("rm_movements")
      .insert({
        raw_material_id: id,
        bucket: "available",
        movement_type: "opening_stock",
        quantity_kg: rm.qtyKg,
        note: NOTE_STOCK,
        created_by: null,
      })
      .select("id")
      .single();
    if (movErr || !movement) throw new Error(`rm_movements insert failed (${rm.name}): ${movErr?.message}`);

    if (rm.qtyKg > 0) {
      const { error: layerErr } = await admin.from("rm_cost_layers").insert({
        raw_material_id: id,
        source_type: "opening_stock",
        source_reference_id: null,
        original_qty_kg: rm.qtyKg,
        remaining_qty_kg: rm.qtyKg,
        unit_cost_per_kg: rm.priceKg,
        created_by: null,
      });
      if (layerErr) throw new Error(`rm_cost_layers insert failed (${rm.name}): ${layerErr.message}`);
    }

    await writeAuditLog(
      "record_opening_stock",
      "rm_movements",
      movement.id,
      { raw_material_id: id, bucket: "available", quantity_kg: rm.qtyKg, unit_cost: rm.priceKg },
      NOTE_STOCK,
    );
    console.log(`Loaded RM opening stock: ${rm.name} = ${rm.qtyKg} kg @ ${rm.priceKg} ETB/kg`);
  }
}

async function loadFgOpeningStock() {
  for (const fg of FG_OPENING_STOCK) {
    const id = await productId(fg.descriptionKey);
    const { data: existing } = await admin
      .from("fg_movements")
      .select("id")
      .eq("product_id", id)
      .eq("location", "production_area")
      .eq("movement_type", "opening_stock")
      .maybeSingle();
    if (existing) {
      console.log(`Skip FG opening stock ${fg.descriptionKey}: already recorded.`);
      continue;
    }

    const { data: movement, error: movErr } = await admin
      .from("fg_movements")
      .insert({
        product_id: id,
        location: "production_area",
        movement_type: "opening_stock",
        quantity_bags: fg.qtyBags,
        note: NOTE_STOCK,
        created_by: null,
      })
      .select("id")
      .single();
    if (movErr || !movement) throw new Error(`fg_movements insert failed (${fg.descriptionKey}): ${movErr?.message}`);

    if (fg.qtyBags > 0) {
      const { error: layerErr } = await admin.from("fg_cost_layers").insert({
        product_id: id,
        source_type: "opening_stock",
        source_reference_id: null,
        original_qty_bags: fg.qtyBags,
        remaining_qty_bags: fg.qtyBags,
        cost_per_bag: fg.costPerBag,
        created_by: null,
      });
      if (layerErr) throw new Error(`fg_cost_layers insert failed (${fg.descriptionKey}): ${layerErr.message}`);
    }

    await writeAuditLog(
      "record_opening_stock",
      "fg_movements",
      movement.id,
      { product_id: id, location: "production_area", quantity_bags: fg.qtyBags, unit_cost: fg.costPerBag },
      NOTE_STOCK,
    );
    console.log(`Loaded FG opening stock: ${fg.descriptionKey} = ${fg.qtyBags} bags @ ${fg.costPerBag} ETB/bag`);
  }
}

async function loadFormulas() {
  for (const f of FORMULAS) {
    const productIdVal = await productId(f.descriptionKey);

    const { data: existingFormula } = await admin.from("formulas").select("id").eq("product_id", productIdVal).maybeSingle();
    if (existingFormula) {
      console.log(`Skip formula ${f.descriptionKey}: already exists.`);
      continue;
    }

    const { data: formula, error: formulaErr } = await admin
      .from("formulas")
      .insert({ product_id: productIdVal, created_by: null })
      .select("id")
      .single();
    if (formulaErr || !formula) throw new Error(`formulas insert failed (${f.descriptionKey}): ${formulaErr?.message}`);

    const { data: version, error: versionErr } = await admin
      .from("formula_versions")
      .insert({
        formula_id: formula.id,
        version_no: 1,
        state: "approved_latest",
        approved_at: new Date().toISOString(),
        approved_by: null,
        approval_reason: NOTE_FORMULA,
        created_by: null,
      })
      .select("id")
      .single();
    if (versionErr || !version) throw new Error(`formula_versions insert failed (${f.descriptionKey}): ${versionErr?.message}`);

    let totalCost = 0;
    for (const line of f.lines) {
      const rawMaterialIdVal = await rawMaterialId(line.name);
      const { error: lineErr } = await admin.from("formula_lines").insert({
        formula_version_id: version.id,
        raw_material_id: rawMaterialIdVal,
        inclusion_percent: line.kgPer100,
        created_by: null,
      });
      if (lineErr) throw new Error(`formula_lines insert failed (${f.descriptionKey}/${line.name}): ${lineErr.message}`);

      const rm = RAW_MATERIAL_OPENING_STOCK.find((r) => r.name === line.name);
      if (!rm) throw new Error(`No price known for ${line.name} in formula ${f.descriptionKey}`);
      totalCost += line.kgPer100 * rm.priceKg;

      const { error: snapErr } = await admin.from("cost_snapshots").insert({
        formula_version_id: version.id,
        raw_material_id: rawMaterialIdVal,
        inclusion_percent: line.kgPer100,
        wac_per_kg: rm.priceKg,
        latest_price_per_kg: rm.priceKg,
      });
      if (snapErr) throw new Error(`cost_snapshots insert failed (${f.descriptionKey}/${line.name}): ${snapErr.message}`);
    }

    await writeAuditLog(
      "formula_version_approved",
      "formula_versions",
      version.id,
      { product_id: productIdVal, version_no: 1, cost_per_100kg: totalCost },
      NOTE_FORMULA,
    );
    console.log(`Loaded formula: ${f.descriptionKey}, cost per 100kg = ${totalCost.toFixed(2)} ETB`);
  }
}

async function loadSellingPrices() {
  for (const p of SELLING_PRICES) {
    const id = await productId(p.descriptionKey);
    const { data: existing } = await admin
      .from("active_prices")
      .select("id")
      .eq("product_id", id)
      .is("customer_id", null)
      .is("superseded_at", null)
      .maybeSingle();
    if (existing) {
      console.log(`Skip selling price ${p.descriptionKey}: already active.`);
      continue;
    }

    const { data: proposal, error: propErr } = await admin
      .from("price_proposals")
      .insert({
        customer_id: null,
        product_id: id,
        price_per_bag: p.pricePerBag,
        reason: NOTE_PRICE,
        proposed_by: null,
        status: "approved",
        decided_by: null,
        decided_at: new Date().toISOString(),
        decision_reason: NOTE_PRICE,
      })
      .select("id")
      .single();
    if (propErr || !proposal) throw new Error(`price_proposals insert failed (${p.descriptionKey}): ${propErr?.message}`);

    const { data: active, error: activeErr } = await admin
      .from("active_prices")
      .insert({ customer_id: null, product_id: id, price_per_bag: p.pricePerBag, proposal_id: proposal.id })
      .select("id")
      .single();
    if (activeErr || !active) throw new Error(`active_prices insert failed (${p.descriptionKey}): ${activeErr?.message}`);

    await writeAuditLog(
      "price_activated",
      "active_prices",
      active.id,
      { product_id: id, price_per_bag: p.pricePerBag },
      NOTE_PRICE,
    );
    console.log(`Loaded selling price: ${p.descriptionKey} = ${p.pricePerBag} ETB/50kg bag`);
  }
}

async function loadCapitalContribution() {
  const { data: existing } = await admin
    .from("capital_movements")
    .select("id")
    .eq("movement_type", "contribution")
    .eq("movement_date", OPENING_DATE)
    .maybeSingle();
  if (existing) {
    console.log("Skip capital contribution: already recorded.");
    return;
  }

  const { data: movementNo, error: noErr } = await admin.rpc("next_document_number", { p_doc_type: "capital_movement" });
  if (noErr || movementNo == null) throw new Error(`next_document_number failed: ${noErr?.message}`);

  const { data: movement, error } = await admin
    .from("capital_movements")
    .insert({
      movement_type: "contribution",
      amount: CAPITAL_CONTRIBUTION_AMOUNT,
      movement_date: OPENING_DATE,
      note: NOTE_CAPITAL,
      movement_no: movementNo,
      created_by: null,
    })
    .select("id")
    .single();
  if (error || !movement) throw new Error(`capital_movements insert failed: ${error?.message}`);

  await writeAuditLog(
    "capital_movement_recorded",
    "capital_movements",
    movement.id,
    { movement_type: "contribution", amount: CAPITAL_CONTRIBUTION_AMOUNT },
    NOTE_CAPITAL,
  );
  console.log(`Loaded capital contribution: ${CAPITAL_CONTRIBUTION_AMOUNT} ETB (opening bank balance)`);
}

async function loadSupplierPayable(supplier: SupplierInput) {
  const { data: existingSupplier } = await admin.from("suppliers").select("id").eq("name", supplier.name).maybeSingle();
  let supplierId: string;
  if (existingSupplier) {
    console.log(`Supplier ${supplier.name} already exists, reusing.`);
    supplierId = existingSupplier.id;
  } else {
    const { data: created, error } = await admin
      .from("suppliers")
      .insert({ name: supplier.name, phone: supplier.phone, notes: NOTE_PAYABLE, active: true, created_by: null })
      .select("id")
      .single();
    if (error || !created) throw new Error(`suppliers insert failed: ${error?.message}`);
    supplierId = created.id;
    console.log(`Created supplier record for the opening payable.`);
  }

  const { data: existingPurchase } = await admin
    .from("purchases")
    .select("id")
    .eq("supplier_id", supplierId)
    .eq("note", NOTE_PAYABLE)
    .maybeSingle();
  if (existingPurchase) {
    console.log("Skip supplier payable: already recorded.");
    return;
  }

  const maizeId = await rawMaterialId("Maize");

  const { data: purchaseNo, error: noErr } = await admin.rpc("next_document_number", { p_doc_type: "purchase" });
  if (noErr || purchaseNo == null) throw new Error(`next_document_number failed: ${noErr?.message}`);

  const { data: purchase, error: purchaseErr } = await admin
    .from("purchases")
    .insert({
      raw_material_id: maizeId,
      supplier_id: supplierId,
      quantity_kg: SUPPLIER_PAYABLE_QTY_KG,
      unit_price: SUPPLIER_PAYABLE_UNIT_PRICE,
      purchase_date: OPENING_DATE,
      note: NOTE_PAYABLE,
      status: "fully_approved",
      purchase_no: purchaseNo,
      created_by: null,
    })
    .select("id")
    .single();
  if (purchaseErr || !purchase) throw new Error(`purchases insert failed: ${purchaseErr?.message}`);

  const { error: receiptMoveErr } = await admin.from("rm_movements").insert({
    raw_material_id: maizeId,
    bucket: "available",
    movement_type: "receipt_available",
    quantity_kg: SUPPLIER_PAYABLE_QTY_KG,
    reference_type: "purchase",
    reference_id: purchase.id,
    note: NOTE_PAYABLE,
    created_by: null,
  });
  if (receiptMoveErr) throw new Error(`rm_movements (receipt) insert failed: ${receiptMoveErr.message}`);

  const { error: consumeMoveErr } = await admin.from("rm_movements").insert({
    raw_material_id: maizeId,
    bucket: "available",
    movement_type: "consumption",
    quantity_kg: -SUPPLIER_PAYABLE_QTY_KG,
    reference_type: "opening_data_import",
    reference_id: purchase.id,
    note: NOTE_PAYABLE,
    created_by: null,
  });
  if (consumeMoveErr) throw new Error(`rm_movements (consumption) insert failed: ${consumeMoveErr.message}`);

  await writeAuditLog(
    "opening_supplier_payable_recorded",
    "purchases",
    purchase.id,
    { supplier_id: supplierId, amount: SUPPLIER_PAYABLE_AMOUNT },
    NOTE_PAYABLE,
  );
  console.log(`Loaded supplier payable: ${SUPPLIER_PAYABLE_AMOUNT} ETB (maize, consumed before the opening count)`);
}

async function loadOpeningBalancePlug(amount: number) {
  const lineItem = "opening_balance_equity";
  const { data: existing } = await admin.from("opening_balances").select("id").eq("line_item", lineItem).maybeSingle();
  if (existing) {
    console.log("Skip opening_balance_equity: already recorded.");
    return;
  }

  const note =
    NOTE_STOCK +
    ` Balancing figure so the Balance Sheet holds on ${OPENING_DATE}: total assets (bank + raw-material ` +
    "stock + finished-goods stock) minus total liabilities (the supplier payable) minus the capital " +
    "contribution already recorded separately.";

  const { data: row, error } = await admin
    .from("opening_balances")
    .insert({ line_item: lineItem, amount, as_of_date: OPENING_DATE, note, created_by: null })
    .select("id")
    .single();
  if (error || !row) throw new Error(`opening_balances insert failed: ${error?.message}`);

  await writeAuditLog("opening_balance_recorded", "opening_balances", row.id, { line_item: lineItem, amount }, note);
  console.log(`Loaded opening_balance_equity plug: ${amount.toFixed(2)} ETB`);
}

async function main() {
  const supplier = loadSupplierInput();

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
  const { data: rmLayers } = await admin.from("rm_cost_layers").select("remaining_qty_kg, unit_cost_per_kg");
  const rmValue = (rmLayers ?? []).reduce((sum, l) => sum + Number(l.remaining_qty_kg) * Number(l.unit_cost_per_kg), 0);

  const { data: fgLayers } = await admin.from("fg_cost_layers").select("remaining_qty_bags, cost_per_bag");
  const fgValue = (fgLayers ?? []).reduce((sum, l) => sum + Number(l.remaining_qty_bags) * Number(l.cost_per_bag), 0);

  // Assets (cash + rm + fg) = Liabilities (payable) + Equity (capital + plug).
  // cash and capital are the same recorded contribution, so they cancel,
  // leaving: plug = rm + fg - payable.
  const plug = rmValue + fgValue - SUPPLIER_PAYABLE_AMOUNT;
  await loadOpeningBalancePlug(plug);

  console.log("\nDone. Opening data import finished (or was already loaded).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
