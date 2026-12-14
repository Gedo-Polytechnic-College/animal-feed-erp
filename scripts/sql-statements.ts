/**
 * Splits a SQL file into top-level statements on bare semicolons,
 * treating '...' and bare $$...$$ dollar-quoted regions as opaque so a
 * semicolon or quote inside either is never mistaken for a separator.
 * Shared by run-pgtap-tests.ts and run-prod-health-check.ts.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingleQuote = false;
  let inDollarQuote = false;
  let i = 0;

  while (i < sql.length) {
    const twoChars = sql.slice(i, i + 2);

    if (inDollarQuote) {
      if (twoChars === "$$") {
        current += "$$";
        i += 2;
        inDollarQuote = false;
        continue;
      }
      current += sql[i];
      i++;
      continue;
    }

    if (inSingleQuote) {
      current += sql[i];
      if (sql[i] === "'") {
        if (sql[i + 1] === "'") {
          current += sql[i + 1];
          i += 2;
          continue;
        }
        inSingleQuote = false;
      }
      i++;
      continue;
    }

    if (twoChars === "--") {
      while (i < sql.length && sql[i] !== "\n") {
        current += sql[i];
        i++;
      }
      continue;
    }

    if (twoChars === "$$") {
      current += "$$";
      i += 2;
      inDollarQuote = true;
      continue;
    }

    if (sql[i] === "'") {
      inSingleQuote = true;
      current += sql[i];
      i++;
      continue;
    }

    if (sql[i] === ";") {
      statements.push(current);
      current = "";
      i++;
      continue;
    }

    current += sql[i];
    i++;
  }

  if (current.trim()) statements.push(current);
  return statements.map((s) => s.trim()).filter(Boolean);
}
