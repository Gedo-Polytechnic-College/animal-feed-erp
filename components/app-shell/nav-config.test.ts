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
  it("/main-management/workers (MM-09) is main_admin, management, and auditor (2026-12-24: the Main Admin account also does audit work)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/workers")).toBe(
        role === "main_admin" || role === "management" || role === "auditor",
      );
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
      const readable = role === "management" || role === "main_admin" || role === "auditor";
      // /purchases/new is the write screen under this prefix -- auditor
      // (read-only everywhere, per decision section 17) must not get it
      // even though it reads the list and detail views just fine.
      const canCreate = role === "management" || role === "main_admin";
      expect(canAccessPath(role, "/purchases")).toBe(readable);
      expect(canAccessPath(role, "/purchases/new")).toBe(canCreate);
      expect(canAccessPath(role, "/purchases/11111111-1111-1111-1111-111111111111")).toBe(readable);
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
      expect(canAccessPath(role, "/raw-materials/stock/11111111-1111-1111-1111-111111111111")).toBe(expected);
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

  // auditor may VIEW any read-only page -- including other roles' read-only
  // formulas/purchases pages that aren't in its own sidebar -- but never a
  // write control. /purchases/mine is explicitly Management-only.
  it("auditor can view formulas/versions, formulas/nutrition and formulas/nutrient-targets, but not batch-scaling or purchases/mine", () => {
    expect(canAccessPath("auditor", "/formulas/versions")).toBe(true);
    expect(canAccessPath("auditor", "/formulas/nutrition")).toBe(true);
    expect(canAccessPath("auditor", "/formulas/nutrient-targets")).toBe(true);
    expect(canAccessPath("auditor", "/formulas/batch-scaling")).toBe(false);
    expect(canAccessPath("auditor", "/purchases/mine")).toBe(false);
    expect(canAccessPath("management", "/purchases/mine")).toBe(true);
  });

  // REGRESSION (2026-12-21 audit): /main-management/cash-bank's own RLS
  // policy (0113) already names the auditor explicitly, and it is
  // main_admin's sidebar item, but the route guard's allow-list omitted
  // it -- the auditor could never open a page the DB meant to let them read.
  it("auditor can view /main-management/cash-bank (0113's RLS policy names it explicitly), though no other main-management page", () => {
    expect(canAccessPath("auditor", "/main-management/cash-bank")).toBe(true);
    expect(canAccessPath("auditor", "/main-management/settings")).toBe(false);
  });

  it("auditor can view a specific formula's/purchase's/sale's detail page (a real [id] route) but not its write sub-route", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    expect(canAccessPath("auditor", `/formulas/${id}`)).toBe(true);
    expect(canAccessPath("auditor", `/formulas/${id}/builder`)).toBe(false);
    expect(canAccessPath("auditor", `/sales/${id}`)).toBe(true);
    expect(canAccessPath("auditor", "/sales/new")).toBe(false);
  });
});

describe("canAccessPath: a role's own nav prefix never grants a different role's distinct sibling page", () => {
  // The previous implementation matched any pathname starting with
  // `${href}/`, so a role whose nav has a bare top-level entry (e.g.
  // production's /transfers) was wrongly granted any OTHER role's
  // distinct static page nested under that same prefix (e.g. seller's
  // own /transfers/incoming) -- these pin the fix in place.
  it("production's bare /transfers nav entry does not grant seller's distinct /transfers/incoming page", () => {
    expect(canAccessPath("production", "/transfers/incoming")).toBe(false);
    expect(canAccessPath("seller", "/transfers/incoming")).toBe(true);
  });

  it("production can still open a real transfer's detail page ([id], a UUID)", () => {
    expect(canAccessPath("production", "/transfers/11111111-1111-1111-1111-111111111111")).toBe(true);
  });

  it("formula's bare /formulas nav entry does not also grant management's /purchases/mine or similarly-named siblings", () => {
    expect(canAccessPath("formula", "/purchases/mine")).toBe(false);
  });
});
