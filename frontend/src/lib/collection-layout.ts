import {
  normalizeCoverDesign,
  resolveCoverColorId,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import type { Notebook, NotebookCoverColor } from "@/lib/journal-storage";

export const COLLECTION_LAYOUT_STORAGE_PREFIX = "entre-cartas:collection-layout:v1:";
export const COLLECTION_BOOK_NATIVE_WIDTH = 340;
export const COLLECTION_BOOK_NATIVE_HEIGHT = 481;
export const MAX_PORTRAIT_ROTATION_DEG = 16;

export const REF_TABLE_WIDTH = 1280;
export const REF_PAGE_HEIGHT = 760;
export const REF_BASE_BOOK_SCALE = 0.86;

export type JournalOrientation = "vertical";

export interface JournalCollectionLayout {
  journalId: string;
  x: number;
  y: number;
  rotation: number;
  orientation: JournalOrientation;
  scale: number;
  zIndex: number;
}

export interface CollectionJournalItem {
  id: string;
  title: string;
  coverColor: NotebookCoverColor;
  coverDesign: NotebookCoverDesign;
  pageCount: number;
  createdAt?: string;
  updatedAt?: string;
  collectionLayout?: JournalCollectionLayout | null;
}

export interface ProjectedCollectionItem {
  item: CollectionJournalItem;
  layout: JournalCollectionLayout;
  centerX: number;
  centerY: number;
  visualScale: number;
  rotationDeg: number;
  zIndex: number;
  rotatedWidth: number;
  rotatedHeight: number;
}

export interface FocusedJournalTransform {
  deltaX: number;
  deltaY: number;
  scale: number;
  displayWidth: number;
  displayHeight: number;
  targetCenterX: number;
  targetCenterY: number;
}

interface OrientedRect {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  rotationDeg: number;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Deterministic 32-bit FNV-1a hash mapped to [0, 1).
 * Used when deterministically migrating legacy horizontal layouts into upright
 * portrait diagonal tilts so existing journals stay stable across reloads.
 */
function hashStringToUnit(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

/**
 * Enforces upright portrait-only tilts within [-16°, +16°].
 * Legacy horizontal or steep rotations are deterministically mapped into natural
 * diagonal portrait tilts ([5.5°, 15.5°] keeping original tilt sign).
 */
export function normalizePortraitRotation(
  rawRotation: number,
  journalId: string
): number {
  const bounded = clamp(rawRotation, -180, 180);
  if (Math.abs(bounded) <= MAX_PORTRAIT_ROTATION_DEG) {
    return roundTo(bounded, 2);
  }
  const sign = bounded >= 0 ? 1 : -1;
  const unit = hashStringToUnit(`${journalId}:${Math.round(bounded)}`);
  return roundTo(sign * (5.5 + unit * 10), 2);
}

export function needsPortraitMigration(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const candidate = raw as Record<string, unknown>;
  if (candidate.orientation === "horizontal") return true;
  if (
    typeof candidate.rotation === "number" &&
    Number.isFinite(candidate.rotation) &&
    Math.abs(candidate.rotation) > MAX_PORTRAIT_ROTATION_DEG
  ) {
    return true;
  }
  return false;
}

export function normalizeCollectionLayout(
  raw: unknown,
  journalId: string
): JournalCollectionLayout | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.x !== "number" ||
    !Number.isFinite(candidate.x) ||
    typeof candidate.y !== "number" ||
    !Number.isFinite(candidate.y) ||
    typeof candidate.rotation !== "number" ||
    !Number.isFinite(candidate.rotation) ||
    typeof candidate.scale !== "number" ||
    !Number.isFinite(candidate.scale) ||
    typeof candidate.zIndex !== "number" ||
    !Number.isFinite(candidate.zIndex)
  ) {
    return null;
  }

  const resolvedId =
    typeof candidate.journalId === "string" && candidate.journalId.trim()
      ? candidate.journalId.trim()
      : journalId;

  const rotation = normalizePortraitRotation(candidate.rotation, resolvedId);

  return {
    journalId: resolvedId,
    x: roundTo(clamp(candidate.x, 0.04, 0.96), 4),
    y: roundTo(clamp(candidate.y, 0.04, 25), 4),
    rotation,
    orientation: "vertical",
    scale: roundTo(clamp(candidate.scale, 0.85, 1.15), 3),
    zIndex: Math.round(clamp(candidate.zIndex, 1, 500)),
  };
}

export function mapNotebookToCollectionItem(nb: Notebook): CollectionJournalItem {
  const coverColor = resolveCoverColorId(
    nb.capa?.backgroundColorId || nb.corCapa
  );
  const coverDesign = normalizeCoverDesign(nb.capa, coverColor);
  const pageCount =
    typeof nb.pageCount === "number"
      ? Math.max(0, nb.pageCount)
      : Array.isArray(nb.paginas)
      ? nb.paginas.length
      : 0;

  return {
    id: nb.id,
    title: nb.nome?.trim() || "Untitled Journal",
    coverColor: coverDesign.backgroundColorId,
    coverDesign,
    pageCount,
    createdAt: nb.criadoEm,
    updatedAt: nb.atualizadoEm,
    collectionLayout: normalizeCollectionLayout(nb.collectionLayout, nb.id),
  };
}

export function getRotatedFootprint(
  width: number,
  height: number,
  rotationDeg: number
): { width: number; height: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    width: width * c + height * s,
    height: width * s + height * c,
  };
}

