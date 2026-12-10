"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  computeFocusedJournalTransform,
  loadStoredCollectionLayoutsWithMigration,
  projectCollectionLayoutsToViewport,
  reconcileCollectionLayouts,
  saveStoredCollectionLayouts,
  type CollectionJournalItem,
  type FocusedJournalTransform,
  type JournalCollectionLayout,
} from "@/lib/collection-layout";
import { playPaperSound } from "@/lib/journal-storage";
import CollectionJournalCard from "@/components/my-shelf/CollectionJournalCard";
import CollectionSelectedActions from "@/components/my-shelf/CollectionSelectedActions";
import "@/components/my-shelf/collection-table.css";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const SELECTION_CLOSE_DURATION_MS = 580;

export interface CollectionTableEnvironmentProps {
  userId: string | number;
  items: CollectionJournalItem[];
  quotaLimit: number;
  isPro: boolean;
  onPersistLayouts?: (
    addedLayouts: Record<string, JournalCollectionLayout>
  ) => void;
  onEditCover: (journal: CollectionJournalItem) => void;
  onWrite: (journal: CollectionJournalItem) => void;
  onView3D: (journal: CollectionJournalItem) => void;
  onRenameJournal: (
    journal: CollectionJournalItem,
    nextName: string
  ) => Promise<void>;
  onDeleteJournal: (journal: CollectionJournalItem) => Promise<void>;
}

