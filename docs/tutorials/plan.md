# Tutorial videos — plan (STOP 1)

One "how to use" video per role, English narration (AI voice), burned-in English
subtitles, built so Afaan Oromoo can be added later by recording new audio files into the
same scene slots and re-running one render command — no new recording, no code change.

Recorded only against the disposable CI Supabase stack (same one `db-and-e2e-checks.yml`
already starts for e2e), never DEV, never production. Docker isn't available on this
machine, so recording runs as a new GitHub Actions `workflow_dispatch` job
("Record tutorial videos"), per your own fallback instruction, and uploads the MP4s as
artifacts.

## 1. What each video covers, and which real screens it uses

Screen codes are from `docs/Animal_Feed_ERP_Complete_UIUX_Design_v1.docx`, cross-checked
against the actual running code (`components/app-shell/nav-config.ts`, `messages/en.json`,
and the real page components) wherever the two might have drifted — the video uses the
*real* button/menu text, not the design doc's, whenever they differ.

1. **Login, language, change password, idle sign-out** — SH-01 (Login), the EN|AO toggle
   on the sign-in card, SH-06 (Change Password, Profile tab), SH-17 (Session Expired /
   idle sign-out dialog).
2. **Production** — P-04 (Record Raw-Material Receipt), P-06 (New Production Batch),
   P-12 (Create Finished-Goods Transfer), and Wastage (the real app has a dedicated
   `/wastage` screen, separate from the design doc's single P-19 "Stock Adjustment
   Request" — the two diverged after the doc was written; the video follows the real app).
3. **Seller** — S-17 (Confirm Finished-Goods Receipt), S-02 (New Sale: kg entry, the
   real app's partial-bags behavior when a kg amount isn't a whole number of bags — e.g.
   537 kg resolves immediately to the fractional bag count and shows a "Partial bag:
   537 kg (10.74 bags). Continue?" confirmation before submit, rather than rounding to
   the nearest whole bag (`docs/proposals/partial-bags.md` reversed the earlier
   whole-bag-only rule) — cash/partial/credit), S-09 (Receive Debt Payment).
4. **Formula Manager** — F-02/F-03 (view a product's formula and its cost), F-06 (Formula
   Builder: a new version, the live total that must read exactly 100%), F-09 (Approve
   version dialog).
5. **Management** — M-01 (dashboard items waiting for User 4), M-04 (approving a
   purchase that Main Admin created — Management can never approve its own), M-11
   (Reports), M-16 (Audit Log). **Correction to your outline**: "Waiting for Me" is
   literally Main Admin's own dashboard tile (`menuMainManagement.waitingForMe`,
   confirmed in `nav-config.ts` and an e2e test) — Management has no tile by that name;
   its dashboard just lists what's waiting inline. The video is titled "Management" and
   shows Management's real approve/reject action instead of a literal "Waiting for Me"
   click.
