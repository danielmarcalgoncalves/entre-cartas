"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import AuthSessionLoadingScreen from "@/components/auth/AuthSessionLoadingScreen";
import {
  APP_ENTRY_LOADING_FAIL_EVENT,
  APP_ENTRY_LOADING_START_EVENT,
  createInitialLoadingSnapshot,
  createLoadingScreenController,
  isAppReadyForReveal,
  isPublicEntryRoute,
  isResetPasswordUrl,
  shouldTriggerOnInternalNavigation,
  type LoadingControllerSnapshot,
  type LoadingEntryKind,
} from "@/lib/loading-screen-controller";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface GuestEntryCallbacks {
  onComplete?: () => void;
}

interface AppLoadingContextValue {
  isLoadingOverlayActive: boolean;
  phase: LoadingControllerSnapshot["phase"];
  beginAuthEntry: (kind?: LoadingEntryKind) => void;
  failAuthEntry: (reason?: string) => void;
  beginGuestEntry: (callbacks?: GuestEntryCallbacks) => void;
  markGuestTargetMounted: () => void;
  cancelGuestEntry: () => void;
}

const AppLoadingContext = createContext<AppLoadingContextValue>({
  isLoadingOverlayActive: false,
  phase: "idle",
  beginAuthEntry: () => {},
  failAuthEntry: () => {},
  beginGuestEntry: () => {},
  markGuestTargetMounted: () => {},
  cancelGuestEntry: () => {},
});

function readPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function resolveAriaLabel(entryKind: LoadingEntryKind | null): string {
  switch (entryKind) {
    case "session-restore":
      return "Restoring your Between Letters session";
    case "login":
    case "oauth":
      return "Signing in to Between Letters";
    case "register":
      return "Preparing your Between Letters journal";
    case "guest":
      return "Opening Between Letters";
    default:
      return "Opening Between Letters";
  }
}

