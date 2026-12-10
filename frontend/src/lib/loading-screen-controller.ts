/**
 * Deterministic loading screen choreography and readiness state machine
 * for Between Letters.
 *
 * Enforces:
 * - Minimum 3000ms total cycle across drawing -> hold -> erase -> curtain
 * - Real application readiness gating before signature withdrawal begins
 * - Non-restarting waiting state when initialization exceeds 2100ms
 * - Strict sequential phase boundaries (erase completes before curtain rises)
 * - Clean timer teardown and error abortion without fabricating readiness
 */

export const LOADING_TIMING = {
  DRAW_MS: 1600,
  STAMP_IMPACT_MS: 200,
  MIN_HOLD_MS: 500,
  MIN_BEFORE_ERASE_MS: 2100,
  ERASE_MS: 400,
  CURTAIN_MS: 500,
  MIN_TOTAL_MS: 3000,
  REDUCED_MOTION_MIN_BEFORE_ERASE_MS: 2500,
  REDUCED_MOTION_ERASE_MS: 250,
  REDUCED_MOTION_CURTAIN_MS: 250,
} as const;

export type StampPhase = "hidden" | "stamped" | "erasing";

/**
 * Derives the vintage B.L stamp visual state directly from the single shared
 * loading controller phase so the stamp lands right after signature completion,
 * stays steady across holding/waiting, and withdraws simultaneously on erasure.
 */
export function getStampPhase(phase: LoadingPhase): StampPhase {
  if (phase === "holding" || phase === "waiting") {
    return "stamped";
  }
  if (phase === "erasing" || phase === "curtain") {
    return "erasing";
  }
  return "hidden";
}

export const APP_ENTRY_LOADING_START_EVENT = "entre-cartas:auth-entry-start";
export const APP_ENTRY_LOADING_FAIL_EVENT = "entre-cartas:auth-entry-fail";

export type LoadingPhase =
  | "idle"
  | "drawing"
  | "holding"
  | "waiting"
  | "erasing"
  | "curtain"
  | "complete"
  | "aborted";

export type LoadingEntryKind =
  | "session-restore"
  | "login"
  | "oauth"
  | "register"
  | "guest";

export type LoadingTimerHandle = ReturnType<typeof setTimeout>;

export interface LoadingClock {
  now: () => number;
  setTimeout: (cb: () => void, ms: number) => LoadingTimerHandle;
  clearTimeout: (handle: LoadingTimerHandle) => void;
}

