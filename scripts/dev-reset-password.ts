/**
 * DEV-ONLY interactive password reset: lets a developer who forgot a DEV
 * account's password set a new one themselves. Refuses to run against
 * anything but the known development project. The new password is typed
 * with hidden input (never echoed) and is never printed, logged, or
 * written anywhere by this script -- it only ever reaches Supabase's
 * admin API over the network.
 *
 * Unlike scripts/dev-reissue-mainadmin-credential.ts (which generates and
 * displays a temporary password for recovery when no one is available to
 * type one), this script is for a developer who is present and simply
 * wants to choose their own new password.
 *
 * Run: npx tsx scripts/dev-reset-password.ts
 */
import { createInterface } from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";
import { validatePassword, type PasswordPolicy } from "../lib/auth/validators";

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

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error("Run this script directly in an interactive terminal (needed for hidden password input).");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/** Reads a line from stdin without echoing it to the terminal. */
function readHidden(promptText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    process.stdout.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let input = "";

    const cleanup = () => {
      stdin.setRawMode(wasRaw ?? false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };

    function onData(chunk: string) {
      switch (chunk) {
        case "\n":
        case "\r":
          cleanup();
          process.stdout.write("\n");
          resolve(input);
          break;
        case "\u0003": // Ctrl-C
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Cancelled."));
          break;
        case "\u007f": // backspace
        case "\b":
          input = input.slice(0, -1);
          break;
        default:
          input += chunk;
          break;
      }
    }

    stdin.on("data", onData);
  });
}

async function main() {
  const { data: profiles, error: listError } = await admin
    .from("profiles")
    .select("id, user_no, email, role")
    .order("user_no");
  if (listError) throw listError;
  if (!profiles || profiles.length === 0) {
    throw new Error("No profiles found.");
  }

  console.log("DEV users:");
  console.table(profiles.map(({ user_no, email, role }) => ({ user_no, email, role })));

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const identifier = (await rl.question("\nWhich user (email or user_no)? ")).trim();
  rl.close();

  const profile = /^\d+$/.test(identifier)
    ? profiles.find((p) => p.user_no === Number(identifier))
    : profiles.find((p) => p.email.toLowerCase() === identifier.toLowerCase());

  if (!profile) {
    console.error(`No user matches "${identifier}".`);
    process.exit(1);
  }

  const { data: settingsRows } = await admin
    .from("settings")
    .select("key, value")
    .in("key", ["password.min_length", "password.require_number"]);
  const byKey = new Map(settingsRows?.map((r) => [r.key, r.value]) ?? []);
  const policy: PasswordPolicy = {
    minLength: typeof byKey.get("password.min_length") === "number" ? (byKey.get("password.min_length") as number) : 8,
    requireNumber: typeof byKey.get("password.require_number") === "boolean" ? (byKey.get("password.require_number") as boolean) : true,
  };

  let password: string | null = null;
  for (let attempt = 0; attempt < 3 && !password; attempt++) {
    const first = await readHidden("New password: ");
    const errors = validatePassword(first, policy);
    if (errors.length > 0) {
      console.error(errors.join(" "));
      continue;
    }
    const second = await readHidden("Confirm new password: ");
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

  console.log(`\nPassword updated for user_no ${profile.user_no} (${profile.email}).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