/**
 * 2D Separating Axis Theorem overlap/gap depth between two oriented rectangles.
 * Returns positive value (> 0) for minimum overlap penetration in px,
 * or negative value (<= 0) representing clear separation gap along the best separating axis.
 */
export function computeObbOverlapDepth(a: OrientedRect, b: OrientedRect): number {
  const radA = (a.rotationDeg * Math.PI) / 180;
  const radB = (b.rotationDeg * Math.PI) / 180;

  const uAx = Math.cos(radA);
  const uAy = Math.sin(radA);
  const vAx = -uAy;
  const vAy = uAx;

  const uBx = Math.cos(radB);
  const uBy = Math.sin(radB);
  const vBx = -uBy;
  const vBy = uBx;

  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;

  const axes: ReadonlyArray<readonly [number, number]> = [
    [uAx, uAy],
    [vAx, vAy],
    [uBx, uBy],
    [vBx, vBy],
  ];

  let minPenetration = Infinity;

  for (const [ax, ay] of axes) {
    const projD = Math.abs(dx * ax + dy * ay);
    const rA =
      a.hw * Math.abs(uAx * ax + uAy * ay) +
      a.hh * Math.abs(vAx * ax + vAy * ay);
    const rB =
      b.hw * Math.abs(uBx * ax + uBy * ay) +
      b.hh * Math.abs(vBx * ax + vBy * ay);
    const penetration = rA + rB - projD;
    if (penetration < minPenetration) {
      minPenetration = penetration;
    }
  }

  return minPenetration;
}

function buildReferenceObb(layout: JournalCollectionLayout): OrientedRect {
  const w = COLLECTION_BOOK_NATIVE_WIDTH * REF_BASE_BOOK_SCALE * layout.scale;
  const h = COLLECTION_BOOK_NATIVE_HEIGHT * REF_BASE_BOOK_SCALE * layout.scale;
  const fp = getRotatedFootprint(w, h, layout.rotation);
  const minX = 24 + fp.width / 2;
  const maxX = Math.max(minX, REF_TABLE_WIDTH - 24 - fp.width / 2);
  const cx = clamp(layout.x * REF_TABLE_WIDTH, minX, maxX);
  const cy = Math.max(18 + fp.height / 2, layout.y * REF_PAGE_HEIGHT);
  return {
    cx,
    cy,
    hw: w / 2,
    hh: h / 2,
    rotationDeg: layout.rotation,
  };
}

