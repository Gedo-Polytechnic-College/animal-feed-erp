// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIdleTimer } from "./use-idle-timer";

describe("useIdleTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("SH-17: becomes idle after the configured number of minutes of inactivity", () => {
    // A short value, not 15 real minutes: 0.01 minutes = 600ms.
    const { result } = renderHook(() => useIdleTimer(0.01));

    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(result.current).toBe(true);
  });

  it("resets the countdown on activity, so it doesn't go idle while active", () => {
    const { result } = renderHook(() => useIdleTimer(0.01)); // 600ms

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event("mousedown"));
    });

    // 400ms since the reset: still well under the 600ms timeout.
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current).toBe(false);

    // Now 600ms since the reset, with no further activity: idle.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe(true);
  });

  it("actually uses the minutes value it's given, not a hard-coded duration", () => {
    // Proves the hook is driven by its parameter -- in the app, that
    // parameter is settings.idleTimeoutMinutes (lib/settings.ts), read
    // from the database rather than hard-coded, per spec section 16.
    const { result } = renderHook(() => useIdleTimer(0.02)); // 1200ms

    act(() => {
      vi.advanceTimersByTime(600); // would have fired already at 0.01 minutes
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(600); // now at 1200ms total
    });
    expect(result.current).toBe(true);
  });
});
