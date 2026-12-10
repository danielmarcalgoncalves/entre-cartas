/**
 * Pure state, geometry, timing, and messaging helpers for the
 * Save-to-My-Collection destination cue across Journal Page Edit Mode,
 * Journal Writing Mode, and Journal Cover Edit Mode.
 */

export type SaveAnimationContext =
  | "journalPageEditMode"
  | "journalWritingMode"
  | "journalCoverEditMode";

export type SaveContentType = "page" | "cover";

export type MyCollectionSaveAnimationState = {
  journalPageEditMode: boolean;
  journalWritingMode: boolean;
  journalCoverEditMode: boolean;
};

export interface UserUiPreferences {
  myCollectionSaveAnimation: MyCollectionSaveAnimationState;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type SaveAnimationMode =
  | "none"
  | "first-full"
  | "first-reduced"
  | "subsequent-highlight"
  | "subsequent-reduced";

export const PARTICLE_FLIGHT_DURATION = 2000;
export const COLLECTION_HIGHLIGHT_DURATION = 2000;
export const COLLECTION_WIGGLE_DURATION = 400;
export const SAVE_NOTIFICATION_DURATION = 2000;
export const SAVE_ERROR_NOTIFICATION_DURATION = 4000;
export const SIDEBAR_OPEN_DELAY = 60;

export const DEFAULT_SAVE_ANIMATION_STATE: MyCollectionSaveAnimationState = {
  journalPageEditMode: false,
  journalWritingMode: false,
  journalCoverEditMode: false,
};

export function normalizeSaveAnimationState(
  input: unknown
): MyCollectionSaveAnimationState {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ...DEFAULT_SAVE_ANIMATION_STATE };
  }
  const obj = input as Record<string, unknown>;
  return {
    journalPageEditMode: Boolean(obj.journalPageEditMode),
    journalWritingMode: Boolean(obj.journalWritingMode),
    journalCoverEditMode: Boolean(obj.journalCoverEditMode),
  };
}

export function mergeSaveAnimationStates(
  a: MyCollectionSaveAnimationState,
  b: MyCollectionSaveAnimationState
): MyCollectionSaveAnimationState {
  return {
    journalPageEditMode: Boolean(a.journalPageEditMode || b.journalPageEditMode),
    journalWritingMode: Boolean(a.journalWritingMode || b.journalWritingMode),
    journalCoverEditMode: Boolean(a.journalCoverEditMode || b.journalCoverEditMode),
  };
}

export function buildSaveSuccessMessage(
  contentType: SaveContentType,
  journalName?: string | null
): string {
  const resolvedName = (journalName || "").trim() || "your Journal";
  if (contentType === "cover") {
    return `The cover of ${resolvedName} was saved successfully. You can find your Journal in My Collection.`;
  }
  return `Your page was saved in ${resolvedName}. You can find your Journal in My Collection.`;
}

export function decideSaveAnimationMode(params: {
  isAuthenticated: boolean;
  isGuestMode: boolean;
  context: SaveAnimationContext;
  state: MyCollectionSaveAnimationState;
  prefersReducedMotion: boolean;
}): SaveAnimationMode {
  if (!params.isAuthenticated || params.isGuestMode) {
    return "none";
  }
  const alreadySeen = Boolean(params.state[params.context]);
  if (!alreadySeen) {
    return params.prefersReducedMotion ? "first-reduced" : "first-full";
  }
  return params.prefersReducedMotion ? "subsequent-reduced" : "subsequent-highlight";
}

export function getSaveAnimationStorageKey(userId: number | string): string {
  return `entre-cartas:save-anim:v1:u:${userId}`;
}

export function loadCachedSaveAnimationState(
  userId: number | string
): MyCollectionSaveAnimationState {
  if (typeof window === "undefined" || userId === undefined || userId === null || userId === "") {
    return { ...DEFAULT_SAVE_ANIMATION_STATE };
  }
  try {
    const raw = window.localStorage.getItem(getSaveAnimationStorageKey(userId));
    if (!raw) return { ...DEFAULT_SAVE_ANIMATION_STATE };
    return normalizeSaveAnimationState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SAVE_ANIMATION_STATE };
  }
}

export function saveCachedSaveAnimationState(
  userId: number | string,
  state: MyCollectionSaveAnimationState
): void {
  if (typeof window === "undefined" || userId === undefined || userId === null || userId === "") {
    return;
  }
  try {
    window.localStorage.setItem(
      getSaveAnimationStorageKey(userId),
      JSON.stringify(normalizeSaveAnimationState(state))
    );
  } catch {}
}

export function getRectCenter(rect: RectLike | null | undefined): Point2D | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

