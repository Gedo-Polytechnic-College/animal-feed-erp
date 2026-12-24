/**
 * Keeps a recorded video's scenes exactly as long as their narration
 * audio, without any post-production speed change: call sceneStart()
 * when a scene's action begins, then await it (via the returned
 * finish()) right before moving to the next scene -- it waits out
 * whatever's left of that scene's real TTS duration (read from the
 * same manifest generate-audio.ts wrote durationMs into).
 */
import { readFileSync } from "node:fs";

export interface Scene {
  n: number;
  screen: string;
  narration: string;
  durationMs?: number;
}
export interface Manifest {
  id: string;
  title: string;
  scenes: Scene[];
}

export function loadManifest(manifestPath: string): Manifest {
  const manifest: Manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const scene of manifest.scenes) {
    if (scene.durationMs === undefined) {
      throw new Error(
        `${manifest.id} scene ${scene.n} has no durationMs -- run generate-audio.ts for this manifest first.`,
      );
    }
  }
  return manifest;
}

export function sceneTimer(manifest: Manifest) {
  let index = 0;
  return {
    /** Starts scene n (asserts it's the expected next scene, to catch a drifted recording script early). */
    start(n: number): { durationMs: number; startedAt: number } {
      const scene = manifest.scenes[index];
      if (!scene || scene.n !== n) {
        throw new Error(`${manifest.id}: expected to start scene ${scene?.n ?? "(none)"}, got ${n}`);
      }
      index += 1;
      return { durationMs: scene.durationMs!, startedAt: Date.now() };
    },
  };
}

/** Waits out whatever's left of the scene's audio duration since it started. */
export async function finishScene(started: { durationMs: number; startedAt: number }, waitFn: (ms: number) => Promise<void>) {
  const elapsed = Date.now() - started.startedAt;
  const remaining = started.durationMs - elapsed;
  if (remaining > 0) await waitFn(remaining);
}
