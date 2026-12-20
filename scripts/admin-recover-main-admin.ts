/**
 * Main Admin lockout recovery: the one account (role = main_admin) that
 * can never issue itself a temporary credential (C42), and for which no
 * other role has that power (lib/admin/actions.ts's requireMainAdmin, by
 * design -- MM-25 is main_admin-only). If that account's password and
 * every signed-in session are both lost, nothing in the app itself can
 * recover it. This script is the owner/developer-operated fallback.
 *
 * Unlike scripts/dev-reset-password.ts (DEV-only, any of the 6 roles),
 * this script:
 *  - targets role = main_admin only, never anything else;
 *  - runs against DEV *or* any other project (including real
 *    production), but for anything other than the known DEV ref it
 *    requires the operator to retype the exact project ref AND a fixed
 *    confirmation phrase -- never a --yes flag -- before changing
 *    anything;
 *  - treats the password the operator types as a *temporary* credential,
 *    not a final one: it sets must_change_password = true and the same
 *    expiry MM-25 uses (settings.temporary_credential.expiry_minutes), so
 *    whoever receives it from the operator must still choose their own
 *    password at next sign-in;
 *  - writes the same audit row MM-25 writes, with acted_as recorded as an
 *    operator/script action (there is no main_admin session to attribute
 *    it to -- that's the whole reason this script exists).
 *
 * The typed password is never printed, logged, or written to disk by
 * this script -- it only ever reaches Supabase's admin API over the
 * network, same guarantee as dev-reset-password.ts.
 *
 * Run: npx tsx scripts/admin-recover-main-admin.ts
 */
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";
import { validatePassword, type PasswordPolicy } from "../lib/auth/validators";
import { isMainAdminRole, isNonDevConfirmed, NON_DEV_CONFIRMATION_PHRASE } from "../lib/admin/validators";
import { readHidden } from "./lib/hidden-input";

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

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Run this script directly in an interactive terminal (needed for hidden password input).");
  process.exit(1);
}

const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];

async function confirmNonDevTarget(rl: ReturnType<typeof createInterface>): Promise<void> {
  console.log("\n" + "!".repeat(60));
  console.log(`  This project (${projectRef}) is NOT the known DEV project (${DEV_PROJECT_REF}).`);
  console.log("  This may be PRODUCTION. Read carefully before continuing.");
  console.log("!".repeat(60) + "\n");

  const typedRef = (await rl.question(`Type the project ref to confirm you mean "${projectRef}": `)).trim();
  const typedPhrase = (
    await rl.question(`Type exactly: ${NON_DEV_CONFIRMATION_PHRASE}\n> `)
  ).trim();

  if (!isNonDevConfirmed({ typedRef, typedPhrase, actualRef: projectRef })) {
    console.error("\nConfirmation did not match. Nothing was changed.");
    process.exit(1);
  }
}

async function main() {
  const admin = createClient(SUPABASE_URL as string, SERVICE_ROLE_KEY as string, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const rl = createInterface({ input: process.stdin, output: process.stdout });

  if (projectRef !== DEV_PROJECT_REF) {
    await confirmNonDevTarget(rl);
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, user_no, username, email, role")
    .eq("role", "main_admin")
    .single();
  if (profileError || !profile) {
    throw profileError ?? new Error("No main_admin account found.");
  }
  if (!isMainAdminRole(profile.role)) {
    // Unreachable given the .eq("role", "main_admin") filter above -- kept
    // as the explicit, literal "refuses any other role" guard this script
    // is specified to have, rather than relying only on the query filter.
    console.error(`Refusing: target role is "${profile.role}", not main_admin.`);
    process.exit(1);
  }

  console.log(`\nTarget: ${profile.username} <${profile.email}> (user_no ${profile.user_no}, main_admin)\n`);

  const reason = (await rl.question("Reason for this recovery (required): ")).trim();
  if (!reason) {
    console.error("A reason is required.");
    process.exit(1);
  }

  const { data: settingsRows } = await admin
    .from("settings")
    .select("key, value")
    .in("key", ["password.min_length", "password.require_number", "temporary_credential.expiry_minutes"]);
  const byKey = new Map(settingsRows?.map((r) => [r.key, r.value]) ?? []);
  const policy: PasswordPolicy = {
    minLength: typeof byKey.get("password.min_length") === "number" ? (byKey.get("password.min_length") as number) : 8,
    requireNumber: typeof byKey.get("password.require_number") === "boolean" ? (byKey.get("password.require_number") as boolean) : true,
  };
  const expiryMinutes =
    typeof byKey.get("temporary_credential.expiry_minutes") === "number"
      ? (byKey.get("temporary_credential.expiry_minutes") as number)
      : 60;

  rl.close();

  let password: string | null = null;
  for (let attempt = 0; attempt < 3 && !password; attempt++) {
    const first = await readHidden("Temporary password for main_admin: ");
    const errors = validatePassword(first, policy);
    if (errors.length > 0) {
      console.error(errors.join(" "));
      continue;
    }
    const second = await readHidden("Confirm: ");
    if (first !== second) {
      console.error("Passwords did not match.");
      continue;
    }
    password = first;
  }

  if (!password) {
    console.error("Too many failed attempts. Run the script again.");
    process.exit(1);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, { password });
  if (updateError) throw updateError;

  const expiresAt = new Date(Date.now() + expiryMinutes * 60_000).toISOString();
  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: true, temporary_credential_expires_at: expiresAt })
    .eq("id", profile.id);
  if (flagError) throw flagError;

  const { error: auditError } = await admin.from("audit_log").insert({
    user_id: null,
    acted_as: "operator (admin-recover-main-admin.ts)",
    action: "temporary_credential_issued",
    record_type: "profile",
    record_id: profile.id,
    reason,
    is_override: false,
    is_salary: false,
  });
  if (auditError) throw auditError;

  console.log(
    `\nTemporary credential set for ${profile.username}. Hand it to them in person -- it expires in ` +
      `${expiryMinutes} minutes or at first sign-in, whichever comes first, and they must choose their own ` +
      "password immediately after signing in.",
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
