/**
 * Renders a tutorial's raw screen-recording + per-scene audio into a
 * final branded MP4 with burned-in subtitles. Pure post-production: no
 * browser, no Supabase -- just ffmpeg, driven by the same manifest
 * (narration + real durationMs) and the recording script's own
 * per-scene actualMs timings (always >= durationMs, since the
 * recording waits out each scene's full narration before moving on).
 *
 * Because each scene's video slice is already at least as long as its
 * audio, rendering never needs to change video speed: it only pads
 * audio with trailing silence to match the slice it sits under.
 *
 * Run: npx tsx scripts/tutorials/render.ts 01-login [--lang en]
 */
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 30;
const COMPANY_NAME = "GLO Market and Trading PLC";
const CARD_SECONDS = 3;

interface Scene {
  n: number;
  screen: string;
  narration: string;
  durationMs: number;
}
interface Manifest {
  id: string;
  title: string;
  scenes: Scene[];
}
interface SceneActual {
  n: number;
  actualMs: number;
}

function ffmpeg(args: string[]) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
}

function escapeDrawtext(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

function srtTimestamp(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const msRem = Math.floor(ms % 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(msRem, 3)}`;
}

async function main() {
  const [videoId, ...rest] = process.argv.slice(2);
  if (!videoId) throw new Error("Usage: render.ts <video-id> [--lang en]");
  const langArgIndex = rest.indexOf("--lang");
  const lang = langArgIndex >= 0 ? rest[langArgIndex + 1] : "en";

  const narrationDir = join(__dirname, "narration");
  const manifest: Manifest = JSON.parse(readFileSync(join(narrationDir, `${videoId}.${lang}.json`), "utf8"));

  const rawVideoDir = join(process.cwd(), ".local", "tutorials", "raw-video", lang);
  const audioDir = join(process.cwd(), ".local", "tutorials", "audio", lang, videoId);
  const tmpDir = join(process.cwd(), ".local", "tutorials", "render-tmp", lang, videoId);
  const outDir = join(process.cwd(), ".local", "tutorials", lang);
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const rawVideoPath = join(rawVideoDir, `${videoId}.webm`);
  const actuals: SceneActual[] = JSON.parse(readFileSync(join(rawVideoDir, `${videoId}.timings.json`), "utf8"));
  const actualByScene = new Map(actuals.map((a) => [a.n, a.actualMs]));

  // 1. Cut + mux each scene: video slice (re-encoded to h264) + its
  // audio (padded with trailing silence to the slice's exact length).
  let cursorMs = 0;
  const sceneSegmentPaths: string[] = [];
  const subtitleCues: { startMs: number; endMs: number; text: string }[] = [];

  for (const scene of manifest.scenes) {
    const actualMs = actualByScene.get(scene.n);
    if (actualMs === undefined) throw new Error(`No recorded timing for scene ${scene.n} in ${videoId}.timings.json`);
    const startSec = cursorMs / 1000;
    const durSec = actualMs / 1000;

    const videoSlicePath = join(tmpDir, `scene-${scene.n}-video.mp4`);
    ffmpeg([
      "-ss", startSec.toFixed(3),
      "-i", rawVideoPath,
      "-t", durSec.toFixed(3),
      "-vf", `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,fps=${FPS}`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-an",
      videoSlicePath,
    ]);

    const audioInPath = join(audioDir, `scene-${String(scene.n).padStart(2, "0")}.mp3`);
    const audioPaddedPath = join(tmpDir, `scene-${scene.n}-audio.m4a`);
    ffmpeg([
      "-i", audioInPath,
      "-af", `apad=whole_dur=${durSec.toFixed(3)}`,
      "-t", durSec.toFixed(3),
      "-c:a", "aac", "-ar", "44100", "-ac", "2",
      audioPaddedPath,
    ]);

    const muxedPath = join(tmpDir, `scene-${scene.n}-muxed.mp4`);
    ffmpeg([
      "-i", videoSlicePath,
      "-i", audioPaddedPath,
      "-c:v", "copy", "-c:a", "aac",
      "-map", "0:v:0", "-map", "1:a:0",
      "-shortest",
      muxedPath,
    ]);

    sceneSegmentPaths.push(muxedPath);
    subtitleCues.push({ startMs: cursorMs, endMs: cursorMs + actualMs, text: scene.narration });
    cursorMs += actualMs;
  }

  // 2. Title and end cards (silent, same resolution/fps, so they
  // concat cleanly with the scene segments).
  function card(text: string, subtext: string, filename: string): string {
    const outPath = join(tmpDir, filename);
    const drawText = escapeDrawtext(text);
    const drawSub = escapeDrawtext(subtext);
    ffmpeg([
      "-f", "lavfi", "-i", `color=c=0x0f172a:s=${WIDTH}x${HEIGHT}:d=${CARD_SECONDS}:r=${FPS}`,
      "-f", "lavfi", "-i", `anullsrc=channel_layout=stereo:sample_rate=44100`,
      "-t", String(CARD_SECONDS),
      "-vf",
        `drawtext=text='${drawText}':fontcolor=white:fontsize=54:x=(w-text_w)/2:y=(h-text_h)/2-30,` +
        `drawtext=text='${drawSub}':fontcolor=0xcbd5e1:fontsize=28:x=(w-text_w)/2:y=(h-text_h)/2+50`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
      "-c:a", "aac",
      outPath,
    ]);
    return outPath;
  }

  const titleCardPath = card(`Feed ERP — ${manifest.title}`, COMPANY_NAME, "title-card.mp4");
  const endCardPath = card(COMPANY_NAME, "End of video", "end-card.mp4");

  // 3. Concatenate title card + every scene segment + end card.
  const concatListPath = join(tmpDir, "concat-list.txt");
  const allSegments = [titleCardPath, ...sceneSegmentPaths, endCardPath];
  writeFileSync(concatListPath, allSegments.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  const concatenatedPath = join(tmpDir, "concatenated.mp4");
  ffmpeg(["-f", "concat", "-safe", "0", "-i", concatListPath, "-c", "copy", concatenatedPath]);

  // 4. Burn in subtitles (offset by the title card's length) and
  // compress to the final delivery file.
  const srtPath = join(tmpDir, "captions.srt");
  const srtBody = subtitleCues
    .map((cue, i) => {
      const offsetMs = CARD_SECONDS * 1000;
      return `${i + 1}\n${srtTimestamp(cue.startMs + offsetMs)} --> ${srtTimestamp(cue.endMs + offsetMs)}\n${cue.text}\n`;
    })
    .join("\n");
  writeFileSync(srtPath, srtBody);

  const srtForFfmpeg = srtPath.replace(/\\/g, "/").replace(":", "\\:");
  const finalPath = join(outDir, `${videoId}.mp4`);
  ffmpeg([
    "-i", concatenatedPath,
    "-vf", `subtitles='${srtForFfmpeg}':force_style='FontName=Arial,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,Outline=1,MarginV=40'`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k",
    finalPath,
  ]);

  rmSync(tmpDir, { recursive: true, force: true });
  console.log(`Rendered ${finalPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
