/**
 * Generates docs/tutorials/scripts/NN-name.en.md (and .om.md, once an
 * om narration manifest exists) from the JSON manifests under
 * scripts/tutorials/narration/ -- the single source of truth for both
 * the narration text and the recording pipeline's scene timing, so the
 * reviewable doc can never drift from what the pipeline actually says.
 *
 * Run: npx tsx scripts/tutorials/generate-narration-docs.ts
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface Scene {
  n: number;
  screen: string;
  narration: string;
}
interface Manifest {
  id: string;
  title: string;
  scenes: Scene[];
}

const NARRATION_DIR = join(__dirname, "narration");
const DOCS_DIR = join(process.cwd(), "docs", "tutorials", "scripts");

mkdirSync(DOCS_DIR, { recursive: true });

const files = readdirSync(NARRATION_DIR).filter((f) => f.endsWith(".json"));

for (const file of files) {
  const manifest: Manifest = JSON.parse(readFileSync(join(NARRATION_DIR, file), "utf8"));
  const lang = file.match(/\.([a-z]{2})\.json$/)?.[1] ?? "en";

  const lines: string[] = [];
  lines.push(`# ${manifest.id} — ${manifest.title}`);
  lines.push("");
  lines.push("| Scene | What's on screen | Narration |");
  lines.push("|---|---|---|");
  for (const scene of manifest.scenes) {
    lines.push(`| ${scene.n} | ${scene.screen} | ${scene.narration} |`);
  }
  lines.push("");

  const outPath = join(DOCS_DIR, `${manifest.id}.${lang}.md`);
  writeFileSync(outPath, lines.join("\n"));
  console.log(`Wrote ${outPath}`);
}
