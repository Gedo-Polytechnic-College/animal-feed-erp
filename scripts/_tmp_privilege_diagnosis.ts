/**
 * Throwaway diagnostic (delete after use, same pattern as earlier
 * _tmp_profiles_constraint.ts): prints, for anon and authenticated,
 * INSERT/UPDATE/DELETE privileges on every public table. Same
 * connection logic as scripts/run-pgtap-tests.ts.
 */
import { Client } from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // optional
}

const DB_URL = process.env.SUPABASE_DB_URL;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD;
const projectRef = SUPABASE_URL ? new URL(SUPABASE_URL).hostname.split(".")[0] : "";
const DB_HOST = process.env.SUPABASE_DB_HOST ?? "aws-0-eu-west-1.pooler.supabase.com";
const DB_PORT = Number(process.env.SUPABASE_DB_PORT ?? 5432);
const DB_USER = process.env.SUPABASE_DB_USER ?? `postgres.${projectRef}`;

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

async function main() {
  await client.connect();
  const result = await client.query(`
    select
      t.tablename,
      r.rolname,
      has_table_privilege(r.rolname, 'public.' || t.tablename, 'INSERT') as can_insert,
      has_table_privilege(r.rolname, 'public.' || t.tablename, 'UPDATE') as can_update,
      has_table_privilege(r.rolname, 'public.' || t.tablename, 'DELETE') as can_delete
    from pg_tables t
    cross join (values ('anon'), ('authenticated')) as r(rolname)
    where t.schemaname = 'public'
    order by t.tablename, r.rolname;
  `);
  for (const row of result.rows) {
    console.log(
      `${row.tablename.padEnd(30)} ${row.rolname.padEnd(14)} insert=${row.can_insert} update=${row.can_update} delete=${row.can_delete}`,
    );
  }
  await client.end();
}

main();
