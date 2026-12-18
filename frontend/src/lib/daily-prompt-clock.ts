import { getMsUntilNextUtcMidnight } from "./prompts";

/**
 * Computes `serverUtcMs - clientNowMs` so all clients derive the same
 * authoritative UTC instant regardless of local clock skew.
 */
export function computeServerClockOffset(
  serverUtcIso: string,
  clientNowMs: number = Date.now()
): number {
  if (typeof serverUtcIso !== "string" || !serverUtcIso.trim()) return 0;
  const parsed = Date.parse(serverUtcIso);
  if (!Number.isFinite(parsed)) return 0;
  return parsed - clientNowMs;
}

/**
 * Returns the authoritative UTC instant adjusted by the server clock offset.
 */
export function getAuthoritativeUtcNow(
  offsetMs: number = 0,
  clientNowMs: number = Date.now()
): Date {
  const safeOffset = Number.isFinite(offsetMs) ? offsetMs : 0;
  return new Date(clientNowMs + safeOffset);
}

export interface ScheduleUtcRefreshParams {
  getNow: () => Date;
  onBoundary: () => void;
  bufferMs?: number;
  setTimeoutFn?: (
    callback: () => void,
    ms: number
  ) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

const MAX_TIMER_DELAY_MS = 2_147_483_647;

/**
 * Schedules a one-shot timeout aligned to the next UTC midnight boundary and
 * automatically re-arms after firing so an open tab refreshes every 24 hours.
 */
export function scheduleNextUtcMidnightRefresh({
  getNow,
  onBoundary,
  bufferMs = 150,
  setTimeoutFn = (cb, ms) => globalThis.setTimeout(cb, ms),
  clearTimeoutFn = (id) => globalThis.clearTimeout(id),
}: ScheduleUtcRefreshParams): () => void {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const arm = () => {
    if (disposed) return;
    const now = getNow();
    const msRemaining = getMsUntilNextUtcMidnight(now);
    const rawDelay = msRemaining + Math.max(0, bufferMs);
    const delay = Math.min(MAX_TIMER_DELAY_MS, Math.max(100, rawDelay));

    timerId = setTimeoutFn(() => {
      timerId = null;
      if (disposed) return;
      onBoundary();
      arm();
    }, delay);
  };

  arm();

  return () => {
    disposed = true;
    if (timerId !== null) {
      clearTimeoutFn(timerId);
      timerId = null;
    }
  };
}
