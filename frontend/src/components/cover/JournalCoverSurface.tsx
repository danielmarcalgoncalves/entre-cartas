"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  resolveAttachmentFilterCss,
  type JournalAttachmentStyle,
} from "@/lib/journal-storage";
import {
  COVER_CANVAS_HEIGHT,
  COVER_CANVAS_WIDTH,
  COVER_SPINE_SAFE_LEFT,
  getCoverFontFamily,
  normalizeCoverDesign,
  type CoverElement,
  type CoverImageElement,
  type CoverTextElement,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import "./journal-cover.css";

type ResizeCorner = "nw" | "ne" | "sw" | "se";

const CORNER_CURSORS: Record<ResizeCorner, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
};

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function getCoverImageFrameStyle(
  style: JournalAttachmentStyle | undefined
): React.CSSProperties {
  switch (style) {
    case "polaroid":
      return {
        backgroundColor: "#fbf8f1",
        padding: "8px 8px 22px 8px",
        borderRadius: "2px",
        boxShadow:
          "0 8px 20px rgba(8, 4, 1, 0.42), 0 1px 4px rgba(8, 4, 1, 0.25)",
        border: "1px solid rgba(180, 162, 134, 0.5)",
      };
    case "washi":
      return {
        backgroundColor: "#f8f3e8",
        padding: "5px",
        borderRadius: "2px",
        boxShadow: "0 6px 16px rgba(8, 4, 1, 0.36)",
        border: "1px solid rgba(170, 152, 124, 0.45)",
      };
    case "vintage":
      return {
        backgroundColor: "#efe4cf",
        padding: "6px",
        borderRadius: "3px",
        boxShadow: "0 6px 16px rgba(10, 5, 2, 0.4)",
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

function computeResizedCoverBox(params: {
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
  lockAspect: boolean;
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
    lockAspect,
  } = params;

  const rad = (rotationDeg * Math.PI) / 180;
  const localDx = dx * Math.cos(rad) + dy * Math.sin(rad);
  const localDy = -dx * Math.sin(rad) + dy * Math.cos(rad);
  const growsRight = corner === "se" || corner === "ne";
  const growsDown = corner === "se" || corner === "sw";

  const widthDelta = growsRight ? localDx : -localDx;
  const heightDelta = growsDown ? localDy : -localDy;

  if (!lockAspect) {
    const finalW = Math.round(clamp(origW + widthDelta, minW, COVER_CANVAS_WIDTH * 1.4));
    const finalH = Math.round(clamp(origH + heightDelta, minH, COVER_CANVAS_HEIGHT * 1.4));
    const x = growsRight ? origX : Math.round(origX + (origW - finalW));
    const y = growsDown ? origY : Math.round(origY + (origH - finalH));
    return { x, y, width: finalW, height: finalH };
  }

  const aspect = origH > 0 ? origW / origH : 1;
  let nextW = clamp(origW + widthDelta, minW, COVER_CANVAS_WIDTH * 1.4);
  let nextH = clamp(nextW / aspect, minH, COVER_CANVAS_HEIGHT * 1.4);
  nextW = clamp(nextH * aspect, minW, COVER_CANVAS_WIDTH * 1.4);

  const finalW = Math.round(nextW);
  const finalH = Math.round(nextH);
  const x = growsRight ? origX : Math.round(origX + (origW - finalW));
  const y = growsDown ? origY : Math.round(origY + (origH - finalH));
  return { x, y, width: finalW, height: finalH };
}

function CoverSelectionBox({
  element,
  isRotating,
  onStartRotate,
  onStartResize,
  onDelete,
}: {
  element: CoverElement;
  isRotating: boolean;
  onStartRotate: (e: React.PointerEvent) => void;
  onStartResize: (e: React.PointerEvent, corner: ResizeCorner) => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  const label = element.kind === "image" ? "cover image" : "cover text";
  const corners: Array<{ id: ResizeCorner; pos: React.CSSProperties }> = [
    { id: "nw", pos: { top: "-13px", left: "-13px" } },
    { id: "ne", pos: { top: "-13px", right: "-13px" } },
    { id: "sw", pos: { bottom: "-13px", left: "-13px" } },
    { id: "se", pos: { bottom: "-13px", right: "-13px" } },
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: `${element.x}px`,
        top: `${element.y}px`,
        width: `${element.width}px`,
        height: `${element.height}px`,
        transform: `rotate(${element.rotation || 0}deg)`,
        transformOrigin: "center center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "-3px",
          border: "1.5px solid #ead0a1",
          boxShadow: "0 0 0 1px rgba(18, 10, 4, 0.55)",
          borderRadius: "3px",
          pointerEvents: "none",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "-15px",
            left: "50%",
            width: "1.5px",
            height: "14px",
            transform: "translateX(-50%)",
            backgroundColor: "#ead0a1",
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
            boxShadow: "0 2px 6px rgba(15, 9, 4, 0.45)",
            color: "#6b4423",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "grab",
            touchAction: "none",
            pointerEvents: "auto",
          }}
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
            <path d="M21 12a9 9 0 1 1-3-6.7" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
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
              backgroundColor: "rgba(24, 18, 13, 0.94)",
              border: "1px solid rgba(207, 169, 111, 0.55)",
              color: "#f7ebd3",
              fontSize: "10px",
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            {Math.round(element.rotation || 0)}°
          </span>
        )}

        <button
          type="button"
          aria-label={`Remove ${label}`}
          title={`Remove ${label}`}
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
            boxShadow: "0 2px 6px rgba(15, 9, 4, 0.45)",
            color: "#fdf7eb",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            touchAction: "none",
            pointerEvents: "auto",
          }}
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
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
                boxShadow: "0 1px 4px rgba(15, 9, 4, 0.45)",
              }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

