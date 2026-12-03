import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Convention followed by every component in this app: call
 * `useTranslations()` with no namespace argument, and always pass the full
 * dotted key to `t(...)`. That keeps this scanner a plain regex over
 * `t("a.b.c")` calls, with no namespace-prefix tracking needed.
 */
const T_CALL_RE = /\bt\(\s*["'`]([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["'`]/g;

const SCANNABLE_EXTENSIONS = new Set([".ts", ".tsx"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "scripts"]);

export function collectUsedTranslationKeys(roots: string[]): string[] {
  const keys = new Set<string>();

  function walk(dir: string) {
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = path.join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      if (entry.endsWith(".test.ts") || entry.endsWith(".test.tsx")) continue;
      if (!SCANNABLE_EXTENSIONS.has(path.extname(entry))) continue;

      const content = readFileSync(full, "utf8");
      for (const match of content.matchAll(T_CALL_RE)) {
        keys.add(match[1]);
      }
    }
  }

  for (const root of roots) {
    try {
      walk(root);
    } catch {
      // root doesn't exist yet; nothing to scan
    }
  }

  return Array.from(keys).sort();
}

export function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") {
      out.push(...flattenKeys(value as Record<string, unknown>, fullKey));
    } else {
      out.push(fullKey);
    }
  }
  return out;
}

export interface CoverageResult {
  usedKeys: string[];
  missingFromEn: string[];
  missingFromOm: string[];
  unusedSheetKeys: string[];
}

export function checkCoverage(
  usedKeys: string[],
  enMessages: Record<string, unknown>,
  omMessages: Record<string, unknown>,
): CoverageResult {
  const enKeys = new Set(flattenKeys(enMessages));
  const omKeys = new Set(flattenKeys(omMessages));
  const usedSet = new Set(usedKeys);

  return {
    usedKeys,
    missingFromEn: usedKeys.filter((k) => !enKeys.has(k)),
    missingFromOm: usedKeys.filter((k) => !omKeys.has(k)),
    unusedSheetKeys: Array.from(enKeys).filter((k) => !usedSet.has(k)).sort(),
  };
}
