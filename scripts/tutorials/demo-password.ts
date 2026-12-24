/**
 * Fixed password every non-seller demo account gets once seed-demo-
 * data.ts's own password fixup runs, so videos 02-08 can sign in
 * directly through the UI without hitting the forced-password-change
 * screen.
 *
 * Its own tiny module, with no other code: seed-demo-data.ts's own
 * top-level code (env var checks, isLocalOnlyUrl guard, the admin
 * client) would otherwise run a second time as a side effect of any
 * recording script merely importing this constant from it -- which is
 * exactly what happened (confirmed in CI: "Record 02-production"
 * threw seed-demo-data.ts's own "Set ... NEXT_PUBLIC_SUPABASE_ANON_KEY
 * first" error, since that step's env block never sets that key).
 */
export const DEMO_PASSWORD = "Tutorial-Demo-Pass1";