export interface JournalCoverSurfaceProps {
  coverDesign?: NotebookCoverDesign | null;
  fallbackColorId?: string | null;
  readonly?: boolean;
  /** Optional explicit CSS scale; if omitted, measured automatically from container size. */
  explicitScale?: number;
  selectedElementId?: string | null;
  editingTextId?: string | null;
  stageRef?: React.Ref<HTMLDivElement>;
  isStickerDropTarget?: boolean;
  showSpineStitching?: boolean;
  showBlankHintWhenEmpty?: boolean;
  onSelectElement?: (id: string | null) => void;
  onRequestEditText?: (id: string | null) => void;
  onChangeElements?: (next: CoverElement[], commit?: boolean) => void;
  onDeleteElement?: (id: string) => void;
}

export default function JournalCoverSurface({
  coverDesign,
  fallbackColorId,
  readonly = true,
  explicitScale,
  selectedElementId = null,
  editingTextId = null,
  stageRef,
  isStickerDropTarget = false,
  showSpineStitching = true,
  showBlankHintWhenEmpty = false,
  onSelectElement,
  onRequestEditText,
  onChangeElements,
  onDeleteElement,
}: JournalCoverSurfaceProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement>(null);
  const contourFilterId = `cover-paper-contour-${useId().replace(/:/g, "")}`;

  const [measuredScale, setMeasuredScale] = useState<number>(1);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [activeDrag, setActiveDrag] = useState<{
    id: string;
    mode: "move" | "resize" | "rotate";
  } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ v?: number; h?: number }>({});

  const normalized = normalizeCoverDesign(coverDesign, fallbackColorId);
  const elements = normalized.elements;
  const resolvedScale =
    typeof explicitScale === "number" && explicitScale > 0
      ? explicitScale
      : measuredScale;

  useEffect(() => {
    if (typeof explicitScale === "number" && explicitScale > 0) return;
    const node = viewportRef.current;
    if (!node) return;

    const updateScale = () => {
      const w = node.offsetWidth || node.clientWidth;
      const h = node.offsetHeight || node.clientHeight;
      if (w > 0 && h > 0) {
        const scaleX = w / COVER_CANVAS_WIDTH;
        const scaleY = h / COVER_CANVAS_HEIGHT;
        const nextScale = readonly
          ? Math.max(scaleX, scaleY)
          : Math.min(scaleX, scaleY);
        if (Number.isFinite(nextScale) && nextScale > 0) {
          setMeasuredScale(nextScale);
        }
      } else if (w > 0) {
        setMeasuredScale(w / COVER_CANVAS_WIDTH);
      }
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(node);
    return () => ro.disconnect();
  }, [explicitScale, readonly]);

  useEffect(() => {
    if (!readonly && editingTextId && inlineTextareaRef.current) {
      inlineTextareaRef.current.focus();
      inlineTextareaRef.current.select();
    }
  }, [readonly, editingTextId]);

  const startElementInteraction = (
    e: React.PointerEvent,
    element: CoverElement,
    mode: "move" | "resize" | "rotate",
    corner: ResizeCorner = "se"
  ) => {
    if (readonly) return;
    if (mode === "move" && editingTextId === element.id) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    onSelectElement?.(element.id);
    if (editingTextId && editingTextId !== element.id) {
      onRequestEditText?.(null);
    }

    setActiveDrag({ id: element.id, mode });

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = element.x;
    const origY = element.y;
    const origW = element.width;
    const origH = element.height;
    const origRot = element.rotation || 0;

    const stageRect = viewportRef.current?.getBoundingClientRect();
    const centerX = stageRect
      ? stageRect.left + (origX + origW / 2) * resolvedScale
      : startClientX;
    const centerY = stageRect
      ? stageRect.top + (origY + origH / 2) * resolvedScale
      : startClientY;
    const startAngle = Math.atan2(startClientY - centerY, startClientX - centerX);

    const printableCenterX =
      COVER_SPINE_SAFE_LEFT + (COVER_CANVAS_WIDTH - COVER_SPINE_SAFE_LEFT) / 2;
    const canvasCenterY = COVER_CANVAS_HEIGHT / 2;

    let latestList = elements;

    const applyTransform = (
      item: CoverElement,
      dx: number,
      dy: number,
      curAngle: number,
      shiftKey: boolean
    ): CoverElement => {
      if (mode === "move") {
        let nextX = Math.round(
          clamp(origX + dx, -Math.floor(origW * 0.6), COVER_CANVAS_WIDTH - 24)
        );
        let nextY = Math.round(
          clamp(origY + dy, -Math.floor(origH * 0.6), COVER_CANVAS_HEIGHT - 24)
        );

        const nextGuides: { v?: number; h?: number } = {};
        const itemCenterX = nextX + item.width / 2;
        const itemCenterY = nextY + item.height / 2;
        if (!shiftKey && Math.abs(itemCenterX - printableCenterX) <= 5) {
          nextX = Math.round(printableCenterX - item.width / 2);
          nextGuides.v = printableCenterX;
        } else if (!shiftKey && Math.abs(itemCenterX - COVER_CANVAS_WIDTH / 2) <= 4) {
          nextX = Math.round(COVER_CANVAS_WIDTH / 2 - item.width / 2);
          nextGuides.v = COVER_CANVAS_WIDTH / 2;
        }
        if (!shiftKey && Math.abs(itemCenterY - canvasCenterY) <= 5) {
          nextY = Math.round(canvasCenterY - item.height / 2);
          nextGuides.h = canvasCenterY;
        }
        setSnapGuides(nextGuides);

        return {
          ...item,
          x: nextX,
          y: nextY,
        };
      }

      if (mode === "resize") {
        const resized = computeResizedCoverBox({
          corner,
          dx,
          dy,
          origX,
          origY,
          origW,
          origH,
          rotationDeg: origRot,
          minW: item.kind === "text" ? 64 : 44,
          minH: item.kind === "text" ? 32 : 44,
          lockAspect: item.kind === "image" ? !shiftKey : shiftKey,
        });
        return {
          ...item,
          x: resized.x,
          y: resized.y,
          width: resized.width,
          height: resized.height,
        };
      }

      const degDelta = ((curAngle - startAngle) * 180) / Math.PI;
      let nextRot = Math.round(clamp(origRot + degDelta, -180, 180));
      if (shiftKey) {
        nextRot = Math.round(nextRot / 15) * 15;
      } else if (Math.abs(nextRot) <= 3) {
        nextRot = 0;
      }
      return {
        ...item,
        rotation: nextRot,
      };
    };

    const handleMove = (mv: PointerEvent) => {
      const safeScale = resolvedScale > 0 ? resolvedScale : 1;
      const dx = (mv.clientX - startClientX) / safeScale;
      const dy = (mv.clientY - startClientY) / safeScale;
      const curAngle = Math.atan2(mv.clientY - centerY, mv.clientX - centerX);

      latestList = elements.map((item) =>
        item.id === element.id
          ? applyTransform(item, dx, dy, curAngle, mv.shiftKey)
          : item
      );
      onChangeElements?.(latestList, false);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setActiveDrag(null);
      setSnapGuides({});
      onChangeElements?.(latestList, true);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const selectedElement =
    !readonly && selectedElementId
      ? elements.find((el) => el.id === selectedElementId) || null
      : null;

  return (
    <div
      ref={viewportRef}
      className={`jcover-viewport ${readonly ? "is-readonly" : "is-interactive"}`}
      onClick={(e) => {
        if (readonly) return;
        if (e.target === e.currentTarget) {
          onSelectElement?.(null);
          onRequestEditText?.(null);
        }
      }}
    >
      <div
        ref={stageRef}
        className={`jcover-stage jcover-stage--${normalized.backgroundColorId}${
          isStickerDropTarget ? " is-sticker-drop-active" : ""
        }`}
        style={{
          transform: `scale(${resolvedScale})`,
        }}
        onClick={(e) => {
          if (readonly) return;
          if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).dataset.coverBg === "true"
          ) {
            onSelectElement?.(null);
            onRequestEditText?.(null);
          }
        }}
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

        {/* Physical Leather Cover Base + Bound Left Spine Band */}
        <div className="jcover-leather-clip" aria-hidden="true">
          <div className="jcover-leather-base" />
          <div className="jcover-leather-grain" />
          <div className="jcover-leather-sheen" />
          <div className="jcover-spine-band">
            <span className="jcover-spine-rib jcover-spine-rib--1" />
            <span className="jcover-spine-rib jcover-spine-rib--2" />
            <span className="jcover-spine-rib jcover-spine-rib--3" />
            <span className="jcover-spine-rib jcover-spine-rib--4" />
            {showSpineStitching && <span className="jcover-spine-stitch" />}
          </div>
          {showSpineStitching && <div className="jcover-edge-stitch" />}
        </div>

        {/* Cover Artwork & Typography Elements (clipped at physical cover boundary) */}
        <div className="jcover-elements-clip" data-cover-bg="true">
          {!readonly && showBlankHintWhenEmpty && elements.length === 0 && (
            <div className="jcover-blank-studio-hint">
              <strong>Blank Journal Cover</strong>
              <span>
                Add photographs, stickers, or text blocks using the tools on the left.
              </span>
            </div>
          )}

          {elements.map((el) => {
            if (el.kind === "image") {
              const imgEl = el as CoverImageElement;
              const styleId = imgEl.style || "plain";
              const frameStyle = getCoverImageFrameStyle(styleId);
              const filterCss = resolveAttachmentFilterCss(styleId, imgEl.filter);
              const cutoutCss =
                styleId === "plain" && imgEl.borderlessContour === "paper"
                  ? `url(#${contourFilterId}) drop-shadow(0 4px 10px rgba(8, 4, 1, 0.35))`
                  : "";
              const combinedFilter =
                [cutoutCss, filterCss].filter(Boolean).join(" ") || undefined;
              const isBroken = Boolean(brokenImageIds[imgEl.id]);

              return (
                <div
                  key={imgEl.id}
                  role={readonly ? undefined : "button"}
                  tabIndex={readonly ? undefined : 0}
                  aria-label={
                    readonly
                      ? undefined
                      : `Cover image${imgEl.caption ? `: ${imgEl.caption}` : ""}`
                  }
                  onPointerDown={(e) => startElementInteraction(e, imgEl, "move")}
                  onClick={(e) => {
                    if (readonly) return;
                    e.stopPropagation();
                    onSelectElement?.(imgEl.id);
                    onRequestEditText?.(null);
                  }}
                  style={{
                    position: "absolute",
                    left: `${imgEl.x}px`,
                    top: `${imgEl.y}px`,
                    width: `${imgEl.width}px`,
                    height: `${imgEl.height}px`,
                    transform: `rotate(${imgEl.rotation || 0}deg)`,
                    transformOrigin: "center center",
                    zIndex: imgEl.zIndex,
                    pointerEvents: readonly ? "none" : "auto",
                    cursor: readonly ? "default" : "grab",
                    touchAction: "none",
                    boxSizing: "border-box",
                    ...frameStyle,
                  }}
                >
                  {styleId === "washi" && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        top: "-9px",
                        left: "50%",
                        transform: "translateX(-50%) rotate(-2deg)",
                        width: "54px",
                        height: "15px",
                        background: "rgba(218, 195, 152, 0.86)",
                        border: "1px solid rgba(176, 150, 108, 0.45)",
                        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.22)",
                        pointerEvents: "none",
                      }}
                    />
                  )}

                  <div
                    style={{
                      width: "100%",
                      height:
                        styleId === "polaroid" && imgEl.caption
                          ? "calc(100% - 18px)"
                          : "100%",
                      overflow: styleId === "plain" ? "visible" : "hidden",
                      backgroundColor:
                        styleId === "plain" ? "transparent" : "#e6dccb",
                      position: "relative",
                    }}
                  >
                    {isBroken ? (
                      <div className="jcover-img-broken">
                        <span>Image unavailable</span>
                      </div>
                    ) : (
                      <img
                        src={imgEl.url}
                        alt={imgEl.caption || "Journal cover photograph"}
                        draggable={false}
                        loading={readonly ? "lazy" : "eager"}
                        decoding="async"
                        onError={() =>
                          setBrokenImageIds((prev) => ({
                            ...prev,
                            [imgEl.id]: true,
                          }))
                        }
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: styleId === "plain" ? "contain" : "cover",
                          display: "block",
                          filter: combinedFilter,
                        }}
                      />
                    )}
                  </div>

                  {styleId === "polaroid" && imgEl.caption && (
                    <div
                      style={{
                        marginTop: "3px",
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
                      {imgEl.caption}
                    </div>
                  )}
                </div>
              );
            }

            const txtEl = el as CoverTextElement;
            const isEditing = !readonly && editingTextId === txtEl.id;
            const fontFamily = getCoverFontFamily(txtEl.fontFamilyId);

            return (
              <div
                key={txtEl.id}
                className="jcover-text-node"
                role={readonly ? undefined : "button"}
                tabIndex={readonly ? undefined : 0}
                aria-label={
                  readonly ? undefined : `Cover text: ${txtEl.text || "Empty text"}`
                }
                onPointerDown={(e) => startElementInteraction(e, txtEl, "move")}
                onClick={(e) => {
                  if (readonly) return;
                  e.stopPropagation();
                  onSelectElement?.(txtEl.id);
                }}
                onDoubleClick={(e) => {
                  if (readonly) return;
                  e.stopPropagation();
                  onSelectElement?.(txtEl.id);
                  onRequestEditText?.(txtEl.id);
                }}
                onKeyDown={(e) => {
                  if (readonly || isEditing) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onRequestEditText?.(txtEl.id);
                  }
                }}
                style={{
                  position: "absolute",
                  left: `${txtEl.x}px`,
                  top: `${txtEl.y}px`,
                  width: `${txtEl.width}px`,
                  height: `${txtEl.height}px`,
                  transform: `rotate(${txtEl.rotation || 0}deg)`,
                  transformOrigin: "center center",
                  zIndex: txtEl.zIndex,
                  pointerEvents: readonly ? "none" : "auto",
                  cursor: readonly ? "default" : isEditing ? "text" : "grab",
                  touchAction: isEditing ? "auto" : "none",
                  fontFamily,
                  fontSize: `${txtEl.fontSize}px`,
                  color: txtEl.color,
                  textAlign: txtEl.align,
                  fontWeight: txtEl.fontWeight ?? 400,
                  fontStyle: txtEl.italic ? "italic" : "normal",
                }}
              >
                {isEditing ? (
                  <textarea
                    ref={inlineTextareaRef}
                    className="jcover-text-inline-editor"
                    value={txtEl.text}
                    aria-label="Edit cover text"
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const val = e.target.value;
                      const next = elements.map((item) =>
                        item.id === txtEl.id ? { ...item, text: val } : item
                      );
                      onChangeElements?.(next, false);
                    }}
                    onBlur={(e) => {
                      if (!e.currentTarget.value.trim()) {
                        onDeleteElement?.(txtEl.id);
                      } else {
                        onChangeElements?.(elements, true);
                      }
                      onRequestEditText?.(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.stopPropagation();
                        if (!e.currentTarget.value.trim()) {
                          onDeleteElement?.(txtEl.id);
                        } else {
                          onChangeElements?.(elements, true);
                        }
                        onRequestEditText?.(null);
                      }
                    }}
                  />
                ) : (
                  <p className="jcover-text-display">
                    {txtEl.text || (readonly ? "" : "Double-click to edit")}
                  </p>
                )}
              </div>
            );
          })}

          {!readonly && typeof snapGuides.v === "number" && (
            <span
              className="jcover-snap-guide-v"
              style={{ left: `${snapGuides.v}px` }}
              aria-hidden="true"
            />
          )}
          {!readonly && typeof snapGuides.h === "number" && (
            <span
              className="jcover-snap-guide-h"
              style={{ top: `${snapGuides.h}px` }}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Unclipped Interactive Selection Box Overlay */}
        {!readonly && selectedElement && editingTextId !== selectedElement.id && (
          <div className="jcover-selection-portal">
            <CoverSelectionBox
              element={selectedElement}
              isRotating={
                activeDrag?.id === selectedElement.id &&
                activeDrag.mode === "rotate"
              }
              onStartRotate={(e) =>
                startElementInteraction(e, selectedElement, "rotate")
              }
              onStartResize={(e, corner) =>
                startElementInteraction(e, selectedElement, "resize", corner)
              }
              onDelete={(e) => {
                e.stopPropagation();
                onDeleteElement?.(selectedElement.id);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
