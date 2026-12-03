import { describe, expect, it } from "vitest";
import { rawMaterialSchema } from "./validators";

describe("rawMaterialSchema", () => {
  it("accepts a name-only raw material and defaults the unit to kg", () => {
    const parsed = rawMaterialSchema.parse({ name: "Maize bran" });
    expect(parsed.unit).toBe("kg");
  });

  it("requires a name", () => {
    expect(rawMaterialSchema.safeParse({ name: "" }).success).toBe(false);
  });
});
