import { describe, expect, it } from "vitest";
import { workerSchema } from "./validators";

describe("workerSchema", () => {
  it("accepts a name-only worker (phone is optional)", () => {
    expect(workerSchema.safeParse({ full_name: "Tolera Bekele" }).success).toBe(true);
  });

  it("requires a name", () => {
    expect(workerSchema.safeParse({ full_name: "" }).success).toBe(false);
  });

  it("rejects a badly formatted phone when one is given", () => {
    expect(workerSchema.safeParse({ full_name: "Tolera Bekele", phone: "0912345678" }).success).toBe(
      false,
    );
  });
});
