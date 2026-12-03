/**
 * Generates messages/en.json and messages/om.json from the approved
 * 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx), per
 * Technical_Specification.md section 9.
 *
 * Key naming: the sheet has no key column, only "Area" (a grouping
 * description) and "English"/"Afaan Oromoo" terms, so keys are derived as
 * `${areaSlug}.${termSlug}` (e.g. "buttonsAndActions.signIn"). This is a
 * stable, deterministic scheme chosen for this build, not a business rule.
 *
 * Run: npm run i18n:generate
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readXlsxFirstSheet } from "./lib/xlsx-reader";
import { flattenKeys } from "../lib/i18n/key-coverage";

const SHEET_PATH = path.resolve(import.meta.dirname, "../docs/UI_Terms_Afaan_Oromoo.xlsx");
const OUT_DIR = path.resolve(import.meta.dirname, "../messages");

/**
 * Hand-maintained keys that aren't in the 370-term sheet (e.g. strings
 * that need a runtime value interpolated, like the idle-timeout minutes,
 * which must follow the `settings` table rather than a number written
 * into the sheet). Deep-merged on top of the sheet-derived messages so
 * regenerating from the sheet never deletes them. A key missing from
 * overrides.om.json surfaces via `npm run i18n:check` for translation,
 * same as any other untranslated sentence (section 9).
 */
function deepMerge(base: Record<string, unknown>, overlay: Record<string, unknown>) {
  for (const [key, value] of Object.entries(overlay)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (typeof base[key] !== "object" || base[key] === null) base[key] = {};
      deepMerge(base[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      base[key] = value;
    }
  }
}

function loadOverrides(fileName: string): Record<string, unknown> {
  const filePath = path.join(OUT_DIR, fileName);
  return existsSync(filePath) ? JSON.parse(readFileSync(filePath, "utf8")) : {};
}

function slugify(raw: string): string {
  const cleaned = raw
    .replace(/\([^)]*\)/g, "") // drop parenthetical notes, e.g. "(do NOT translate...)"
    .replace(/^\s*\d+\s*/, "") // drop leading "13 " area numbering
    .trim();

  const words = cleaned
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

  if (words.length === 0) return "term";

  return words
    .map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1)))
    .join("");
}

function setNested(target: Record<string, unknown>, dottedKey: string, value: string) {
  const parts = dottedKey.split(".");
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (typeof node[part] !== "object" || node[part] === null) {
      node[part] = {};
    }
    node = node[part] as Record<string, unknown>;
  }
  node[parts[parts.length - 1]] = value;
}

function main() {
  const rows = readXlsxFirstSheet(SHEET_PATH);
  const [header, ...dataRows] = rows;
  if (!header || header[2] !== "English" || header[3] !== "Afaan Oromoo") {
    throw new Error(
      `Unexpected sheet header: ${JSON.stringify(header)}. Expected columns No./Area/English/Afaan Oromoo/Where used.`,
    );
  }

  const en: Record<string, unknown> = {};
  const om: Record<string, unknown> = {};
  const usedKeys = new Set<string>();
  let skipped = 0;

  for (const row of dataRows) {
    const [, area, english, afaanOromoo] = row;
    if (!area || !english) {
      skipped++;
      continue;
    }

    const areaSlug = slugify(area);
    const termSlug = slugify(english);
    let key = `${areaSlug}.${termSlug}`;
    let suffix = 2;
    while (usedKeys.has(key)) {
      key = `${areaSlug}.${termSlug}${suffix}`;
      suffix++;
    }
    usedKeys.add(key);

    setNested(en, key, english);
    setNested(om, key, afaanOromoo || english);
  }

  const enOverrides = loadOverrides("overrides.en.json");
  const omOverrides = loadOverrides("overrides.om.json");

  deepMerge(en, enOverrides);
  // Fall back to the English override text until a real AO translation
  // exists, so a not-yet-translated string never renders as a raw key
  // path -- then apply the real AO overrides on top where they exist.
  deepMerge(om, enOverrides);
  deepMerge(om, omOverrides);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, "en.json"), JSON.stringify(en, null, 2) + "\n");
  writeFileSync(path.join(OUT_DIR, "om.json"), JSON.stringify(om, null, 2) + "\n");

  const missingAo = dataRows.filter((r) => r[2] && !r[3]).length;
  const untranslatedOverrideKeys = flattenKeys(enOverrides).filter(
    (key) => !flattenKeys(omOverrides).includes(key),
  );

  console.log(`Generated ${usedKeys.size} message keys from ${dataRows.length} sheet rows.`);
  if (skipped > 0) console.log(`Skipped ${skipped} empty row(s).`);
  if (missingAo > 0) {
    console.warn(
      `WARNING: ${missingAo} term(s) have no Afaan Oromoo translation in the sheet; ` +
        `om.json falls back to English for those keys.`,
    );
  }
  if (untranslatedOverrideKeys.length > 0) {
    console.warn(
      `WARNING: ${untranslatedOverrideKeys.length} hand-written key(s) in overrides.en.json have no ` +
        `Afaan Oromoo translation in overrides.om.json; om.json falls back to English. ` +
        `Send these to Gemechis for translation:`,
    );
    for (const key of untranslatedOverrideKeys) console.warn(`  - ${key}`);
  }
}

main();