function pickOrganicPortraitPose(
  existingLayouts: JournalCollectionLayout[],
  rng: () => number
): { rotation: number; orientation: JournalOrientation; scale: number } {
  const scale = roundTo(0.95 + rng() * 0.1, 3);

  if (existingLayouts.length === 0) {
    const sign = rng() < 0.55 ? -1 : 1;
    const angle = roundTo(sign * (2.5 + rng() * 8.5), 2);
    return {
      rotation: angle,
      orientation: "vertical",
      scale: roundTo(0.97 + rng() * 0.06, 3),
    };
  }

  const prev1 = existingLayouts[existingLayouts.length - 1]?.rotation ?? 0;
  const prev2 =
    existingLayouts.length >= 2
      ? existingLayouts[existingLayouts.length - 2]?.rotation ?? 0
      : null;
  const lastSign = prev1 >= 0 ? 1 : -1;

  let chosen = 0;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const sign = rng() < 0.62 ? -lastSign : lastSign;
    const roll = rng();

    let mag: number;
    if (roll < 0.24) {
      // Mostly straight upright
      mag = 0.8 + rng() * 3.2;
    } else if (roll < 0.66) {
      // Slightly tilted
      mag = 5.0 + rng() * 5.0;
    } else {
      // More visibly diagonal
      mag = 11.0 + rng() * 5.0;
    }

    chosen = roundTo(sign * mag, 2);
    const farFromPrev1 = Math.abs(chosen - prev1) >= 3.2;
    const farFromPrev2 = prev2 === null || Math.abs(chosen - prev2) >= 3.2;
    if (farFromPrev1 && farFromPrev2) break;
  }

  return {
    rotation: clamp(chosen, -MAX_PORTRAIT_ROTATION_DEG, MAX_PORTRAIT_ROTATION_DEG),
    orientation: "vertical",
    scale,
  };
}

/**
 * Generates a cohesive, tightly grouped, portrait-only randomized tabletop
 * placement for a newly created journal without moving existing journals.
 */