export default function CollectionTableEnvironment({
  userId,
  items,
  quotaLimit,
  isPro,
  onPersistLayouts,
  onEditCover,
  onWrite,
  onView3D,
  onRenameJournal,
  onDeleteJournal,
}: CollectionTableEnvironmentProps) {
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const anchorRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasReconciledInitialRef = useRef<string | null>(null);

  const [tableMetrics, setTableMetrics] = useState<{
    tableWidth: number;
    availableHeight: number;
    sidebarInsetLeft: number;
    viewportWidth: number;
    viewportHeight: number;
  }>({
    tableWidth: 1200,
    availableHeight: 720,
    sidebarInsetLeft: 72,
    viewportWidth: 1280,
    viewportHeight: 800,
  });

  const [layoutState, setLayoutState] = useState<{
    ownerKey: string;
    map: Record<string, JournalCollectionLayout>;
  }>({
    ownerKey: String(userId),
    map: {},
  });
  const layoutStateRef = useRef(layoutState);
  layoutStateRef.current = layoutState;

  const [newlyAddedIds, setNewlyAddedIds] = useState<Set<string>>(
    () => new Set()
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [selectedTransform, setSelectedTransform] =
    useState<FocusedJournalTransform | null>(null);

  // Rename Dialog state
  const [renameTarget, setRenameTarget] =
    useState<CollectionJournalItem | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  // Delete Confirmation Dialog state
  const [deleteTarget, setDeleteTarget] =
    useState<CollectionJournalItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const setAnchorRef = useCallback(
    (id: string, el: HTMLDivElement | null) => {
      if (el) {
        anchorRefs.current.set(id, el);
      } else {
        anchorRefs.current.delete(id);
      }
    },
    []
  );

  // Measure available tabletop workspace dimensions & left sidebar inset
  useEffect(() => {
    const updateMetrics = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const wsEl = workspaceRef.current;
      const wsRect = wsEl?.getBoundingClientRect();
      const tableWidth = Math.max(
        280,
        Math.round(wsRect?.width || vw - (vw <= 768 ? 0 : 72))
      );
      const topOffset = wsRect ? Math.max(54, Math.round(wsRect.top)) : 58;
      const availableHeight = Math.max(480, vh - topOffset);
      const sidebarInsetLeft = wsRect
        ? Math.max(0, Math.round(wsRect.left))
        : vw <= 768
        ? 0
        : 72;

      setTableMetrics({
        tableWidth,
        availableHeight,
        sidebarInsetLeft,
        viewportWidth: vw,
        viewportHeight: vh,
      });
    };

    updateMetrics();
    const ro = new ResizeObserver(updateMetrics);
    if (workspaceRef.current) ro.observe(workspaceRef.current);
    window.addEventListener("resize", updateMetrics);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateMetrics);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (newAnimTimerRef.current) clearTimeout(newAnimTimerRef.current);
    };
  }, []);

  // Reconcile persisted placements before paint so existing journals never jump,
  // legacy horizontal layouts normalize deterministically to upright portrait tilts,
  // and newly added journals receive a non-overlapping randomized placement once.
  useIsomorphicLayoutEffect(() => {
    const ownerKey = String(userId);
    const { layouts: stored, migratedLayouts: storageMigrated } =
      loadStoredCollectionLayoutsWithMigration(userId);
    const currentMem =
      layoutStateRef.current.ownerKey === ownerKey
        ? layoutStateRef.current.map
        : {};
    const combinedBase = { ...stored, ...currentMem };

    const result = reconcileCollectionLayouts(items, combinedBase);

    const sameOwner = layoutStateRef.current.ownerKey === ownerKey;
    const prevKeys = Object.keys(layoutStateRef.current.map);
    const nextKeys = Object.keys(result.layouts);
    const mapDiffers =
      !sameOwner ||
      prevKeys.length !== nextKeys.length ||
      nextKeys.some(
        (k) => layoutStateRef.current.map[k] !== result.layouts[k]
      );

    if (mapDiffers) {
      setLayoutState({ ownerKey, map: result.layouts });
    }

    const activeMigrated: Record<string, JournalCollectionLayout> = {};
    for (const [id, layout] of Object.entries(storageMigrated)) {
      if (result.layouts[id]) activeMigrated[id] = layout;
    }
    for (const [id, layout] of Object.entries(result.migratedLayouts)) {
      activeMigrated[id] = layout;
    }

    if (result.changed || Object.keys(activeMigrated).length > 0) {
      saveStoredCollectionLayouts(userId, result.layouts);
    }

    const persistBatch = {
      ...activeMigrated,
      ...result.addedLayouts,
    };
    if (Object.keys(persistBatch).length > 0) {
      onPersistLayouts?.(persistBatch);
    }

    const addedKeys = Object.keys(result.addedLayouts);
    if (addedKeys.length > 0 && hasReconciledInitialRef.current === ownerKey) {
      setNewlyAddedIds(new Set(addedKeys));
      if (newAnimTimerRef.current) clearTimeout(newAnimTimerRef.current);
      newAnimTimerRef.current = setTimeout(() => {
        setNewlyAddedIds(new Set());
      }, 500);
    }

    hasReconciledInitialRef.current = ownerKey;
  }, [userId, items, onPersistLayouts]);

  const activeItems = useMemo(() => {
    if (layoutState.ownerKey !== String(userId)) return [];
    return items.filter((item) => Boolean(layoutState.map[item.id]));
  }, [items, layoutState, userId]);

  const { projected, tableHeight } = useMemo(
    () =>
      projectCollectionLayoutsToViewport(activeItems, layoutState.map, {
        tableWidth: tableMetrics.tableWidth,
        availableHeight: tableMetrics.availableHeight,
        isMobile: tableMetrics.viewportWidth < 640,
        isTablet:
          tableMetrics.viewportWidth >= 640 &&
          tableMetrics.viewportWidth < 1024,
      }),
    [
      activeItems,
      layoutState.map,
      tableMetrics.tableWidth,
      tableMetrics.availableHeight,
      tableMetrics.viewportWidth,
    ]
  );

  const selectedJournal = useMemo(
    () => items.find((j) => j.id === selectedId) || null,
    [items, selectedId]
  );

  const computeTransformForAnchor = useCallback(
    (anchorEl: HTMLDivElement | null) => {
      if (!anchorEl) return null;
      const rect = anchorEl.getBoundingClientRect();
      return computeFocusedJournalTransform({
        anchorRect: rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        sidebarInsetLeft: tableMetrics.sidebarInsetLeft,
      });
    },
    [tableMetrics.sidebarInsetLeft]
  );

  const dismissSelection = useCallback(() => {
    if (!selectedId) return;
    const prevId = selectedId;
    playPaperSound();
    setSelectedId(null);
    setClosingId(prevId);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setClosingId(null);
      setSelectedTransform(null);
    }, SELECTION_CLOSE_DURATION_MS);
  }, [selectedId]);

  const handleSelectJournal = useCallback(
    (journalId: string, anchorEl: HTMLDivElement) => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setClosingId(null);
      const tx = computeTransformForAnchor(anchorEl);
      if (tx) {
        setSelectedTransform(tx);
      }
      playPaperSound();
      setSelectedId(journalId);
    },
    [computeTransformForAnchor]
  );

  // Recalculate focused transform cleanly on resize or scroll while selected
  useEffect(() => {
    if (!selectedJournal) return;
    const onViewportChange = () => {
      const anchorEl = anchorRefs.current.get(selectedJournal.id) || null;
      const tx = computeTransformForAnchor(anchorEl);
      if (tx) setSelectedTransform(tx);
    };
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, { passive: true });
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange);
    };
  }, [selectedJournal, computeTransformForAnchor]);

  // Dismiss focused journal on Escape (closing any open modal first)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deleteTarget && !deleting) {
        setDeleteTarget(null);
        setDeleteError(null);
        return;
      }
      if (renameTarget && !renaming) {
        setRenameTarget(null);
        setRenameError(null);
        return;
      }
      if (selectedId) {
        dismissSelection();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedId,
    dismissSelection,
    deleteTarget,
    deleting,
    renameTarget,
    renaming,
  ]);

  // Clear selection if selected journal is removed
  useEffect(() => {
    if (selectedId && !items.some((i) => i.id === selectedId)) {
      setSelectedId(null);
      setClosingId(null);
      setSelectedTransform(null);
    }
  }, [items, selectedId]);

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || renaming) return;
    const trimmed = renameInput.trim();
    if (!trimmed) {
      setRenameError("Notebook name is required.");
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      await onRenameJournal(renameTarget, trimmed);
      playPaperSound();
      setRenameTarget(null);
      setRenameInput("");
    } catch (err: any) {
      setRenameError(err?.message || "Failed to rename journal.");
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteJournal(deleteTarget);
      playPaperSound();
      setDeleteTarget(null);
      setSelectedId(null);
      setClosingId(null);
      setSelectedTransform(null);
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete journal.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mc-env">
      <div className="mc-desk-wood-bg" aria-hidden="true" />
      <div className="mc-desk-ambient-lighting" aria-hidden="true" />

      <header className="mc-header">
        <div className="mc-header-left">
          <h1 id="my-collection-page-title" className="mc-header-title">
            My <em>Collection</em>
          </h1>
          <span className="mc-header-count">
            {items.length} of {quotaLimit}{" "}
            {quotaLimit === 1 ? "journal" : "journals"}
          </span>
        </div>

        <div className="mc-header-actions">
          {!isPro && (
            <Link href="/clube-pro" className="mc-header-upgrade">
              Upgrade to Pro Club ↗
            </Link>
          )}
          <Link
            href="/cover-editor?create=1&from=my-collection"
            className="mc-new-journal-btn"
            onClick={() => playPaperSound()}
          >
            + New Journal
          </Link>
        </div>
      </header>

      <div ref={workspaceRef} className="mc-table-workspace">
        {items.length === 0 ? (
          <div className="mc-empty-table-wrap">
            <div className="mc-empty-table-notice">
              <h2>Your table awaits your first journal.</h2>
              <p>
                Bind your first leather journal—choose its cover color, personalize the front, and arrange your growing collection here.
              </p>
              <Link
                href="/cover-editor?create=1&from=my-collection"
                className="mc-new-journal-btn"
                onClick={() => playPaperSound()}
              >
                + Create Your First Journal
              </Link>
            </div>
          </div>
        ) : (
          <section
            className={`mc-table-surface ${selectedId ? "has-selection" : ""}`}
            style={{ minHeight: `${tableHeight}px` }}
            aria-label="Personal journal collection table"
          >
            {projected.map((entry) => (
              <CollectionJournalCard
                key={entry.item.id}
                projected={entry}
                isSelected={selectedId === entry.item.id}
                isClosing={closingId === entry.item.id}
                isNewlyAdded={newlyAddedIds.has(entry.item.id)}
                anySelected={Boolean(selectedId)}
                selectedTransform={
                  selectedId === entry.item.id || closingId === entry.item.id
                    ? selectedTransform
                    : null
                }
                anchorRef={(el) => setAnchorRef(entry.item.id, el)}
                onSelect={handleSelectJournal}
              />
            ))}
          </section>
        )}
      </div>

      {/* Translucent Focus Backdrop */}
      {selectedId && (
        <div
          className="mc-selection-backdrop"
          onClick={dismissSelection}
          aria-hidden="true"
        />
      )}

      {/* Primary Write, View & Edit Cover Action Dock Directly Below the Focused Journal */}
      {selectedJournal && selectedTransform && (
        <CollectionSelectedActions
          journal={selectedJournal}
          transform={selectedTransform}
          viewportHeight={tableMetrics.viewportHeight}
          onWrite={onWrite}
          onView3D={onView3D}
          onEditCover={onEditCover}
          onRename={(journal) => {
            setRenameTarget(journal);
            setRenameInput(journal.title);
            setRenameError(null);
          }}
          onDelete={(journal) => {
            setDeleteTarget(journal);
            setDeleteError(null);
          }}
          onClose={dismissSelection}
        />
      )}

      {/* Rename Journal Modal */}
      {renameTarget && (
        <div
          className="mc-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-rename-title"
          onClick={() => {
            if (!renaming) {
              setRenameTarget(null);
              setRenameError(null);
            }
          }}
        >
          <form
            className="mc-dialog-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmRename}
          >
            <h2 id="mc-rename-title" className="mc-dialog-title">
              Rename Journal
            </h2>
            <p className="mc-dialog-desc">
              Choose a new title for this journal volume in your collection.
            </p>
            <input
              type="text"
              className="mc-dialog-input"
              value={renameInput}
              maxLength={80}
              autoFocus
              aria-label="Journal title"
              placeholder="Enter journal title..."
              onChange={(e) => {
                setRenameInput(e.target.value);
                if (renameError) setRenameError(null);
              }}
            />
            {renameError && (
              <p className="mc-dialog-error" role="alert">
                {renameError}
              </p>
            )}
            <div className="mc-dialog-actions">
              <button
                type="button"
                className="mc-action-btn"
                disabled={renaming}
                onClick={() => {
                  setRenameTarget(null);
                  setRenameError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="mc-action-btn mc-action-btn--primary"
                disabled={renaming}
              >
                {renaming ? "Saving..." : "Save Name"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Journal Confirmation Modal */}
      {deleteTarget && (
        <div
          className="mc-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mc-delete-title"
          onClick={() => {
            if (!deleting) {
              setDeleteTarget(null);
              setDeleteError(null);
            }
          }}
        >
          <div className="mc-dialog-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="mc-delete-title" className="mc-dialog-title">
              Delete Journal Permanently?
            </h2>
            <p className="mc-dialog-desc">
              This will permanently remove <strong>“{deleteTarget.title}”</strong>, its custom cover, and all of its written pages. This action cannot be undone.
            </p>
            {deleteError && (
              <p className="mc-dialog-error" role="alert">
                {deleteError}
              </p>
            )}
            <div className="mc-dialog-actions">
              <button
                type="button"
                className="mc-action-btn"
                disabled={deleting}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
              >
                Keep Journal
              </button>
              <button
                type="button"
                className="mc-action-btn mc-action-btn--danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? "Deleting..." : "Delete Journal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
