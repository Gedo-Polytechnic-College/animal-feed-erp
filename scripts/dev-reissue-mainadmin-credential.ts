/**
 * DEV-ONLY recovery: issues a new temporary credential for the
 * main_admin ("mainadmin") account when its original seed password was
 * lost before being written down. Refuses to run against anything but
 * the known development project. Never touches the other four
 * accounts -- issue those from inside the app (MM-25, User Management)
 * once signed in as main_admin.
 *
 * Mirrors lib/admin/actions.ts's issueTemporaryCredential (service-role
 * password update, must_change_password = true, audit entry without
 * the credential), but as a standalone script since there's no
 * authenticated admin session to call that server action from yet.
 *
 * Run: npx tsx scripts/dev-reissue-mainadmin-credential.ts
 */
import { createClient } from "@supabase/supabase-js";
import { generateTemporaryPassword } from "../lib/auth/generate-password";

const DEV_PROJECT_REF = "ipycqsamyzfhtiwdcrfh";

try {
  process.loadEnvFile(".env.local");
} catch {
  // optional
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
if (projectRef !== DEV_PROJECT_REF) {
  console.error(
    `Refusing to run: this project (${projectRef}) is not the known development project ` +
      `(${DEV_PROJECT_REF}). This script is dev-only.`,
  );
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, username")
    .eq("role", "main_admin")
    .single();
  if (profileError || !profile) {
    throw profileError ?? new Error("No main_admin account found.");
  }

  const { data: settingsRows } = await admin
    .from("settings")
    .select("key, value")
    .in("key", ["password.min_length", "password.require_number"]);
  const byKey = new Map(settingsRows?.map((r) => [r.key, r.value]) ?? []);
  const policy = {
    minLength: typeof byKey.get("password.min_length") === "number" ? (byKey.get("password.min_length") as number) : 8,
    requireNumber: typeof byKey.get("password.require_number") === "boolean" ? (byKey.get("password.require_number") as boolean) : true,
  };

  const temporaryPassword = generateTemporaryPassword(policy);

  const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, {
    password: temporaryPassword,
  });
  if (updateError) throw updateError;

  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", profile.id);
  if (flagError) throw flagError;

  const { error: auditError } = await admin.from("audit_log").insert({
    user_id: null,
    acted_as: null,
    action: "temporary_credential_issued",
    record_type: "profile",
    record_id: profile.id,
    reason: "Dev recovery: original seed password for mainadmin was lost before being recorded.",
    is_override: false,
    is_salary: false,
  });
  if (auditError) throw auditError;

  console.log("\n" + "=".repeat(60));
  console.log(`  NEW TEMPORARY PASSWORD FOR "${profile.username}":`);
  console.log("");
  console.log(`      ${temporaryPassword}`);
  console.log("");
  console.log("  Shown once. Copy it now -- it will not be shown again.");
  console.log("=".repeat(60) + "\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
