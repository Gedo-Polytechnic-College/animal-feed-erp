/**
 * Runs scripts/prod-health-check.sql's 6 plain, read-only checks
 * against a Postgres connection and fails loudly if any of them finds
 * a problem. Safe to run against a live production database -- the
 * .sql file itself never creates an extension or writes anything.
 *
 * Reads SUPABASE_DB_PASSWORD and the project ref (from
 * NEXT_PUBLIC_SUPABASE_URL) out of .env.local for a hosted project, or
 * SUPABASE_DB_URL directly for a local/CI stack (e.g. the `DB_URL`
 * `supabase status -o env` prints) -- same dual-mode connection as
 * run-pgtap-tests.ts.
 *
 * Run: npm run prod:health-check
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { splitStatements } from "./sql-statements";

try {
  process.loadEnvFile(".env.local");
} catch {
  // optional
}

const DB_URL = process.env.SUPABASE_DB_URL;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD;

if (!DB_URL && (!SUPABASE_URL || !DB_PASSWORD)) {
  console.error(
    "Set SUPABASE_DB_URL (a local/CI stack), or NEXT_PUBLIC_SUPABASE_URL and SUPABASE_DB_PASSWORD " +
      "(a hosted project, in .env.local), first.",
  );
  process.exit(1);
}

const projectRef = SUPABASE_URL ? new URL(SUPABASE_URL).hostname.split(".")[0] : "";
const SQL_FILE = path.resolve(import.meta.dirname, "prod-health-check.sql");
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../supabase/migrations");

const DB_HOST = process.env.SUPABASE_DB_HOST ?? "aws-0-eu-west-1.pooler.supabase.com";
const DB_PORT = Number(process.env.SUPABASE_DB_PORT ?? 5432);
const DB_USER = process.env.SUPABASE_DB_USER ?? `postgres.${projectRef}`;

const CHECK_LABELS = [
  "(1) every public table has RLS enabled",
  "(2) anon has no INSERT/UPDATE/DELETE on any public table",
  "(3) no SECURITY DEFINER function in public is callable by anon or PUBLIC",
  "(4) no non-extension function in public has more than one overload",
  "(5) pgtap is not installed (expected to FAIL on DEV -- test:pgtap installs it there on purpose; must PASS on real production)",
];

async function main() {
  const client = DB_URL
    ? new Client({ connectionString: DB_URL })
    : new Client({
        host: DB_HOST,
        port: DB_PORT,
        user: DB_USER,
        password: DB_PASSWORD,
        database: "postgres",
        ssl: { rejectUnauthorized: false },
      });

  const statements = splitStatements(readFileSync(SQL_FILE, "utf8"));
  if (statements.length !== 6) {
    console.error(`Expected 6 statements in prod-health-check.sql, found ${statements.length}.`);
    process.exit(1);
  }

  let healthy = true;
  await client.connect();
  try {
    for (let i = 0; i < 5; i++) {
      const result = await client.query(statements[i]);
      if (result.rows.length > 0) {
        healthy = false;
        console.error(`FAIL ${CHECK_LABELS[i]} -- ${result.rows.length} problem row(s):`);
        console.error(JSON.stringify(result.rows, null, 2));
      } else {
        console.log(`ok   ${CHECK_LABELS[i]}`);
      }
    }

    const countResult = await client.query(statements[5]);
    const appliedCount = Number(countResult.rows[0].applied_migration_count);
    const repoCount = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).length;
    if (appliedCount !== repoCount) {
      healthy = false;
      console.error(
        `FAIL (6) applied migration count (${appliedCount}) does not match the repo's migration file count (${repoCount})`,
      );
    } else {
      console.log(`ok   (6) applied migration count matches the repo (${appliedCount})`);
    }
  } finally {
    await client.end();
  }

  if (!healthy) {
    console.error("\n=== prod-health-check FAILED -- see above ===");
    process.exit(1);
  }
  console.log("\n=== prod-health-check: all 6 checks clean ===");
}

main();
