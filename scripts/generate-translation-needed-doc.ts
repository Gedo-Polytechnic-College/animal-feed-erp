/**
 * Writes docs/AO_translation_needed.md: every hand-written string in
 * messages/overrides.en.json that has no Afaan Oromoo translation yet in
 * messages/overrides.om.json (these are the strings not covered by the
 * 370-term sheet -- interpolated settings values, MM-25/26 copy, etc.).
 * Safe to re-run as more such strings are added.
 *
 * Run: npm run i18n:translation-doc
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { flattenKeys } from "../lib/i18n/key-coverage";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_FILE = path.join(ROOT, "docs/AO_translation_needed.md");
const SCAN_DIRS = ["app", "components", "hooks", "lib"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);

function loadJson(relativePath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf8"));
}

function getNested(obj: Record<string, unknown>, dottedKey: string): string {
  const value = dottedKey.split(".").reduce<unknown>((node, part) => {
    if (node && typeof node === "object") return (node as Record<string, unknown>)[part];
    return undefined;
  }, obj);
  return typeof value === "string" ? value : "";
}

/** File(s) that call t("<key>") for the given key, as repo-relative paths. */
function findUsages(key: string): string[] {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`t\\(\\s*["'\`]${escaped}["'\`]`);
  const usages: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = path.join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(entry) || entry.endsWith(".test.ts")) continue;
      const content = readFileSync(full, "utf8");
      if (pattern.test(content)) {
        usages.push(path.relative(ROOT, full).replace(/\\/g, "/"));
      }
    }
  }

  for (const dir of SCAN_DIRS) walk(path.join(ROOT, dir));
  return usages;
}

function main() {
  const enOverrides = loadJson("messages/overrides.en.json");
  const omOverrides = loadJson("messages/overrides.om.json");
  const omKeys = new Set(flattenKeys(omOverrides));

  const pending = flattenKeys(enOverrides)
    .filter((key) => !omKeys.has(key))
    .sort();

  const rows = pending.map((key) => ({
    key,
    english: getNested(enOverrides, key),
    whereUsed: findUsages(key),
  }));

  const lines: string[] = [
    "# Afaan Oromoo translation needed",
    "",
    `${rows.length} string(s) are not covered by the approved 370-term sheet ` +
      "(docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. " +
      "They currently display in English even when AO is selected.",
    "",
    "Once translated, add the Afaan Oromoo text under the matching key in " +
      "`messages/overrides.om.json`, then run `npm run i18n:generate`.",
    "",
    "Regenerate this file with `npm run i18n:translation-doc` whenever new " +
      "untranslated strings are added.",
    "",
    "| Key | English text | Where used |",
    "| --- | --- | --- |",
  ];

  for (const row of rows) {
    const where = row.whereUsed.length > 0 ? row.whereUsed.map((f) => `\`${f}\``).join("<br>") : "—";
    lines.push(`| \`${row.key}\` | ${row.english.replace(/\|/g, "\\|")} | ${where} |`);
  }

  writeFileSync(OUT_FILE, lines.join("\n") + "\n");
  console.log(`Wrote ${rows.length} pending translation(s) to docs/AO_translation_needed.md`);
}

main();