export function generateNextJournalLayout(
  journalId: string,
  existingLayouts: JournalCollectionLayout[],
  rng: () => number = Math.random
): JournalCollectionLayout {
  const maxExistingZ = existingLayouts.reduce(
    (max, l) => Math.max(max, l.zIndex || 1),
    0
  );
  const nextZ = Math.min(500, maxExistingZ + 1);
  const { rotation, orientation, scale } = pickOrganicPortraitPose(
    existingLayouts,
    rng
  );

  if (existingLayouts.length === 0) {
    return {
      journalId,
      x: roundTo(0.4 + rng() * 0.2, 4),
      y: roundTo(0.44 + rng() * 0.12, 4),
      rotation,
      orientation,
      scale,
      zIndex: 1,
    };
  }

  const candW = COLLECTION_BOOK_NATIVE_WIDTH * REF_BASE_BOOK_SCALE * scale;
  const candH = COLLECTION_BOOK_NATIVE_HEIGHT * REF_BASE_BOOK_SCALE * scale;
  const fp = getRotatedFootprint(candW, candH, rotation);
  const rotHalfW = fp.width / 2;
  const rotHalfH = fp.height / 2;

  const padX = 24;
  const padTop = 18;
  const padBottom = 28;

  const minRefX = padX + rotHalfW;
  const maxRefX = Math.max(minRefX + 12, REF_TABLE_WIDTH - padX - rotHalfW);
  const minRefY = padTop + rotHalfH;
  const baseMaxY = Math.max(minRefY + 36, REF_PAGE_HEIGHT - padBottom - rotHalfH);

  const existingObbs = existingLayouts.map(buildReferenceObb);
  const existingSumX = existingObbs.reduce(
    (sum, obb) => sum + obb.cx / REF_TABLE_WIDTH,
    0
  );

  const maxSubtleOverlapPx = 26;
  const minCenterDistPx = 225;
  let bestCandidate: { x: number; y: number; score: number } | null = null;

  // Search progressively taller vertical windows so journals cluster tightly
  // and tuck directly beneath upper notebooks instead of leaving empty gaps.
  for (let band = 0; band < 14; band += 1) {
    const bandBottom = baseMaxY + band * 360;
    const spanX = Math.max(1, maxRefX - minRefX);
    const spanY = Math.max(1, bandBottom - minRefY);

    const candidates: Array<{ cx: number; cy: number }> = [];

    // 1. Elliptical neighbor-halo candidates right around existing notebooks
    for (const obb of existingObbs) {
      for (let k = 0; k < 10; k += 1) {
        const theta = (k / 10) * Math.PI * 2 + (rng() - 0.5) * 0.45;
        const rx = 275 + rng() * 80;
        const ry = 365 + rng() * 85;
        const cx = clamp(obb.cx + Math.cos(theta) * rx, minRefX, maxRefX);
        const cy = clamp(obb.cy + Math.sin(theta) * ry, minRefY, bandBottom);
        candidates.push({ cx, cy });
      }
    }

    // 2. Stratified jitter grid across the active window
    const cols = 8;
    const rows = 4 + Math.min(4, band);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const u = (c + 0.12 + rng() * 0.76) / cols;
        const v = (r + 0.12 + rng() * 0.76) / rows;
        candidates.push({
          cx: clamp(minRefX + u * spanX, minRefX, maxRefX),
          cy: clamp(minRefY + v * spanY, minRefY, bandBottom),
        });
      }
    }

    // 3. Free random samples
    for (let s = 0; s < 48; s += 1) {
      candidates.push({
        cx: minRefX + rng() * spanX,
        cy: minRefY + rng() * spanY,
      });
    }

    let windowBest: { x: number; y: number; score: number } | null = null;

    for (const pt of candidates) {
      const candObb: OrientedRect = {
        cx: pt.cx,
        cy: pt.cy,
        hw: candW / 2,
        hh: candH / 2,
        rotationDeg: rotation,
      };

      let maxOverlap = -Infinity;
      let minCenterDist = Infinity;
      let minAbsDx = Infinity;
      let minAbsDy = Infinity;

      for (const other of existingObbs) {
        const overlap = computeObbOverlapDepth(candObb, other);
        if (overlap > maxOverlap) maxOverlap = overlap;

        const cDist = Math.hypot(pt.cx - other.cx, pt.cy - other.cy);
        if (cDist < minCenterDist) minCenterDist = cDist;

        minAbsDx = Math.min(minAbsDx, Math.abs(pt.cx - other.cx));
        minAbsDy = Math.min(minAbsDy, Math.abs(pt.cy - other.cy));
      }

      if (maxOverlap > maxSubtleOverlapPx || minCenterDist < minCenterDistPx) {
        continue;
      }

      const nearestGap = -maxOverlap; // >0 clear gap, <0 slight overlap
      const normX = pt.cx / REF_TABLE_WIDTH;
      const nextAvgX = (existingSumX + normX) / (existingObbs.length + 1);
      const balanceScore = -Math.abs(nextAvgX - 0.5) * 145;

      // Strongly reward compact proximity ([-14px, +26px]) and penalize wide gaps
      let proximityScore: number;
      if (nearestGap >= -14 && nearestGap <= 26) {
        proximityScore = 76 - Math.abs(nearestGap - 8) * 0.9;
      } else if (nearestGap > 26) {
        proximityScore = 58 - (nearestGap - 26) * 1.85;
      } else {
        proximityScore = 54 - Math.abs(nearestGap + 14) * 1.4;
      }

      // Gently prefer filling upper available desk surface before pushing downward
      const verticalBias = -(pt.cy - minRefY) * 0.06;
      // Avoid rigid horizontal or vertical grid alignment
      const antiGridPenalty =
        (minAbsDy < 20 ? -22 : 0) + (minAbsDx < 18 ? -14 : 0);
      const organicJitter = (rng() - 0.5) * 16;

      const score =
        proximityScore +
        balanceScore +
        verticalBias +
        antiGridPenalty +
        organicJitter;

      if (!windowBest || score > windowBest.score) {
        windowBest = {
          x: roundTo(normX, 4),
          y: roundTo(pt.cy / REF_PAGE_HEIGHT, 4),
          score,
        };
      }
    }

    if (windowBest) {
      bestCandidate = windowBest;
      break;
    }
  }

  if (!bestCandidate) {
    const fallbackY = 1.05 + existingLayouts.length * 0.48;
    bestCandidate = {
      x: roundTo(0.28 + rng() * 0.44, 4),
      y: roundTo(fallbackY, 4),
      score: 0,
    };
  }

  return {
    journalId,
    x: bestCandidate.x,
    y: bestCandidate.y,
    rotation,
    orientation,
    scale,
    zIndex: nextZ,
  };
}

/**
 * Reconciles user journals with persisted layouts:
 * - Preserves all existing valid upright portrait placements verbatim
 * - Deterministically migrates any legacy horizontal layouts to portrait tilts
 * - Hydrates server-stored layouts missing from localStorage
 * - Generates randomized placements ONLY for genuinely newly added journals
 * - Prunes deleted journals
 */
