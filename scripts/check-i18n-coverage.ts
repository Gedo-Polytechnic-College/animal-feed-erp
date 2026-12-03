/**
 * Build-time i18n coverage check (Technical_Specification.md section 9):
 * fails if any `t("key")` used in the app is missing from messages/en.json,
 * and warns (without failing) about keys missing from messages/om.json —
 * those are the "extra sentences not among the 370 terms" that need
 * translation, surfaced here instead of silently shipping English.
 *
 * Run: npm run i18n:check
 */
import path from "node:path";
import { readFileSync } from "node:fs";
import { collectUsedTranslationKeys, checkCoverage } from "../lib/i18n/key-coverage";

const ROOT = path.resolve(import.meta.dirname, "..");

function loadJson(relativePath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf8"));
}

function main() {
  const usedKeys = collectUsedTranslationKeys([
    path.join(ROOT, "app"),
    path.join(ROOT, "components"),
  ]);
  const en = loadJson("messages/en.json");
  const om = loadJson("messages/om.json");

  const result = checkCoverage(usedKeys, en, om);

  console.log(`Scanned ${usedKeys.length} translation key usage(s).`);

  if (result.missingFromOm.length > 0) {
    console.warn(
      `\nWARNING: ${result.missingFromOm.length} key(s) used in the app have no Afaan Oromoo ` +
        `translation (not in the 370-term sheet). Send these to Gemechis for translation:`,
    );
    for (const key of result.missingFromOm) console.warn(`  - ${key}`);
  }

  if (result.missingFromEn.length > 0) {
    console.error(
      `\nERROR: ${result.missingFromEn.length} key(s) used in the app don't exist in messages/en.json:`,
    );
    for (const key of result.missingFromEn) console.error(`  - ${key}`);
    process.exit(1);
  }

  console.log("\nAll used keys exist in en.json.");
}

main();
