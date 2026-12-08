import { describe, expect, it } from "vitest";
import { canAccessPath } from "./nav-config";
import type { UserRole } from "@/lib/supabase/types";

const ALL_ROLES: UserRole[] = ["seller", "production", "formula", "management", "main_admin", "auditor"];

/**
 * Each role can open only its own Phase 1 screen; every other role gets
 * false here, which route-guard.ts turns into /access-denied.
 * main_admin can always reach everything (section 6, "Work as").
 */
describe("canAccessPath: Phase 1 screens", () => {
  it("/main-management/workers (MM-09) is main_admin and management (Phase 4.2 item 6, read-only)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/workers")).toBe(role === "main_admin" || role === "management");
    }
  });

  it("/ingredients (F-04/F-05) is formula and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/ingredients")).toBe(role === "formula" || role === "main_admin");
      expect(canAccessPath(role, "/ingredients/new")).toBe(role === "formula" || role === "main_admin");
    }
  });

  it("/suppliers (M-07) is management, main_admin and the auditor (Phase 6 item 7, read-only)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/suppliers")).toBe(
        role === "management" || role === "main_admin" || role === "auditor",
      );
    }
  });

  it("/customers (S-05/06/07) is seller and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/customers")).toBe(role === "seller" || role === "main_admin");
      expect(canAccessPath(role, "/customers/new")).toBe(role === "seller" || role === "main_admin");
    }
  });
});

describe("canAccessPath: Phase 2 screens", () => {
  it("/purchases (M-02 to M-06) is management, main_admin and the auditor (read-only)", () => {
    for (const role of ALL_ROLES) {
      const expected = role === "management" || role === "main_admin" || role === "auditor";
      expect(canAccessPath(role, "/purchases")).toBe(expected);
      expect(canAccessPath(role, "/purchases/new")).toBe(expected);
      expect(canAccessPath(role, "/purchases/some-id")).toBe(expected);
    }
  });

  it("/raw-materials/receipts (P-04/P-05) is production and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/raw-materials/receipts/new")).toBe(role === "production" || role === "main_admin");
    }
  });

  it("/main-management/purchases and joint-approval are main_admin only; payables also lets the auditor read it", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/purchases")).toBe(role === "main_admin");
      expect(canAccessPath(role, "/main-management/purchases/joint-approval")).toBe(role === "main_admin");
      expect(canAccessPath(role, "/main-management/purchases/payables")).toBe(
        role === "main_admin" || role === "auditor",
      );
    }
  });
});

describe("canAccessPath: Phase 4.1 stock-visibility screens", () => {
  it("/stock (Seller's own seller-warehouse view) is seller and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/stock")).toBe(role === "seller" || role === "main_admin");
    }
  });

  it("/raw-materials/stock is production, formula, management, main_admin and the auditor (read-only)", () => {
    for (const role of ALL_ROLES) {
      const expected =
        role === "production" || role === "formula" || role === "management" || role === "main_admin" || role === "auditor";
      expect(canAccessPath(role, "/raw-materials/stock")).toBe(expected);
      expect(canAccessPath(role, "/raw-materials/stock/some-id")).toBe(expected);
    }
  });

  it("/finished-goods is production, management, main_admin and the auditor (read-only)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/finished-goods")).toBe(
        role === "production" || role === "management" || role === "main_admin" || role === "auditor",
      );
    }
  });

  it("/main-management/opening-stock is main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/opening-stock")).toBe(role === "main_admin");
    }
  });
});

describe("canAccessPath: Phase 6 reports visibility", () => {
  it("/reports is reachable by every role now that each has its own view (Phase 6 item 1)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/reports")).toBe(true);
    }
  });
});

describe("canAccessPath: Phase 6 item 7 -- auditor read-only surfaces", () => {
  it("/main-management/audit (full, unmasked audit log) is main_admin and the auditor only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/audit")).toBe(role === "main_admin" || role === "auditor");
    }
  });

  it("/customers/debts also lets the auditor read it, alongside seller and main_admin", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/customers/debts")).toBe(
        role === "seller" || role === "main_admin" || role === "auditor",
      );
    }
  });

  it("the auditor's menu grants no path outside its own list/detail/report screens", () => {
    expect(canAccessPath("auditor", "/main-management/stock-resolution")).toBe(false);
    expect(canAccessPath("auditor", "/main-management/settings")).toBe(false);
    expect(canAccessPath("auditor", "/main-management/users")).toBe(false);
  });

  // canAccessPath grants a whole path prefix (e.g. /purchases/*), which is
  // right for /purchases/some-id (a read-only detail view) but would also
  // cover /purchases/new, /sales/new and /formulas/:id/builder -- the one
  // write screen under each of those three prefixes. Those three pages
  // gate themselves directly (redirect to /access-denied for this role),
  // the same layered defense the spec already uses elsewhere (menu, then
  // the page/server action, then RLS) -- not exercised by this pure
  // function, so it isn't asserted here; see each page's own role check.
});
