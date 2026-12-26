/**
 * One-time, DEV only: supersede each of the 7 products' current
 * approved_latest formula version with a new one matching the
 * canonical recipe in load-opening-data.ts's FORMULAS constant (the
 * data already loaded onto production) -- found during the DEV
 * baseline audit (docs/audits/dev-baseline-before-manual-test.md) that
 * Layer Feed's DEV formula had drifted onto two now-inactive raw
 * materials (Noug cake, Soybean meal) instead of Groundnut cake/
 * Soybean chicken, a side effect of DEV being seeded/tested
 * independently of the real opening-data import.
 *
 * Refuses to run against any project ref other than DEV
 * (ipycqsamyzfhtiwdcrfh). Does not touch stock -- no rm_movements/
 * fg_movements/cost_layers writes, only formulas/formula_versions/
 * formula_lines/cost_snapshots.
 *
 * Same developer_import attribution as load-opening-data.ts: every
 * actor column (created_by/approved_by) stays null -- the real story
 * is in approval_reason and a matching audit_log row (acted_as
 * 'developer_import', user_id null), never attributed to the Formula
 * Manager's own session, since no such session performed this.
 *
 * Idempotent: skips a product whose current approved_latest version's
 * lines (by raw material + inclusion_percent) already exactly match
 * FORMULAS for that product.
 *
 * Connects the same privileged way as load-opening-data.ts
 * (SUPABASE_DB_URL, or NEXT_PUBLIC_SUPABASE_URL + SUPABASE_DB_PASSWORD)
 * -- bypasses RLS and grants, the same level `supabase db push` runs
 * migrations as.
 *
 * Run: npx tsx --env-file=.env.local scripts/reconcile-dev-formulas.ts
 */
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
if (!DB_URL && projectRef !== "ipycqsamyzfhtiwdcrfh") {
  console.error(`Refusing: linked project is ${projectRef}, not the DEV ref. This script is DEV-only.`);
  process.exit(1);
}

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

const ACTED_AS = "developer_import";
const NOTE =
  "DEV formula reconciliation performed by the developer, at the owner's explicit direction, " +
  "to match production's 7 formulas as already loaded by load-opening-data.ts (not re-derived " +
  "-- same FORMULAS data). Not entered or approved in-app by any staff account. See " +
  "docs/audits/dev-baseline-before-manual-test.md for why DEV's Layer Feed formula had drifted.";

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

async function rawMaterialId(name: string): Promise<string> {
  const { rows } = await client.query("select id from public.raw_materials where name = $1", [name]);
  if (rows.length === 0) throw new Error(`Raw material not found: ${name}`);
  return rows[0].id;
}

async function writeAuditLog(recordId: string, after: unknown) {
  await client.query(
    `insert into public.audit_log (user_id, acted_as, action, record_type, record_id, after, reason)
     values (null, $1, 'formula_version_approved', 'formula_versions', $2, $3, $4)`,
    [ACTED_AS, recordId, JSON.stringify(after), NOTE],
  );
}

