import { describe, expect, it } from "vitest";
import { canAccessPath } from "./nav-config";
import type { UserRole } from "@/lib/supabase/types";

const ALL_ROLES: UserRole[] = ["seller", "production", "formula", "management", "main_admin"];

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

  it("/suppliers (M-07) is management and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/suppliers")).toBe(role === "management" || role === "main_admin");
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
  it("/purchases (M-02 to M-06) is management and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/purchases")).toBe(role === "management" || role === "main_admin");
      expect(canAccessPath(role, "/purchases/new")).toBe(role === "management" || role === "main_admin");
      expect(canAccessPath(role, "/purchases/some-id")).toBe(role === "management" || role === "main_admin");
    }
  });

  it("/raw-materials/receipts (P-04/P-05) is production and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/raw-materials/receipts/new")).toBe(role === "production" || role === "main_admin");
    }
  });

  it("/main-management/purchases/* (MM-03, MM-04, payables) is main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/purchases")).toBe(role === "main_admin");
      expect(canAccessPath(role, "/main-management/purchases/joint-approval")).toBe(role === "main_admin");
      expect(canAccessPath(role, "/main-management/purchases/payables")).toBe(role === "main_admin");
    }
  });
});

describe("canAccessPath: Phase 4.1 stock-visibility screens", () => {
  it("/stock (Seller's own seller-warehouse view) is seller and main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/stock")).toBe(role === "seller" || role === "main_admin");
    }
  });

  it("/raw-materials/stock is now production, formula and main_admin (Formula Manager added for raw-material kg)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/raw-materials/stock")).toBe(
        role === "production" || role === "formula" || role === "main_admin",
      );
      expect(canAccessPath(role, "/raw-materials/stock/some-id")).toBe(
        role === "production" || role === "formula" || role === "main_admin",
      );
    }
  });

  it("/finished-goods is now production, management and main_admin (Management added for both locations)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/finished-goods")).toBe(
        role === "production" || role === "management" || role === "main_admin",
      );
    }
  });

  it("/main-management/opening-stock is main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/opening-stock")).toBe(role === "main_admin");
    }
  });
});

describe("canAccessPath: Phase 4.2 reports visibility", () => {
  it("/reports is seller and main_admin only (hidden for production/formula/management until Phase 6)", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/reports")).toBe(role === "seller" || role === "main_admin");
    }
  });
});
