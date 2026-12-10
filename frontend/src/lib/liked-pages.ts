/**
 * Pure domain helpers for Between Letters — Liked Pages.
 *
 * Reuses the existing NotebookPage (`favoritado`) persistence model without
 * creating a second Like relationship or duplicating page media/text.
 */

import type { Notebook, NotebookPage } from "./journal-storage";

export const LIKED_HEART_HIGHLIGHT_DURATION_MS = 1600;
export const LIKED_HEART_WIGGLE_DURATION_MS = 460;
export const LIKED_CAROUSEL_DRAG_CLICK_GUARD_MS = 260;

/** Canonical Writing Mode journal sheet dimensions (580:820 portrait ratio). */
export const LIKED_PAGE_CANONICAL_WIDTH = 580;
export const LIKED_PAGE_CANONICAL_HEIGHT = 820;

export interface LikedPageRecord {
  id: string;
  journalId: string;
  journalTitle: string;
  journalCoverColor: string;
  pageId: string;
  pageNumber: number;
  pageIndex: number;
  likedAt: string | null;
  page: NotebookPage;
}

export function buildLikedPageCompositeId(journalId: string, pageId: string): string {
  return `${journalId}::${pageId}`;
}

/**
 * Normalizes, deduplicates by stable `${journalId}::${pageId}`, and sorts
 * liked-page records newest-liked first.
 */
export function reconcileLikedPages(rawRecords: unknown): LikedPageRecord[] {
  if (!Array.isArray(rawRecords)) return [];
  const seen = new Set<string>();
  const out: LikedPageRecord[] = [];

  for (const item of rawRecords) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<LikedPageRecord>;
    const journalId = typeof rec.journalId === "string" ? rec.journalId.trim() : "";
    const pageObj = rec.page;
    const rawPageId =
      typeof rec.pageId === "string" && rec.pageId.trim()
        ? rec.pageId.trim()
        : pageObj && (typeof pageObj.id === "string" || typeof pageObj.id === "number")
        ? String(pageObj.id).trim()
        : "";

    if (!journalId || !rawPageId || !pageObj || typeof pageObj !== "object") {
      continue;
    }
    if (!Boolean(pageObj.favoritado)) {
      continue;
    }

    const stableId = buildLikedPageCompositeId(journalId, rawPageId);
    if (seen.has(stableId)) continue;
    seen.add(stableId);

    const safePageIndex =
      typeof rec.pageIndex === "number" && Number.isInteger(rec.pageIndex) && rec.pageIndex >= 0
        ? rec.pageIndex
        : 0;
    const safePageNumber =
      typeof rec.pageNumber === "number" && Number.isInteger(rec.pageNumber) && rec.pageNumber >= 1
        ? rec.pageNumber
        : safePageIndex + 1;

    const likedAt =
      (typeof rec.likedAt === "string" && rec.likedAt) ||
      (typeof pageObj.likedAt === "string" && pageObj.likedAt) ||
      (typeof pageObj.atualizadoEm === "string" && pageObj.atualizadoEm) ||
      (typeof pageObj.criadoEm === "string" && pageObj.criadoEm) ||
      null;

    out.push({
      id: stableId,
      journalId,
      journalTitle:
        typeof rec.journalTitle === "string" && rec.journalTitle.trim()
          ? rec.journalTitle.trim()
          : "Personal Journal",
      journalCoverColor:
        typeof rec.journalCoverColor === "string" && rec.journalCoverColor.trim()
          ? rec.journalCoverColor.trim()
          : "marrom",
      pageId: rawPageId,
      pageNumber: safePageNumber,
      pageIndex: safePageIndex,
      likedAt,
      page: {
        ...pageObj,
        id: rawPageId,
        favoritado: true,
      },
    });
  }

  out.sort((a, b) => {
    const ta = a.likedAt ? Date.parse(a.likedAt) : 0;
    const tb = b.likedAt ? Date.parse(b.likedAt) : 0;
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });

  return out;
}

/**
 * Extracts liked pages strictly for the specified authenticated user from
 * cached/hydrated notebooks, keeping accounts completely isolated.
 */
