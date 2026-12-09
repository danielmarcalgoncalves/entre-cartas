"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  renderStickerGraphic,
  type StickerDefinition,
} from "@/lib/scrapbook-stickers";
import {
  isValidStickerForDrop,
  viewportPointToCanvasDropPosition,
  type StickerDropClampMode,
} from "@/lib/sticker-drop-coordinates";

export interface UseStickerDragDropOptions {
  enabled: boolean;
  getCanvasElement: () => HTMLElement | null;
  canonicalWidth: number;
  canonicalHeight: number;
  clampMode: StickerDropClampMode;
  requireStickerUrl?: boolean;
  /** Changing this key cancels any in-flight drag (e.g. tool/page/journal/drawer switch). */
  cancelKey: string;
  onDropSticker: (sticker: StickerDefinition, position: { x: number; y: number }) => void;
}

export interface UseStickerDragDropResult {
  isDragging: boolean;
  isOverCanvas: boolean;
  startStickerDrag: (
    e: React.PointerEvent<HTMLElement>,
    sticker: StickerDefinition
  ) => void;
  shouldSuppressStickerClick: () => boolean;
  stickerDragPreview: React.ReactNode;
}

interface ActiveDragSession {
  pointerId: number;
  pointerType: string;
  sticker: StickerDefinition;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  started: boolean;
  overCanvas: boolean;
  previewWidth: number;
  previewHeight: number;
  longPressTimer: number | null;
}

const MOUSE_DRAG_THRESHOLD_PX = 6;
const TOUCH_LONG_PRESS_MS = 220;
const TOUCH_SCROLL_SLOP_PX = 10;
const TOUCH_HORIZONTAL_DRAG_PX = 12;

const BLOCKING_UI_SELECTOR =
  ".edit-icon-rail, .edit-content-drawer:not(.is-collapsed), .edit-studio-topbar, .ce-modal-backdrop, .scrapbook-drawer-backdrop, .sheet-nav-arrow";

function isPointBlockedByUiChrome(
  clientX: number,
  clientY: number,
  canvasEl: HTMLElement
): boolean {
  if (typeof document === "undefined" || typeof document.elementsFromPoint !== "function") {
    return false;
  }
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const rawEl of stack) {
    const el = rawEl as HTMLElement | null;
    if (!el) continue;
    if (el.closest?.("[data-sticker-drag-preview='true']")) continue;
    if (el === canvasEl || canvasEl.contains(el)) {
      return false;
    }
    if (el.closest?.(BLOCKING_UI_SELECTOR)) {
      return true;
    }
  }
  return false;
}

/**
 * Shared pointer-driven sticker drag-and-drop controller for Journal Page Edit Mode
 * and Journal Cover Edit Mode. Keeps per-frame preview movement outside React state
 * so dragging stays fluid with zero library re-renders.
 */
