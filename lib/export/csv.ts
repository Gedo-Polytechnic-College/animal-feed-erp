/**
 * Phase 6 item 6 (CSV only -- no new dependency). Turns rows already on
 * the page into a CSV string, client-side, from data the page already
 * fetched under the signed-in user's own RLS -- an export therefore
 * never shows more than the screen (spec section 11), the same
 * guarantee as the server-rendered views themselves.
 */
export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(",");
  const lines = rows.map((row) => columns.map((c) => escapeCsvCell(c.value(row))).join(","));
  return [headerLine, ...lines].join("\r\n") + "\r\n";
}