export function extractLikedPagesFromNotebooks(
  notebooks: Notebook[],
  userId?: number | string | null
): LikedPageRecord[] {
  if (!userId || !Array.isArray(notebooks)) return [];
  const uidStr = String(userId);
  const raw: LikedPageRecord[] = [];

  for (const nb of notebooks) {
    if (!nb || !nb.id) continue;
    if (nb.ownerId == null || String(nb.ownerId) !== uidStr) continue;
    const pages = Array.isArray(nb.paginas) ? nb.paginas : [];
    for (let idx = 0; idx < pages.length; idx += 1) {
      const page = pages[idx];
      if (!page || !page.favoritado || !page.id) continue;
      const pageId = String(page.id).trim();
      if (!pageId) continue;

      raw.push({
        id: buildLikedPageCompositeId(nb.id, pageId),
        journalId: nb.id,
        journalTitle: nb.nome?.trim() || "Personal Journal",
        journalCoverColor: nb.corCapa || "marrom",
        pageId,
        pageNumber: idx + 1,
        pageIndex: idx,
        likedAt: page.likedAt || page.atualizadoEm || page.criadoEm || nb.atualizadoEm || null,
        page,
      });
    }
  }

  return reconcileLikedPages(raw);
}

/**
 * Builds the canonical deep-link into Writing Mode targeting the exact journal
 * and page ID (with page index fallback).
 */
export function buildLikedPageJournalHref(params: {
  journalId: string;
  pageId: string;
  pageIndex?: number;
}): string {
  const sp = new URLSearchParams();
  sp.set("notebook", params.journalId);
  sp.set("pageId", params.pageId);
  if (
    typeof params.pageIndex === "number" &&
    Number.isInteger(params.pageIndex) &&
    params.pageIndex >= 0
  ) {
    sp.set("page", String(params.pageIndex));
  }
  sp.set("mode", "writing");
  return `/journal?${sp.toString()}`;
}

/**
 * Resolves the target zero-based index inside a Journal's pages list.
 * Always prioritizes exact stable `pageId` over numeric `pageIndex` so
 * edits or insertions elsewhere in the volume never misroute the user.
 */
export function resolveTargetPageIndex(
  pages: ReadonlyArray<{ id?: string | null }>,
  target: { pageId?: string | null; pageIndex?: number | null }
): number {
  if (!Array.isArray(pages) || pages.length === 0) return 0;

  if (target.pageId && target.pageId.trim()) {
    const byId = pages.findIndex(
      (p) => p && p.id != null && String(p.id) === target.pageId!.trim()
    );
    if (byId >= 0) return byId;
  }

  if (
    typeof target.pageIndex === "number" &&
    Number.isInteger(target.pageIndex) &&
    target.pageIndex >= 0 &&
    target.pageIndex < pages.length
  ) {
    return target.pageIndex;
  }

  return 0;
}

/**
 * Determines whether the submenu heart icon feedback animation should play.
 * Fires ONLY after an authenticated user successfully persists a new Like
 * (unliked -> liked); never on unlike, failure, or guest mode.
 */
export function shouldTriggerLikeHeartAnimation(params: {
  isAuthenticated: boolean;
  isGuestMode: boolean;
  previousLiked: boolean;
  nextLiked: boolean;
  persisted: boolean;
}): boolean {
  return (
    params.isAuthenticated &&
    !params.isGuestMode &&
    !params.previousLiked &&
    params.nextLiked &&
    params.persisted
  );
}

/**
 * Guards carousel card clicks against drag gestures and the brief synthetic
 * click immediately following pointer release after dragging.
 */
export function isIntentionalCarouselClick(params: {
  moved: boolean;
  nowMs: number;
  suppressUntilMs: number;
}): boolean {
  if (params.moved) return false;
  return params.nowMs >= params.suppressUntilMs;
}

export interface OptimisticLikeResult {
  nextPages: NotebookPage[];
  previousLiked: boolean;
  previousLikedAt?: string;
  found: boolean;
}

/**
 * Produces an optimistic immutable copy of `pages` with the target page's
 * Like metadata updated immediately while leaving all page text, HTML,
 * photos, stickers, paper, and ink fields untouched.
 */
export function applyOptimisticPageLike(
  pages: ReadonlyArray<NotebookPage>,
  pageId: string,
  nextLiked: boolean,
  nowIso?: string
): OptimisticLikeResult {
  if (!Array.isArray(pages) || !pageId) {
    return { nextPages: [], previousLiked: false, found: false };
  }

  const targetId = String(pageId).trim();
  const timestamp = nowIso || new Date().toISOString();
  let previousLiked = false;
  let previousLikedAt: string | undefined;
  let found = false;

  const nextPages = pages.map((page) => {
    if (!page || String(page.id) !== targetId) return page;
    found = true;
    previousLiked = Boolean(page.favoritado);
    previousLikedAt = page.likedAt;

    if (nextLiked) {
      return {
        ...page,
        favoritado: true,
        likedAt: page.likedAt || timestamp,
      };
    }

    const updated: NotebookPage = {
      ...page,
      favoritado: false,
    };
    delete updated.likedAt;
    return updated;
  });

  return { nextPages, previousLiked, previousLikedAt, found };
}

