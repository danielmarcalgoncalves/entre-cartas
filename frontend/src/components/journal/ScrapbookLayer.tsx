"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  getFontFamilyById,
  resolveAttachmentFilterCss,
  type JournalAttachment,
  type JournalSticker,
  type JournalTextBlock,
} from "@/lib/journal-storage";
import {
  JOURNAL_PAGE_HEIGHT,
  JOURNAL_PAGE_WIDTH,
  hasMeaningfulJournalText,
} from "@/lib/journal-page-layout";
import {
  getStickerById,
  renderStickerGraphic,
} from "@/lib/scrapbook-stickers";

export type SelectedScrapbookItem =
  | { kind: "attachment"; id: string }
  | { kind: "sticker"; id: string }
  | { kind: "text"; id: string }
  | null;

export interface ScrapbookLayerProps {
  attachments?: JournalAttachment[];
  pendingAttachment?: JournalAttachment | null;
  stickers?: JournalSticker[];
  textBlocks?: JournalTextBlock[];
  readonly?: boolean;
  sheetScale?: number;
  selectedItem?: SelectedScrapbookItem;
  editingTextBlockId?: string | null;
  onSelectItem?: (item: SelectedScrapbookItem) => void;
  onRequestEditTextBlock?: (id: string | null) => void;
  onChangeAttachments?: (next: JournalAttachment[], commit?: boolean) => void;
  onChangePendingAttachment?: (next: JournalAttachment) => void;
  onCancelPendingAttachment?: () => void;
  onChangeStickers?: (next: JournalSticker[], commit?: boolean) => void;
  onChangeTextBlocks?: (next: JournalTextBlock[], commit?: boolean) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

type ResizeCorner = "nw" | "ne" | "sw" | "se";

function computeResizedBox(params: {
  corner: ResizeCorner;
  dx: number;
  dy: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  rotationDeg: number;
  minW: number;
  minH: number;
  lockAspect?: boolean;
}): { x: number; y: number; width: number; height: number } {
  const {
    corner,
    dx,
    dy,
    origX,
    origY,
    origW,
    origH,
    rotationDeg,
    minW,
    minH,
    lockAspect = true,
  } = params;
  const aspect = origH > 0 ? origW / origH : 1;
  const rad = (rotationDeg * Math.PI) / 180;
  const localDx = dx * Math.cos(rad) + dy * Math.sin(rad);
  const localDy = -dx * Math.sin(rad) + dy * Math.cos(rad);
  const growsRight = corner === "se" || corner === "ne";
  const growsDown = corner === "se" || corner === "sw";

  const widthDelta = growsRight ? localDx : -localDx;
  const heightDelta = growsDown ? localDy : -localDy;
  const maxW = growsRight ? JOURNAL_PAGE_WIDTH - origX : origX + origW;
  const maxH = growsDown ? JOURNAL_PAGE_HEIGHT - origY : origY + origH;

  if (!lockAspect) {
    const finalW = Math.round(clamp(origW + widthDelta, minW, Math.max(minW, maxW)));
    const finalH = Math.round(clamp(origH + heightDelta, minH, Math.max(minH, maxH)));
    const x = growsRight
      ? origX
      : Math.round(clamp(origX + (origW - finalW), 0, JOURNAL_PAGE_WIDTH - finalW));
    const y = growsDown
      ? origY
      : Math.round(clamp(origY + (origH - finalH), 0, JOURNAL_PAGE_HEIGHT - finalH));
    return { x, y, width: finalW, height: finalH };
  }

  let nextW = clamp(origW + widthDelta, minW, Math.max(minW, maxW));
  let nextH = clamp(nextW / aspect, minH, Math.max(minH, maxH));
  nextW = clamp(nextH * aspect, minW, Math.max(minW, maxW));

  const finalW = Math.round(nextW);
  const finalH = Math.round(nextH);
  const x = growsRight
    ? origX
    : Math.round(clamp(origX + (origW - finalW), 0, JOURNAL_PAGE_WIDTH - finalW));
  const y = growsDown
    ? origY
    : Math.round(clamp(origY + (origH - finalH), 0, JOURNAL_PAGE_HEIGHT - finalH));

  return { x, y, width: finalW, height: finalH };
}

const CORNER_CURSORS: Record<ResizeCorner, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};

