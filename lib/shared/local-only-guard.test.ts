import { describe, expect, it } from "vitest";
import { isLocalOnlyUrl } from "./local-only-guard";

describe("isLocalOnlyUrl", () => {
  it("allows localhost", () => {
    expect(isLocalOnlyUrl("http://localhost:54321")).toBe(true);
  });

  it("allows 127.0.0.1", () => {
    expect(isLocalOnlyUrl("http://127.0.0.1:54321")).toBe(true);
  });

  it("allows a localhost postgres connection string", () => {
    expect(isLocalOnlyUrl("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBe(true);
  });

  it("refuses the dev project URL", () => {
    expect(isLocalOnlyUrl("https://ipycqsamyzfhtiwdcrfh.supabase.co")).toBe(false);
  });

  it("refuses any other *.supabase.co URL", () => {
    expect(isLocalOnlyUrl("https://some-other-project.supabase.co")).toBe(false);
  });

  it("refuses an empty/undefined URL", () => {
    expect(isLocalOnlyUrl("")).toBe(false);
    expect(isLocalOnlyUrl(undefined)).toBe(false);
  });

  it("refuses an unparseable URL", () => {
    expect(isLocalOnlyUrl("not a url")).toBe(false);
  });
});
