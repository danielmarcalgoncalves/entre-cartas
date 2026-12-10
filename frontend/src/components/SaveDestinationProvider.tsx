"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/services/api";
import { SESSION_CLEARED_EVENT } from "@/lib/journal-storage";
import {
  LIKED_HEART_HIGHLIGHT_DURATION_MS,
  LIKED_HEART_WIGGLE_DURATION_MS,
} from "@/lib/liked-pages";
import {
  COLLECTION_HIGHLIGHT_DURATION,
  COLLECTION_WIGGLE_DURATION,
  DEFAULT_SAVE_ANIMATION_STATE,
  PARTICLE_FLIGHT_DURATION,
  SAVE_ERROR_NOTIFICATION_DURATION,
  SAVE_NOTIFICATION_DURATION,
  SIDEBAR_OPEN_DELAY,
  buildSaveSuccessMessage,
  computeCurvedFlightPoint,
  createPausableTimer,
  decideSaveAnimationMode,
  evaluateCubicBezierEase,
  getRectCenter,
  isRectVisibleInViewport,
  loadCachedSaveAnimationState,
  mergeSaveAnimationStates,
  normalizeSaveAnimationState,
  saveCachedSaveAnimationState,
  type MyCollectionSaveAnimationState,
  type PausableTimer,
  type Point2D,
  type SaveAnimationContext,
  type SaveContentType,
} from "@/lib/save-destination-animation";

export interface MyCollectionReactionState {
  highlighted: boolean;
  wiggling: boolean;
  reduced: boolean;
  token: number;
}

export interface MyCollectionTargetRegistration {
  getLinkElement: () => HTMLAnchorElement | null;
  getHeaderElement: () => HTMLElement | null;
  isSidebarExpanded: () => boolean;
  openSidebar: () => void;
}

export interface TriggerPersistedSaveFeedbackParams {
  context: SaveAnimationContext;
  contentType: SaveContentType;
  journalId?: string | null;
  journalName?: string | null;
  sourceOrigin?: Point2D | null;
  sourceButtonRef?: React.RefObject<HTMLElement | null>;
}

interface SaveToastState {
  id: number;
  type: "success" | "error";
  message: string;
}

interface SaveDestinationContextValue {
  myCollectionReaction: MyCollectionReactionState;
  likedPagesReaction: MyCollectionReactionState;
  registerMyCollectionTarget: (
    target: MyCollectionTargetRegistration
  ) => () => void;
  captureSaveOrigin: (element: HTMLElement | null) => Point2D | null;
  triggerPersistedSaveFeedback: (
    params: TriggerPersistedSaveFeedbackParams
  ) => void;
  triggerLikedPagesFeedback: () => void;
  showSaveErrorToast: (message: string) => void;
  clearSaveToast: () => void;
}

const IDLE_REACTION_STATE: MyCollectionReactionState = {
  highlighted: false,
  wiggling: false,
  reduced: false,
  token: 0,
};

const SaveDestinationContext = createContext<SaveDestinationContextValue>({
  myCollectionReaction: IDLE_REACTION_STATE,
  likedPagesReaction: IDLE_REACTION_STATE,
  registerMyCollectionTarget: () => () => {},
  captureSaveOrigin: () => null,
  triggerPersistedSaveFeedback: () => {},
  triggerLikedPagesFeedback: () => {},
  showSaveErrorToast: () => {},
  clearSaveToast: () => {},
});