export function reconcileCollectionLayouts(
  items: CollectionJournalItem[],
  persistedMap: Record<string, JournalCollectionLayout>,
  rng: () => number = Math.random
): {
  layouts: Record<string, JournalCollectionLayout>;
  addedLayouts: Record<string, JournalCollectionLayout>;
  migratedLayouts: Record<string, JournalCollectionLayout>;
  removedIds: string[];
  changed: boolean;
} {
  const uniqueItems: CollectionJournalItem[] = [];
  const seenIds = new Set<string>();
  for (const item of items) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    uniqueItems.push(item);
  }

  const nextLayouts: Record<string, JournalCollectionLayout> = {};
  const addedLayouts: Record<string, JournalCollectionLayout> = {};
  const migratedLayouts: Record<string, JournalCollectionLayout> = {};
  const activeIdSet = new Set(uniqueItems.map((i) => i.id));
  const removedIds: string[] = [];

  for (const existingId of Object.keys(persistedMap)) {
    if (!activeIdSet.has(existingId)) {
      removedIds.push(existingId);
    }
  }

  const pendingNewItems: CollectionJournalItem[] = [];
  for (const item of uniqueItems) {
    const rawLocal = persistedMap[item.id] as unknown;
    const localNorm = normalizeCollectionLayout(rawLocal, item.id);
    if (localNorm) {
      nextLayouts[item.id] = localNorm;
      if (needsPortraitMigration(rawLocal)) {
        migratedLayouts[item.id] = localNorm;
      }
      continue;
    }

    const rawServer = item.collectionLayout as unknown;
    const serverNorm = normalizeCollectionLayout(rawServer, item.id);
    if (serverNorm) {
      nextLayouts[item.id] = serverNorm;
      if (needsPortraitMigration(rawServer)) {
        migratedLayouts[item.id] = serverNorm;
      }
      continue;
    }

    pendingNewItems.push(item);
  }

  for (const item of pendingNewItems) {
    const generated = generateNextJournalLayout(
      item.id,
      Object.values(nextLayouts),
      rng
    );
    nextLayouts[item.id] = generated;
    addedLayouts[item.id] = generated;
  }

  const changed =
    removedIds.length > 0 ||
    Object.keys(addedLayouts).length > 0 ||
    Object.keys(migratedLayouts).length > 0 ||
    uniqueItems.some(
      (item) => !persistedMap[item.id] && Boolean(nextLayouts[item.id])
    );

  return {
    layouts: nextLayouts,
    addedLayouts,
    migratedLayouts,
    removedIds,
    changed,
  };
}

function relaxScreenOverlaps(
  nodes: Array<{
    cx: number;
    cy: number;
    hw: number;
    hh: number;
    rotHalfW: number;
    rotHalfH: number;
    rotationDeg: number;
    minCX: number;
    maxCX: number;
    minCY: number;
  }>,
  maxAllowedOverlapPx: number,
  minCenterDistPx: number,
  iterations = 18
) {
  if (nodes.length <= 1) return;

  for (let iter = 0; iter < iterations; iter += 1) {
    let anyMoved = false;

    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        const overlap = computeObbOverlapDepth(
          { cx: a.cx, cy: a.cy, hw: a.hw, hh: a.hh, rotationDeg: a.rotationDeg },
          { cx: b.cx, cy: b.cy, hw: b.hw, hh: b.hh, rotationDeg: b.rotationDeg }
        );
        const centerDist = Math.hypot(b.cx - a.cx, b.cy - a.cy);

        const overlapExcess = overlap - maxAllowedOverlapPx;
        const distDeficit = minCenterDistPx - centerDist;
        if (overlapExcess <= 0 && distDeficit <= 0) continue;

        const neededShift = Math.max(overlapExcess, distDeficit) + 3;
        let dx = b.cx - a.cx;
        let dy = b.cy - a.cy;
        const dist = Math.hypot(dx, dy);

        if (dist < 1) {
          dx = 0.42;
          dy = 0.91;
        } else {
          dx /= dist;
          dy /= dist;
        }

        const pushX = dx * neededShift * 0.54;
        const pushY = dy * neededShift * 0.56;

        const nextACX = clamp(a.cx - pushX, a.minCX, a.maxCX);
        const nextBCX = clamp(b.cx + pushX, b.minCX, b.maxCX);
        let nextACY = Math.max(a.minCY, a.cy - pushY);
        let nextBCY = Math.max(a.minCY, b.cy + pushY);

        if (
          Math.abs(nextBCX - nextACX) < 12 &&
          Math.abs(nextBCY - nextACY) < 12
        ) {
          if (a.cy <= b.cy) {
            nextBCY = Math.max(b.minCY, b.cy + neededShift);
          } else {
            nextACY = Math.max(a.minCY, a.cy + neededShift);
          }
        }

        a.cx = nextACX;
        b.cx = nextBCX;
        a.cy = nextACY;
        b.cy = nextBCY;
        anyMoved = true;
      }
    }

    if (!anyMoved) break;
  }
}

