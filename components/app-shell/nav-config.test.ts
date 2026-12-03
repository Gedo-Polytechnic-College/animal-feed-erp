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
  it("/main-management/workers (MM-09) is main_admin only", () => {
    for (const role of ALL_ROLES) {
      expect(canAccessPath(role, "/main-management/workers")).toBe(role === "main_admin");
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