export function isRectVisibleInViewport(
  rect: RectLike | null | undefined,
  viewportWidth: number,
  viewportHeight: number
): boolean {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  return (
    rect.right > 0 &&
    rect.left < viewportWidth &&
    rect.bottom > 0 &&
    rect.top < viewportHeight
  );
}

function sampleCubicBezier(p1: number, p2: number, u: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

/**
 * Evaluates cubic-bezier(0.38, 0.04, 0.32, 1) for normalized progress t in [0, 1].
 * Delivers smooth acceleration, continuous mid-flight glide across 2s, and soft arrival.
 */
export function evaluateCubicBezierEase(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;

  let lo = 0;
  let hi = 1;
  let mid = clamped;
  for (let i = 0; i < 18; i++) {
    mid = (lo + hi) * 0.5;
    const x = sampleCubicBezier(0.38, 0.32, mid);
    if (x < clamped) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return sampleCubicBezier(0.04, 1, mid);
}

export interface PausableTimerClock {
  now: () => number;
  setTimeout: (cb: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export interface PausableTimer {
  start: (durationMs: number, onExpire: () => void) => void;
  pause: () => number;
  resume: () => number;
  cancel: () => void;
  getRemainingMs: () => number;
  isPaused: () => boolean;
  isActive: () => boolean;
}

/**
 * Tracks a single countdown whose remaining duration can be paused cleanly
 * (e.g. while hovering a notification) and resumed without resetting to full duration.
 */
export function createPausableTimer(
  customClock?: Partial<PausableTimerClock>
): PausableTimer {
  const clock: PausableTimerClock = {
    now: customClock?.now ?? (() => Date.now()),
    setTimeout:
      customClock?.setTimeout ??
      ((cb, ms) => globalThis.setTimeout(cb, ms)),
    clearTimeout:
      customClock?.clearTimeout ??
      ((handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>)),
  };

  let handle: unknown = null;
  let active = false;
  let paused = false;
  let remainingMs = 0;
  let startedAt = 0;
  let expireCallback: (() => void) | null = null;

  const clearScheduledHandle = () => {
    if (handle !== null) {
      clock.clearTimeout(handle);
      handle = null;
    }
  };

  const fire = () => {
    handle = null;
    active = false;
    paused = false;
    remainingMs = 0;
    const cb = expireCallback;
    expireCallback = null;
    cb?.();
  };

  const scheduleRemaining = () => {
    clearScheduledHandle();
    if (remainingMs <= 0) {
      fire();
      return;
    }
    startedAt = clock.now();
    handle = clock.setTimeout(fire, remainingMs);
  };

  return {
    start(durationMs: number, onExpire: () => void) {
      clearScheduledHandle();
      remainingMs = Math.max(0, durationMs);
      expireCallback = onExpire;
      active = true;
      paused = false;
      scheduleRemaining();
    },

    pause(): number {
      if (!active) return 0;
      if (paused) return remainingMs;
      clearScheduledHandle();
      const elapsed = Math.max(0, clock.now() - startedAt);
      remainingMs = Math.max(0, remainingMs - elapsed);
      paused = true;
      return remainingMs;
    },

    resume(): number {
      if (!active || !paused) return active ? remainingMs : 0;
      paused = false;
      scheduleRemaining();
      return remainingMs;
    },

    cancel() {
      clearScheduledHandle();
      active = false;
      paused = false;
      remainingMs = 0;
      expireCallback = null;
    },

    getRemainingMs(): number {
      if (!active) return 0;
      if (paused) return remainingMs;
      const elapsed = Math.max(0, clock.now() - startedAt);
      return Math.max(0, remainingMs - elapsed);
    },

    isPaused(): boolean {
      return paused;
    },

    isActive(): boolean {
      return active;
    },
  };
}

/**
 * Computes an organic quadratic Bezier point along a gently arched path
 * between origin and destination using an already-eased interpolation value.
 */
export function computeCurvedFlightPoint(
  origin: Point2D,
  destination: Point2D,
  easedT: number
): Point2D {
  const u = Math.min(1, Math.max(0, easedT));
  const dx = destination.x - origin.x;
  const dy = destination.y - origin.y;
  const distance = Math.hypot(dx, dy);
  const lift = Math.min(135, Math.max(44, distance * 0.22));

  const controlPoint: Point2D = {
    x: (origin.x + destination.x) * 0.5,
    y: Math.min(origin.y, destination.y) - lift,
  };

  const inv = 1 - u;
  return {
    x: inv * inv * origin.x + 2 * inv * u * controlPoint.x + u * u * destination.x,
    y: inv * inv * origin.y + 2 * inv * u * controlPoint.y + u * u * destination.y,
  };
}
