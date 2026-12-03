import { describe, expect, it } from "vitest";
import { supplierSchema } from "./validators";

describe("supplierSchema", () => {
  it("accepts a name-only supplier (phone/town/kebele are optional)", () => {
    expect(supplierSchema.safeParse({ name: "Oromia Grain Suppliers" }).success).toBe(true);
  });

  it("requires a name", () => {
    expect(supplierSchema.safeParse({ name: "" }).success).toBe(false);
  });

  it("rejects a badly formatted phone when one is given", () => {
    expect(
      supplierSchema.safeParse({ name: "Oromia Grain Suppliers", phone: "0912345678" }).success,
    ).toBe(false);
  });

  it("accepts a correctly formatted phone", () => {
    expect(
      supplierSchema.safeParse({ name: "Oromia Grain Suppliers", phone: "+251912345678" }).success,
    ).toBe(true);
  });
});
