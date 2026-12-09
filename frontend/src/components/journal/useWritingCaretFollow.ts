"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

interface UseWritingCaretFollowOptions {
  enabled: boolean;
  isFocusMode: boolean;
  textareaRef: RefObject<HTMLElement | null>;
  focusContainerRef?: RefObject<HTMLElement | null>;
  sheetScale?: number;
}

const MIRROR_STYLE_PROPS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textTransform",
  "textIndent",
  "textAlign",
  "whiteSpace",
  "overflowWrap",
  "wordBreak",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
] as const;

/**
 * Keeps the active textarea caret within a comfortable vertical viewport band
 * during Writing Mode (and Premium Focus Mode) without interfering with manual scrolling.
 */
export function useWritingCaretFollow({
  enabled,
  isFocusMode,
  textareaRef,
  focusContainerRef,
  sheetScale = 1,
}: UseWritingCaretFollowOptions) {
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<HTMLSpanElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const manualScrollPausedRef = useRef(false);
  const programmaticScrollUntilRef = useRef(0);

  const ensureMirror = useCallback((): {
    mirror: HTMLDivElement;
    marker: HTMLSpanElement;
  } | null => {
    if (typeof document === "undefined") return null;

    if (!mirrorRef.current) {
      const mirror = document.createElement("div");
      mirror.setAttribute("aria-hidden", "true");
      mirror.dataset.writingCaretMirror = "true";
      mirror.style.position = "fixed";
      mirror.style.top = "-99999px";
      mirror.style.left = "-99999px";
      mirror.style.visibility = "hidden";
      mirror.style.pointerEvents = "none";
      mirror.style.zIndex = "-1";
      mirror.style.margin = "0";
      mirror.style.border = "0";
      mirror.style.overflow = "hidden";
      mirror.style.boxSizing = "border-box";

      const marker = document.createElement("span");
      marker.textContent = "\u200b";
      mirror.appendChild(marker);

      document.body.appendChild(mirror);
      mirrorRef.current = mirror;
      markerRef.current = marker;
    }

    if (!mirrorRef.current || !markerRef.current) return null;
    return { mirror: mirrorRef.current, marker: markerRef.current };
  }, []);

  const syncCaretToComfortBand = useCallback(
    (forceImmediate = false) => {
      if (!enabled || typeof window === "undefined") return;
      if (manualScrollPausedRef.current) return;

      const ta = textareaRef.current;
      if (!ta || document.activeElement !== ta) return;

      const taRect = ta.getBoundingClientRect();
      if (taRect.height <= 0) return;

      const visualScale = ta.clientHeight > 0 ? taRect.height / ta.clientHeight : sheetScale;
      let caretViewportTop = taRect.top;
      let caretViewportBottom = taRect.top + 28 * visualScale;

      if (ta instanceof HTMLTextAreaElement) {
        const nodes = ensureMirror();
        if (!nodes) return;
        const { mirror, marker } = nodes;

        const computed = window.getComputedStyle(ta);
        mirror.style.width = `${ta.clientWidth}px`;

        for (const prop of MIRROR_STYLE_PROPS) {
          mirror.style[prop] = computed[prop];
        }

        const caretIndex = Math.max(0, Math.min(ta.selectionEnd ?? ta.value.length, ta.value.length));
        const beforeCaret = ta.value.slice(0, caretIndex);

        if (mirror.firstChild && mirror.firstChild !== marker) {
          mirror.firstChild.textContent = beforeCaret;
        } else {
          mirror.insertBefore(document.createTextNode(beforeCaret), marker);
        }

        const caretOffsetY = Math.max(0, marker.offsetTop - ta.scrollTop);
        const lineHeightPx = Math.max(marker.offsetHeight || 28, 24);
        caretViewportTop = taRect.top + caretOffsetY * visualScale;
        caretViewportBottom = caretViewportTop + lineHeightPx * visualScale;
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0).cloneRange();
          range.collapse(false);
          const rects = range.getClientRects();
          const rect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
          if (rect && rect.height > 0) {
            caretViewportTop = rect.top;
            caretViewportBottom = rect.bottom;
          }
        }
      }

      const prefersReducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior: ScrollBehavior = forceImmediate || prefersReducedMotion ? "auto" : "smooth";

      if (isFocusMode && focusContainerRef?.current) {
        const container = focusContainerRef.current;
        const cRect = container.getBoundingClientRect();
        if (cRect.height <= 0) return;

        const safeTop = cRect.top + Math.max(92, Math.round(cRect.height * 0.22));
        const safeBottom = cRect.top + Math.max(190, Math.round(cRect.height * 0.68));

        let delta = 0;
        if (caretViewportTop < safeTop) {
          delta = caretViewportTop - safeTop;
        } else if (caretViewportBottom > safeBottom) {
          delta = caretViewportBottom - safeBottom;
        }

        if (Math.abs(delta) < 6) return;

        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        const targetTop = Math.max(0, Math.min(maxScroll, container.scrollTop + delta));
        if (Math.abs(targetTop - container.scrollTop) < 4) return;

        programmaticScrollUntilRef.current =
          performance.now() + (behavior === "auto" ? 90 : 480);
        container.scrollTo({ top: targetTop, behavior });
        return;
      }

      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (vh <= 0) return;

      const safeTop = Math.max(98, Math.round(vh * 0.22));
      const safeBottom = Math.max(safeTop + 88, Math.round(vh * 0.68));

      let delta = 0;
      if (caretViewportTop < safeTop) {
        delta = caretViewportTop - safeTop;
      } else if (caretViewportBottom > safeBottom) {
        delta = caretViewportBottom - safeBottom;
      }

      if (Math.abs(delta) < 6) return;

      const currentScrollY = window.scrollY || window.pageYOffset || 0;
      const maxDocScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      const targetY = Math.max(0, Math.min(maxDocScroll, currentScrollY + delta));
      if (Math.abs(targetY - currentScrollY) < 4) return;

      programmaticScrollUntilRef.current =
        performance.now() + (behavior === "auto" ? 90 : 480);
      window.scrollTo({ top: targetY, behavior });
    },
    [enabled, isFocusMode, textareaRef, focusContainerRef, sheetScale, ensureMirror]
  );

  const scheduleCaretSync = useCallback(
    (forceImmediate = false) => {
      if (!enabled || typeof window === "undefined") return;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        syncCaretToComfortBand(forceImmediate);
      });
    },
    [enabled, syncCaretToComfortBand]
  );

  const notifyUserTyping = useCallback(() => {
    manualScrollPausedRef.current = false;
    scheduleCaretSync(false);
  }, [scheduleCaretSync]);

  const notifyCaretMove = useCallback(
    (resumeFromPause = true) => {
      if (resumeFromPause) {
        manualScrollPausedRef.current = false;
      }
      scheduleCaretSync(false);
    },
    [scheduleCaretSync]
  );

  const resetManualPause = useCallback(() => {
    manualScrollPausedRef.current = false;
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const markManualScroll = () => {
      manualScrollPausedRef.current = true;
    };

    const handleScrollEvent = () => {
      if (performance.now() <= programmaticScrollUntilRef.current) return;
      manualScrollPausedRef.current = true;
    };

    const focusContainer = isFocusMode ? focusContainerRef?.current : null;

    window.addEventListener("wheel", markManualScroll, { passive: true });
    window.addEventListener("touchmove", markManualScroll, { passive: true });
    window.addEventListener("scroll", handleScrollEvent, { passive: true });

    if (focusContainer) {
      focusContainer.addEventListener("wheel", markManualScroll, { passive: true });
      focusContainer.addEventListener("touchmove", markManualScroll, { passive: true });
      focusContainer.addEventListener("scroll", handleScrollEvent, { passive: true });
    }

    return () => {
      window.removeEventListener("wheel", markManualScroll);
      window.removeEventListener("touchmove", markManualScroll);
      window.removeEventListener("scroll", handleScrollEvent);

      if (focusContainer) {
        focusContainer.removeEventListener("wheel", markManualScroll);
        focusContainer.removeEventListener("touchmove", markManualScroll);
        focusContainer.removeEventListener("scroll", handleScrollEvent);
      }
    };
  }, [enabled, isFocusMode, focusContainerRef]);

  useEffect(() => {
    if (!enabled && rafIdRef.current !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      if (mirrorRef.current && mirrorRef.current.parentNode) {
        mirrorRef.current.parentNode.removeChild(mirrorRef.current);
      }
      mirrorRef.current = null;
      markerRef.current = null;
    };
  }, []);

  return {
    notifyUserTyping,
    notifyCaretMove,
    resetManualPause,
  };
}
