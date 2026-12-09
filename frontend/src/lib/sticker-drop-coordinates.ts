export type CanvasRectLike = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type StickerDropClampMode = "contain" | "cover-bleed";

export interface StickerDropPosition {
  x: number;
  y: number;
  effectiveScale: number;
}

export interface DroppableStickerLike {
  id?: string | null;
  defaultWidth?: number | null;
  defaultHeight?: number | null;
  url?: string | null;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

/**
 * Validates that a catalog sticker definition carries positive natural dimensions
 * and (when required by the cover editor) a concrete asset URL.
 */
export function isValidStickerForDrop(
  sticker: DroppableStickerLike | null | undefined,
  requireUrl = false
): boolean {
  if (!sticker || typeof sticker.id !== "string" || sticker.id.trim().length === 0) {
    return false;
  }
  const w = sticker.defaultWidth;
  const h = sticker.defaultHeight;
  if (typeof w !== "number" || !Number.isFinite(w) || w <= 0) return false;
  if (typeof h !== "number" || !Number.isFinite(h) || h <= 0) return false;
  if (requireUrl) {
    if (typeof sticker.url !== "string" || sticker.url.trim().length === 0) {
      return false;
    }
  }
  return true;
}

/**
 * Checks whether a client viewport coordinate lies inside a rendered canvas rect.
 */
export function isPointInsideCanvasRect(
  clientX: number,
  clientY: number,
  rect: CanvasRectLike | null | undefined
): boolean {
  if (!rect) return false;
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    return false;
  }
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  return (
    clientX >= rect.left &&
    clientX <= rect.left + rect.width &&
    clientY >= rect.top &&
    clientY <= rect.top + rect.height
  );
}

/**
 * Converts a browser viewport pointer position into canonical canvas coordinates
 * using the live rendered bounding rect (which incorporates CSS transforms, zoom,
 * responsive scaling, scroll offsets, and viewport placement).
 *
 * Returns null if the point is outside the canvas or inputs are invalid.
 */
export function viewportPointToCanvasDropPosition(params: {
  clientX: number;
  clientY: number;
  canvasRect: CanvasRectLike | null | undefined;
  canonicalWidth: number;
  canonicalHeight: number;
  itemWidth: number;
  itemHeight: number;
  clampMode: StickerDropClampMode;
}): StickerDropPosition | null {
  const {
    clientX,
    clientY,
    canvasRect,
    canonicalWidth,
    canonicalHeight,
    itemWidth,
    itemHeight,
    clampMode,
  } = params;

  if (!isPointInsideCanvasRect(clientX, clientY, canvasRect) || !canvasRect) {
    return null;
  }
  if (
    !Number.isFinite(canonicalWidth) ||
    !Number.isFinite(canonicalHeight) ||
    !Number.isFinite(itemWidth) ||
    !Number.isFinite(itemHeight) ||
    canonicalWidth <= 0 ||
    canonicalHeight <= 0 ||
    itemWidth <= 0 ||
    itemHeight <= 0
  ) {
    return null;
  }

  const normX = (clientX - canvasRect.left) / canvasRect.width;
  const normY = (clientY - canvasRect.top) / canvasRect.height;

  const centerX = normX * canonicalWidth;
  const centerY = normY * canonicalHeight;

  const rawX = centerX - itemWidth / 2;
  const rawY = centerY - itemHeight / 2;

  let x: number;
  let y: number;

  if (clampMode === "cover-bleed") {
    const minX = -Math.floor(itemWidth * 0.6);
    const maxX = Math.max(minX, canonicalWidth - 24);
    const minY = -Math.floor(itemHeight * 0.6);
    const maxY = Math.max(minY, canonicalHeight - 24);
    x = Math.round(clamp(rawX, minX, maxX));
    y = Math.round(clamp(rawY, minY, maxY));
  } else {
    const maxX = Math.max(0, canonicalWidth - itemWidth);
    const maxY = Math.max(0, canonicalHeight - itemHeight);
    x = Math.round(clamp(rawX, 0, maxX));
    y = Math.round(clamp(rawY, 0, maxY));
  }

  const scaleX = canvasRect.width / canonicalWidth;
  const scaleY = canvasRect.height / canonicalHeight;
  const effectiveScale = (scaleX + scaleY) / 2;

  return { x, y, effectiveScale };
}