async function main() {
  await client.connect();
  try {
    for (const f of FORMULAS) {
      const total = f.lines.reduce((s, l) => s + l.kgPer100, 0);
      if (Math.abs(total - 100) > 0.001) throw new Error(`${f.descriptionKey} totals ${total}, not 100`);

      const { rows: productRows } = await client.query(
        "select id, name from public.products where description_key = $1",
        [f.descriptionKey],
      );
      if (productRows.length === 0) throw new Error(`Product not found: ${f.descriptionKey}`);
      const { id: productId, name: productName } = productRows[0];

      const { rows: formulaRows } = await client.query(
        "select id from public.formulas where product_id = $1",
        [productId],
      );
      if (formulaRows.length === 0) throw new Error(`No formulas row for ${productName} -- expected one to already exist`);
      const formulaId = formulaRows[0].id;

      const { rows: currentRows } = await client.query(
        `select fv.id, fv.version_no, coalesce(json_agg(json_build_object('name', rm.name, 'pct', fl.inclusion_percent)
           order by rm.name) filter (where fl.id is not null), '[]') as lines
         from public.formula_versions fv
         left join public.formula_lines fl on fl.formula_version_id = fv.id
         left join public.raw_materials rm on rm.id = fl.raw_material_id
         where fv.formula_id = $1 and fv.state = 'approved_latest'
         group by fv.id, fv.version_no`,
        [formulaId],
      );

      const wanted = [...f.lines].sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({ name: l.name, pct: String(l.kgPer100) }));

      if (currentRows.length > 0) {
        const current = currentRows[0].lines.map((l: { name: string; pct: string }) => ({ name: l.name, pct: l.pct }));
        const matches =
          current.length === wanted.length &&
          current.every((c: { name: string; pct: string }, i: number) => c.name === wanted[i].name && Number(c.pct) === Number(wanted[i].pct));
        if (matches) {
          console.log(`Skip ${productName} (${f.descriptionKey}): current approved_latest (v${currentRows[0].version_no}) already matches.`);
          continue;
        }
      }

      const { rows: maxVersionRows } = await client.query(
        "select coalesce(max(version_no), 0) as max_v from public.formula_versions where formula_id = $1",
        [formulaId],
      );
      const nextVersionNo = maxVersionRows[0].max_v + 1;

      // formula_versions_one_latest_per_formula (a partial unique index on
      // state = 'approved_latest') means the old version must be
      // superseded BEFORE the new one is inserted as approved_latest --
      // the opposite order collides, same as approve_version's own
      // statement order (0041).
      const { rows: draftVersionRows } = await client.query(
        `insert into public.formula_versions
           (formula_id, version_no, state, approved_at, approved_by, approval_reason, created_by)
         values ($1, $2, 'draft', null, null, null, null) returning id`,
        [formulaId, nextVersionNo],
      );
      const newVersionId = draftVersionRows[0].id;

      if (currentRows.length > 0) {
        await client.query(
          `update public.formula_versions
           set state = 'superseded', superseded_at = now(), superseded_by_version_id = $1
           where id = $2`,
          [newVersionId, currentRows[0].id],
        );
      }

      await client.query(
        `update public.formula_versions
         set state = 'approved_latest', approved_at = now(), approved_by = null, approval_reason = $1
         where id = $2`,
        [NOTE, newVersionId],
      );

      for (const line of f.lines) {
        const rawMaterialIdVal = await rawMaterialId(line.name);
        await client.query(
          `insert into public.formula_lines (formula_version_id, raw_material_id, inclusion_percent, created_by)
           values ($1, $2, $3, null)`,
          [newVersionId, rawMaterialIdVal, line.kgPer100],
        );

        const { rows: wacRows } = await client.query(
          "select wac_per_kg, latest_price_per_kg from public.raw_material_wac where raw_material_id = $1",
          [rawMaterialIdVal],
        );
        const wac = wacRows[0] ?? { wac_per_kg: null, latest_price_per_kg: null };
        await client.query(
          `insert into public.cost_snapshots
             (formula_version_id, raw_material_id, inclusion_percent, wac_per_kg, latest_price_per_kg)
           values ($1, $2, $3, $4, $5)`,
          [newVersionId, rawMaterialIdVal, line.kgPer100, wac.wac_per_kg, wac.latest_price_per_kg],
        );
      }

      await writeAuditLog(newVersionId, { product_id: productId, version_no: nextVersionNo, lines: f.lines });
      console.log(
        `Reconciled ${productName} (${f.descriptionKey}): new approved_latest v${nextVersionNo}` +
          (currentRows.length > 0 ? ` (superseded v${currentRows[0].version_no})` : " (first version)"),
      );
    }

    console.log("\n--- Layer Feed kg-per-10-bag-batch (500 kg) after reconciliation ---");
    const { rows: layerCheck } = await client.query(`
      select rm.name, fl.inclusion_percent, round(fl.inclusion_percent / 100 * 500, 3) as kg_per_10_bags
      from public.formula_lines fl
      join public.formula_versions fv on fv.id = fl.formula_version_id
      join public.formulas f on f.id = fv.formula_id
      join public.products p on p.id = f.product_id
      join public.raw_materials rm on rm.id = fl.raw_material_id
      where p.description_key = 'layerFeed' and fv.state = 'approved_latest'
      order by fl.inclusion_percent desc
    `);
    console.log(JSON.stringify(layerCheck, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