/**
 * Projects normalized persistent layouts onto the current tabletop viewport.
 * Renders substantially larger upright portrait notebooks grouped cohesively
 * across desktop, tablet, and mobile without hiding covers or clipping edges.
 */
export function projectCollectionLayoutsToViewport(
  items: CollectionJournalItem[],
  layouts: Record<string, JournalCollectionLayout>,
  params: {
    tableWidth: number;
    availableHeight: number;
    isMobile: boolean;
    isTablet: boolean;
  }
): {
  projected: ProjectedCollectionItem[];
  tableHeight: number;
} {
  const safeWidth = Math.max(280, params.tableWidth || 320);
  const safeAvailHeight = Math.max(460, params.availableHeight || 620);

  const uniqueItems: CollectionJournalItem[] = [];
  const seenIds = new Set<string>();
  for (const item of items) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    uniqueItems.push(item);
  }

  if (uniqueItems.length === 0) {
    return {
      projected: [],
      tableHeight: safeAvailHeight,
    };
  }

  // Mobile (< 640px): large upright portrait notebooks staggered tightly along vertical scroll
  if (params.isMobile || safeWidth < 600) {
    const baseBookScale = clamp((safeWidth - 28) / 410, 0.64, 0.78);
    const ordered = [...uniqueItems].sort((a, b) => {
      const la = layouts[a.id];
      const lb = layouts[b.id];
      if (!la || !lb) return a.id.localeCompare(b.id);
      const bandA = Math.floor(la.y * 2.2);
      const bandB = Math.floor(lb.y * 2.2);
      if (bandA !== bandB) return bandA - bandB;
      if (Math.abs(la.y - lb.y) > 0.08) return la.y - lb.y;
      if (Math.abs(la.x - lb.x) > 0.02) return la.x - lb.x;
      return a.id.localeCompare(b.id);
    });

    const padX = 14;
    let cursorY = 18;
    const projected: ProjectedCollectionItem[] = [];

    for (let idx = 0; idx < ordered.length; idx += 1) {
      const item = ordered[idx];
      const rawLayout = layouts[item.id];
      const layout: JournalCollectionLayout = rawLayout
        ? {
            ...rawLayout,
            rotation: normalizePortraitRotation(rawLayout.rotation, item.id),
            orientation: "vertical",
          }
        : {
            journalId: item.id,
            x: idx % 2 === 0 ? 0.36 : 0.64,
            y: 0.35 + idx * 0.45,
            rotation: idx % 2 === 0 ? -7.5 : 8.5,
            orientation: "vertical",
            scale: 1,
            zIndex: idx + 1,
          };

      const visualScale = roundTo(clamp(baseBookScale * layout.scale, 0.58, 0.82), 4);
      const w = COLLECTION_BOOK_NATIVE_WIDTH * visualScale;
      const h = COLLECTION_BOOK_NATIVE_HEIGHT * visualScale;
      const fp = getRotatedFootprint(w, h, layout.rotation);
      const minCX = padX + fp.width / 2;
      const maxCX = Math.max(minCX, safeWidth - padX - fp.width / 2);

      const normX = clamp((layout.x - 0.14) / 0.72, 0, 1);
      const centerX = Math.round(minCX + normX * (maxCX - minCX));
      const centerY = Math.round(cursorY + fp.height / 2);

      projected.push({
        item,
        layout,
        centerX,
        centerY,
        visualScale,
        rotationDeg: layout.rotation,
        zIndex: layout.zIndex,
        rotatedWidth: Math.round(fp.width),
        rotatedHeight: Math.round(fp.height),
      });

      cursorY += fp.height + 18;
    }

    return {
      projected,
      tableHeight: Math.max(safeAvailHeight, Math.round(cursorY + 24)),
    };
  }

  // Tablet & Desktop projection
  const isTablet = params.isTablet || safeWidth < 960;
  const baseBookScale = isTablet
    ? clamp((safeWidth / 820) * 0.74, 0.62, 0.8)
    : clamp((safeWidth / REF_TABLE_WIDTH) * REF_BASE_BOOK_SCALE, 0.74, 0.96);
  const pageHeight = isTablet
    ? Math.max(700, safeAvailHeight * 1.05)
    : Math.max(660, Math.min(860, safeAvailHeight));
  const padX = isTablet ? 20 : 24;
  const padTop = isTablet ? 18 : 20;

  // Keep multi-book spread cohesive even on very wide monitors
  const effectiveSpreadWidth = isTablet
    ? safeWidth
    : Math.min(safeWidth, Math.max(1220, safeWidth * 0.92));
  const spreadOffset = (safeWidth - effectiveSpreadWidth) / 2;

  const working = uniqueItems.map((item, idx) => {
    const rawLayout = layouts[item.id];
    const layout: JournalCollectionLayout = rawLayout
      ? {
          ...rawLayout,
          rotation: normalizePortraitRotation(rawLayout.rotation, item.id),
          orientation: "vertical",
        }
      : {
          journalId: item.id,
          x: 0.5,
          y: 0.5 + idx * 0.35,
          rotation: -6,
          orientation: "vertical",
          scale: 1,
          zIndex: idx + 1,
        };

    const visualScale = roundTo(clamp(baseBookScale * layout.scale, 0.58, 1.02), 4);
    const w = COLLECTION_BOOK_NATIVE_WIDTH * visualScale;
    const h = COLLECTION_BOOK_NATIVE_HEIGHT * visualScale;
    const fp = getRotatedFootprint(w, h, layout.rotation);
    const minCX = padX + fp.width / 2;
    const maxCX = Math.max(minCX, safeWidth - padX - fp.width / 2);
    const minCY = padTop + fp.height / 2;

    const rawCenterX = spreadOffset + layout.x * effectiveSpreadWidth;

    return {
      item,
      layout,
      visualScale,
      cx: clamp(rawCenterX, minCX, maxCX),
      cy: Math.max(minCY, layout.y * pageHeight),
      hw: w / 2,
      hh: h / 2,
      rotHalfW: fp.width / 2,
      rotHalfH: fp.height / 2,
      rotationDeg: layout.rotation,
      minCX,
      maxCX,
      minCY,
    };
  });

  const maxAllowedOverlap = isTablet ? 14 : 22;
  const minCenterDist = isTablet
    ? 185 * (baseBookScale / 0.74)
    : 215 * (baseBookScale / REF_BASE_BOOK_SCALE);
  relaxScreenOverlaps(working, maxAllowedOverlap, minCenterDist, isTablet ? 24 : 18);

  let maxBottom = 0;
  const projected: ProjectedCollectionItem[] = working.map((node) => {
    const bottom = node.cy + node.rotHalfH;
    if (bottom > maxBottom) maxBottom = bottom;
    return {
      item: node.item,
      layout: node.layout,
      centerX: Math.round(node.cx),
      centerY: Math.round(node.cy),
      visualScale: node.visualScale,
      rotationDeg: node.rotationDeg,
      zIndex: node.layout.zIndex,
      rotatedWidth: Math.round(node.rotHalfW * 2),
      rotatedHeight: Math.round(node.rotHalfH * 2),
    };
  });

  return {
    projected,
    tableHeight: Math.max(safeAvailHeight, Math.round(maxBottom + 44)),
  };
}