export function useStickerDragDrop(
  options: UseStickerDragDropOptions
): UseStickerDragDropResult {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [activePreview, setActivePreview] = useState<{
    sticker: StickerDefinition;
    width: number;
    height: number;
    initialLeft: number;
    initialTop: number;
  } | null>(null);
  const [isOverCanvas, setIsOverCanvas] = useState(false);

  const previewRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef<ActiveDragSession | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const cancelActiveDrag = useCallback((suppressTrailingClick = false) => {
    const session = sessionRef.current;
    if (session?.longPressTimer !== null && session?.longPressTimer !== undefined) {
      window.clearTimeout(session.longPressTimer);
    }
    if (suppressTrailingClick && session?.started) {
      suppressClickUntilRef.current = Date.now() + 450;
    }
    sessionRef.current = null;
    if (cleanupListenersRef.current) {
      cleanupListenersRef.current();
      cleanupListenersRef.current = null;
    }
    setActivePreview(null);
    setIsOverCanvas(false);
  }, []);

  // Cancel any in-flight drag when editor context changes (tool/drawer/page/journal/mode).
  useEffect(() => {
    if (sessionRef.current) {
      cancelActiveDrag(false);
    }
  }, [options.cancelKey, options.enabled, cancelActiveDrag]);

  // Cleanup listeners and body cursor classes on unmount.
  useEffect(() => {
    return () => {
      cancelActiveDrag(false);
      if (typeof document !== "undefined") {
        document.body.classList.remove("is-sticker-dragging");
        document.body.classList.remove("is-sticker-dragging-over-canvas");
      }
    };
  }, [cancelActiveDrag]);

  const isDragging = activePreview !== null;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("is-sticker-dragging", isDragging);
    document.body.classList.toggle(
      "is-sticker-dragging-over-canvas",
      isDragging && isOverCanvas
    );
  }, [isDragging, isOverCanvas]);

  const resolveDropAtPoint = useCallback(
    (clientX: number, clientY: number, sticker: StickerDefinition) => {
      const opts = optionsRef.current;
      if (!opts.enabled) return null;
      if (!isValidStickerForDrop(sticker, Boolean(opts.requireStickerUrl))) {
        return null;
      }
      const canvasEl = opts.getCanvasElement();
      if (!canvasEl) return null;

      if (isPointBlockedByUiChrome(clientX, clientY, canvasEl)) {
        return null;
      }

      const canvasRect = canvasEl.getBoundingClientRect();
      return viewportPointToCanvasDropPosition({
        clientX,
        clientY,
        canvasRect,
        canonicalWidth: opts.canonicalWidth,
        canonicalHeight: opts.canonicalHeight,
        itemWidth: sticker.defaultWidth,
        itemHeight: sticker.defaultHeight,
        clampMode: opts.clampMode,
      });
    },
    []
  );

  const shouldSuppressStickerClick = useCallback(() => {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return true;
    }
    return false;
  }, []);

  const startStickerDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, sticker: StickerDefinition) => {
      const opts = optionsRef.current;
      if (!opts.enabled) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!isValidStickerForDrop(sticker, Boolean(opts.requireStickerUrl))) return;

      // Clear any orphaned previous session defensively.
      if (sessionRef.current) {
        cancelActiveDrag(false);
      }

      const canvasEl = opts.getCanvasElement();
      const canvasRect = canvasEl?.getBoundingClientRect();
      const scaleFromCanvas =
        canvasRect && canvasRect.width > 0 && opts.canonicalWidth > 0
          ? canvasRect.width / opts.canonicalWidth
          : 1;
      const previewScale =
        Number.isFinite(scaleFromCanvas) && scaleFromCanvas > 0
          ? Math.min(2.2, Math.max(0.35, scaleFromCanvas))
          : 1;

      const previewWidth = Math.max(24, Math.round(sticker.defaultWidth * previewScale));
      const previewHeight = Math.max(24, Math.round(sticker.defaultHeight * previewScale));

      const session: ActiveDragSession = {
        pointerId: e.pointerId,
        pointerType: e.pointerType || "mouse",
        sticker,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        started: false,
        overCanvas: false,
        previewWidth,
        previewHeight,
        longPressTimer: null,
      };
      sessionRef.current = session;

      let touchPreventListenerAttached = false;
      const handleTouchMovePrevent = (tv: TouchEvent) => {
        if (sessionRef.current?.started) {
          tv.preventDefault();
        }
      };

      const activateDrag = () => {
        const cur = sessionRef.current;
        if (!cur || cur !== session || cur.started) return;
        if (!optionsRef.current.enabled) {
          cancelActiveDrag(false);
          return;
        }
        cur.started = true;
        if (cur.longPressTimer !== null) {
          window.clearTimeout(cur.longPressTimer);
          cur.longPressTimer = null;
        }
        suppressClickUntilRef.current = Date.now() + 450;

        if (cur.pointerType === "touch" && !touchPreventListenerAttached) {
          window.addEventListener("touchmove", handleTouchMovePrevent, {
            passive: false,
          });
          touchPreventListenerAttached = true;
        }

        const initialDrop = resolveDropAtPoint(cur.lastX, cur.lastY, cur.sticker);
        cur.overCanvas = Boolean(initialDrop);
        setIsOverCanvas(cur.overCanvas);
        setActivePreview({
          sticker: cur.sticker,
          width: cur.previewWidth,
          height: cur.previewHeight,
          initialLeft: Math.round(cur.lastX - cur.previewWidth / 2),
          initialTop: Math.round(cur.lastY - cur.previewHeight / 2),
        });
      };

      if (session.pointerType === "touch") {
        session.longPressTimer = window.setTimeout(() => {
          activateDrag();
        }, TOUCH_LONG_PRESS_MS);
      }

      const handlePointerMove = (mv: PointerEvent) => {
        const cur = sessionRef.current;
        if (!cur || cur !== session || mv.pointerId !== cur.pointerId) return;
        cur.lastX = mv.clientX;
        cur.lastY = mv.clientY;

        if (!cur.started) {
          const dx = mv.clientX - cur.startX;
          const dy = mv.clientY - cur.startY;
          if (cur.pointerType === "touch") {
            // Vertical scroll movement cancels long-press immediately so library scrolling stays smooth.
            if (Math.abs(dy) > TOUCH_SCROLL_SLOP_PX && Math.abs(dy) > Math.abs(dx) * 1.15) {
              cancelActiveDrag(false);
              return;
            }
            // Deliberate horizontal drag toward canvas activates right away.
            if (Math.abs(dx) > TOUCH_HORIZONTAL_DRAG_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
              activateDrag();
            }
            return;
          }

          if (Math.hypot(dx, dy) < MOUSE_DRAG_THRESHOLD_PX) {
            return;
          }
          activateDrag();
        }

        const left = Math.round(mv.clientX - cur.previewWidth / 2);
        const top = Math.round(mv.clientY - cur.previewHeight / 2);
        if (previewRef.current) {
          previewRef.current.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        }

        const over = Boolean(resolveDropAtPoint(mv.clientX, mv.clientY, cur.sticker));
        if (over !== cur.overCanvas) {
          cur.overCanvas = over;
          setIsOverCanvas(over);
        }
      };

      const handlePointerUp = (up: PointerEvent) => {
        const cur = sessionRef.current;
        if (!cur || cur !== session || up.pointerId !== cur.pointerId) return;

        const wasStarted = cur.started;
        const dropSticker = cur.sticker;
        const dropPos = wasStarted
          ? resolveDropAtPoint(up.clientX, up.clientY, dropSticker)
          : null;

        cancelActiveDrag(wasStarted);

        if (wasStarted && dropPos) {
          optionsRef.current.onDropSticker(dropSticker, {
            x: dropPos.x,
            y: dropPos.y,
          });
        }
      };

      const handlePointerCancel = (pc: PointerEvent) => {
        const cur = sessionRef.current;
        if (!cur || cur !== session || pc.pointerId !== cur.pointerId) return;
        cancelActiveDrag(cur.started);
      };

      const handleKeyDown = (ke: KeyboardEvent) => {
        if (ke.key === "Escape") {
          if (sessionRef.current?.started) {
            ke.preventDefault();
          }
          cancelActiveDrag(true);
        }
      };

      const handleWindowBlur = () => {
        cancelActiveDrag(true);
      };

      const handleVisibilityChange = () => {
        if (document.hidden) {
          cancelActiveDrag(true);
        }
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
      window.addEventListener("keydown", handleKeyDown, true);
      window.addEventListener("blur", handleWindowBlur);
      document.addEventListener("visibilitychange", handleVisibilityChange);

      cleanupListenersRef.current = () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        window.removeEventListener("keydown", handleKeyDown, true);
        window.removeEventListener("blur", handleWindowBlur);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        if (touchPreventListenerAttached) {
          window.removeEventListener("touchmove", handleTouchMovePrevent);
          touchPreventListenerAttached = false;
        }
      };
    },
    [cancelActiveDrag, resolveDropAtPoint]
  );

  const stickerDragPreview =
    activePreview && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={previewRef}
            data-sticker-drag-preview="true"
            aria-hidden="true"
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              width: `${activePreview.width}px`,
              height: `${activePreview.height}px`,
              transform: `translate3d(${activePreview.initialLeft}px, ${activePreview.initialTop}px, 0)`,
              pointerEvents: "none",
              userSelect: "none",
              zIndex: 9999,
              willChange: "transform",
              background: "transparent",
              border: "none",
              outline: "none",
              boxShadow: "none",
            }}
          >
            {activePreview.sticker.url ? (
              <img
                src={activePreview.sticker.url}
                alt=""
                draggable={false}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  display: "block",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  boxShadow: "none",
                  pointerEvents: "none",
                  userSelect: "none",
                }}
              />
            ) : (
              renderStickerGraphic(activePreview.sticker.id)
            )}
          </div>,
          document.body
        )
      : null;

  return {
    isDragging,
    isOverCanvas,
    startStickerDrag,
    shouldSuppressStickerClick,
    stickerDragPreview,
  };
}
