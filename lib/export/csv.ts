/**
 * Phase 6 item 6 (CSV only -- no new dependency). Turns rows already on
 * the page into a CSV string, client-side, from data the page already
 * fetched under the signed-in user's own RLS -- an export therefore
 * never shows more than the screen (spec section 11), the same
 * guarantee as the server-rendered views themselves.
 *
 * Columns carry only a key and a header label, never a formatting
 * function: the page (a Server Component) must do its own formatting
 * into plain CsvValue fields before handing rows to ExportCsvButton (a
 * Client Component) -- a function value can't cross that boundary.
 */
export type CsvValue = string | number | null | undefined;

export interface CsvColumn {
  key: string;
  header: string;
}

function escapeCsvCell(value: CsvValue): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(rows: Record<string, CsvValue>[], columns: CsvColumn[]): string {
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(",");
  const lines = rows.map((row) => columns.map((c) => escapeCsvCell(row[c.key])).join(","));
  return [headerLine, ...lines].join("\r\n") + "\r\n";
}
