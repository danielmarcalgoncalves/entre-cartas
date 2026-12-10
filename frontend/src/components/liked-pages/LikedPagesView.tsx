"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/services/api";
import { useSaveDestination } from "@/components/SaveDestinationProvider";
import { CANONICAL_PAGE_HEIGHT, CANONICAL_PAGE_WIDTH } from "@/components/notebook-experience/NotebookPage";
import DepthCarousel from "@/components/liked-pages/DepthCarousel";
import LikedPageSheetPreview from "@/components/liked-pages/LikedPageSheetPreview";
import {
  ACTIVE_NOTEBOOK_ID_KEY,
  ACTIVE_NOTEBOOK_PAGE_KEY,
  JOURNAL_UPDATED_EVENT,
  SESSION_CLEARED_EVENT,
  getPaperColorById,
  loadAllRawNotebooks,
  saveAllNotebooks,
} from "@/lib/journal-storage";
import {
  buildLikedPageJournalHref,
  computeLikedCarouselMetrics,
  reconcileLikedPages,
  type LikedPageRecord,
} from "@/lib/liked-pages";
import "./liked-pages.css";

type LoadStatus = "loading" | "ready" | "error";

export default function LikedPagesView() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { showSaveErrorToast } = useSaveDestination();

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [likedPages, setLikedPages] = useState<LikedPageRecord[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [removingLikeId, setRemovingLikeId] = useState<string | null>(null);

  const [carouselViewportWidth, setCarouselViewportWidth] = useState<number>(1120);
  const [windowSize, setWindowSize] = useState<{ w: number; h: number }>({
    w: 1440,
    h: 900,
  });

  const carouselShellRef = useRef<HTMLDivElement | null>(null);
  const previewCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedBeforePreviewRef = useRef<HTMLElement | null>(null);

  const loadLikedPages = useCallback(async () => {
    if (authLoading) return;
    if (!user?.id) {
      setLikedPages([]);
      setSelectedItemId(null);
      setErrorMessage(null);
      setStatus("ready");
      return;
    }

    setStatus("loading");
    setErrorMessage(null);
    try {
      const res = await api.journal.listLikedPages();
      const next = reconcileLikedPages(res?.likedPages);
      setLikedPages(next);
      setActiveIndex((prev) =>
        next.length === 0 ? 0 : Math.min(prev, next.length - 1)
      );
      setStatus("ready");
    } catch (err: any) {
      setErrorMessage(
        err?.message || "Unable to load your liked pages right now."
      );
      setStatus("error");
    }
  }, [authLoading, user?.id]);

  useEffect(() => {
    void loadLikedPages();
  }, [loadLikedPages]);

  // Keep synced with session clear, local journal updates, and multi-tab storage changes
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleSessionCleared = () => {
      setLikedPages([]);
      setSelectedItemId(null);
      setActiveIndex(0);
    };

    const handleJournalUpdated = (event: Event) => {
      const source = (event as CustomEvent<{ source?: string }>).detail?.source;
      if (source === "liked-pages-unlike") return;
      if (user?.id) {
        void loadLikedPages();
      }
    };

    const handleStorage = () => {
      if (user?.id) {
        void loadLikedPages();
      }
    };

    window.addEventListener(SESSION_CLEARED_EVENT, handleSessionCleared);
    window.addEventListener(JOURNAL_UPDATED_EVENT, handleJournalUpdated);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, handleSessionCleared);
      window.removeEventListener(JOURNAL_UPDATED_EVENT, handleJournalUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, [user?.id, loadLikedPages]);

  // Responsive card dimensions preserving exact 580:820 sheet ratio
  useEffect(() => {
    const el = carouselShellRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && Number.isFinite(w)) {
        setCarouselViewportWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [status, likedPages.length]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncSize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setWindowSize({ w: vw, h: vh });
      const measuredShell = carouselShellRef.current?.clientWidth;
      if (measuredShell && Number.isFinite(measuredShell)) {
        setCarouselViewportWidth(measuredShell);
      } else {
        // Approximate available gallery stage width prior to ResizeObserver tick
        const estSidebarW = vw >= 768 ? 240 : 0;
        setCarouselViewportWidth(Math.min(1360, Math.max(280, vw - estSidebarW - 48)));
      }
    };
    syncSize();
    window.addEventListener("resize", syncSize);
    return () => window.removeEventListener("resize", syncSize);
  }, []);

  const selectedItem = useMemo(
    () => likedPages.find((item) => item.id === selectedItemId) ?? null,
    [likedPages, selectedItemId]
  );

  // Close stale preview if the selected item disappears after reload/unlike/deletion
  useEffect(() => {
    if (selectedItemId && !selectedItem) {
      setSelectedItemId(null);
    }
  }, [selectedItemId, selectedItem]);

  const closePreview = useCallback(() => {
    setSelectedItemId(null);
    const prevFocus = lastFocusedBeforePreviewRef.current;
    lastFocusedBeforePreviewRef.current = null;
    if (prevFocus && typeof prevFocus.focus === "function") {
      requestAnimationFrame(() => prevFocus.focus());
    }
  }, []);

  // Escape dismissal, focus management, and scroll lock when preview is open
  useEffect(() => {
    if (!selectedItem) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => {
      previewCloseBtnRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePreview();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedItem, closePreview]);

  const handleOpenItemPreview = useCallback((item: LikedPageRecord, index: number) => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      lastFocusedBeforePreviewRef.current = document.activeElement;
    }
    setActiveIndex(index);
    setSelectedItemId(item.id);
  }, []);

  const handleViewInJournal = useCallback(
    (item: LikedPageRecord) => {
      setSelectedItemId(null);
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, item.journalId);
          window.localStorage.setItem(ACTIVE_NOTEBOOK_PAGE_KEY, String(item.pageIndex));
        }
      } catch {}

      router.push(
        buildLikedPageJournalHref({
          journalId: item.journalId,
          pageId: item.pageId,
          pageIndex: item.pageIndex,
        })
      );
    },
    [router]
  );

  const handleRemoveLike = useCallback(
    async (item: LikedPageRecord) => {
      if (!user?.id || removingLikeId) return;
      setRemovingLikeId(item.id);

      try {
        await api.journal.setPageLike(item.journalId, item.pageId, false);

        // Sync local notebook cache cleanly without removing the underlying page
        const all = loadAllRawNotebooks();
        const nextAll = all.map((nb) => {
          if (nb.id !== item.journalId) return nb;
          if (nb.ownerId != null && String(nb.ownerId) !== String(user.id)) return nb;
          return {
            ...nb,
            paginas: (nb.paginas || []).map((p) =>
              p && String(p.id) === item.pageId
                ? { ...p, favoritado: false, likedAt: undefined }
                : p
            ),
          };
        });
        saveAllNotebooks(nextAll, "liked-pages-unlike");

        setLikedPages((prev) => {
          const remaining = prev.filter((entry) => entry.id !== item.id);
          setActiveIndex((curIdx) =>
            remaining.length === 0 ? 0 : Math.min(curIdx, remaining.length - 1)
          );
          return remaining;
        });
        closePreview();
      } catch (err: any) {
        showSaveErrorToast(
          err?.message || "Unable to remove Like right now. Please try again."
        );
      } finally {
        setRemovingLikeId(null);
      }
    },
    [user?.id, removingLikeId, closePreview, showSaveErrorToast]
  );

  // Responsive card dimensions and coupled 3D carousel geometry preserving exact 580:820 sheet ratio
  const carouselMetrics = useMemo(
    () =>
      computeLikedCarouselMetrics({
        containerWidth: carouselViewportWidth,
        viewportHeight: windowSize.h,
      }),
    [carouselViewportWidth, windowSize.h]
  );

  // Readable centered sheet size in focused preview preserving exact 580:820 proportions
  const isCompactPreview = windowSize.w <= 640;
  const maxPreviewW = Math.min(540, Math.max(240, windowSize.w - (isCompactPreview ? 32 : 96)));
  const maxPreviewH = Math.max(260, windowSize.h - (isCompactPreview ? 210 : 185));
  const previewSheetWidth = Math.max(
    220,
    Math.min(
      maxPreviewW,
      Math.floor((maxPreviewH * CANONICAL_PAGE_WIDTH) / CANONICAL_PAGE_HEIGHT)
    )
  );
  const previewSheetHeight = Math.round(
    (previewSheetWidth * CANONICAL_PAGE_HEIGHT) / CANONICAL_PAGE_WIDTH
  );

  const activeItem = likedPages[activeIndex] ?? likedPages[0] ?? null;
  const visibleWindowRadius = 5;

  const isNearVisibleWindow = useCallback(
    (idx: number): boolean => {
      const n = likedPages.length;
      if (n <= 12) return true;
      let dist = Math.abs(idx - activeIndex);
      if (n > 1) {
        dist = Math.min(dist, n - dist);
      }
      return dist <= visibleWindowRadius;
    },
    [likedPages.length, activeIndex]
  );

  return (
    <section className="bl-liked-pages-screen" aria-labelledby="bl-liked-pages-title">
      <header className="bl-liked-pages-header">
        <div className="bl-liked-pages-title-row">
          <h1 id="bl-liked-pages-title" className="bl-liked-pages-title">
            Liked Pages
          </h1>
          {user && status === "ready" && likedPages.length > 0 && (
            <span className="bl-liked-pages-count" aria-label={`${likedPages.length} liked pages`}>
              {likedPages.length} {likedPages.length === 1 ? "page" : "pages"}
            </span>
          )}
        </div>
        <p className="bl-liked-pages-subtitle">
          A quiet shelf of journal pages sealed with your personal mark.
        </p>
      </header>

      {authLoading || (user && status === "loading") ? (
        <div className="bl-liked-state-card" role="status" aria-live="polite">
          <div className="bl-liked-state-heart" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </div>
          <h2 className="bl-liked-state-heading">Gathering your liked pages...</h2>
          <p className="bl-liked-state-copy">
            Retrieving the entries sealed across your personal journals.
          </p>
        </div>
      ) : !user ? (
        <div className="bl-liked-state-card">
          <div className="bl-liked-state-heart" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </div>
          <h2 className="bl-liked-state-heading">Your private keepsakes require an account</h2>
          <p className="bl-liked-state-copy">
            Sign in to save liked pages across sessions and revisit them from any journal.
          </p>
          <div className="bl-liked-state-actions">
            <Link href="/login" className="bl-liked-action-primary">
              Sign In
            </Link>
            <Link href="/journal" className="bl-liked-action-secondary">
              Back to Journal
            </Link>
          </div>
        </div>
      ) : status === "error" ? (
        <div className="bl-liked-state-card bl-liked-state-card--error" role="alert">
          <h2 className="bl-liked-state-heading">Could not load Liked Pages</h2>
          <p className="bl-liked-state-copy">
            {errorMessage || "An error occurred while reading your liked journal pages."}
          </p>
          <div className="bl-liked-state-actions">
            <button
              type="button"
              className="bl-liked-action-primary"
              onClick={() => void loadLikedPages()}
            >
              Retry
            </button>
          </div>
        </div>
      ) : likedPages.length === 0 ? (
        <div className="bl-liked-state-card">
          <div className="bl-liked-state-heart" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          </div>
          <h2 className="bl-liked-state-heading">No liked pages yet</h2>
          <p className="bl-liked-state-copy">
            While writing in any journal, use the Like seal on a page that moves you.
            Every liked page will appear here in your personal gallery.
          </p>
          <div className="bl-liked-state-actions">
            <Link href="/journal" className="bl-liked-action-primary">
              Open Journal
            </Link>
          </div>
        </div>
      ) : (
        <div className="bl-liked-gallery-region">
          <div
            ref={carouselShellRef}
            className="bl-liked-carousel-shell"
            style={{
              height: `${carouselMetrics.shellHeight}px`,
            }}
          >
            <DepthCarousel<LikedPageRecord>
              items={likedPages}
              depth={carouselMetrics.depth}
              spread={carouselMetrics.spread}
              tilt={carouselMetrics.tilt}
              tiltDirection="right"
              perspective={carouselMetrics.perspective}
              visibleCards={carouselMetrics.visibleCards}
              falloff={carouselMetrics.falloff}
              blur={carouselMetrics.blur}
              autoplay={false}
              loop={likedPages.length > 1}
              cardWidth={carouselMetrics.cardWidth}
              cardHeight={carouselMetrics.cardHeight}
              radius={carouselMetrics.radius}
              tint="#120d0a"
              duration={700}
              ease="power3.out"
              showControls={likedPages.length > 1}
              showIndicators={likedPages.length > 1}
              ariaLabel="Liked Journal Pages Gallery"
              getItemKey={(item) => item.id}
              getItemLabel={(item) =>
                `${item.journalTitle}, Page ${item.pageNumber} — click to open preview`
              }
              onChange={(idx) => setActiveIndex(idx)}
              onItemClick={handleOpenItemPreview}
              renderCard={(item, idx) =>
                isNearVisibleWindow(idx) ? (
                  <LikedPageSheetPreview
                    page={item.page}
                    journalTitle={item.journalTitle}
                    pageNumber={item.pageNumber}
                    width={carouselMetrics.cardWidth}
                    height={carouselMetrics.cardHeight}
                  />
                ) : (
                  <div
                    className="bl-liked-card-deferred"
                    style={{
                      width: `${carouselMetrics.cardWidth}px`,
                      height: `${carouselMetrics.cardHeight}px`,
                      backgroundColor: getPaperColorById(item.page.tipoPapel),
                    }}
                    aria-hidden="true"
                  />
                )
              }
            />
          </div>

          {activeItem && (
            <div className="bl-liked-active-caption" aria-live="polite">
              <span className="bl-liked-active-caption__source">
                From: <strong>{activeItem.journalTitle}</strong>
              </span>
              <span className="bl-liked-active-caption__sep" aria-hidden="true">
                ·
              </span>
              <span className="bl-liked-active-caption__page">
                Page {activeItem.pageNumber}
              </span>
              <span className="bl-liked-active-caption__hint">
                Select page to preview
              </span>
            </div>
          )}
        </div>
      )}

      {/* Focused Reading Preview Overlay with Blurred Backdrop */}
      {selectedItem && (
        <div
          className="bl-liked-preview-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bl-liked-preview-meta-title"
          onClick={closePreview}
        >
          <div
            className="bl-liked-preview-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={previewCloseBtnRef}
              type="button"
              className="bl-liked-preview-close"
              onClick={closePreview}
              aria-label="Close page preview"
              title="Close preview (Esc)"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            <div className="bl-liked-preview-sheet-wrap">
              <LikedPageSheetPreview
                page={selectedItem.page}
                journalTitle={selectedItem.journalTitle}
                pageNumber={selectedItem.pageNumber}
                width={previewSheetWidth}
                height={previewSheetHeight}
                className="bl-liked-sheet-frame--focused"
              />
            </div>

            <div className="bl-liked-preview-footer">
              <div className="bl-liked-preview-meta">
                <span id="bl-liked-preview-meta-title" className="bl-liked-preview-journal">
                  From: {selectedItem.journalTitle}
                </span>
                <span className="bl-liked-preview-page-num">
                  Page {selectedItem.pageNumber}
                </span>
              </div>

              <div className="bl-liked-preview-actions">
                <button
                  type="button"
                  className="bl-liked-action-secondary bl-liked-preview-unlike"
                  disabled={removingLikeId === selectedItem.id}
                  onClick={() => void handleRemoveLike(selectedItem)}
                >
                  {removingLikeId === selectedItem.id ? "Removing..." : "Remove Like"}
                </button>
                <button
                  type="button"
                  className="bl-liked-action-primary"
                  onClick={() => handleViewInJournal(selectedItem)}
                >
                  View in Journal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
