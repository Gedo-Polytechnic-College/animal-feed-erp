/**
 * Seeds the six fixed accounts (Technical_Specification.md section 10 and
 * section 17: no sign-up page, accounts never added or removed through
 * the app). The 6th, the external auditor, is seeded inactive -- Main
 * Admin activates it later with an end date (lib/admin/actions.ts). Safe
 * to re-run: skips any user that already exists.
 *
 * Reads .env.local for NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY. Does NOT import lib/supabase/admin.ts: that
 * module imports the `server-only` package, which throws unconditionally
 * outside Next.js's bundler (which is the only place that package's
 * "react-server" export condition applies) -- so this script builds its
 * own service-role client instead.
 *
 * Email addresses come from SEED_USER{1-5}_EMAIL env vars if set;
 * otherwise the account gets a non-delivering placeholder address
 * (Q29 is still open -- never invents a real staff email).
 *
 * Run: npm run seed
 */
import { createClient } from "@supabase/supabase-js";
import { generateTemporaryPassword } from "../lib/auth/generate-password";

try {
  process.loadEnvFile(".env.local");
} catch {
  // .env.local is optional if the variables are already in the environment.
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (e.g. in .env.local) before seeding.");
  process.exit(1);
}

/**
 * Dev seeding stays unguarded (safe -- idempotent, skips existing users).
 * Seeding production is opt-in: set PRODUCTION_PROJECT_REF to the
 * production project's ref and this refuses to run unless
 * NEXT_PUBLIC_SUPABASE_URL's project matches it exactly -- catches the
 * "forgot to switch .env.local off dev" mistake before it creates real
 * accounts in the wrong place.
 */
const PRODUCTION_PROJECT_REF = process.env.PRODUCTION_PROJECT_REF;
if (PRODUCTION_PROJECT_REF) {
  const match = SUPABASE_URL.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/);
  const projectRef = match?.[1];
  if (projectRef !== PRODUCTION_PROJECT_REF) {
    console.error(
      `Refusing to seed: NEXT_PUBLIC_SUPABASE_URL's project (${projectRef ?? "unparseable"}) does not match ` +
        `PRODUCTION_PROJECT_REF (${PRODUCTION_PROJECT_REF}).`,
    );
    process.exit(1);
  }
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PASSWORD_POLICY = { minLength: 8, requireNumber: true };

interface SeedUser {
  userNo: number;
  role: "seller" | "production" | "formula" | "management" | "main_admin" | "auditor";
  username: string;
  fullName: string;
  /** Phase 6 item 7: the auditor starts inactive, unlike the five real accounts. */
  active?: boolean;
}

const SEED_USERS: SeedUser[] = [
  { userNo: 1, role: "seller", username: "seller", fullName: "User 1 - Seller" },
  { userNo: 2, role: "production", username: "production", fullName: "User 2 - Raw Materials & Production" },
  { userNo: 3, role: "formula", username: "formula", fullName: "User 3 - Formula Manager" },
  { userNo: 4, role: "management", username: "management", fullName: "User 4 - Management" },
  { userNo: 5, role: "main_admin", username: "mainadmin", fullName: "User 5 - Main Management" },
  { userNo: 6, role: "auditor", username: "auditor", fullName: "User 6 - External Auditor", active: false },
];

function emailFor(userNo: number): { email: string; status: "real" | "placeholder" } {
  const fromEnv = process.env[`SEED_USER${userNo}_EMAIL`];
  if (fromEnv) return { email: fromEnv, status: "real" };
  return { email: `user${userNo}@placeholder.animal-feed-erp.local`, status: "placeholder" };
}

async function main() {
  const { data: existing, error: listError } = await admin
    .from("profiles")
    .select("user_no, id");
  if (listError) throw listError;
  const existingByUserNo = new Map(existing?.map((p) => [p.user_no, p.id]));

  for (const seedUser of SEED_USERS) {
    if (existingByUserNo.has(seedUser.userNo)) {
      console.log(`User ${seedUser.userNo} (${seedUser.username}) already exists, skipping.`);
      continue;
    }

    const { email, status } = emailFor(seedUser.userNo);
    const temporaryPassword = generateTemporaryPassword(PASSWORD_POLICY);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
    });
    if (createError || !created.user) {
      throw createError ?? new Error(`Failed to create auth user for User ${seedUser.userNo}`);
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: created.user.id,
      user_no: seedUser.userNo,
      full_name: seedUser.fullName,
      role: seedUser.role,
      username: seedUser.username,
      email,
      email_status: status,
      must_change_password: true,
      active: seedUser.active ?? true,
    });
    if (profileError) throw profileError;

    console.log(
      `Created User ${seedUser.userNo} (${seedUser.username}, ${status} email: ${email})\n` +
        `  Temporary password (shown once, change at first sign-in): ${temporaryPassword}`,
    );
  }

  // Idempotent (migration 0089): on a fresh database this is what
  // actually populates the formula/product seed data, since
  // 0047_formula_seed_data.sql's own formula block skips itself at
  // migration-apply time when no account exists yet. A no-op if
  // already seeded (dev, or a second run here).
  const { error: formulaSeedError } = await admin.rpc("seed_formula_data");
  if (formulaSeedError) throw formulaSeedError;
  console.log("Formula/product seed data ensured (public.seed_formula_data()).");

  console.log("\nDone. Each account must change its password at first sign-in.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