export const defaultLoadingClock: LoadingClock = {
  now: () => Date.now(),
  setTimeout: (cb, ms) => setTimeout(cb, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

export interface LoadingControllerSnapshot {
  phase: LoadingPhase;
  isVisible: boolean;
  isBlockingInteraction: boolean;
  entryKind: LoadingEntryKind | null;
  sessionId: number;
  startedAtMs: number | null;
  appReady: boolean;
  drawCompleted: boolean;
  minHoldCompleted: boolean;
  reducedMotion: boolean;
  errorReason: string | null;
}

export interface StartLoadingOptions {
  kind: LoadingEntryKind;
  reducedMotion?: boolean;
  initialReady?: boolean;
}

export interface LoadingScreenControllerOptions {
  clock?: LoadingClock;
  onChange?: (snapshot: LoadingControllerSnapshot) => void;
  onComplete?: (snapshot: LoadingControllerSnapshot) => void;
  onAbort?: (snapshot: LoadingControllerSnapshot) => void;
}

const ACTIVE_PHASES = new Set<LoadingPhase>([
  "drawing",
  "holding",
  "waiting",
  "erasing",
  "curtain",
]);

function isVisiblePhase(phase: LoadingPhase): boolean {
  return ACTIVE_PHASES.has(phase);
}

export function createInitialLoadingSnapshot(): LoadingControllerSnapshot {
  return {
    phase: "idle",
    isVisible: false,
    isBlockingInteraction: false,
    entryKind: null,
    sessionId: 0,
    startedAtMs: null,
    appReady: false,
    drawCompleted: false,
    minHoldCompleted: false,
    reducedMotion: false,
    errorReason: null,
  };
}

export function createLoadingScreenController(
  options: LoadingScreenControllerOptions = {}
) {
  const clock = options.clock ?? defaultLoadingClock;
  let snapshot: LoadingControllerSnapshot = createInitialLoadingSnapshot();
  let destroyed = false;
  const timers = new Set<LoadingTimerHandle>();

  const clearAllTimers = () => {
    for (const handle of timers) {
      clock.clearTimeout(handle);
    }
    timers.clear();
  };

  const schedule = (ms: number, fn: () => void) => {
    const handle = clock.setTimeout(() => {
      timers.delete(handle);
      if (!destroyed) {
        fn();
      }
    }, ms);
    timers.add(handle);
    return handle;
  };

  const emit = (next: LoadingControllerSnapshot) => {
    snapshot = next;
    if (!destroyed) {
      options.onChange?.(snapshot);
    }
  };

  const beginCurtain = (expectedSessionId: number) => {
    if (destroyed || snapshot.sessionId !== expectedSessionId) return;
    if (snapshot.phase !== "erasing") return;

    emit({
      ...snapshot,
      phase: "curtain",
      isVisible: true,
      isBlockingInteraction: true,
    });

    const curtainDurationMs = snapshot.reducedMotion
      ? LOADING_TIMING.REDUCED_MOTION_CURTAIN_MS
      : LOADING_TIMING.CURTAIN_MS;

    schedule(curtainDurationMs, () => {
      if (snapshot.sessionId !== expectedSessionId || snapshot.phase !== "curtain") {
        return;
      }
      const finalSnapshot: LoadingControllerSnapshot = {
        ...snapshot,
        phase: "complete",
        isVisible: false,
        isBlockingInteraction: false,
      };
      emit(finalSnapshot);
      options.onComplete?.(finalSnapshot);
    });
  };

  const beginErase = (expectedSessionId: number) => {
    if (destroyed || snapshot.sessionId !== expectedSessionId) return;
    if (
      snapshot.phase !== "holding" &&
      snapshot.phase !== "waiting"
    ) {
      return;
    }

    emit({
      ...snapshot,
      phase: "erasing",
      isVisible: true,
      isBlockingInteraction: true,
    });

    const eraseDurationMs = snapshot.reducedMotion
      ? LOADING_TIMING.REDUCED_MOTION_ERASE_MS
      : LOADING_TIMING.ERASE_MS;

    schedule(eraseDurationMs, () => {
      beginCurtain(expectedSessionId);
    });
  };

  const start = ({
    kind,
    reducedMotion = false,
    initialReady = false,
  }: StartLoadingOptions): boolean => {
    if (destroyed) return false;
    if (ACTIVE_PHASES.has(snapshot.phase)) {
      return false;
    }

    clearAllTimers();
    const nextSessionId = snapshot.sessionId + 1;
    const startedAtMs = clock.now();

    if (reducedMotion) {
      emit({
        phase: "holding",
        isVisible: true,
        isBlockingInteraction: true,
        entryKind: kind,
        sessionId: nextSessionId,
        startedAtMs,
        appReady: initialReady,
        drawCompleted: true,
        minHoldCompleted: false,
        reducedMotion: true,
        errorReason: null,
      });

      schedule(LOADING_TIMING.REDUCED_MOTION_MIN_BEFORE_ERASE_MS, () => {
        if (snapshot.sessionId !== nextSessionId || snapshot.phase !== "holding") {
          return;
        }
        if (snapshot.appReady) {
          snapshot = {
            ...snapshot,
            minHoldCompleted: true,
          };
          beginErase(nextSessionId);
        } else {
          emit({
            ...snapshot,
            phase: "waiting",
            isVisible: true,
            isBlockingInteraction: true,
            minHoldCompleted: true,
          });
        }
      });

      return true;
    }

    emit({
      phase: "drawing",
      isVisible: true,
      isBlockingInteraction: true,
      entryKind: kind,
      sessionId: nextSessionId,
      startedAtMs,
      appReady: initialReady,
      drawCompleted: false,
      minHoldCompleted: false,
      reducedMotion: false,
      errorReason: null,
    });

    schedule(LOADING_TIMING.DRAW_MS, () => {
      if (snapshot.sessionId !== nextSessionId || snapshot.phase !== "drawing") {
        return;
      }
      emit({
        ...snapshot,
        phase: "holding",
        isVisible: true,
        isBlockingInteraction: true,
        drawCompleted: true,
      });

      schedule(LOADING_TIMING.MIN_HOLD_MS, () => {
        if (snapshot.sessionId !== nextSessionId || snapshot.phase !== "holding") {
          return;
        }
        if (snapshot.appReady) {
          snapshot = {
            ...snapshot,
            minHoldCompleted: true,
          };
          beginErase(nextSessionId);
        } else {
          emit({
            ...snapshot,
            phase: "waiting",
            isVisible: true,
            isBlockingInteraction: true,
            minHoldCompleted: true,
          });
        }
      });
    });

    return true;
  };

  const setAppReady = (ready: boolean) => {
    if (destroyed || !ACTIVE_PHASES.has(snapshot.phase)) return;
    if (snapshot.phase === "erasing" || snapshot.phase === "curtain") return;
    if (snapshot.appReady === ready) return;

    emit({
      ...snapshot,
      appReady: ready,
    });

    if (ready && snapshot.phase === "waiting" && snapshot.minHoldCompleted) {
      beginErase(snapshot.sessionId);
    }
  };

  const fail = (reason = "initialization-failed") => {
    if (destroyed || !ACTIVE_PHASES.has(snapshot.phase)) return;
    clearAllTimers();
    const abortedSnapshot: LoadingControllerSnapshot = {
      ...snapshot,
      phase: "aborted",
      isVisible: false,
      isBlockingInteraction: false,
      appReady: false,
      errorReason: reason,
    };
    emit(abortedSnapshot);
    options.onAbort?.(abortedSnapshot);
  };

  const reset = () => {
    if (destroyed) return;
    clearAllTimers();
    emit({
      ...createInitialLoadingSnapshot(),
      sessionId: snapshot.sessionId,
    });
  };

  const destroy = () => {
    clearAllTimers();
    destroyed = true;
  };

  const getSnapshot = () => snapshot;

  return {
    start,
    setAppReady,
    fail,
    reset,
    destroy,
    getSnapshot,
    isVisible: () => isVisiblePhase(snapshot.phase),
  };
}

export function isPublicEntryRoute(pathname: string): boolean {
  if (!pathname || pathname === "/") return true;
  return pathname === "/login" || pathname.startsWith("/login/");
}

export function isResetPasswordUrl(pathname: string, search: string): boolean {
  const normalizedPath = pathname || "/";
  if (!normalizedPath.startsWith("/login") && normalizedPath !== "/") {
    return false;
  }
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const mode = params.get("mode");
  const token = params.get("token");
  const oauth = params.get("oauth");
  return mode === "reset" || Boolean(token && oauth !== "success");
}

export interface AppReadinessParams {
  authLoading: boolean;
  hasUser: boolean;
  pathname: string;
  startedOnPublicRoute: boolean;
  entryKind: LoadingEntryKind;
  targetMounted: boolean;
}

export function isAppReadyForReveal({
  authLoading,
  hasUser,
  pathname,
  startedOnPublicRoute,
  entryKind,
  targetMounted,
}: AppReadinessParams): boolean {
  if (!targetMounted) return false;
  if (entryKind === "guest") {
    return true;
  }
  if (authLoading || !hasUser) {
    return false;
  }
  if (startedOnPublicRoute && isPublicEntryRoute(pathname)) {
    return false;
  }
  return true;
}

export interface InternalNavigationTriggerParams {
  hasCompletedEntry: boolean;
  isAuthenticated: boolean;
  isEntryAction: boolean;
}

export function shouldTriggerOnInternalNavigation({
  hasCompletedEntry,
  isAuthenticated,
  isEntryAction,
}: InternalNavigationTriggerParams): boolean {
  if (isEntryAction) return true;
  if (hasCompletedEntry && isAuthenticated) return false;
  return !hasCompletedEntry && isAuthenticated;
}
