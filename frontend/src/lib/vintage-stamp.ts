/**
 * Vintage "B.L" ink stamp geometry, color, and wear mask data.
 *
 * Pure TypeScript definition with zero React/DOM dependencies so both the
 * component and automated SVG/CSS validation suites inspect the same source.
 */

export const STAMP_INITIALS = "B.L";
export const STAMP_VIEWBOX = "0 0 112 112";
export const STAMP_INK_REFERENCE_HEX = "#8b2626";
export const STAMP_INK_PRIMARY_HEX = "#9b2f2f";
export const STAMP_ROTATION_DEG = -10;
export const STAMP_INITIAL_SCALE = 1.4;
export const STAMP_FINAL_SCALE = 1;
export const STAMP_IMPACT_DURATION_MS = 200;

export interface StampRingSpec {
  id: string;
  cx: number;
  cy: number;
  r: number;
  strokeWidth: number;
  strokeDasharray: string;
  strokeDashoffset: number;
  opacity: number;
}

/**
 * Concentric circular stamp rings with irregular dry-ink breaks simulating
 * uneven pressure from a manual rubber seal pressed onto antique paper.
 */
export const VINTAGE_STAMP_RINGS: readonly StampRingSpec[] = [
  {
    id: "outer-ring",
    cx: 56,
    cy: 56,
    r: 47,
    strokeWidth: 2.35,
    strokeDasharray: "28 3.2 44 2.1 19 4.5 52 2.4 31 3.8 66 2.8",
    strokeDashoffset: 7,
    opacity: 0.94,
  },
  {
    id: "inner-ring",
    cx: 56,
    cy: 56,
    r: 40.5,
    strokeWidth: 1.25,
    strokeDasharray: "34 2.6 22 4.1 48 2.2 26 3.5 54 2.9",
    strokeDashoffset: 19,
    opacity: 0.82,
  },
] as const;

export interface StampWearSpeck {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotate?: number;
  opacity: number;
}

/**
 * Deterministic ink-dropouts placed primarily along the rings and perimeter
 * inside the SVG mask so the seal looks hand-inked while "B.L" remains sharp.
 */
export const VINTAGE_STAMP_WEAR_SPECKS: readonly StampWearSpeck[] = [
  { cx: 22, cy: 25, rx: 3.1, ry: 1.4, rotate: -34, opacity: 0.55 },
  { cx: 88, cy: 24, rx: 2.6, ry: 1.3, rotate: 42, opacity: 0.5 },
  { cx: 99, cy: 61, rx: 1.8, ry: 3.4, rotate: 12, opacity: 0.52 },
  { cx: 79, cy: 96, rx: 3.2, ry: 1.5, rotate: -26, opacity: 0.48 },
  { cx: 29, cy: 93, rx: 2.7, ry: 1.2, rotate: 31, opacity: 0.56 },
  { cx: 11, cy: 52, rx: 1.5, ry: 2.9, rotate: -8, opacity: 0.46 },
  { cx: 58, cy: 10, rx: 3.6, ry: 1.3, rotate: 6, opacity: 0.45 },
  { cx: 52, cy: 101, rx: 2.8, ry: 1.1, rotate: -9, opacity: 0.44 },
  { cx: 43, cy: 53, rx: 0.9, ry: 0.9, opacity: 0.22 },
  { cx: 69, cy: 63, rx: 1.0, ry: 0.8, opacity: 0.2 },
] as const;
