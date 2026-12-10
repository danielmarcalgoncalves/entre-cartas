export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;

/**
 * Fallback frame dimensions matching `.polaroid-inner-photo-window`
 * (84.55% of 220px width × 68.28% of 268px height).
 */
export const DEFAULT_POLAROID_FRAME_SIZE: Dimensions = {
  width: 186,
  height: 183,
};

export interface Dimensions {
  width: number;
  height: number;
}

/**
 * Normalized crop state relative to frame width/height so framing remains
 * proportional across responsive resizes (`normX = tx / frame.width`).
 */
export interface ProfilePhotoCropState {
  normX: number;
  normY: number;
  zoom: number;
}

export const DEFAULT_PROFILE_PHOTO_CROP: ProfilePhotoCropState = {
  normX: 0,
  normY: 0,
  zoom: 1,
};

export interface CropLayoutMetrics {
  minCoverScale: number;
  effectiveScale: number;
  displayedWidth: number;
  displayedHeight: number;
  maxPanX: number;
  maxPanY: number;
  tx: number;
  ty: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hasPositiveDimensions(dims: Dimensions | null | undefined): dims is Dimensions {
  return Boolean(
    dims &&
      Number.isFinite(dims.width) &&
      Number.isFinite(dims.height) &&
      dims.width > 0 &&
      dims.height > 0
  );
}

/**
 * Adjust Current Photo menu option is available only when the user already has
 * a saved profile photo URL.
 */
export function canAdjustCurrentPhoto(photoUrl: string | null | undefined): boolean {
  return typeof photoUrl === "string" && photoUrl.trim().length > 0;
}

/**
 * Minimum uniform scale factor required so the image completely covers the
 * target crop frame with zero uncovered margins on either axis.
 */
export function computeMinCoverScale(frame: Dimensions, image: Dimensions): number {
  if (!hasPositiveDimensions(frame) || !hasPositiveDimensions(image)) {
    return 1;
  }
  return Math.max(frame.width / image.width, frame.height / image.height);
}

/**
 * Computes exact pixel dimensions, valid translation bounds, and frame edges
 * for rendering the portrait image without exposing black margins.
 */
export function computeCropLayout(
  crop: ProfilePhotoCropState,
  frame: Dimensions,
  image: Dimensions
): CropLayoutMetrics {
  const safeFrame = hasPositiveDimensions(frame) ? frame : DEFAULT_POLAROID_FRAME_SIZE;
  const safeImage = hasPositiveDimensions(image) ? image : safeFrame;

  const clampedZoom = clampNumber(
    Number.isFinite(crop.zoom) ? crop.zoom : MIN_CROP_ZOOM,
    MIN_CROP_ZOOM,
    MAX_CROP_ZOOM
  );
  const minCoverScale = computeMinCoverScale(safeFrame, safeImage);
  const effectiveScale = minCoverScale * clampedZoom;

  const displayedWidth = safeImage.width * effectiveScale;
  const displayedHeight = safeImage.height * effectiveScale;

  const maxPanX = Math.max(0, (displayedWidth - safeFrame.width) / 2);
  const maxPanY = Math.max(0, (displayedHeight - safeFrame.height) / 2);

  const rawTx = (Number.isFinite(crop.normX) ? crop.normX : 0) * safeFrame.width;
  const rawTy = (Number.isFinite(crop.normY) ? crop.normY : 0) * safeFrame.height;

  const tx = clampNumber(rawTx, -maxPanX, maxPanX);
  const ty = clampNumber(rawTy, -maxPanY, maxPanY);

  const left = (safeFrame.width - displayedWidth) / 2 + tx;
  const top = (safeFrame.height - displayedHeight) / 2 + ty;
  const right = left + displayedWidth;
  const bottom = top + displayedHeight;

  return {
    minCoverScale,
    effectiveScale,
    displayedWidth,
    displayedHeight,
    maxPanX,
    maxPanY,
    tx,
    ty,
    left,
    top,
    right,
    bottom,
  };
}

/**
 * Clamps any crop state against the real displayed image coverage bounds for the
 * given frame and image dimensions.
 */
export function clampCropState(
  crop: ProfilePhotoCropState,
  frame: Dimensions,
  image: Dimensions
): ProfilePhotoCropState {
  const safeFrame = hasPositiveDimensions(frame) ? frame : DEFAULT_POLAROID_FRAME_SIZE;
  const layout = computeCropLayout(crop, safeFrame, image);
  const zoom = clampNumber(
    Number.isFinite(crop.zoom) ? crop.zoom : MIN_CROP_ZOOM,
    MIN_CROP_ZOOM,
    MAX_CROP_ZOOM
  );

  return {
    normX: safeFrame.width > 0 ? layout.tx / safeFrame.width : 0,
    normY: safeFrame.height > 0 ? layout.ty / safeFrame.height : 0,
    zoom,
  };
}

/**
 * Updates zoom smoothly while preserving the user's current focal point at the
 * center of the crop frame and strictly re-clamping pan bounds so zooming out
 * never uncovers black margins.
 */
export function zoomCropState(
  current: ProfilePhotoCropState,
  nextZoom: number,
  frame: Dimensions,
  image: Dimensions
): ProfilePhotoCropState {
  const currentZoom = clampNumber(
    Number.isFinite(current.zoom) ? current.zoom : MIN_CROP_ZOOM,
    MIN_CROP_ZOOM,
    MAX_CROP_ZOOM
  );
  const targetZoom = clampNumber(
    Number.isFinite(nextZoom) ? nextZoom : MIN_CROP_ZOOM,
    MIN_CROP_ZOOM,
    MAX_CROP_ZOOM
  );

  const zoomRatio = targetZoom / currentZoom;
  return clampCropState(
    {
      normX: (Number.isFinite(current.normX) ? current.normX : 0) * zoomRatio,
      normY: (Number.isFinite(current.normY) ? current.normY : 0) * zoomRatio,
      zoom: targetZoom,
    },
    frame,
    image
  );
}

/**
 * Pans the image 1:1 with pointer displacement while compensating for any CSS
 * rotation applied to the outer Polaroid frame (e.g., -2.4deg), stopping
 * cleanly at the exact coverage edges.
 */
export function panCropStateByDelta(
  startCrop: ProfilePhotoCropState,
  deltaClientX: number,
  deltaClientY: number,
  frameRotationDeg: number,
  frame: Dimensions,
  image: Dimensions
): ProfilePhotoCropState {
  const safeFrame = hasPositiveDimensions(frame) ? frame : DEFAULT_POLAROID_FRAME_SIZE;
  const startLayout = computeCropLayout(startCrop, safeFrame, image);

  const rad = (-frameRotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localDx = deltaClientX * cos - deltaClientY * sin;
  const localDy = deltaClientX * sin + deltaClientY * cos;

  const nextTx = clampNumber(startLayout.tx + localDx, -startLayout.maxPanX, startLayout.maxPanX);
  const nextTy = clampNumber(startLayout.ty + localDy, -startLayout.maxPanY, startLayout.maxPanY);

  const zoom = clampNumber(
    Number.isFinite(startCrop.zoom) ? startCrop.zoom : MIN_CROP_ZOOM,
    MIN_CROP_ZOOM,
    MAX_CROP_ZOOM
  );

  return {
    normX: safeFrame.width > 0 ? nextTx / safeFrame.width : 0,
    normY: safeFrame.height > 0 ? nextTy / safeFrame.height : 0,
    zoom,
  };
}

/**
 * Computes the exact source rectangle in natural image pixels corresponding to
 * the visible crop window.
 */
export function computeSourceCropRect(
  crop: ProfilePhotoCropState,
  frame: Dimensions,
  image: Dimensions
): SourceCropRect {
  const safeFrame = hasPositiveDimensions(frame) ? frame : DEFAULT_POLAROID_FRAME_SIZE;
  const safeImage = hasPositiveDimensions(image) ? image : safeFrame;
  const layout = computeCropLayout(crop, safeFrame, safeImage);

  const sx = clampNumber(-layout.left / layout.effectiveScale, 0, safeImage.width);
  const sy = clampNumber(-layout.top / layout.effectiveScale, 0, safeImage.height);
  const sw = clampNumber(safeFrame.width / layout.effectiveScale, 1, safeImage.width - sx);
  const sh = clampNumber(safeFrame.height / layout.effectiveScale, 1, safeImage.height - sy);

  return { sx, sy, sw, sh };
}

export function areCropStatesEqual(
  a: ProfilePhotoCropState,
  b: ProfilePhotoCropState,
  eps = 1e-4
): boolean {
  return (
    Math.abs(a.normX - b.normX) <= eps &&
    Math.abs(a.normY - b.normY) <= eps &&
    Math.abs(a.zoom - b.zoom) <= eps
  );
}

/**
 * Parses persisted crop metadata safely, resetting any legacy incompatible
 * `{ offsetX, offsetY, scale }` entries back to the clean cover default.
 */
export function parseStoredCropState(raw: string | null): ProfilePhotoCropState {
  if (!raw) return DEFAULT_PROFILE_PHOTO_CROP;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.normX === "number" &&
      Number.isFinite(parsed.normX) &&
      typeof parsed.normY === "number" &&
      Number.isFinite(parsed.normY) &&
      typeof parsed.zoom === "number" &&
      Number.isFinite(parsed.zoom)
    ) {
      return {
        normX: parsed.normX,
        normY: parsed.normY,
        zoom: clampNumber(parsed.zoom, MIN_CROP_ZOOM, MAX_CROP_ZOOM),
      };
    }
  } catch {
    // Ignore malformed storage payload
  }
  return DEFAULT_PROFILE_PHOTO_CROP;
}

/**
 * Renders the exact visible crop preview to an offscreen canvas and produces a
 * high-quality JPEG File ready for the existing avatar upload endpoint.
 */
export async function renderCroppedPhotoFile(
  img: HTMLImageElement,
  crop: ProfilePhotoCropState,
  frame: Dimensions,
  outputWidth = 640
): Promise<File> {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    throw new Error("Portrait image is still loading. Please try again in a moment.");
  }

  const safeFrame = hasPositiveDimensions(frame) ? frame : DEFAULT_POLAROID_FRAME_SIZE;
  const natural: Dimensions = {
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
  const { sx, sy, sw, sh } = computeSourceCropRect(crop, safeFrame, natural);

  const canvas = document.createElement("canvas");
  canvas.width = outputWidth;
  canvas.height = Math.max(1, Math.round(outputWidth * (safeFrame.height / safeFrame.width)));

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to prepare portrait canvas in this browser.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error("Could not encode cropped portrait image."));
        }
      },
      "image/jpeg",
      0.92
    );
  });

  return new File([blob], "portrait-cropped.jpg", { type: "image/jpeg" });
}
