/**
 * Creates the 6 e2e test accounts (5 one-per-role + 1 throwaway for
 * the lockout test) used by the Playwright suite in e2e/. Allowlist
 * guard (lib/shared/local-only-guard.ts): runs only when
 * NEXT_PUBLIC_SUPABASE_URL's host is localhost/127.0.0.1 -- the
 * disposable local/CI Supabase stack. Everything else is refused,
 * including the dev project and any other *.supabase.co project.
 * Never touches the 6 real fixed accounts (user_no 1-6; these use
 * 7-13, chosen to never collide with them, including the Auditor at 6).
 *
 * The live profiles.user_no CHECK constraint is `BETWEEN 1 AND 6`
 * (migration 0073), which would reject this script's user_no 7-13
 * inserts -- so this script widens it to `BETWEEN 1 AND 13` itself,
 * right after the guard below and before seeding, via a direct DDL
 * connection over SUPABASE_DB_URL -- which must itself be
 * localhost-only too (checked independently, not just inherited from
 * the guard above). It is never narrowed back: this only ever runs
 * against a throwaway/CI stack, so there's nothing to restore -- the
 * whole database is discarded afterward. This replaces the old
 * widen/restore dance in scripts/_tmp_profiles_constraint.ts (deleted),
 * which was risky specifically because it widened a *persistent*
 * database and depended on a separate, easy-to-forget restore step.
 *
 * Safe to re-run: skips any e2e account that already exists.
 *
 * Passwords are written ONLY to .env.e2e.local (gitignored via
 * `.env*` in .gitignore) and never printed to the console.
 *
 * Run: npx tsx scripts/e2e-seed-accounts.ts
 */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { generateTemporaryPassword } from "../lib/auth/generate-password";
import { isLocalOnlyUrl } from "../lib/shared/local-only-guard";

try {
  process.loadEnvFile(".env.local");
} catch {}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

if (!isLocalOnlyUrl(SUPABASE_URL)) {
  console.error(
    `Refusing to run: NEXT_PUBLIC_SUPABASE_URL (${SUPABASE_URL}) is not a localhost/127.0.0.1 ` +
      "stack. This script only ever runs against the disposable local/CI Supabase stack.",
  );
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PASSWORD_POLICY = { minLength: 8, requireNumber: true };

interface E2eUser {
  userNo: number;
  role: "seller" | "production" | "formula" | "management" | "main_admin" | "auditor";
  username: string;
  fullName: string;
  envVar: string;
  /** Mirrors seed-users.ts: the auditor starts inactive, activated via UI in auditor.spec.ts. */
  active?: boolean;
}

const E2E_USERS: E2eUser[] = [
  { userNo: 7, role: "seller", username: "e2e_seller", fullName: "E2E-Seller (test)", envVar: "E2E_SELLER_PASSWORD" },
  { userNo: 8, role: "production", username: "e2e_production", fullName: "E2E-Production (test)", envVar: "E2E_PRODUCTION_PASSWORD" },
  { userNo: 9, role: "formula", username: "e2e_formula", fullName: "E2E-Formula (test)", envVar: "E2E_FORMULA_PASSWORD" },
  { userNo: 10, role: "management", username: "e2e_management", fullName: "E2E-Management (test)", envVar: "E2E_MANAGEMENT_PASSWORD" },
  { userNo: 11, role: "main_admin", username: "e2e_mainadmin", fullName: "E2E-MainAdmin (test)", envVar: "E2E_MAINADMIN_PASSWORD" },
  { userNo: 12, role: "seller", username: "e2e_lockout_throwaway", fullName: "E2E-Lockout-Throwaway (test)", envVar: "E2E_LOCKOUT_PASSWORD" },
  { userNo: 13, role: "auditor", username: "e2e_auditor", fullName: "E2E-Auditor (test)", envVar: "E2E_AUDITOR_PASSWORD", active: false },
];

function emailFor(username: string): string {
  return `${username}@placeholder.animal-feed-erp.local`;
}

/**
 * Widens profiles.user_no's CHECK constraint to admit 7-13 on the
 * local/CI stack SUPABASE_DB_URL points at. That URL is checked against
 * the same localhost-only allowlist as the guard above -- independently,
 * not just inherited from it -- before this ever issues DDL. This only
 * ever runs against a throwaway/CI stack, so there is no "restore"
 * step: the database is discarded afterward.
 */
async function widenUserNoConstraint(): Promise<void> {
  const connectionString = process.env.SUPABASE_DB_URL;

  if (!connectionString || !isLocalOnlyUrl(connectionString)) {
    console.error(
      "Set SUPABASE_DB_URL to a localhost/127.0.0.1 connection string (the local/CI Supabase " +
        "stack) to widen profiles.user_no's CHECK constraint for e2e accounts (7-13). Refusing " +
        "any other target.",
    );
    process.exit(1);
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(
      "alter table public.profiles drop constraint if exists profiles_user_no_check;" +
        "alter table public.profiles add constraint profiles_user_no_check check (user_no between 1 and 13);",
    );
  } finally {
    await client.end();
  }
}

async function main() {
  await widenUserNoConstraint();

  const { data: existing, error: listError } = await admin.from("profiles").select("user_no, id, username");
  if (listError) throw listError;
  const existingByUserNo = new Map(existing?.map((p) => [p.user_no, p]));

  const envLines: string[] = [
    "# E2E test account credentials. Never commit this file.",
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
      active: u.active ?? true,
    });
    if (profileError) throw profileError;

    envLines.push(`${u.envVar}=${password}`);
    console.log(`Created ${u.username} (user_no ${u.userNo}, role ${u.role}).`);
  }

  // Raw materials and suppliers are real operational data, never
  // migration-seeded (unlike the formula/product catalog, which is).
  // On dev's long-lived database at least one of each has always
  // existed by the time anyone wrote a test against it; on a genuinely
  // fresh stack there are none, so /purchases/new's selects -- which
  // default to the first active row -- have nothing to pick, blocking
  // every e2e test that creates a purchase (found running the suite
  // against this stack for the first time). Idempotent: only inserted
  // if no active row of that kind exists yet.
  const { data: existingMaterial } = await admin.from("raw_materials").select("id").eq("active", true).limit(1).maybeSingle();
  if (!existingMaterial) {
    const { error } = await admin.from("raw_materials").insert({ name: "E2E-Raw-Material", unit: "kg", active: true });
    if (error) throw error;
    console.log("Created a baseline active raw material for e2e purchase tests (E2E-Raw-Material).");
  }

  const { data: existingSupplier } = await admin.from("suppliers").select("id").eq("active", true).limit(1).maybeSingle();
  if (!existingSupplier) {
    const { error } = await admin.from("suppliers").insert({ name: "E2E-Supplier", active: true });
    if (error) throw error;
    console.log("Created a baseline active supplier for e2e purchase tests (E2E-Supplier).");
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
