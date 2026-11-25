/**
 * Coalesce repeated Supabase Realtime notifications and enforce a minimum gap
 * between refetches. This prevents update bursts from causing request storms.
 */
export function createRateLimitedRefresh(
  refresh: () => void,
  minIntervalMs = 5_000,
  coalesceMs = 750,
) {
  let pending: ReturnType<typeof setTimeout> | null = null;
  let lastRun: number | null = null;
  let closed = false;

  return {
    notify() {
      if (closed || pending !== null) return;
      const cooldown = lastRun === null ? 0 : Math.max(0, lastRun + minIntervalMs - Date.now());
      pending = setTimeout(
        () => {
          pending = null;
          if (closed) return;
          lastRun = Date.now();
          refresh();
        },
        Math.max(coalesceMs, cooldown),
      );
    },
    dispose() {
      closed = true;
      if (pending !== null) clearTimeout(pending);
      pending = null;
    },
  };
}