export function SaveDestinationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user, patchUserUiPreferences } = useAuth();
  const userIdRef = useRef<number | null>(user?.id ?? null);
  userIdRef.current = user?.id ?? null;

  const seenStateRef = useRef<MyCollectionSaveAnimationState>({
    ...DEFAULT_SAVE_ANIMATION_STATE,
  });
  const targetRef = useRef<MyCollectionTargetRegistration | null>(null);

  const [myCollectionReaction, setMyCollectionReaction] =
    useState<MyCollectionReactionState>(IDLE_REACTION_STATE);
  const [likedPagesReaction, setLikedPagesReaction] =
    useState<MyCollectionReactionState>(IDLE_REACTION_STATE);
  const [toast, setToast] = useState<SaveToastState | null>(null);

  const activeRafRef = useRef<number | null>(null);
  const activeParticleRef = useRef<HTMLDivElement | null>(null);
  const activeTimersRef = useRef<number[]>([]);
  const highlightTimerRef = useRef<number | null>(null);
  const wiggleTimerRef = useRef<number | null>(null);
  const wiggleRafRef = useRef<number | null>(null);
  const likedHighlightTimerRef = useRef<number | null>(null);
  const likedWiggleTimerRef = useRef<number | null>(null);
  const likedWiggleRafRef = useRef<number | null>(null);
  const toastTimerRef = useRef<PausableTimer>(createPausableTimer());
  const activeToastIdRef = useRef<number | null>(null);
  const isToastHoveredRef = useRef<boolean>(false);
  const lastTriggerRef = useRef<{ key: string; at: number }>({
    key: "",
    at: 0,
  });
  const pendingPersistRef = useRef<Partial<MyCollectionSaveAnimationState>>({});

  const clearFlightAnimation = useCallback(() => {
    if (activeRafRef.current !== null) {
      window.cancelAnimationFrame(activeRafRef.current);
      activeRafRef.current = null;
    }
    for (const timerId of activeTimersRef.current) {
      window.clearTimeout(timerId);
    }
    activeTimersRef.current = [];
    if (activeParticleRef.current) {
      activeParticleRef.current.remove();
      activeParticleRef.current = null;
    }
  }, []);

  const clearReactionTimers = useCallback(() => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (wiggleTimerRef.current !== null) {
      window.clearTimeout(wiggleTimerRef.current);
      wiggleTimerRef.current = null;
    }
    if (wiggleRafRef.current !== null) {
      window.cancelAnimationFrame(wiggleRafRef.current);
      wiggleRafRef.current = null;
    }
  }, []);

  const clearLikedReactionTimers = useCallback(() => {
    if (likedHighlightTimerRef.current !== null) {
      window.clearTimeout(likedHighlightTimerRef.current);
      likedHighlightTimerRef.current = null;
    }
    if (likedWiggleTimerRef.current !== null) {
      window.clearTimeout(likedWiggleTimerRef.current);
      likedWiggleTimerRef.current = null;
    }
    if (likedWiggleRafRef.current !== null) {
      window.cancelAnimationFrame(likedWiggleRafRef.current);
      likedWiggleRafRef.current = null;
    }
  }, []);

  const clearSaveToast = useCallback(() => {
    activeToastIdRef.current = null;
    isToastHoveredRef.current = false;
    toastTimerRef.current.cancel();
    setToast(null);
  }, []);

  const showToast = useCallback(
    (type: "success" | "error", message: string) => {
      toastTimerRef.current.cancel();
      const nextId = Date.now() + Math.floor(Math.random() * 1000);
      activeToastIdRef.current = nextId;
      setToast({ id: nextId, type, message });

      const duration =
        type === "error"
          ? SAVE_ERROR_NOTIFICATION_DURATION
          : SAVE_NOTIFICATION_DURATION;

      toastTimerRef.current.start(duration, () => {
        if (activeToastIdRef.current !== nextId) return;
        activeToastIdRef.current = null;
        isToastHoveredRef.current = false;
        setToast(null);
      });

      if (isToastHoveredRef.current) {
        toastTimerRef.current.pause();
      }
    },
    []
  );

  // Hydrate independent first-save markers per authenticated user; wipe completely on logout/guest
  useEffect(() => {
    if (!user?.id) {
      seenStateRef.current = { ...DEFAULT_SAVE_ANIMATION_STATE };
      pendingPersistRef.current = {};
      clearFlightAnimation();
      clearReactionTimers();
      clearLikedReactionTimers();
      clearSaveToast();
      setMyCollectionReaction(IDLE_REACTION_STATE);
      setLikedPagesReaction(IDLE_REACTION_STATE);
      return;
    }

    const fromBackend = normalizeSaveAnimationState(
      user.ui_preferences?.myCollectionSaveAnimation
    );
    const fromCache = loadCachedSaveAnimationState(user.id);
    const merged = mergeSaveAnimationStates(
      mergeSaveAnimationStates(fromBackend, fromCache),
      normalizeSaveAnimationState(pendingPersistRef.current)
    );
    seenStateRef.current = merged;
    saveCachedSaveAnimationState(user.id, merged);
  }, [
    user?.id,
    user?.ui_preferences,
    clearFlightAnimation,
    clearReactionTimers,
    clearLikedReactionTimers,
    clearSaveToast,
  ]);

  // Reset transient animation state on session clear
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onSessionCleared = () => {
      seenStateRef.current = { ...DEFAULT_SAVE_ANIMATION_STATE };
      pendingPersistRef.current = {};
      clearFlightAnimation();
      clearReactionTimers();
      clearLikedReactionTimers();
      clearSaveToast();
      setMyCollectionReaction(IDLE_REACTION_STATE);
      setLikedPagesReaction(IDLE_REACTION_STATE);
    };
    window.addEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
    return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
    };
  }, [clearFlightAnimation, clearReactionTimers, clearLikedReactionTimers, clearSaveToast]);

  // Cancel any in-flight particle cleanly on route navigation
  useEffect(() => {
    clearFlightAnimation();
  }, [pathname, clearFlightAnimation]);

  // Cleanup everything on unmount
  useEffect(() => {
    const timer = toastTimerRef.current;
    return () => {
      clearFlightAnimation();
      clearReactionTimers();
      clearLikedReactionTimers();
      timer.cancel();
    };
  }, [clearFlightAnimation, clearReactionTimers, clearLikedReactionTimers]);

  const registerMyCollectionTarget = useCallback(
    (target: MyCollectionTargetRegistration) => {
      targetRef.current = target;
      return () => {
        if (targetRef.current === target) {
          targetRef.current = null;
        }
      };
    },
    []
  );

  const captureSaveOrigin = useCallback(
    (element: HTMLElement | null): Point2D | null => {
      if (!element) return null;
      return getRectCenter(element.getBoundingClientRect());
    },
    []
  );

  const triggerMyCollectionReaction = useCallback(
    (kind: "full" | "reduced") => {
      clearReactionTimers();
      const isReduced = kind === "reduced";

      setMyCollectionReaction((prev) => ({
        highlighted: true,
        wiggling: false,
        reduced: isReduced,
        token: prev.token,
      }));

      if (!isReduced) {
        wiggleRafRef.current = window.requestAnimationFrame(() => {
          wiggleRafRef.current = null;
          setMyCollectionReaction((prev) => ({
            ...prev,
            highlighted: true,
            wiggling: true,
            reduced: false,
            token: prev.token + 1,
          }));
        });

        wiggleTimerRef.current = window.setTimeout(() => {
          wiggleTimerRef.current = null;
          setMyCollectionReaction((prev) => ({
            ...prev,
            wiggling: false,
          }));
        }, COLLECTION_WIGGLE_DURATION);
      }

      highlightTimerRef.current = window.setTimeout(() => {
        highlightTimerRef.current = null;
        setMyCollectionReaction((prev) => ({
          highlighted: false,
          wiggling: false,
          reduced: false,
          token: prev.token,
        }));
      }, COLLECTION_HIGHLIGHT_DURATION);
    },
    [clearReactionTimers]
  );

  const canRevealDesktopSidebar = useCallback((): boolean => {
    if (typeof window === "undefined") return false;
    const target = targetRef.current;
    const headerEl = target?.getHeaderElement();
    if (!headerEl) return false;
    const computed = window.getComputedStyle(headerEl);
    if (computed.display === "none" || computed.visibility === "hidden") {
      return false;
    }
    return window.innerWidth > 768;
  }, []);

  const persistSeenMarker = useCallback(
    (uid: number, context: SaveAnimationContext) => {
      const nextState: MyCollectionSaveAnimationState = {
        ...seenStateRef.current,
        [context]: true,
      };
      seenStateRef.current = nextState;
      pendingPersistRef.current = {
        ...pendingPersistRef.current,
        [context]: true,
      };
      saveCachedSaveAnimationState(uid, nextState);
      patchUserUiPreferences({ [context]: true });

      api.profile
        .update({ myCollectionSaveAnimation: { [context]: true } })
        .then(() => {
          if (userIdRef.current === uid) {
            delete pendingPersistRef.current[context];
          }
        })
        .catch(() => {
          // Local user-scoped cache + in-memory state already retain completion;
          // failed remote sync will not replay during this session.
        });
    },
    [patchUserUiPreferences]
  );

  const triggerPersistedSaveFeedback = useCallback(
    ({
      context,
      contentType,
      journalId,
      journalName,
      sourceOrigin,
      sourceButtonRef,
    }: TriggerPersistedSaveFeedbackParams) => {
      const uid = userIdRef.current;
      // Guest / unauthenticated sessions never receive persisted My Collection save feedback/animation
      if (!uid || typeof window === "undefined") {
        return;
      }

      const now = Date.now();
      const dedupeKey = `${uid}:${context}:${contentType}:${journalId || ""}`;
      if (
        lastTriggerRef.current.key === dedupeKey &&
        now - lastTriggerRef.current.at < 140
      ) {
        return;
      }
      lastTriggerRef.current = { key: dedupeKey, at: now };

      const prefersReducedMotion = Boolean(
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      );
      const mode = decideSaveAnimationMode({
        isAuthenticated: true,
        isGuestMode: false,
        context,
        state: seenStateRef.current,
        prefersReducedMotion,
      });

      const message = buildSaveSuccessMessage(contentType, journalName);
      showToast("success", message);

      const target = targetRef.current;

      if (mode === "subsequent-highlight" || mode === "subsequent-reduced") {
        const linkEl = target?.getLinkElement();
        const linkRect = linkEl?.getBoundingClientRect();
        if (
          isRectVisibleInViewport(
            linkRect,
            window.innerWidth,
            window.innerHeight
          )
        ) {
          triggerMyCollectionReaction(
            mode === "subsequent-reduced" ? "reduced" : "full"
          );
        }
        return;
      }

      if (mode === "none") {
        return;
      }

      // First successful save in this independent context: mark immediately to prevent duplicates
      persistSeenMarker(uid, context);
      clearFlightAnimation();

      if (mode === "first-reduced") {
        if (target && !target.isSidebarExpanded() && canRevealDesktopSidebar()) {
          target.openSidebar();
        }
        const timerId = window.setTimeout(() => {
          const linkRect = targetRef.current
            ?.getLinkElement()
            ?.getBoundingClientRect();
          if (
            isRectVisibleInViewport(
              linkRect,
              window.innerWidth,
              window.innerHeight
            )
          ) {
            triggerMyCollectionReaction("reduced");
          }
        }, 120);
        activeTimersRef.current.push(timerId);
        return;
      }

      // Full first-save particle flight: continuous 2000ms travel + 2000ms arrival highlight
      const origin =
        sourceOrigin ||
        captureSaveOrigin(sourceButtonRef?.current ?? null);

      const sidebarCanOpen = canRevealDesktopSidebar();
      if (!origin || !target?.getLinkElement()) {
        const linkRect = target?.getLinkElement()?.getBoundingClientRect();
        if (
          isRectVisibleInViewport(
            linkRect,
            window.innerWidth,
            window.innerHeight
          )
        ) {
          triggerMyCollectionReaction("full");
        }
        return;
      }

      // Phase 1 (0ms): Spawn temporary fixed particle at exact Save button center
      const particle = document.createElement("div");
      particle.className = "bl-save-flight-particle";
      particle.setAttribute("aria-hidden", "true");
      particle.style.transform = `translate3d(${origin.x - 7}px, ${origin.y - 7}px, 0) scale(0.55)`;
      particle.style.opacity = "0";
      document.body.appendChild(particle);
      activeParticleRef.current = particle;

      // Phase 2 (~60ms): Expand the real application submenu if currently collapsed
      if (!target.isSidebarExpanded() && sidebarCanOpen) {
        const openTimer = window.setTimeout(() => {
          targetRef.current?.openSidebar();
        }, SIDEBAR_OPEN_DELAY);
        activeTimersRef.current.push(openTimer);
      }

      const startTime = performance.now();

      const step = (nowTs: number) => {
        if (activeParticleRef.current !== particle) return;
        const elapsed = nowTs - startTime;
        const rawProgress = Math.min(
          1,
          Math.max(0, elapsed / PARTICLE_FLIGHT_DURATION)
        );
        const eased = evaluateCubicBezierEase(rawProgress);

        const destEl = targetRef.current?.getLinkElement();
        const destRect = destEl?.getBoundingClientRect();
        const destCenter = getRectCenter(destRect);

        if (
          !destCenter ||
          !isRectVisibleInViewport(
            destRect,
            window.innerWidth,
            window.innerHeight
          )
        ) {
          particle.remove();
          if (activeParticleRef.current === particle) {
            activeParticleRef.current = null;
          }
          activeRafRef.current = null;
          return;
        }

        // Continuous curved parabolic flight from t = 0ms to 2000ms
        const pos = computeCurvedFlightPoint(origin, destCenter, eased);

        const entryProgress = Math.min(1, elapsed / 120);
        const growScale = 0.55 + 0.45 * entryProgress;
        const arrivalTaper =
          rawProgress > 0.75 ? 1 - 0.28 * ((rawProgress - 0.75) / 0.25) : 1;
        const flightScale = growScale * arrivalTaper;

        const fadeIn = Math.min(1, elapsed / 80);
        const fadeOut =
          rawProgress > 0.94 ? Math.max(0, 1 - (rawProgress - 0.94) / 0.06) : 1;
        const opacity = Math.min(fadeIn, fadeOut);

        particle.style.transform = `translate3d(${(pos.x - 7).toFixed(2)}px, ${(pos.y - 7).toFixed(2)}px, 0) scale(${flightScale.toFixed(3)})`;
        particle.style.opacity = opacity.toFixed(3);

        if (rawProgress < 1) {
          activeRafRef.current = window.requestAnimationFrame(step);
          return;
        }

        // Phase 4 (2000ms): Remove particle and hold My Collection highlight for 2000ms
        particle.remove();
        if (activeParticleRef.current === particle) {
          activeParticleRef.current = null;
        }
        activeRafRef.current = null;
        triggerMyCollectionReaction("full");
      };

      activeRafRef.current = window.requestAnimationFrame(step);
    },
    [
      canRevealDesktopSidebar,
      captureSaveOrigin,
      clearFlightAnimation,
      persistSeenMarker,
      showToast,
      triggerMyCollectionReaction,
    ]
  );

  const triggerLikedPagesFeedback = useCallback(() => {
    const uid = userIdRef.current;
    if (!uid || typeof window === "undefined") {
      return;
    }

    clearLikedReactionTimers();
    const isReduced = Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    );

    setLikedPagesReaction((prev) => ({
      highlighted: true,
      wiggling: false,
      reduced: isReduced,
      token: prev.token,
    }));

    if (!isReduced) {
      likedWiggleRafRef.current = window.requestAnimationFrame(() => {
        likedWiggleRafRef.current = null;
        setLikedPagesReaction((prev) => ({
          ...prev,
          highlighted: true,
          wiggling: true,
          reduced: false,
          token: prev.token + 1,
        }));
      });

      likedWiggleTimerRef.current = window.setTimeout(() => {
        likedWiggleTimerRef.current = null;
        setLikedPagesReaction((prev) => ({
          ...prev,
          wiggling: false,
        }));
      }, LIKED_HEART_WIGGLE_DURATION_MS);
    }

    likedHighlightTimerRef.current = window.setTimeout(() => {
      likedHighlightTimerRef.current = null;
      setLikedPagesReaction((prev) => ({
        highlighted: false,
        wiggling: false,
        reduced: false,
        token: prev.token,
      }));
    }, LIKED_HEART_HIGHLIGHT_DURATION_MS);
  }, [clearLikedReactionTimers]);

  const showSaveErrorToast = useCallback(
    (message: string) => {
      const trimmed = (message || "").trim();
      if (!trimmed) return;
      showToast("error", trimmed);
    },
    [showToast]
  );

  const value = useMemo<SaveDestinationContextValue>(
    () => ({
      myCollectionReaction,
      likedPagesReaction,
      registerMyCollectionTarget,
      captureSaveOrigin,
      triggerPersistedSaveFeedback,
      triggerLikedPagesFeedback,
      showSaveErrorToast,
      clearSaveToast,
    }),
    [
      myCollectionReaction,
      likedPagesReaction,
      registerMyCollectionTarget,
      captureSaveOrigin,
      triggerPersistedSaveFeedback,
      triggerLikedPagesFeedback,
      showSaveErrorToast,
      clearSaveToast,
    ]
  );

  return (
    <SaveDestinationContext.Provider value={value}>
      {children}
      {toast && (
        <div
          className="bl-save-toast-viewport"
          aria-live={toast.type === "error" ? "assertive" : "polite"}
        >
          <div
            key={toast.id}
            className={`bl-save-toast is-${toast.type}`}
            role={toast.type === "error" ? "alert" : "status"}
            onPointerEnter={(e) => {
              if (e.pointerType === "touch") return;
              isToastHoveredRef.current = true;
              toastTimerRef.current.pause();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "touch") return;
              isToastHoveredRef.current = false;
              toastTimerRef.current.resume();
            }}
          >
            <span className="bl-save-toast__icon" aria-hidden="true">
              {toast.type === "success" ? (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              )}
            </span>
            <span className="bl-save-toast__text">{toast.message}</span>
            <button
              type="button"
              className="bl-save-toast__close"
              onClick={clearSaveToast}
              aria-label="Dismiss notification"
              title="Dismiss"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </SaveDestinationContext.Provider>
  );
}

export function useSaveDestination() {
  return useContext(SaveDestinationContext);
}
