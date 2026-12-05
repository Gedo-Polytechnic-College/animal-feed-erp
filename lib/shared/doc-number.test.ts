import { describe, expect, it } from "vitest";
import { formatDocNumber } from "./doc-number";

describe("formatDocNumber", () => {
  it("pads to 4 digits", () => {
    expect(formatDocNumber("S", 1)).toBe("S-0001");
    expect(formatDocNumber("P", 42)).toBe("P-0042");
    expect(formatDocNumber("T", 9999)).toBe("T-9999");
  });

  it("grows past 4 digits instead of truncating", () => {
    expect(formatDocNumber("S", 10000)).toBe("S-10000");
  });
});
