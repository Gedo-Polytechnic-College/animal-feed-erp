import { describe, expect, it } from "vitest";
import { checkCoverage, flattenKeys } from "./key-coverage";

describe("flattenKeys", () => {
  it("flattens nested objects into dotted keys", () => {
    expect(flattenKeys({ a: { b: "x", c: "y" }, d: "z" })).toEqual(["a.b", "a.c", "d"]);
  });
});

describe("checkCoverage", () => {
  const en = { nav: { dashboard: "Dashboard", home: "Home" } };
  const om = { nav: { dashboard: "Daashboordii" } };

  it("flags a used key missing from a message file", () => {
    const result = checkCoverage(["nav.dashboard", "nav.home"], en, om);
    expect(result.missingFromEn).toEqual([]);
    expect(result.missingFromOm).toEqual(["nav.home"]);
  });

  it("flags a used key that exists in neither file", () => {
    const result = checkCoverage(["nav.missing"], en, om);
    expect(result.missingFromEn).toEqual(["nav.missing"]);
    expect(result.missingFromOm).toEqual(["nav.missing"]);
  });

  it("lists sheet keys the code never references", () => {
    const result = checkCoverage(["nav.dashboard"], en, om);
    expect(result.unusedSheetKeys).toEqual(["nav.home"]);
  });
});
