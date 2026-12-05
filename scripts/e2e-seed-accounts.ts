/**
 * Dev-only: creates the 6 e2e test accounts (5 one-per-role + 1
 * throwaway for the lockout test) used by the Playwright suite in
 * e2e/. Refuses to run against anything but the known dev project.
 * Never touches the 5 real fixed accounts.
 *
 * Requires scripts/_tmp_profiles_constraint.ts widen to have been run
 * first (the real profiles table only allows user_no 1-5; these use
 * 6-11). Safe to re-run: skips any e2e account that already exists.
 *
 * Passwords are written ONLY to .env.e2e.local (gitignored via
 * `.env*` in .gitignore) and never printed to the console.
 *
 * Run: npx tsx scripts/e2e-seed-accounts.ts
 */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { generateTemporaryPassword } from "../lib/auth/generate-password";

try {
  process.loadEnvFile(".env.local");
} catch {}

const DEV_PROJECT_REF = "ipycqsamyzfhtiwdcrfh";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
if (projectRef !== DEV_PROJECT_REF) {
  console.error(`Refusing to run: this project (${projectRef}) is not the dev project (${DEV_PROJECT_REF}).`);
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PASSWORD_POLICY = { minLength: 8, requireNumber: true };

interface E2eUser {
  userNo: number;
  role: "seller" | "production" | "formula" | "management" | "main_admin";
  username: string;
  fullName: string;
  envVar: string;
}

const E2E_USERS: E2eUser[] = [
  { userNo: 6, role: "seller", username: "e2e_seller", fullName: "E2E-Seller (test)", envVar: "E2E_SELLER_PASSWORD" },
  { userNo: 7, role: "production", username: "e2e_production", fullName: "E2E-Production (test)", envVar: "E2E_PRODUCTION_PASSWORD" },
  { userNo: 8, role: "formula", username: "e2e_formula", fullName: "E2E-Formula (test)", envVar: "E2E_FORMULA_PASSWORD" },
  { userNo: 9, role: "management", username: "e2e_management", fullName: "E2E-Management (test)", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { userNo: 10, role: "main_admin", username: "e2e_mainadmin", fullName: "E2E-MainAdmin (test)", envVar: "E2E_MAINADMIN_PASSWORD" },
  { userNo: 11, role: "seller", username: "e2e_lockout_throwaway", fullName: "E2E-Lockout-Throwaway (test)", envVar: "E2E_LOCKOUT_PASSWORD" },
];

function emailFor(username: string): string {
  return `${username}@placeholder.animal-feed-erp.local`;
}

async function main() {
  const { data: existing, error: listError } = await admin.from("profiles").select("user_no, id, username");
  if (listError) throw listError;
  const existingByUserNo = new Map(existing?.map((p) => [p.user_no, p]));

  const envLines: string[] = [
    "# E2E test account credentials -- dev project only. Never commit this file.",
    "# Regenerate with: npx tsx scripts/e2e-seed-accounts.ts",
  ];

  for (const u of E2E_USERS) {
    if (existingByUserNo.has(u.userNo)) {
      console.log(`${u.username} (user_no ${u.userNo}) already exists, skipping creation -- its password is not in this run's output.`);
      continue;
    }

    const email = emailFor(u.username);
    const password = generateTemporaryPassword(PASSWORD_POLICY);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createError || !created.user) {
      throw createError ?? new Error(`Failed to create auth user for ${u.username}`);
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: created.user.id,
      user_no: u.userNo,
      full_name: u.fullName,
      role: u.role,
      username: u.username,
      email,
      email_status: "placeholder",
      must_change_password: true,
    });
    if (profileError) throw profileError;

    envLines.push(`${u.envVar}=${password}`);
    console.log(`Created ${u.username} (user_no ${u.userNo}, role ${u.role}).`);
  }

  if (envLines.length > 2) {
    const path = ".env.e2e.local";
    let existingContent = "";
    if (existsSync(path)) {
      existingContent = readFileSync(path, "utf8");
    }
    const merged = existingContent.trim().length > 0 ? existingContent.trimEnd() + "\n" + envLines.slice(2).join("\n") + "\n" : envLines.join("\n") + "\n";
    writeFileSync(path, merged);
    console.log(`\nPasswords for newly-created accounts written to .env.e2e.local (not printed here, not committed).`);
  } else {
    console.log("\nNo new accounts created -- .env.e2e.local left untouched.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