function SelectionOverlay({
  label,
  rotation,
  isRotating,
  isPending = false,
  onStartRotate,
  onStartResize,
  onDelete,
}: {
  label: string;
  rotation: number;
  isRotating: boolean;
  isPending?: boolean;
  onStartRotate: (e: React.PointerEvent) => void;
  onStartResize: (e: React.PointerEvent, corner: ResizeCorner) => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  const corners: Array<{ id: ResizeCorner; pos: React.CSSProperties }> = [
    { id: "nw", pos: { top: "-13px", left: "-13px" } },
    { id: "ne", pos: { top: "-13px", right: "-13px" } },
    { id: "sw", pos: { bottom: "-13px", left: "-13px" } },
    { id: "se", pos: { bottom: "-13px", right: "-13px" } },
  ];

  return (
    <div
      aria-hidden="false"
      style={{
        position: "absolute",
        inset: "-3px",
        border: isPending ? "1.5px dashed #cfa96f" : "1.5px solid #cfa96f",
        boxShadow: "0 0 0 1px rgba(24, 15, 8, 0.45)",
        borderRadius: "3px",
        pointerEvents: "none",
      }}
    >
      {isPending && (
        <span
          className="scrapbook-preview-pill"
          style={{
            position: "absolute",
            top: "-35px",
            left: "-2px",
            padding: "2px 8px",
            borderRadius: "999px",
            backgroundColor: "rgba(27, 20, 14, 0.92)",
            border: "1px solid rgba(207, 169, 111, 0.65)",
            color: "#f7ebd3",
            fontSize: "9.5px",
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
            boxShadow: "0 2px 6px rgba(15, 9, 4, 0.28)",
          }}
        >
          Preview
        </span>
      )}
      {/* Connector stem to top rotation handle */}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "-15px",
          left: "50%",
          width: "1.5px",
          height: "14px",
          transform: "translateX(-50%)",
          backgroundColor: "#cfa96f",
          boxShadow: "0 0 0 0.5px rgba(24, 15, 8, 0.35)",
        }}
      />

      <button
        type="button"
        aria-label={`Rotate ${label}`}
        title="Drag to rotate"
        onPointerDown={onStartRotate}
        style={{
          position: "absolute",
          top: "-38px",
          left: "50%",
          transform: "translateX(-50%)",
          width: "26px",
          height: "26px",
          borderRadius: "999px",
          backgroundColor: "#fcf7eb",
          border: "1.5px solid #7b4c24",
          boxShadow: "0 2px 6px rgba(15, 9, 4, 0.32)",
          color: "#6b4423",
          fontSize: "12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "grab",
          touchAction: "none",
          pointerEvents: "auto",
        }}
      >
        ↻
      </button>

      {isRotating && (
        <span
          style={{
            position: "absolute",
            top: "-62px",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "2px 7px",
            borderRadius: "999px",
            backgroundColor: "rgba(24, 18, 13, 0.92)",
            border: "1px solid rgba(207, 169, 111, 0.55)",
            color: "#f7ebd3",
            fontSize: "10px",
            fontWeight: 700,
            whiteSpace: "nowrap",
          }}
        >
          {Math.round(rotation)}°
        </span>
      )}

      <button
        type="button"
        aria-label={isPending ? `Cancel preview ${label}` : `Remove ${label}`}
        title={isPending ? `Cancel preview ${label}` : `Remove ${label}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onDelete}
        style={{
          position: "absolute",
          top: "-38px",
          right: "-8px",
          width: "24px",
          height: "24px",
          borderRadius: "999px",
          backgroundColor: "#8c2626",
          border: "1.5px solid #fdf7eb",
          boxShadow: "0 2px 6px rgba(15, 9, 4, 0.32)",
          color: "#fdf7eb",
          fontSize: "11px",
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          touchAction: "none",
          pointerEvents: "auto",
        }}
      >
        ✕
      </button>

      {corners.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-label={`Resize ${label} from ${c.id.toUpperCase()} corner`}
          title="Drag corner to resize"
          onPointerDown={(e) => onStartResize(e, c.id)}
          style={{
            position: "absolute",
            ...c.pos,
            width: "26px",
            height: "26px",
            padding: 0,
            border: "none",
            background: "transparent",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: CORNER_CURSORS[c.id],
            touchAction: "none",
            pointerEvents: "auto",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "12px",
              height: "12px",
              borderRadius: "999px",
              backgroundColor: "#fcf7eb",
              border: "2px solid #7b4c24",
              boxShadow: "0 1px 4px rgba(15, 9, 4, 0.35)",
            }}
          />
        </button>
      ))}
    </div>
  );
}

function getAttachmentFrameStyle(style: JournalAttachment["style"]): React.CSSProperties {
  switch (style) {
    case "polaroid":
      return {
        backgroundColor: "#fbf8f1",
        padding: "8px 8px 24px 8px",
        borderRadius: "2px",
        boxShadow: "0 8px 20px rgba(24, 15, 8, 0.24), 0 1px 3px rgba(24, 15, 8, 0.16)",
        border: "1px solid rgba(180, 162, 134, 0.45)",
      };
    case "washi":
      return {
        backgroundColor: "#f8f3e8",
        padding: "5px",
        borderRadius: "2px",
        boxShadow: "0 6px 16px rgba(24, 15, 8, 0.22)",
        border: "1px solid rgba(170, 152, 124, 0.4)",
      };
    case "vintage":
      return {
        backgroundColor: "#efe4cf",
        padding: "6px",
        borderRadius: "3px",
        boxShadow: "0 6px 16px rgba(28, 18, 10, 0.24)",
        border: "2px solid #cbb692",
      };
    case "plain":
    default:
      return {
        backgroundColor: "transparent",
        padding: 0,
        borderRadius: 0,
        boxShadow: "none",
      };
  }
}

export function ScrapbookLayer({
  attachments = [],
  pendingAttachment = null,
  stickers = [],
  textBlocks = [],
  readonly = false,
  sheetScale = 1,
  selectedItem = null,
  editingTextBlockId = null,
  onSelectItem,
  onRequestEditTextBlock,
  onChangeAttachments,
  onChangePendingAttachment,
  onCancelPendingAttachment,
  onChangeStickers,
  onChangeTextBlocks,
}: ScrapbookLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [isInteracting, setIsInteracting] = useState(false);
  const [activeDragInfo, setActiveDragInfo] = useState<{
    kind: "attachment" | "sticker" | "text";
    id: string;
    mode: "move" | "resize" | "rotate";
  } | null>(null);
  const contourFilterId = `paper-contour-${useId().replace(/:/g, "")}`;

  useEffect(() => {
    if (!readonly && editingTextBlockId && inlineTextareaRef.current) {
      inlineTextareaRef.current.focus();
      inlineTextareaRef.current.select();
    }
  }, [readonly, editingTextBlockId]);

  const safeScale = sheetScale > 0 ? sheetScale : 1;
  const renderedAttachments =
    !readonly && pendingAttachment ? [...attachments, pendingAttachment] : attachments;

  const isPendingAttachment = (id: string) =>
    !readonly && Boolean(pendingAttachment && pendingAttachment.id === id);

  const startDragAttachment = (
    e: React.PointerEvent,
    item: JournalAttachment,
    mode: "move" | "resize" | "rotate",
    corner: ResizeCorner = "se"
  ) => {
    if (readonly) return;
    e.stopPropagation();
    e.preventDefault();
    const editingPending = isPendingAttachment(item.id);
    onSelectItem?.({ kind: "attachment", id: item.id });
    setIsInteracting(true);
    setActiveDragInfo({ kind: "attachment", id: item.id, mode });

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const origW = item.width;
    const origH = item.height;
    const rect = layerRef.current?.getBoundingClientRect();
    const centerX = rect ? rect.left + (origX + origW / 2) * safeScale : startClientX;
    const centerY = rect ? rect.top + (origY + origH / 2) * safeScale : startClientY;
    const startAngle = Math.atan2(startClientY - centerY, startClientX - centerX);
    const origRot = item.rotation || 0;

    let latestPending = item;
    let latestList = attachments;

    const applyTransform = (att: JournalAttachment, dx: number, dy: number, curAngle: number): JournalAttachment => {
      if (mode === "move") {
        return {
          ...att,
          x: Math.round(clamp(origX + dx, 0, JOURNAL_PAGE_WIDTH - att.width)),
          y: Math.round(clamp(origY + dy, 0, JOURNAL_PAGE_HEIGHT - att.height)),
        };
      }
      if (mode === "resize") {
        const resized = computeResizedBox({
          corner,
          dx,
          dy,
          origX,
          origY,
          origW,
          origH,
          rotationDeg: origRot,
          minW: 64,
          minH: 56,
        });
        return {
          ...att,
          x: resized.x,
          y: resized.y,
          width: resized.width,
          height: resized.height,
        };
      }
      const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
      return {
        ...att,
        rotation: Math.round(clamp(origRot + degDelta, -180, 180)),
      };
    };

    const handleMove = (mv: PointerEvent) => {
      const dx = (mv.clientX - startClientX) / safeScale;
      const dy = (mv.clientY - startClientY) / safeScale;
      const curAngle = Math.atan2(mv.clientY - centerY, mv.clientX - centerX);

      if (editingPending) {
        latestPending = applyTransform(item, dx, dy, curAngle);
        onChangePendingAttachment?.(latestPending);
        return;
      }

      latestList = attachments.map((att) =>
        att.id === item.id ? applyTransform(att, dx, dy, curAngle) : att
      );
      onChangeAttachments?.(latestList, false);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setIsInteracting(false);
      setActiveDragInfo(null);
      if (editingPending) {
        onChangePendingAttachment?.(latestPending);
      } else {
        onChangeAttachments?.(latestList, true);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const startDragSticker = (
    e: React.PointerEvent,
    item: JournalSticker,
    mode: "move" | "resize" | "rotate",
    corner: ResizeCorner = "se"
  ) => {
    if (readonly) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectItem?.({ kind: "sticker", id: item.id });
    setIsInteracting(true);
    setActiveDragInfo({ kind: "sticker", id: item.id, mode });

    const def = getStickerById(item.stickerId);
    const baseW = def?.defaultWidth || 84;
    const baseH = def?.defaultHeight || 84;
    const origScale = item.scale || 1;
    const origW = baseW * origScale;
    const origH = baseH * origScale;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = item.x;
    const origY = item.y;

    const rect = layerRef.current?.getBoundingClientRect();
    const centerX = rect ? rect.left + (origX + origW / 2) * safeScale : startClientX;
    const centerY = rect ? rect.top + (origY + origH / 2) * safeScale : startClientY;
    const startAngle = Math.atan2(startClientY - centerY, startClientX - centerX);
    const origRot = item.rotation || 0;

    let latestList = stickers;

    const handleMove = (mv: PointerEvent) => {
      const dx = (mv.clientX - startClientX) / safeScale;
      const dy = (mv.clientY - startClientY) / safeScale;

      latestList = stickers.map((stk) => {
        if (stk.id !== item.id) return stk;
        if (mode === "move") {
          const w = baseW * (stk.scale || 1);
          const h = baseH * (stk.scale || 1);
          return {
            ...stk,
            x: Math.round(clamp(origX + dx, 0, JOURNAL_PAGE_WIDTH - w)),
            y: Math.round(clamp(origY + dy, 0, JOURNAL_PAGE_HEIGHT - h)),
          };
        }
        if (mode === "resize") {
          const resized = computeResizedBox({
            corner,
            dx,
            dy,
            origX,
            origY,
            origW,
            origH,
            rotationDeg: origRot,
            minW: baseW * 0.45,
            minH: baseH * 0.45,
          });
          const nextScale = Number(
            clamp(resized.width / Math.max(baseW, 1), 0.45, 2.4).toFixed(2)
          );
          return {
            ...stk,
            x: resized.x,
            y: resized.y,
            scale: nextScale,
          };
        }
        const curAngle = Math.atan2(mv.clientY - centerY, mv.clientX - centerX);
        const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
        return {
          ...stk,
          rotation: Math.round(clamp(origRot + degDelta, -180, 180)),
        };
      });

      onChangeStickers?.(latestList, false);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setIsInteracting(false);
      setActiveDragInfo(null);
      onChangeStickers?.(latestList, true);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const startDragTextBlock = (
    e: React.PointerEvent,
    item: JournalTextBlock,
    mode: "move" | "resize" | "rotate",
    corner: ResizeCorner = "se"
  ) => {
    if (readonly) return;
    if (mode === "move" && editingTextBlockId === item.id) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    onSelectItem?.({ kind: "text", id: item.id });
    if (editingTextBlockId && editingTextBlockId !== item.id) {
      onRequestEditTextBlock?.(null);
    }
    setIsInteracting(true);
    setActiveDragInfo({ kind: "text", id: item.id, mode });

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const origW = item.width;
    const origH = item.height;
    const rect = layerRef.current?.getBoundingClientRect();
    const centerX = rect ? rect.left + (origX + origW / 2) * safeScale : startClientX;
    const centerY = rect ? rect.top + (origY + origH / 2) * safeScale : startClientY;
    const startAngle = Math.atan2(startClientY - centerY, startClientX - centerX);
    const origRot = item.rotation || 0;

    let latestList = textBlocks;

    const handleMove = (mv: PointerEvent) => {
      const dx = (mv.clientX - startClientX) / safeScale;
      const dy = (mv.clientY - startClientY) / safeScale;

      latestList = textBlocks.map((tb) => {
        if (tb.id !== item.id) return tb;
        if (mode === "move") {
          return {
            ...tb,
            x: Math.round(clamp(origX + dx, -Math.floor(origW * 0.4), JOURNAL_PAGE_WIDTH - 24)),
            y: Math.round(clamp(origY + dy, -Math.floor(origH * 0.4), JOURNAL_PAGE_HEIGHT - 24)),
          };
        }
        if (mode === "resize") {
          const resized = computeResizedBox({
            corner,
            dx,
            dy,
            origX,
            origY,
            origW,
            origH,
            rotationDeg: origRot,
            minW: 64,
            minH: 32,
            lockAspect: mv.shiftKey,
          });
          return {
            ...tb,
            x: resized.x,
            y: resized.y,
            width: resized.width,
            height: resized.height,
          };
        }
        const curAngle = Math.atan2(mv.clientY - centerY, mv.clientX - centerX);
        const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
        let nextRot = Math.round(clamp(origRot + degDelta, -180, 180));
        if (mv.shiftKey) {
          nextRot = Math.round(nextRot / 15) * 15;
        } else if (Math.abs(nextRot) <= 3) {
          nextRot = 0;
        }
        return {
          ...tb,
          rotation: nextRot,
        };
      });

      onChangeTextBlocks?.(latestList, false);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setIsInteracting(false);
      setActiveDragInfo(null);
      onChangeTextBlocks?.(latestList, true);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const handleItemKeyDown = (
    e: React.KeyboardEvent,
    kind: "attachment" | "sticker" | "text",
    id: string
  ) => {
    if (readonly) return;
    if (kind === "text" && editingTextBlockId === id) return;
    if (kind === "text" && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      onRequestEditTextBlock?.(id);
      return;
    }
    const editingPending = kind === "attachment" && isPendingAttachment(id);
    const step = e.shiftKey ? 10 : 2;
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!editingPending) {
        onSelectItem?.(null);
      }
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      if (editingPending) {
        onCancelPendingAttachment?.();
        return;
      }
      if (kind === "attachment") {
        onChangeAttachments?.(attachments.filter((a) => a.id !== id), true);
      } else if (kind === "sticker") {
        onChangeStickers?.(stickers.filter((s) => s.id !== id), true);
      } else {
        onChangeTextBlocks?.(textBlocks.filter((t) => t.id !== id), true);
      }
      onSelectItem?.(null);
      return;
    }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (editingPending && pendingAttachment) {
        onChangePendingAttachment?.({
          ...pendingAttachment,
          x: Math.round(clamp(pendingAttachment.x + dx, 0, JOURNAL_PAGE_WIDTH - pendingAttachment.width)),
          y: Math.round(clamp(pendingAttachment.y + dy, 0, JOURNAL_PAGE_HEIGHT - pendingAttachment.height)),
        });
        return;
      }
      if (kind === "attachment") {
        onChangeAttachments?.(
          attachments.map((a) =>
            a.id === id
              ? {
                  ...a,
                  x: Math.round(clamp(a.x + dx, 0, JOURNAL_PAGE_WIDTH - a.width)),
                  y: Math.round(clamp(a.y + dy, 0, JOURNAL_PAGE_HEIGHT - a.height)),
                }
              : a
          ),
          true
        );
      } else if (kind === "sticker") {
        onChangeStickers?.(
          stickers.map((s) => {
            if (s.id !== id) return s;
            const def = getStickerById(s.stickerId);
            const w = (def?.defaultWidth || 84) * (s.scale || 1);
            const h = (def?.defaultHeight || 84) * (s.scale || 1);
            return {
              ...s,
              x: Math.round(clamp(s.x + dx, 0, JOURNAL_PAGE_WIDTH - w)),
              y: Math.round(clamp(s.y + dy, 0, JOURNAL_PAGE_HEIGHT - h)),
            };
          }),
          true
        );
      } else {
        onChangeTextBlocks?.(
          textBlocks.map((tb) =>
            tb.id === id
              ? {
                  ...tb,
                  x: Math.round(clamp(tb.x + dx, 0, JOURNAL_PAGE_WIDTH - tb.width)),
                  y: Math.round(clamp(tb.y + dy, 0, JOURNAL_PAGE_HEIGHT - tb.height)),
                }
              : tb
          ),
          true
        );
      }
    }
  };

  return (
    <div
      ref={layerRef}
      className={`scrapbook-layer ${readonly ? "is-readonly" : "is-interactive"} ${isInteracting ? "is-dragging" : ""}`}
      style={{
        position: "absolute",
        inset: 0,
        width: `${JOURNAL_PAGE_WIDTH}px`,
        height: `${JOURNAL_PAGE_HEIGHT}px`,
        pointerEvents: "none",
        zIndex: 12,
        overflow: readonly ? "hidden" : "visible",
      }}
      aria-label={readonly ? undefined : "Scrapbook decorations layer"}
    >
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <filter id={contourFilterId} x="-20%" y="-20%" width="140%" height="140%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="4" result="dilated" />
            <feFlood floodColor="#fbf8f1" result="paperColor" />
            <feComposite in="paperColor" in2="dilated" operator="in" result="paperBorder" />
            <feMerge>
              <feMergeNode in="paperBorder" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>

      {/* Photographs (committed + optional uncommitted temporary preview via identical renderer) */}
      {renderedAttachments.map((att) => {
        const isPending = isPendingAttachment(att.id);
        const isSelected = !readonly && selectedItem?.kind === "attachment" && selectedItem.id === att.id;
        const frameStyle = getAttachmentFrameStyle(att.style);
        const resolvedCssFilter = resolveAttachmentFilterCss(att.style, att.filter);
        const cutoutFilter =
          att.style === "plain" && att.borderlessContour === "paper"
            ? `url(#${contourFilterId}) drop-shadow(0 4px 10px rgba(24, 15, 8, 0.22))`
            : "";
        const combinedImgFilter =
          [cutoutFilter, resolvedCssFilter].filter(Boolean).join(" ") || undefined;

        return (
          <div
            key={att.id}
            data-scrapbook-pending={isPending ? "true" : undefined}
            className={isPending ? "scrapbook-att-node is-pending-preview" : "scrapbook-att-node"}
            role={readonly ? undefined : "button"}
            tabIndex={readonly ? undefined : 0}
            aria-label={
              readonly
                ? undefined
                : `${isPending ? "Preview photograph" : "Photograph"}${att.caption ? `: ${att.caption}` : ""}`
            }
            onPointerDown={(e) => startDragAttachment(e, att, "move")}
            onClick={(e) => {
              if (!readonly) {
                e.stopPropagation();
                onSelectItem?.({ kind: "attachment", id: att.id });
              }
            }}
            onKeyDown={(e) => handleItemKeyDown(e, "attachment", att.id)}
            style={{
              position: "absolute",
              left: `${att.x}px`,
              top: `${att.y}px`,
              width: `${att.width}px`,
              height: `${att.height}px`,
              transform: `rotate(${att.rotation || 0}deg)`,
              transformOrigin: "center center",
              zIndex: att.zIndex || 1,
              pointerEvents: readonly ? "none" : "auto",
              cursor: readonly ? "default" : "grab",
              touchAction: "none",
              userSelect: "none",
              ...frameStyle,
            }}
          >
            {/* Washi tape top accent for 'washi' style */}
            {att.style === "washi" && (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: "-10px",
                  left: "50%",
                  transform: "translateX(-50%) rotate(-2deg)",
                  width: "58px",
                  height: "16px",
                  background: "rgba(218, 195, 152, 0.85)",
                  border: "1px solid rgba(176, 150, 108, 0.45)",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
                  pointerEvents: "none",
                }}
              />
            )}

            <div
              style={{
                width: "100%",
                height: att.style === "polaroid" && att.caption ? "calc(100% - 18px)" : "100%",
                overflow: att.style === "plain" ? "visible" : "hidden",
                backgroundColor: att.style === "plain" ? "transparent" : "#e6dccb",
                position: "relative",
              }}
            >
              <img
                src={att.url}
                alt={att.caption || "Journal photograph"}
                draggable={false}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: att.style === "plain" ? "contain" : "cover",
                  display: "block",
                  filter: combinedImgFilter,
                }}
              />
            </div>

            {att.style === "polaroid" && att.caption && (
              <div
                style={{
                  marginTop: "4px",
                  fontSize: "11px",
                  lineHeight: "14px",
                  textAlign: "center",
                  color: "#433425",
                  fontFamily: "'Caveat', cursive",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {att.caption}
              </div>
            )}

            {isSelected && (
              <SelectionOverlay
                label="photograph"
                rotation={att.rotation || 0}
                isRotating={
                  activeDragInfo?.kind === "attachment" &&
                  activeDragInfo.id === att.id &&
                  activeDragInfo.mode === "rotate"
                }
                isPending={isPending}
                onStartRotate={(e) => startDragAttachment(e, att, "rotate")}
                onStartResize={(e, corner) =>
                  startDragAttachment(e, att, "resize", corner)
                }
                onDelete={(e) => {
                  e.stopPropagation();
                  if (isPending) {
                    onCancelPendingAttachment?.();
                    return;
                  }
                  onChangeAttachments?.(
                    attachments.filter((a) => a.id !== att.id),
                    true
                  );
                  onSelectItem?.(null);
                }}
              />
            )}
          </div>
        );
      })}

      {/* Stickers */}
      {stickers.map((stk) => {
        const def = getStickerById(stk.stickerId);
        if (!def) return null;
        const width = Math.round(def.defaultWidth * (stk.scale || 1));
        const height = Math.round(def.defaultHeight * (stk.scale || 1));
        const isSelected = !readonly && selectedItem?.kind === "sticker" && selectedItem.id === stk.id;

        return (
          <div
            key={stk.id}
            role={readonly ? undefined : "button"}
            tabIndex={readonly ? undefined : 0}
            aria-label={readonly ? undefined : `Sticker: ${def.name}`}
            onPointerDown={(e) => startDragSticker(e, stk, "move")}
            onClick={(e) => {
              if (!readonly) {
                e.stopPropagation();
                onSelectItem?.({ kind: "sticker", id: stk.id });
              }
            }}
            onKeyDown={(e) => handleItemKeyDown(e, "sticker", stk.id)}
            style={{
              position: "absolute",
              left: `${stk.x}px`,
              top: `${stk.y}px`,
              width: `${width}px`,
              height: `${height}px`,
              transform: `rotate(${stk.rotation || 0}deg)`,
              transformOrigin: "center center",
              zIndex: stk.zIndex || 2,
              pointerEvents: readonly ? "none" : "auto",
              cursor: readonly ? "default" : "grab",
              touchAction: "none",
              userSelect: "none",
            }}
          >
            {renderStickerGraphic(stk.stickerId)}

            {isSelected && (
              <SelectionOverlay
                label="sticker"
                rotation={stk.rotation || 0}
                isRotating={
                  activeDragInfo?.kind === "sticker" &&
                  activeDragInfo.id === stk.id &&
                  activeDragInfo.mode === "rotate"
                }
                onStartRotate={(e) => startDragSticker(e, stk, "rotate")}
                onStartResize={(e, corner) =>
                  startDragSticker(e, stk, "resize", corner)
                }
                onDelete={(e) => {
                  e.stopPropagation();
                  onChangeStickers?.(
                    stickers.filter((s) => s.id !== stk.id),
                    true
                  );
                  onSelectItem?.(null);
                }}
              />
            )}
          </div>
        );
      })}

      {/* Independent Text Blocks (Edit Mode composition & read-only display) */}
      {(readonly ? textBlocks.filter((tb) => hasMeaningfulJournalText(tb.text)) : textBlocks).map(
        (tb) => {
          const isEditing = !readonly && editingTextBlockId === tb.id;
          const isSelected =
            !readonly && selectedItem?.kind === "text" && selectedItem.id === tb.id;
          const fontFamily = getFontFamilyById(tb.fontFamilyId);

          return (
            <div
              key={tb.id}
              className="scrapbook-text-node"
              role={readonly ? undefined : "button"}
              tabIndex={readonly ? undefined : 0}
              aria-label={readonly ? undefined : `Text block: ${tb.text || "Empty text"}`}
              onPointerDown={(e) => startDragTextBlock(e, tb, "move")}
              onClick={(e) => {
                if (readonly) return;
                e.stopPropagation();
                onSelectItem?.({ kind: "text", id: tb.id });
              }}
              onDoubleClick={(e) => {
                if (readonly) return;
                e.stopPropagation();
                onSelectItem?.({ kind: "text", id: tb.id });
                onRequestEditTextBlock?.(tb.id);
              }}
              onKeyDown={(e) => handleItemKeyDown(e, "text", tb.id)}
              style={{
                position: "absolute",
                left: `${tb.x}px`,
                top: `${tb.y}px`,
                width: `${tb.width}px`,
                height: `${tb.height}px`,
                transform: `rotate(${tb.rotation || 0}deg)`,
                transformOrigin: "center center",
                zIndex: tb.zIndex || 3,
                pointerEvents: readonly ? "none" : "auto",
                cursor: readonly ? "default" : isEditing ? "text" : "grab",
                touchAction: isEditing ? "auto" : "none",
                userSelect: isEditing ? "text" : "none",
                fontFamily,
                fontSize: `${tb.fontSize}px`,
                color: tb.color,
                textAlign: tb.align,
                fontWeight: tb.fontWeight ?? 400,
                fontStyle: tb.italic || tb.fontFamilyId === "literary" ? "italic" : "normal",
              }}
            >
              {isEditing ? (
                <textarea
                  ref={inlineTextareaRef}
                  className="scrapbook-text-inline-editor"
                  value={tb.text}
                  maxLength={1200}
                  aria-label="Edit text block"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const val = e.target.value;
                    const next = textBlocks.map((item) =>
                      item.id === tb.id ? { ...item, text: val } : item
                    );
                    onChangeTextBlocks?.(next, false);
                  }}
                  onBlur={() => {
                    if (!hasMeaningfulJournalText(tb.text)) {
                      onChangeTextBlocks?.(
                        textBlocks.filter((item) => item.id !== tb.id),
                        true
                      );
                      onSelectItem?.(null);
                    } else {
                      onChangeTextBlocks?.(textBlocks, true);
                    }
                    onRequestEditTextBlock?.(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      if (!hasMeaningfulJournalText(tb.text)) {
                        onChangeTextBlocks?.(
                          textBlocks.filter((item) => item.id !== tb.id),
                          true
                        );
                        onSelectItem?.(null);
                      } else {
                        onChangeTextBlocks?.(textBlocks, true);
                      }
                      onRequestEditTextBlock?.(null);
                    }
                  }}
                />
              ) : (
                <p className="scrapbook-text-display">
                  {tb.text || (readonly ? "" : "Double-click to edit")}
                </p>
              )}

              {isSelected && !isEditing && (
                <SelectionOverlay
                  label="text block"
                  rotation={tb.rotation || 0}
                  isRotating={
                    activeDragInfo?.kind === "text" &&
                    activeDragInfo.id === tb.id &&
                    activeDragInfo.mode === "rotate"
                  }
                  onStartRotate={(e) => startDragTextBlock(e, tb, "rotate")}
                  onStartResize={(e, corner) =>
                    startDragTextBlock(e, tb, "resize", corner)
                  }
                  onDelete={(e) => {
                    e.stopPropagation();
                    onChangeTextBlocks?.(
                      textBlocks.filter((item) => item.id !== tb.id),
                      true
                    );
                    onSelectItem?.(null);
                  }}
                />
              )}
            </div>
          );
        }
      )}
    </div>
  );
}
