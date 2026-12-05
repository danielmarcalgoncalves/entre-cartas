"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/services/api";
import {
  QUICK_NOTE_AUTOSAVE_DEBOUNCE_MS,
  QUICK_NOTE_MAX_CHARS,
  createQuickNotesSyncController,
  normalizeQuickNoteText,
  type QuickNoteSaveStatus,
  type QuickNotesSyncController,
} from "@/lib/quick-notes";
import { SESSION_CLEARED_EVENT } from "@/lib/journal-storage";
import "./quick-notes.css";

interface QuickNotesPadProps {
  userId: number | null;
  isGuest?: boolean;
}

type OpenIntent = "mouse" | "keyboard" | "touch";

export default function QuickNotesPad({ userId, isGuest = false }: QuickNotesPadProps) {
  const isAuthenticatedUser = typeof userId === "number" && userId > 0 && !isGuest;

  const padRef = useRef<HTMLElement>(null);
  const openTriggerRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openIntentRef = useRef<OpenIntent>("mouse");
  const isOpenRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isTextareaReady, setIsTextareaReady] = useState(false);

  const [content, setContent] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveStatus, setSaveStatus] = useState<QuickNoteSaveStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isFlushingOnClose, setIsFlushingOnClose] = useState(false);

  const syncControllerRef = useRef<QuickNotesSyncController | null>(null);

  if (!syncControllerRef.current) {
    syncControllerRef.current = createQuickNotesSyncController({
      saveFn: async (nextContent: string) => {
        await api.quickNotes.save(nextContent);
      },
      clearFn: async () => {
        await api.quickNotes.clear();
      },
      debounceMs: QUICK_NOTE_AUTOSAVE_DEBOUNCE_MS,
      onStatusChange: (snapshot) => {
        setSaveStatus(snapshot.status);
        setErrorMessage(snapshot.errorMessage);
      },
    });
  }

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (openTimerRef.current) {
        clearTimeout(openTimerRef.current);
      }
      syncControllerRef.current?.dispose();
    };
  }, []);

  const fetchAuthenticatedNote = useCallback(
    async (cancelledRef?: { cancelled: boolean }) => {
      if (!isAuthenticatedUser) return;
      setIsLoading(true);
      setLoadFailed(false);
      setErrorMessage(null);

      try {
        const res = await api.quickNotes.get();
        if (cancelledRef?.cancelled) return;
        const loaded = normalizeQuickNoteText(typeof res?.content === "string" ? res.content : "");
        syncControllerRef.current?.reset(loaded);
        setContent(loaded);
        setSaveStatus("idle");
      } catch (err: any) {
        if (cancelledRef?.cancelled) return;
        setLoadFailed(true);
        setSaveStatus("error");
        setErrorMessage(err?.message || "Could not load your saved quick notes.");
      } finally {
        if (!cancelledRef?.cancelled) {
          setIsLoading(false);
        }
      }
    },
    [isAuthenticatedUser]
  );

  // Strict user isolation: clear client state immediately on account change or logout
  useEffect(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }

    setIsOpen(false);
    setIsHovered(false);
    setIsTextareaReady(false);
    setIsConfirmingClear(false);
    setIsClearing(false);
    setIsFlushingOnClose(false);
    setLoadFailed(false);
    setErrorMessage(null);
    setSaveStatus("idle");
    setContent("");
    syncControllerRef.current?.reset("");

    if (!isAuthenticatedUser) {
      setIsLoading(false);
      return;
    }

    const token = { cancelled: false };
    void fetchAuthenticatedNote(token);

    return () => {
      token.cancelled = true;
    };
  }, [isAuthenticatedUser, userId, fetchAuthenticatedNote]);

  // Immediately clear sensitive note text if session is invalidated or cleared
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleSessionWipe = () => {
      syncControllerRef.current?.reset("");
      setContent("");
      setIsOpen(false);
      setIsHovered(false);
      setIsTextareaReady(false);
      setIsConfirmingClear(false);
      setSaveStatus("idle");
      setErrorMessage(null);
      setLoadFailed(false);
    };

    window.addEventListener("entre-cartas:unauthorized", handleSessionWipe);
    window.addEventListener(SESSION_CLEARED_EVENT, handleSessionWipe);
    return () => {
      window.removeEventListener("entre-cartas:unauthorized", handleSessionWipe);
      window.removeEventListener(SESSION_CLEARED_EVENT, handleSessionWipe);
    };
  }, []);

  // Best-effort flush when tab is backgrounded
  useEffect(() => {
    if (!isAuthenticatedUser || typeof document === "undefined") return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && syncControllerRef.current?.hasPendingChanges()) {
        void syncControllerRef.current.flush();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isAuthenticatedUser]);

  const finishOpening = useCallback(() => {
    if (!isOpenRef.current) return;
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    setIsTextareaReady(true);

    // Avoid triggering an unexpected virtual keyboard on touch devices;
    // avoid stealing focus if the user already focused another unrelated control.
    const intent = openIntentRef.current;
    if (intent !== "touch") {
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea || !isOpenRef.current) return;
        const active = document.activeElement;
        const focusIsNeutralOrInside =
          !active ||
          active === document.body ||
          (padRef.current && padRef.current.contains(active));
        if (focusIsNeutralOrInside) {
          textarea.focus({ preventScroll: true });
          const len = textarea.value.length;
          try {
            textarea.setSelectionRange(len, len);
          } catch {}
        }
      });
    }
  }, []);

  const handleOpenPad = (intent: OpenIntent) => {
    if (isOpen) return;
    openIntentRef.current = intent;
    setIsHovered(false);
    setIsTextareaReady(false);
    setIsOpen(true);

    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      openTimerRef.current = setTimeout(finishOpening, 20);
    } else {
      // Fallback ensures textarea activates even if transitionend is skipped
      openTimerRef.current = setTimeout(finishOpening, 600);
    }
  };

  const handlePadTransitionEnd = (e: React.TransitionEvent<HTMLElement>) => {
    if (e.target !== padRef.current || e.propertyName !== "transform") return;
    if (isOpen && !isTextareaReady) {
      finishOpening();
    }
  };

  const collapsePad = useCallback((returnFocusToTrigger = false) => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    setIsTextareaReady(false);
    setIsConfirmingClear(false);
    setIsHovered(false);

    if (
      typeof document !== "undefined" &&
      padRef.current &&
      document.activeElement &&
      padRef.current.contains(document.activeElement)
    ) {
      (document.activeElement as HTMLElement).blur();
    }

    setIsOpen(false);

    if (returnFocusToTrigger) {
      requestAnimationFrame(() => {
        openTriggerRef.current?.focus({ preventScroll: true });
      });
    }
  }, []);

  const handleSaveAndCollapse = async (returnFocusToTrigger = false) => {
    if (isFlushingOnClose || isClearing) return;
    setIsConfirmingClear(false);

    if (!isAuthenticatedUser) {
      collapsePad(returnFocusToTrigger);
      return;
    }

    if (loadFailed) {
      // Do not overwrite unread server state if initial load failed; keep open so user sees status
      return;
    }

    setIsFlushingOnClose(true);
    try {
      const ok = await syncControllerRef.current!.flush();
      if (ok) {
        collapsePad(returnFocusToTrigger);
      }
    } finally {
      setIsFlushingOnClose(false);
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!isOpen || !isTextareaReady || loadFailed || isClearing) return;
    const nextValue = normalizeQuickNoteText(e.target.value);
    setContent(nextValue);

    if (isAuthenticatedUser) {
      syncControllerRef.current?.setContent(nextValue);
    }
  };

  const handleRequestClear = () => {
    if (!isOpen || isClearing || isFlushingOnClose) return;
    if (!content) {
      textareaRef.current?.focus({ preventScroll: true });
      return;
    }
    setIsConfirmingClear(true);
  };

  const handleConfirmClear = async () => {
    if (isClearing) return;
    setIsClearing(true);
    try {
      if (isAuthenticatedUser) {
        const cleared = await syncControllerRef.current!.clearNow();
        if (!cleared) return;
      } else {
        syncControllerRef.current?.reset("");
      }
      setContent("");
      setIsConfirmingClear(false);
      setLoadFailed(false);
      setErrorMessage(null);
      requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true });
      });
    } finally {
      setIsClearing(false);
    }
  };

  const handleHeaderPointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    if (!isOpen && e.pointerType === "mouse") {
      setIsHovered(true);
    }
  };

  const handleHeaderPointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") {
      setIsHovered(false);
    }
  };

  const handlePadKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      if (isConfirmingClear) {
        setIsConfirmingClear(false);
        textareaRef.current?.focus({ preventScroll: true });
      } else {
        void handleSaveAndCollapse(true);
      }
    }
  };

  const statusText = (() => {
    if (!isAuthenticatedUser) return "Guest note";
    if (isLoading) return "Loading…";
    if (saveStatus === "saving" || isFlushingOnClose) return "Saving…";
    if (saveStatus === "saved") return "Saved";
    if (saveStatus === "error") return "Save failed";
    return null;
  })();

  return (
    <aside
      ref={padRef}
      className={`quick-notes-pad ${isOpen ? "is-open" : ""} ${
        isHovered && !isOpen ? "is-hovered" : ""
      }`}
      aria-label="Quick Notes floating notepad"
      onTransitionEnd={handlePadTransitionEnd}
      onKeyDown={handlePadKeyDown}
    >
      <div className="quick-notes-shadow-elevated" aria-hidden="true" />

      <div className="quick-notes-shell">
        <header
          className="quick-notes-header"
          onPointerEnter={handleHeaderPointerEnter}
          onPointerLeave={handleHeaderPointerLeave}
        >
          <span className="quick-notes-grip" aria-hidden="true" />

          {!isOpen && (
            <button
              ref={openTriggerRef}
              type="button"
              className="quick-notes-open-trigger"
              aria-expanded={false}
              aria-controls="desk-quick-notes-body"
              aria-label="Open Quick Notes notepad"
              onPointerDown={(e) => {
                openIntentRef.current =
                  e.pointerType === "touch"
                    ? "touch"
                    : e.pointerType === "pen"
                    ? "touch"
                    : "mouse";
              }}
              onClick={(e) => {
                // detail === 0 indicates keyboard activation (Enter / Space)
                const intent: OpenIntent = e.detail === 0 ? "keyboard" : openIntentRef.current;
                handleOpenPad(intent);
              }}
            />
          )}

          <div className="quick-notes-brand">
            <h2 className="quick-notes-title">Quick Notes</h2>
          </div>

          {!isOpen && (
            <span className="quick-notes-peek-cue" aria-hidden="true">
              Open
            </span>
          )}

          <div className="quick-notes-header-actions" aria-hidden={!isOpen}>
            {statusText && (
              <span
                className={`quick-notes-status ${saveStatus === "error" ? "is-error" : ""}`}
                role="status"
                aria-live="polite"
                title={errorMessage || undefined}
              >
                {statusText}
                {saveStatus === "error" && isAuthenticatedUser && (
                  <button
                    type="button"
                    className="quick-notes-status-retry"
                    onClick={() => {
                      if (loadFailed) {
                        void fetchAuthenticatedNote();
                      } else {
                        void syncControllerRef.current?.retry();
                      }
                    }}
                  >
                    Retry
                  </button>
                )}
              </span>
            )}

            <button
              type="button"
              className="quick-notes-btn quick-notes-btn--clear"
              onClick={handleRequestClear}
              disabled={!isOpen || !content || isClearing || isFlushingOnClose || loadFailed}
              tabIndex={isOpen ? 0 : -1}
              aria-label="Clear Quick Notes page"
              title="Erase page and start fresh"
            >
              Clear
            </button>

            <button
              type="button"
              className="quick-notes-btn quick-notes-btn--save"
              onClick={(e) => {
                const viaKeyboard = e.detail === 0;
                void handleSaveAndCollapse(viaKeyboard);
              }}
              disabled={!isOpen || isFlushingOnClose || isClearing}
              tabIndex={isOpen ? 0 : -1}
              aria-label="Save and hide Quick Notes"
              title="Save and hide Quick Notes"
            >
              <span>Save</span>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14" />
                <path d="m19 12-7 7-7-7" />
              </svg>
            </button>
          </div>
        </header>

        <div id="desk-quick-notes-body" className="quick-notes-body" aria-hidden={!isOpen}>
          <div className="quick-notes-perforation" aria-hidden="true" />

          {isOpen && loadFailed && (
            <div className="quick-notes-load-error" role="alert">
              <span>{errorMessage || "Could not load your quick notes."}</span>
              <button type="button" onClick={() => void fetchAuthenticatedNote()}>
                Retry
              </button>
            </div>
          )}

          {isOpen && isConfirmingClear && (
            <div className="quick-notes-confirm" role="region" aria-label="Confirm clearing Quick Notes">
              <span className="quick-notes-confirm-text">Erase this page?</span>
              <div className="quick-notes-confirm-actions">
                <button
                  type="button"
                  className="quick-notes-confirm-btn quick-notes-confirm-btn--cancel"
                  onClick={() => {
                    setIsConfirmingClear(false);
                    textareaRef.current?.focus({ preventScroll: true });
                  }}
                  disabled={isClearing}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="quick-notes-confirm-btn quick-notes-confirm-btn--erase"
                  onClick={() => void handleConfirmClear()}
                  disabled={isClearing}
                >
                  {isClearing ? "Clearing…" : "Clear Page"}
                </button>
              </div>
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="quick-notes-textarea"
            value={content}
            onChange={handleTextChange}
            readOnly={!isOpen || !isTextareaReady || isLoading || loadFailed || isClearing}
            tabIndex={isOpen && isTextareaReady ? 0 : -1}
            aria-hidden={!isOpen}
            aria-label="Quick Notes writing area"
            maxLength={QUICK_NOTE_MAX_CHARS}
            spellCheck
            placeholder={isLoading ? "Loading your notes…" : "Jot down a quick thought…"}
          />
        </div>
      </div>
    </aside>
  );
}