export function AppLoadingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { user, loading: authLoading, restoringSession } = useAuth();

  const [snapshot, setSnapshot] = useState<LoadingControllerSnapshot>(
    createInitialLoadingSnapshot
  );
  const [guestTargetMounted, setGuestTargetMounted] = useState(false);

  const hasCompletedAuthEntryRef = useRef(false);
  const startedOnPublicRouteRef = useRef(false);
  const prevUserIdRef = useRef<number | null>(null);
  const guestCallbacksRef = useRef<GuestEntryCallbacks | null>(null);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const controllerRef = useRef<ReturnType<typeof createLoadingScreenController> | null>(
    null
  );
  if (!controllerRef.current) {
    controllerRef.current = createLoadingScreenController({
      onChange: (next) => {
        setSnapshot(next);
      },
      onComplete: (finalSnapshot) => {
        if (finalSnapshot.entryKind === "guest") {
          const cb = guestCallbacksRef.current?.onComplete;
          guestCallbacksRef.current = null;
          setGuestTargetMounted(false);
          cb?.();
        } else {
          hasCompletedAuthEntryRef.current = true;
        }
      },
      onAbort: (abortedSnapshot) => {
        if (abortedSnapshot.entryKind === "guest") {
          guestCallbacksRef.current = null;
          setGuestTargetMounted(false);
        }
      },
    });
  }

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.destroy();
    };
  }, []);

  const beginAuthEntry = useCallback((kind: LoadingEntryKind = "login") => {
    const controller = controllerRef.current;
    if (!controller) return;
    startedOnPublicRouteRef.current = isPublicEntryRoute(pathnameRef.current);
    guestCallbacksRef.current = null;
    setGuestTargetMounted(false);
    controller.start({
      kind,
      reducedMotion: readPrefersReducedMotion(),
      initialReady: false,
    });
  }, []);

  const failAuthEntry = useCallback((reason = "auth-failed") => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (controller.getSnapshot().entryKind !== "guest") {
      controller.fail(reason);
    }
  }, []);

  const beginGuestEntry = useCallback((callbacks?: GuestEntryCallbacks) => {
    const controller = controllerRef.current;
    if (!controller) return;
    startedOnPublicRouteRef.current = false;
    guestCallbacksRef.current = callbacks ?? null;
    setGuestTargetMounted(false);
    controller.start({
      kind: "guest",
      reducedMotion: readPrefersReducedMotion(),
      initialReady: false,
    });
  }, []);

  const markGuestTargetMounted = useCallback(() => {
    setGuestTargetMounted(true);
  }, []);

  const cancelGuestEntry = useCallback(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (
      controller.isVisible() &&
      controller.getSnapshot().entryKind === "guest"
    ) {
      controller.fail("guest-entry-cancelled");
    }
  }, []);

  // Listen to explicit auth entry lifecycle events dispatched from useAuth
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleAuthStart = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: LoadingEntryKind }>).detail;
      beginAuthEntry(detail?.kind ?? "login");
    };

    const handleAuthFail = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string }>).detail;
      failAuthEntry(detail?.reason ?? "auth-failed");
    };

    window.addEventListener(APP_ENTRY_LOADING_START_EVENT, handleAuthStart);
    window.addEventListener(APP_ENTRY_LOADING_FAIL_EVENT, handleAuthFail);
    return () => {
      window.removeEventListener(APP_ENTRY_LOADING_START_EVENT, handleAuthStart);
      window.removeEventListener(APP_ENTRY_LOADING_FAIL_EVENT, handleAuthFail);
    };
  }, [beginAuthEntry, failAuthEntry]);

  // Reset completed-entry marker on logout so a future login runs the reveal again
  useEffect(() => {
    const currentUserId = user?.id ?? null;
    if (prevUserIdRef.current !== null && currentUserId === null && !authLoading) {
      hasCompletedAuthEntryRef.current = false;
    }
    prevUserIdRef.current = currentUserId;
  }, [user?.id, authLoading]);

  // Trigger immediately on mount/session restoration before paint when a session exists
  useIsomorphicLayoutEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (typeof window !== "undefined") {
      if (isResetPasswordUrl(pathname, window.location.search)) {
        return;
      }
    }

    if (restoringSession && !hasCompletedAuthEntryRef.current && !controller.isVisible()) {
      startedOnPublicRouteRef.current = isPublicEntryRoute(pathname);
      controller.start({
        kind: "session-restore",
        reducedMotion: readPrefersReducedMotion(),
        initialReady: false,
      });
    }
  }, [restoringSession, pathname]);

  // Also trigger when session resolves with an authenticated user without a stored hint
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (typeof window !== "undefined") {
      if (isResetPasswordUrl(pathname, window.location.search)) {
        return;
      }
    }

    const shouldTrigger = shouldTriggerOnInternalNavigation({
      hasCompletedEntry: hasCompletedAuthEntryRef.current,
      isAuthenticated: !authLoading && Boolean(user),
      isEntryAction: false,
    });

    if (shouldTrigger && !controller.isVisible()) {
      startedOnPublicRouteRef.current = isPublicEntryRoute(pathname);
      controller.start({
        kind: "session-restore",
        reducedMotion: readPrefersReducedMotion(),
        initialReady: false,
      });
    }
  }, [authLoading, user, pathname]);

  // Synchronize controller readiness with actual app state & destination mount
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !snapshot.isVisible || !snapshot.entryKind) return;

    // 1. Handle failed / unauthenticated session during an auth-backed loading cycle
    //    OAuth handles explicit resolution via failAuthEntry when refreshUser() finishes.
    if (
      snapshot.entryKind !== "guest" &&
      snapshot.entryKind !== "oauth" &&
      !authLoading &&
      !user
    ) {
      if (isPublicEntryRoute(pathname)) {
        controller.fail("unauthenticated");
        return;
      }
      const fallbackTimer = window.setTimeout(() => {
        if (controller.isVisible() && controller.getSnapshot().entryKind !== "guest") {
          controller.fail("unauthenticated");
        }
      }, 900);
      return () => window.clearTimeout(fallbackTimer);
    }

    // 2. Check genuine readiness for reveal
    const ready = isAppReadyForReveal({
      authLoading,
      hasUser: Boolean(user),
      pathname,
      startedOnPublicRoute: startedOnPublicRouteRef.current,
      entryKind: snapshot.entryKind,
      targetMounted: snapshot.entryKind === "guest" ? guestTargetMounted : true,
    });

    if (!ready || snapshot.appReady) return;

    // Wait two animation frames so the underlying destination view commits and paints
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        controller.setAppReady(true);
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [
    snapshot.isVisible,
    snapshot.entryKind,
    snapshot.appReady,
    authLoading,
    user,
    pathname,
    guestTargetMounted,
  ]);

  // Lock body scroll only while overlay is visible
  useEffect(() => {
    if (!snapshot.isVisible || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [snapshot.isVisible]);

  const contextValue = useMemo<AppLoadingContextValue>(
    () => ({
      isLoadingOverlayActive: snapshot.isVisible,
      phase: snapshot.phase,
      beginAuthEntry,
      failAuthEntry,
      beginGuestEntry,
      markGuestTargetMounted,
      cancelGuestEntry,
    }),
    [
      snapshot.isVisible,
      snapshot.phase,
      beginAuthEntry,
      failAuthEntry,
      beginGuestEntry,
      markGuestTargetMounted,
      cancelGuestEntry,
    ]
  );

  return (
    <AppLoadingContext.Provider value={contextValue}>
      <div
        className="bl-app-shell-underlay"
        aria-busy={snapshot.isVisible ? "true" : undefined}
      >
        {children}
      </div>

      {snapshot.isVisible && (
        <AuthSessionLoadingScreen
          phase={snapshot.phase}
          reducedMotion={snapshot.reducedMotion}
          ariaLabel={resolveAriaLabel(snapshot.entryKind)}
        />
      )}
    </AppLoadingContext.Provider>
  );
}

export function useAppLoading() {
  return useContext(AppLoadingContext);
}

export default AppLoadingProvider;
