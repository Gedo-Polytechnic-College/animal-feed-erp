import { describe, expect, it } from "vitest";
import { customerSchema, describeDuplicatePhone } from "./validators";

describe("customerSchema", () => {
  const valid = { name: "Abebe Kebede", phone: "+251912345678", town: "Adama" };

  it("accepts a valid customer", () => {
    expect(customerSchema.safeParse(valid).success).toBe(true);
  });

  it("requires a name", () => {
    expect(customerSchema.safeParse({ ...valid, name: "" }).success).toBe(false);
  });

  it("requires a town", () => {
    expect(customerSchema.safeParse({ ...valid, town: "" }).success).toBe(false);
  });

  it("requires a correctly formatted phone", () => {
    expect(customerSchema.safeParse({ ...valid, phone: "0912345678" }).success).toBe(false);
  });

  it("defaults type to individual", () => {
    const parsed = customerSchema.parse(valid);
    expect(parsed.type).toBe("individual");
  });

  it("accepts the business type", () => {
    expect(customerSchema.safeParse({ ...valid, type: "business" }).success).toBe(true);
  });
});

describe("describeDuplicatePhone", () => {
  it("returns null when there are no matches", () => {
    expect(describeDuplicatePhone([])).toBeNull();
  });

  it("joins the names of every match", () => {
    expect(describeDuplicatePhone([{ name: "Abebe" }, { name: "Chaltu" }])).toBe("Abebe, Chaltu");
  });
});
