// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NotificationsClient } from "./notifications-client";
import type { Notification } from "@/lib/supabase/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/lib/notifications/actions", () => ({
  markNotificationRead: vi.fn().mockResolvedValue({ ok: true }),
}));

afterEach(cleanup);

function makeNotification(overrides: Partial<Notification>): Notification {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    recipient_id: "22222222-2222-2222-2222-222222222222",
    type: "message",
    reference_type: "sales",
    reference_id: "33333333-3333-3333-3333-333333333333",
    read_at: null,
    created_at: "2026-12-25T00:00:00Z",
    ...overrides,
  } as Notification;
}

describe("NotificationsClient", () => {
  it("renders a known type's own body text", () => {
    const n = makeNotification({ type: "low_stock" });
    render(<NotificationsClient notifications={[n]} hrefByNotificationId={{}} />);

    expect(screen.getByText("app.notificationLowStockBody")).toBeTruthy();
  });

  it("falls back to a generic body and default icon for a type the client doesn't recognize yet, instead of crashing", () => {
    // Simulates a migration that adds a new notifications.type value (the
    // DB column is a plain text CHECK, not a TS-checked enum) landing on
    // production before this client's own deploy catches up.
    const n = makeNotification({ type: "some_future_type" as Notification["type"] });

    expect(() => render(<NotificationsClient notifications={[n]} hrefByNotificationId={{}} />)).not.toThrow();
    expect(screen.getByText("app.notificationGenericBody")).toBeTruthy();
  });
});
