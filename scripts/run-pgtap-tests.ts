/**
 * Runs the pgTAP files in supabase/tests/*.sql directly against a
 * Postgres connection, without needing Docker (which `supabase test db`
 * requires even with --remote) -- and without `supabase test db`'s own
 * gap: it has no equivalent of the pg_temp.real_profiles view this
 * runner creates below, which most of supabase/tests/*.sql depends on.
 *
 * Reads SUPABASE_DB_PASSWORD and the project ref (from
 * NEXT_PUBLIC_SUPABASE_URL) out of .env.local for a hosted project,
 * or SUPABASE_DB_URL directly for a local/CI stack (e.g. the `DB_URL`
 * `supabase status -o env` prints). Each file runs on its own
 * connection, statement by statement on the same session, so its
 * `begin; ... rollback;` and `set local role ...` behave exactly as they
 * would under `psql` or `supabase test db`.
 *
 * Run: npm run test:pgtap
 */
import { readdirSync, readFileSync } from "node:fs";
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
const TESTS_DIR = path.resolve(import.meta.dirname, "../supabase/tests");

// Session pooler (not the old direct db.<ref>.supabase.co host, which
// doesn't resolve for projects provisioned without a direct connection).
// Host/port from the dashboard's Settings -> Database -> Connect ->
// Session pooler panel; override via env vars if your project's differ.
const DB_HOST = process.env.SUPABASE_DB_HOST ?? "aws-0-eu-west-1.pooler.supabase.com";
const DB_PORT = Number(process.env.SUPABASE_DB_PORT ?? 5432);
const DB_USER = process.env.SUPABASE_DB_USER ?? `postgres.${projectRef}`;

interface FileResult {
  file: string;
  tapLines: string[];
  error?: string;
}

async function runFile(filePath: string): Promise<FileResult> {
  const sql = readFileSync(filePath, "utf8");
  const statements = splitStatements(sql);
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

  const tapLines: string[] = [];
  await client.connect();
  try {
    // Retest 2026-12-24 item 1: 0159 scoped 8 RPCs' own `current_date` to
    // Africa/Addis_Ababa via `ALTER FUNCTION ... SET timezone`, but this
    // session's plain SQL (every test file's own `current_date`,
    // `current_date + 1`, etc. literals) still resolves "today" in
    // whatever timezone this connection defaults to -- normally UTC,
    // which agrees with Addis Ababa except during the one window the fix
    // exists for: 21:00-23:59 UTC, when Addis Ababa's day has already
    // advanced to tomorrow. Discovered by running this suite against DEV
    // right in that window: 069's "a future date is always rejected" and
    // "today is always accepted" both failed, not because the fix was
    // wrong but because the test's own UTC-dated literals no longer
    // agreed with what the (correctly Addis-scoped) function computed as
    // today. Setting the whole session to Africa/Addis_Ababa, not just
    // these 8 functions, makes every file's own date literals agree with
    // them regardless of real wall-clock time -- the same reasoning
    // `getAddisTodayIsoDate`/`getAddisTodayLocalDate` apply client-side
    // (lib/i18n/format-date.ts).
    await client.query("set time zone 'Africa/Addis_Ababa'");

    // pgtap is no longer created by any migration (0000_extensions.sql
    // -- it must never land on production), so every environment that
    // actually runs supabase/tests/*.sql installs it here instead, on
    // demand: a no-op on dev (already installed) or any other target
    // that already has it, a fresh install on a disposable CI/local
    // stack. `if not exists` short-circuits before any privilege check
    // if it's already there, so this is always safe to run.
    await client.query("create extension if not exists pgtap");

    // Shared helper, session-local only (never a migration, never
    // reaches production schema): every "find the real account for
    // this role" lookup in supabase/tests/*.sql reads from this view
    // instead of public.profiles directly, so it keeps returning
    // exactly one row even with the e2e_* dev test accounts (which
    // share role values with the 5 real accounts) also present.
    await client.query(
      "create temp view real_profiles as select * from public.profiles where username not like 'e2e_%'",
    );
    for (const statement of statements) {
      const result = await client.query(statement);
      for (const row of result.rows ?? []) {
        for (const value of Object.values(row)) {
          if (typeof value === "string") tapLines.push(value);
        }
      }
    }
    return { file: path.basename(filePath), tapLines };
  } catch (err) {
    return {
      file: path.basename(filePath),
      tapLines,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await client.end();
  }
}

async function main() {
  const files = readdirSync(TESTS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => path.join(TESTS_DIR, f));

  let totalOk = 0;
  let totalNotOk = 0;
  let hadError = false;

  const isTapLine = (line: string) => /^(not ok|ok|#|\d+\.\.\d+)/.test(line);

  for (const file of files) {
    console.log(`\n--- ${path.basename(file)} ---`);
    const result = await runFile(file);
    for (const line of result.tapLines) {
      if (!isTapLine(line)) continue; // e.g. set_config()'s own return value
      console.log(line);
      if (/^ok\s+\d/.test(line)) totalOk++;
      if (/^not ok\s+\d/.test(line)) totalNotOk++;
    }
    if (result.error) {
      hadError = true;
      console.error(`ERROR running ${result.file}: ${result.error}`);
    }
  }

  console.log(`\n=== Summary: ${totalOk} passed, ${totalNotOk} failed ===`);
  if (hadError || totalNotOk > 0) process.exit(1);
}

main();
