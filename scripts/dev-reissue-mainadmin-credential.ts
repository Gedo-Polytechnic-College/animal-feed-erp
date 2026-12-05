/**
 * DEV-ONLY recovery: issues a new temporary credential for one of the
 * five fixed accounts when its password was lost before being written
 * down. Refuses to run against anything but the known development
 * project. Once signed in as main_admin, issue credentials for the
 * other four from inside the app instead (MM-25, User Management) --
 * this script exists only for when main_admin itself (or, now, any
 * other account before main_admin can reach it) is the one locked out.
 *
 * Mirrors lib/admin/actions.ts's issueTemporaryCredential (service-role
 * password update, must_change_password = true, audit entry without
 * the credential), but as a standalone script since there's no
 * authenticated admin session to call that server action from yet.
 *
 * Also clears any lockout (failed_attempts, locked_until) on the
 * account, since a locked-out account reissuing its own credential
 * should not stay locked out.
 *
 * Run: npx tsx scripts/dev-reissue-mainadmin-credential.ts [username]
 *   username defaults to "mainadmin" if omitted. Must be one of the
 *   five fixed usernames seeded by scripts/seed.ts: seller, production,
 *   formula, management, mainadmin.
 */
import { createClient } from "@supabase/supabase-js";
import { generateTemporaryPassword } from "../lib/auth/generate-password";

const DEV_PROJECT_REF = "ipycqsamyzfhtiwdcrfh";
const KNOWN_USERNAMES = ["seller", "production", "formula", "management", "mainadmin"];

const targetUsername = process.argv[2] ?? "mainadmin";
if (!KNOWN_USERNAMES.includes(targetUsername)) {
  console.error(
    `Refusing to run: "${targetUsername}" is not one of the five fixed usernames (${KNOWN_USERNAMES.join(", ")}).`,
  );
  process.exit(1);
}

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
    .eq("username", targetUsername)
    .single();
  if (profileError || !profile) {
    throw profileError ?? new Error(`No account found with username "${targetUsername}".`);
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
    .update({ must_change_password: true, failed_attempts: 0, locked_until: null })
    .eq("id", profile.id);
  if (flagError) throw flagError;

  const { error: auditError } = await admin.from("audit_log").insert({
    user_id: null,
    acted_as: null,
    action: "temporary_credential_issued",
    record_type: "profile",
    record_id: profile.id,
    reason: `Dev recovery: password for "${targetUsername}" was lost before being recorded.`,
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