6. **Main Admin** — MM-06 (Selling Price Control, including the Admin-override dialog
   with its required reason — this is where "override reason" actually lives), Stock
   Settings' bag-weight column (`/main-management/stock-settings`, not in the design doc
   at all — added after it was written), Record supplier payment (the real button text,
   on a purchase's own details page, Main-Admin-only), MM-22 (Company-Wide Reports),
   MM-23 (Audit & User Activity).
7. **Forgot password** — SH-02 (Forgot Password, request a reset link) and SH-03
   (Password Reset, set a new one).
   **Auditor** — short, view-only: sign in, dashboard, then a representative pass across
   its current 23-item nav (`nav-config.ts`'s `ROLE_NAV_ITEMS.auditor`, grown well past the
   original 5-screen design-doc scope as more tables got read-only grants — now spans
   Reports, Audit & User Activity, Payables, Financial Reports, Company-Wide Reports,
   Purchases, Suppliers, Raw-Material Stock, Finished Goods, Sales History, Production
   Batches, Transfers, Stock Adjustments, Today's Workers, Workers, Salaries, Customer
   Orders, Customer Debts, Formulas, Cost Analysis, and the Price List/Price History), show
   that every write control is simply absent for this role.

## 2. Mechanism

- **Recording**: Playwright, real app, headless Chromium in CI (its `recordVideo` context
  option captures the page's own rendering — works headless, no virtual display needed).
  1280×720, a synthetic cursor (a small dot overlay following real `mouse.move` calls,
  since a headless page screencast never shows an OS cursor) with a brief pulse on click.
- **Timing**: each video has a JSON "scene manifest" (`scripts/tutorials/narration/
  NN-name.en.json`) — the single source of truth for both the narration text *and* the
  recording's pacing. Text-to-speech runs first; the recording script then waits for at
  least that scene's real audio duration before moving to the next action, so the
  recorded video and the generated audio are the same length by construction, no
  after-the-fact speed changes needed. The human-readable table you asked for
  (`docs/tutorials/scripts/NN-name.en.md`) is generated from the same JSON, so the two
  can never drift apart.
- **Audio**: `msedge-tts` (MIT-licensed npm package, calls Microsoft Edge's free neural
  text-to-speech service, no API key, no Windows dependency) — proposing this over Windows
  SAPI because the voice quality is much closer to a real person, which matters for a
  tutorial non-native speakers will rely on. Voice: `en-US-JennyNeural`, slightly slowed
  down. One file per scene: `audio/en/NN/scene-XX.mp3`.
  **Afaan Oromoo note**: Edge TTS has no Afaan Oromoo voice at all (checked its full voice
  list — nothing closer than Arabic-Oman, a false match on the "om" code). Re-voicing in
  Afaan Oromoo will need a real human recording (or a different engine, if one with Oromo
  ever appears) dropped into `audio/om/NN/scene-XX.mp3` in the same per-scene layout — the
  render pipeline doesn't care how an audio file was produced, only that it exists at that
  path.
- **Subtitles**: generated as an `.srt` straight from the same manifest (exact timestamps,
  since timing is manifest-driven) and burned in via ffmpeg. An `om` subtitle file is
  supported the same way once `NN-name.om.json` narration text exists.
- **Rendering** (`scripts/tutorials/render.ts`, `npm run tutorials:render -- <id> --lang en`):
  ffmpeg cuts each scene's real recorded slice, pads that scene's audio with trailing
  silence to exactly that slice's length, muxes the two, concatenates every scene plus a
  title card ("Feed ERP — <video title>", "GLO Market and Trading PLC") and a matching end
  card, burns in subtitles generated from the same manifest, and compresses to H.264/AAC.
  `npm run tutorials:render -- 01-login --lang om` (once an `om` manifest + audio exist)
  re-runs only this step against the same recorded video. **Known limitation, deferred**:
  the render only pads audio that's shorter than its video slice. If an `om` scene's audio
  ever comes out *longer* than the English recording's slice for that scene (plausible —
  language durations differ), the render has no held-last-frame handling for that case yet;
  it will need one before an `om` render is attempted.
- **Demo data**: for 01 Login, no dedicated seed script was needed — `npm run seed`
  (`scripts/seed-users.ts`, `SEED_FORMULA_DATA=true`) already creates the 6 fixed accounts
  with a pending forced password change, which the video's own scenes 3-5 show directly as
  a real first-time sign-in, not a staged one. The other 7 videos' dashboards need to look
  "alive" (sales, stock, purchases, debts) — that still needs a dedicated
  `scripts/tutorials/seed-demo-data.ts` (reusing the same `isLocalOnlyUrl` guard
  `e2e/global-setup.ts` uses), not yet written, planned for STOP 2. Every name it creates
  will be obviously fake and marked as such: customers "Demo Customer A/B", a supplier
  "Demo Supplier PLC", workers "Demo Worker 1/2" — never a real person's or company's name.
- **Output**: `.local/tutorials/<lang>/NN-name.mp4` (gitignored). Only code — recording
  specs (`scripts/tutorials/record/`), the narration manifests/scripts, the audio/render
  scripts, the CI workflow — is committed; never the videos or audio.

### Files built so far

- `scripts/tutorials/narration/01-login.en.json` … `08-auditor.en.json` — the 8 scene
  manifests (narration text + real TTS `durationMs` once generated).
- `scripts/tutorials/generate-narration-docs.ts` → `docs/tutorials/scripts/NN-name.en.md`.
- `scripts/tutorials/generate-audio.ts` (`npm run tutorials:audio -- --lang en`) — TTS via
  `msedge-tts`, writes `.local/tutorials/audio/en/NN-name/scene-XX.mp3` and the real
  duration back into each manifest.
- `scripts/tutorials/record/cursor.ts` — the synthetic on-screen cursor.
- `scripts/tutorials/record/scene-timer.ts` — reads a manifest's durations, waits out
  whatever's left of each scene after its on-screen action.
- `scripts/tutorials/record/01-login.ts` — the actual Playwright recording script for video
  01 (only this one exists yet; 02-08 are the same pattern, not yet written).
- `scripts/tutorials/render.ts` — the ffmpeg render pipeline described above.
- `.github/workflows/db-and-e2e-checks.yml`'s new `record-tutorial-videos` job (manual
  opt-in via the `record_tutorials` workflow input) — builds the app, seeds the 6 accounts,
  generates English audio, records 01 Login, renders it, uploads the MP4 as a build
  artifact. This is how the STOP-1 sample video gets made, since Docker isn't available on
  this machine to run `supabase start` locally.

## 3. What's deliverable now (STOP 1)

- This plan.
- Full English narration scripts for all nine videos (the two SH- auth ones, five role
  ones, plus the standalone Forgot-password and Auditor videos), each as a reviewable
  `docs/tutorials/scripts/NN-name.en.md` table.
- One finished sample video — **01 Login** — rendered end-to-end through the real
  pipeline (not a mockup), via the new CI job, downloaded locally for you to watch.

Waiting for your approval before rendering the other eight.