/**
 * Restores a page's prior Like metadata after an optimistic API failure
 * without modifying any edits made to other pages in the volume.
 */
export function rollbackOptimisticPageLike(
  pages: ReadonlyArray<NotebookPage>,
  pageId: string,
  previousLiked: boolean,
  previousLikedAt?: string
): NotebookPage[] {
  if (!Array.isArray(pages) || !pageId) return [];
  const targetId = String(pageId).trim();

  return pages.map((page) => {
    if (!page || String(page.id) !== targetId) return page;
    if (previousLiked) {
      return {
        ...page,
        favoritado: true,
        ...(previousLikedAt ? { likedAt: previousLikedAt } : {}),
      };
    }
    const restored: NotebookPage = {
      ...page,
      favoritado: false,
    };
    delete restored.likedAt;
    return restored;
  });
}

export interface LikedCarouselMetrics {
  cardWidth: number;
  cardHeight: number;
  spread: number;
  depth: number;
  tilt: number;
  perspective: number;
  visibleCards: number;
  falloff: number;
  blur: number;
  shellHeight: number;
  radius: number;
}

/**
 * Computes responsive DepthCarousel geometry sized proportionally to both
 * the available gallery container width and viewport height while preserving
 * the canonical 580:820 portrait journal sheet ratio.
 */
export function computeLikedCarouselMetrics(params: {
  containerWidth: number;
  viewportHeight: number;
}): LikedCarouselMetrics {
  const safeContainerW = Math.max(
    260,
    Math.round(Number.isFinite(params.containerWidth) ? params.containerWidth : 960)
  );
  const safeViewportH = Math.max(
    520,
    Math.round(Number.isFinite(params.viewportHeight) ? params.viewportHeight : 800)
  );

  const isCompact = safeContainerW < 640;
  const isShortViewport = safeViewportH < 780;

  const chromeHeight = isCompact
    ? isShortViewport
      ? 148
      : 168
    : isShortViewport
    ? 156
    : 196;
  const shellPadding = isCompact ? 72 : isShortViewport ? 72 : 82;

  const maxCardHeight = Math.max(290, safeViewportH - chromeHeight - shellPadding);
  const widthFromHeight = Math.floor(
    (maxCardHeight * LIKED_PAGE_CANONICAL_WIDTH) / LIKED_PAGE_CANONICAL_HEIGHT
  );
  const widthFromContainer = isCompact
    ? Math.floor((safeContainerW - 40) / 1.24)
    : Math.floor((safeContainerW - 112) / 1.64);

  const minWidth = isCompact ? Math.min(228, Math.max(196, widthFromContainer)) : 310;
  const maxWidth = 480;
  const cardWidth = Math.max(
    minWidth,
    Math.min(maxWidth, widthFromHeight, widthFromContainer)
  );
  const cardHeight = Math.round(
    (cardWidth * LIKED_PAGE_CANONICAL_HEIGHT) / LIKED_PAGE_CANONICAL_WIDTH
  );

  const spread = Math.round(cardWidth * (isCompact ? 0.23 : 0.32));
  const depth = isCompact
    ? Math.round(Math.max(150, Math.min(200, cardWidth * 0.68)))
    : Math.round(Math.max(210, Math.min(265, cardWidth * 0.54)));
  const tilt = isCompact ? 16 : 19;
  const perspective = isCompact
    ? 1220
    : Math.round(Math.max(1500, Math.min(1820, cardWidth * 3.65)));
  const visibleCards = isCompact ? 3 : 4;
  const falloff = 0.18;
  const blur = isCompact ? 4 : 5;
  const shellHeight = Math.max(isCompact ? 390 : 460, cardHeight + shellPadding);
  const radius = isCompact ? 12 : 14;

  return {
    cardWidth,
    cardHeight,
    spread,
    depth,
    tilt,
    perspective,
    visibleCards,
    falloff,
    blur,
    shellHeight,
    radius,
  };
}
