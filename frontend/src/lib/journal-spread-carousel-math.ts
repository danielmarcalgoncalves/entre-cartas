/**
 * Pure physical geometry and 3D pose mathematics for JournalSpreadCarousel.
 * Zero DOM/React imports so all layout & animation calculations can be unit-tested directly.
 */

export const A5_PAGE_WIDTH_MM = 148;
export const A5_PAGE_HEIGHT_MM = 210;
export const A5_PAGE_ASPECT = A5_PAGE_WIDTH_MM / A5_PAGE_HEIGHT_MM; // ~0.70476 (portrait)
export const OPEN_SPREAD_ASPECT = (A5_PAGE_WIDTH_MM * 2) / A5_PAGE_HEIGHT_MM; // ~1.40952 (two portrait A5 pages)

// Supplied carousel pose & folding angles (degrees)
export const OPEN = 5; // center spread's gentle V curvature at the spine
export const SIDE = 80; // angle toward center for stacked side spreads
export const FOLD = 174; // page folding shut over its partner

export interface SpreadDimensions {
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
  pageAspect: number;
  spreadAspect: number;
}

export interface SpreadPose {
  x: number;
  z: number;
  left: number;
  right: number;
  shadeLeft: number;
  shadeRight: number;
  opacity: number;
  hidden: boolean;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Open double-page spread aspect ratio (2 x A5 portrait sheets side-by-side).
 * Kept consistent across every viewport so individual pages always retain ~0.705 A5 proportions.
 */
export function spreadAspect(_stageW?: number, _stageH?: number): number {
  return OPEN_SPREAD_ASPECT;
}

/**
 * Computes the open spread width from available stage dimensions, reserving
 * room for flanking perspective spreads and vertical clearance.
 */
export function spreadWidth(stageW: number, stageH: number): number {
  if (stageW <= 0 || stageH <= 0) return 0;

  const widthFactor = stageW < 640 ? 0.88 : stageW < 1024 ? 0.70 : 0.58;
  const maxByWidth = stageW * widthFactor;
  const maxByHeight = stageH * 0.88 * OPEN_SPREAD_ASPECT;
  const raw = Math.round(Math.min(maxByWidth, maxByHeight, 860));

  if (raw <= 0) return 0;
  // Keep even pixel width so left and right pages split with identical integer widths.
  return raw === 1 ? 2 : raw - (raw % 2);
}

/**
 * Full pixel geometry for the double-page spread and each individual A5 page.
 */
export function spreadDimensions(stageW: number, stageH: number): SpreadDimensions {
  const width = spreadWidth(stageW, stageH);
  if (width <= 0) {
    return {
      width: 0,
      height: 0,
      pageWidth: 0,
      pageHeight: 0,
      pageAspect: A5_PAGE_ASPECT,
      spreadAspect: OPEN_SPREAD_ASPECT,
    };
  }

  const height = Math.round(width / OPEN_SPREAD_ASPECT);
  const pageWidth = width / 2;
  const pageHeight = height;

  return {
    width,
    height,
    pageWidth,
    pageHeight,
    pageAspect: pageHeight > 0 ? pageWidth / pageHeight : A5_PAGE_ASPECT,
    spreadAspect: height > 0 ? width / height : OPEN_SPREAD_ASPECT,
  };
}

/**
 * Where spread `p` steps from the centre sits. 0 is open in the middle; +-1 is the first
 * page of each stack, and further ones step outwards and back.
 */
export function poseFor(p: number, w: number): SpreadPose {
  const d = Math.abs(p);
  const a = d < 1 ? d : 1;
  const s = p < 0 ? -1 : 1;
  const out = d > 1 ? d - 1 : 0;
  const x = s * (a * (w * 0.5 + w * 0.03) + out * w * 0.055);
  const rawZ = -(a * w * 0.42 + out * w * 0.06);
  const z = rawZ === 0 ? 0 : rawZ;
  // Pages on the side they stack to turn edge-on; the other page folds shut over them.
  // The fold eases in (a * a) so the leaving and arriving spreads overlap mid-turn.
  const fold = a * a;
  const left = p > 0 ? OPEN + (FOLD - OPEN) * fold : OPEN + (SIDE - OPEN) * a;
  const right = p < 0 ? -(OPEN + (FOLD - OPEN) * fold) : -(OPEN + (SIDE - OPEN) * a);
  const shade = (deg: number) => clamp((Math.abs(deg) - OPEN) / 95, 0, 0.62);
  return {
    x,
    z,
    left,
    right,
    shadeLeft: shade(left),
    shadeRight: shade(right),
    opacity: clamp(7.2 - d, 0, 1),
    hidden: d > 7.2,
  };
}

/** Where a drag lets go: the nearest spread, nudged by the flick. */
export function settle(pos: number, velocity: number, n: number): number {
  return clamp(Math.round(pos + clamp(velocity * 0.18, -1.5, 1.5)), 0, Math.max(0, n - 1));
}

/** Tween length for a jump of `steps` spreads; longer jumps riffle faster per page. */
export function durationFor(steps: number): number {
  return steps <= 0 ? 0 : Math.round(560 * Math.sqrt(Math.min(steps, 12)));
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
