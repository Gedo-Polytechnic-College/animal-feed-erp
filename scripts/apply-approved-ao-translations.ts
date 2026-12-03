/**
 * One-off: applies the approved Afaan Oromoo text from an approved-
 * translations sheet (columns: No. / Key / English / Afaan Oromoo
 * (approved) / Where used) into messages/overrides.om.json.
 *
 * Only ever writes overrides.om.json. Never touches overrides.en.json or
 * any key name -- refuses (without writing anything) if a row's key is
 * missing from the English overrides, or its English column doesn't
 * match what's already there, since either would mean the approved
 * sheet is out of sync with the current source of truth.
 *
 * Run: npx tsx scripts/apply-approved-ao-translations.ts [path/to/sheet.xlsx]
 * Defaults to docs/AO_translations_44_approved.xlsx when no path is given.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readXlsxFirstSheet } from "./lib/xlsx-reader";
import { getNested, setNested } from "./lib/messages-util";

const ROOT = path.resolve(import.meta.dirname, "..");
const SHEET_PATH = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, "docs/AO_translations_44_approved.xlsx");
const EN_OVERRIDES_PATH = path.join(ROOT, "messages/overrides.en.json");
const OM_OVERRIDES_PATH = path.join(ROOT, "messages/overrides.om.json");

function loadJson(filePath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function main() {
  const rows = readXlsxFirstSheet(SHEET_PATH);
  const [header, ...dataRows] = rows;
  if (!header || header[1] !== "Key (do not change)" || header[3] !== "Afaan Oromoo (approved)") {
    throw new Error(`Unexpected sheet header: ${JSON.stringify(header)}`);
  }

  const enOverrides = loadJson(EN_OVERRIDES_PATH);
  const omOverrides = loadJson(OM_OVERRIDES_PATH);

  const errors: string[] = [];
  const toApply: { key: string; ao: string }[] = [];

  for (const row of dataRows) {
    const [, key, english, ao] = row;
    if (!key) continue;

    const expectedEnglish = getNested(enOverrides, key);
    if (expectedEnglish === undefined) {
      errors.push(`"${key}" does not exist in messages/overrides.en.json -- skipping.`);
      continue;
    }
    if (expectedEnglish !== english) {
      errors.push(
        `"${key}": English column ("${english}") does not match overrides.en.json ` +
          `("${expectedEnglish}") -- skipping.`,
      );
      continue;
    }
    if (!ao || !ao.trim()) {
      errors.push(`"${key}" has no Afaan Oromoo text in column D -- skipping.`);
      continue;
    }

    toApply.push({ key, ao });
  }

  if (errors.length > 0) {
    console.error(`${errors.length} row(s) could not be applied:`);
    for (const e of errors) console.error(`  - ${e}`);
  }

  if (toApply.length === 0) {
    console.log("Nothing to apply.");
    return;
  }

  for (const { key, ao } of toApply) {
    setNested(omOverrides, key, ao);
  }

  writeFileSync(OM_OVERRIDES_PATH, JSON.stringify(omOverrides, null, 2) + "\n");
  console.log(`Applied ${toApply.length} approved Afaan Oromoo translation(s) to messages/overrides.om.json.`);
}

main();
