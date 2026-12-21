/**
 * CI-only diagnostic: prints recent auth_link_confirm_failed audit_log
 * rows (reason + sanitized error details -- never a token or email,
 * see lib/auth/confirm-failure-reason.ts) so an e2e failure in
 * e2e/auth-confirm.spec.ts has real server-side evidence attached to
 * the run, not just the client-side symptom. The local stack is
 * destroyed at the end of every CI job, so this must run (on failure
 * only) before the "Stop local stack" step.
 *
 * Run: npx tsx scripts/dump-auth-link-failures.ts
 */
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const { data, error } = await admin
  .from("audit_log")
  .select("occurred_at, reason, after")
  .eq("action", "auth_link_confirm_failed")
  .order("occurred_at", { ascending: false })
  .limit(10);

if (error) {
  console.error("Query failed:", error.message);
  process.exit(1);
}

console.log(JSON.stringify(data, null, 2));
