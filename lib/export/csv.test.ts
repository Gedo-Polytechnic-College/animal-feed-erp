import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

interface Row {
  name: string;
  amount: number;
  note: string | null;
}

describe("toCsv", () => {
  const rows: Row[] = [
    { name: "Acme", amount: 1000, note: null },
    { name: "Beta, Inc.", amount: 2500.5, note: 'has a "quote" and a comma, here' },
  ];
  const columns = [
    { header: "Name", value: (r: Row) => r.name },
    { header: "Amount", value: (r: Row) => r.amount },
    { header: "Note", value: (r: Row) => r.note },
  ];

  it("writes a header row followed by one row per record", () => {
    const csv = toCsv(rows, columns);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Name,Amount,Note");
    expect(lines).toHaveLength(3);
  });

  it("quotes a cell containing a comma and escapes embedded quotes", () => {
    const csv = toCsv(rows, columns);
    expect(csv).toContain('"Beta, Inc."');
    expect(csv).toContain('"has a ""quote"" and a comma, here"');
  });

  it("renders null/undefined as an empty cell", () => {
    const csv = toCsv(rows, columns);
    const lines = csv.trim().split("\r\n");
    expect(lines[1]).toBe("Acme,1000,");
  });

  it("produces just the header line for an empty row set", () => {
    expect(toCsv([], columns).trim()).toBe("Name,Amount,Note");
  });
});
