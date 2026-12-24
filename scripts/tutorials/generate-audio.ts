/**
 * Text-to-speech for tutorial narration: one MP3 per scene, from the
 * same JSON manifests generate-narration-docs.ts reads
 * (scripts/tutorials/narration/NN-name.<lang>.json). Uses msedge-tts
 * (MIT-licensed, calls Microsoft Edge's free neural TTS, no API key)
 * -- chosen over Windows SAPI for voice quality, since non-native
 * speakers are the audience. Also writes each scene's real duration
 * back into the manifest (durationMs), which the recording pipeline
 * reads to time the on-screen actions to match.
 *
 * Output goes to .local/tutorials/audio/<lang>/NN-name/scene-XX.mp3
 * (gitignored) -- never committed.
 *
 * Run: npx tsx scripts/tutorials/generate-audio.ts [--lang en]
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const NARRATION_DIR = join(__dirname, "narration");
const AUDIO_OUT_DIR = join(process.cwd(), ".local", "tutorials", "audio");

const VOICE_BY_LANG: Record<string, string> = {
  en: "en-US-JennyNeural",
};

interface Scene {
  n: number;
  screen: string;
  narration: string;
  durationMs?: number;
}
interface Manifest {
  id: string;
  title: string;
  scenes: Scene[];
}

function ffprobeDurationMs(filePath: string): number {
  const out = execFileSync("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]).toString().trim();
  return Math.round(parseFloat(out) * 1000);
}

async function synthesize(tts: MsEdgeTTS, text: string, outPath: string) {
  const { audioStream } = await tts.toStream(text);
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream as AsyncIterable<Buffer>) chunks.push(chunk);
  writeFileSync(outPath, Buffer.concat(chunks));
}

async function main() {
  const langArgIndex = process.argv.indexOf("--lang");
  const lang = langArgIndex >= 0 ? process.argv[langArgIndex + 1] : "en";
  const voice = VOICE_BY_LANG[lang];
  if (!voice) throw new Error(`No TTS voice configured for lang "${lang}". Add one to VOICE_BY_LANG.`);

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const files = readdirSync(NARRATION_DIR).filter((f) => f.endsWith(`.${lang}.json`));
  if (files.length === 0) throw new Error(`No narration manifests found for lang "${lang}" in ${NARRATION_DIR}`);

  for (const file of files) {
    const manifestPath = join(NARRATION_DIR, file);
    const manifest: Manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const outDir = join(AUDIO_OUT_DIR, lang, manifest.id);
    mkdirSync(outDir, { recursive: true });

    for (const scene of manifest.scenes) {
      const outPath = join(outDir, `scene-${String(scene.n).padStart(2, "0")}.mp3`);
      await synthesize(tts, scene.narration, outPath);
      scene.durationMs = ffprobeDurationMs(outPath);
      console.log(`${manifest.id} scene ${scene.n}: ${scene.durationMs} ms -> ${outPath}`);
    }

    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
