import { describe, expect, it } from "vitest";
import { resolveRouteGuardRedirect } from "./route-guard";

describe("resolveRouteGuardRedirect", () => {
  it("sends an unauthenticated visitor to a protected page to sign-in", () => {
    expect(
      resolveRouteGuardRedirect({ pathname: "/dashboard", authenticated: false }),
    ).toBe("/sign-in");
  });

  it("lets an unauthenticated visitor reach sign-in, forgot-password and reset-password", () => {
    for (const pathname of ["/sign-in", "/forgot-password", "/reset-password"]) {
      expect(resolveRouteGuardRedirect({ pathname, authenticated: false })).toBeNull();
    }
  });

  it("/health is reachable with no session at all (uptime monitors, the deploy smoke test)", () => {
    expect(resolveRouteGuardRedirect({ pathname: "/health", authenticated: false })).toBeNull();
  });

  it("/health is reachable even for a signed-in, must-change-password account", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/health",
        authenticated: true,
        role: "seller",
        mustChangePassword: true,
      }),
    ).toBeNull();
  });

  it("bounces an authenticated user away from sign-in/forgot-password to the dashboard", () => {
    for (const pathname of ["/sign-in", "/forgot-password"]) {
      expect(
        resolveRouteGuardRedirect({ pathname, authenticated: true, role: "seller" }),
      ).toBe("/dashboard");
    }
  });

  it("REGRESSION (the actual bug): does NOT bounce an authenticated user away from /reset-password", () => {
    // This is exactly what broke C42: a user who just signed in with a
    // temporary credential is already authenticated by the time they
    // reach /reset-password, and the original proxy.ts logic treated
    // any authenticated visit to a "public" path (which included
    // /reset-password) as a mistake to redirect away from.
    expect(
      resolveRouteGuardRedirect({
        pathname: "/reset-password",
        authenticated: true,
        role: "seller",
        mustChangePassword: true,
      }),
    ).toBeNull();

    // Also true for a voluntary visit (not forced), e.g. a recovery
    // link that already established a session.
    expect(
      resolveRouteGuardRedirect({
        pathname: "/reset-password",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
      }),
    ).toBeNull();
  });

  it("C42: forces a must-change-password account to /reset-password from any other page", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: true,
      }),
    ).toBe("/reset-password?forced=1");
  });

  it("does not force-redirect once must_change_password is false", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
      }),
    ).toBeNull();
  });

  it("enforces role-based menu access once not forced", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/main-management/users",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
      }),
    ).toBe("/access-denied");
  });

  it("lets main_admin reach any role's pages", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/main-management/users",
        authenticated: true,
        role: "main_admin",
        mustChangePassword: false,
      }),
    ).toBeNull();
  });

  it("SH-17: signs out and redirects an idle-expired session to sign-in", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
        idleExpired: true,
      }),
    ).toBe("/sign-in?idle=1");
  });

  it("idle-expiry wins over a forced password change (there is no session left to force it on)", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: true,
        idleExpired: true,
      }),
    ).toBe("/sign-in?idle=1");
  });

  it("idle-expiry wins over a role check too", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/main-management/users",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
        idleExpired: true,
      }),
    ).toBe("/sign-in?idle=1");
  });

  it("does not idle-redirect when idleExpired is false or omitted", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
        idleExpired: false,
      }),
    ).toBeNull();
    expect(
      resolveRouteGuardRedirect({
        pathname: "/dashboard",
        authenticated: true,
        role: "seller",
        mustChangePassword: false,
      }),
    ).toBeNull();
  });

  it("/health is reachable even for an idle-expired session", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/health",
        authenticated: true,
        role: "seller",
        idleExpired: true,
      }),
    ).toBeNull();
  });

  it("/auth/confirm is reachable with no session at all (recovery/email-change links)", () => {
    expect(resolveRouteGuardRedirect({ pathname: "/auth/confirm", authenticated: false })).toBeNull();
  });

  it("/auth/confirm is reachable even for an idle-expired session (a link opened mid-confirmation)", () => {
    expect(
      resolveRouteGuardRedirect({
        pathname: "/auth/confirm",
        authenticated: true,
        role: "seller",
        idleExpired: true,
      }),
    ).toBeNull();
  });
});
