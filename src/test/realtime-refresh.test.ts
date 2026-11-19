import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimitedRefresh } from "@/lib/realtime-refresh";

describe("rate-limited realtime invalidation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("coalesces bursts into one refresh", () => {
    const refresh = vi.fn();
    const gate = createRateLimitedRefresh(refresh, 5_000, 750);
    for (let i = 0; i < 100; i++) gate.notify();
    vi.advanceTimersByTime(749);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    gate.dispose();
  });

  it("limits subsequent refreshes but eventually delivers them", () => {
    const refresh = vi.fn();
    const gate = createRateLimitedRefresh(refresh, 5_000, 750);
    gate.notify();
    vi.advanceTimersByTime(750);
    gate.notify();
    gate.notify();
    vi.advanceTimersByTime(4_999);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    gate.dispose();
  });

  it("cancels queued work on unmount", () => {
    const refresh = vi.fn();
    const gate = createRateLimitedRefresh(refresh);
    gate.notify();
    gate.dispose();
    vi.runAllTimers();
    gate.notify();
    expect(refresh).not.toHaveBeenCalled();
  });
});