export function computeFocusedJournalTransform(params: {
  anchorRect: { left: number; top: number; width: number; height: number };
  viewportWidth: number;
  viewportHeight: number;
  sidebarInsetLeft?: number;
}): FocusedJournalTransform {
  const {
    anchorRect,
    viewportWidth,
    viewportHeight,
    sidebarInsetLeft = 0,
  } = params;

  const isCompact = viewportWidth <= 768;
  const actionReserveBottom = isCompact ? 148 : 132;
  const topPadding = isCompact ? 68 : 40;
  const horizontalInset = isCompact ? 32 : 84;

  const usableWidth = Math.max(
    180,
    viewportWidth - sidebarInsetLeft - horizontalInset
  );
  const usableHeight = Math.max(
    220,
    viewportHeight - topPadding - actionReserveBottom
  );

  const maxFocusW = Math.min(390, usableWidth * 0.86);
  const maxFocusH = Math.min(550, usableHeight * 0.9);
  const rawScale = Math.min(
    maxFocusW / COLLECTION_BOOK_NATIVE_WIDTH,
    maxFocusH / COLLECTION_BOOK_NATIVE_HEIGHT
  );
  const scale = roundTo(clamp(rawScale, 0.56, 1.15), 3);

  const displayWidth = Math.round(COLLECTION_BOOK_NATIVE_WIDTH * scale);
  const displayHeight = Math.round(COLLECTION_BOOK_NATIVE_HEIGHT * scale);

  const targetCenterX =
    sidebarInsetLeft + (viewportWidth - sidebarInsetLeft) / 2;
  const targetCenterY = topPadding + usableHeight / 2;

  const currentCenterX = anchorRect.left + anchorRect.width / 2;
  const currentCenterY = anchorRect.top + anchorRect.height / 2;

  return {
    deltaX: Math.round(targetCenterX - currentCenterX),
    deltaY: Math.round(targetCenterY - currentCenterY),
    scale,
    displayWidth,
    displayHeight,
    targetCenterX: Math.round(targetCenterX),
    targetCenterY: Math.round(targetCenterY),
  };
}

