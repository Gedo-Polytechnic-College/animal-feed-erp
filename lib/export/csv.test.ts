import { describe, expect, it } from "vitest";
import { toCsv, type CsvColumn } from "./csv";

describe("toCsv", () => {
  const rows = [
    { name: "Acme", amount: 1000, note: null },
    { name: "Beta, Inc.", amount: 2500.5, note: 'has a "quote" and a comma, here' },
  ];
  const columns: CsvColumn[] = [
    { key: "name", header: "Name" },
    { key: "amount", header: "Amount" },
    { key: "note", header: "Note" },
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

  it("reorders/selects columns by key, independent of the row object's own key order", () => {
    const csv = toCsv([{ b: 2, a: 1 }], [
      { key: "a", header: "A" },
      { key: "b", header: "B" },
    ]);
    expect(csv.trim().split("\r\n")).toEqual(["A,B", "1,2"]);
  });

  it("renders a missing key as an empty cell, same as null/undefined", () => {
    const csv = toCsv([{ a: 1 }], [
      { key: "a", header: "A" },
      { key: "missing", header: "Missing" },
    ]);
    expect(csv.trim().split("\r\n")[1]).toBe("1,");
  });
});