export function getCollectionLayoutStorageKey(
  userId?: number | string | null
): string | null {
  if (userId === undefined || userId === null || String(userId).trim() === "") {
    return null;
  }
  return `${COLLECTION_LAYOUT_STORAGE_PREFIX}${String(userId).trim()}`;
}

export function loadStoredCollectionLayoutsWithMigration(
  userId?: number | string | null
): {
  layouts: Record<string, JournalCollectionLayout>;
  migratedLayouts: Record<string, JournalCollectionLayout>;
} {
  if (typeof window === "undefined") {
    return { layouts: {}, migratedLayouts: {} };
  }
  const key = getCollectionLayoutStorageKey(userId);
  if (!key) return { layouts: {}, migratedLayouts: {} };

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { layouts: {}, migratedLayouts: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { layouts: {}, migratedLayouts: {} };
    }
    const layouts: Record<string, JournalCollectionLayout> = {};
    const migratedLayouts: Record<string, JournalCollectionLayout> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      const normalized = normalizeCollectionLayout(entry, id);
      if (normalized) {
        layouts[id] = normalized;
        if (needsPortraitMigration(entry)) {
          migratedLayouts[id] = normalized;
        }
      }
    }
    return { layouts, migratedLayouts };
  } catch {
    return { layouts: {}, migratedLayouts: {} };
  }
}

export function loadStoredCollectionLayouts(
  userId?: number | string | null
): Record<string, JournalCollectionLayout> {
  return loadStoredCollectionLayoutsWithMigration(userId).layouts;
}

export function saveStoredCollectionLayouts(
  userId: number | string | null | undefined,
  layouts: Record<string, JournalCollectionLayout>
): void {
  if (typeof window === "undefined") return;
  const key = getCollectionLayoutStorageKey(userId);
  if (!key) return;

  try {
    window.localStorage.setItem(key, JSON.stringify(layouts));
  } catch {}
}

export function removeJournalFromStoredCollectionLayout(
  userId: number | string | null | undefined,
  journalId: string
): void {
  if (typeof window === "undefined" || !journalId) return;
  const key = getCollectionLayoutStorageKey(userId);
  if (!key) return;

  try {
    const current = loadStoredCollectionLayouts(userId);
    if (Object.prototype.hasOwnProperty.call(current, journalId)) {
      delete current[journalId];
      window.localStorage.setItem(key, JSON.stringify(current));
    }
  } catch {}
}
