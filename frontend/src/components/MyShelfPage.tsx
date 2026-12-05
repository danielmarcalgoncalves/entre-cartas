"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/services/api";
import { GuestAccountPromptCard } from "@/components/GuestSavePromptModal";
import CollectionTableEnvironment from "@/components/my-shelf/CollectionTableEnvironment";
import "@/components/my-shelf/collection-table.css";
import {
  ACTIVE_NOTEBOOK_ID_KEY,
  ACTIVE_NOTEBOOK_PAGE_KEY,
  JOURNAL_UPDATED_EVENT,
  SESSION_CLEARED_EVENT,
  deleteUserNotebookAsync,
  filterWrittenPages,
  loadUserNotebooks,
  mergeShelfSummariesIntoLocalNotebooks,
  playPaperSound,
  renameUserNotebookAsync,
  type Notebook,
} from "@/lib/journal-storage";
import {
  mapNotebookToCollectionItem,
  type CollectionJournalItem,
  type JournalCollectionLayout,
} from "@/lib/collection-layout";

const COLLECTION_SYNC_TTL_MS = 30_000;
const lastCollectionSyncByUser = new Map<string, number>();

function dedupeNotebooksById(list: Notebook[]): Notebook[] {
  const seen = new Set<string>();
  const unique: Notebook[] = [];
  for (const nb of list) {
    if (!nb?.id || seen.has(nb.id)) continue;
    seen.add(nb.id);
    unique.push(nb);
  }
  return unique;
}

export default function MyShelfPage({
  showPageChrome: _showPageChrome = false,
}: { showPageChrome?: boolean } = {}) {
  const router = useRouter();
  const { user, loading: authLoading, isPro } = useAuth();
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [syncReady, setSyncReady] = useState(false);

  const limiteCadernos = isPro ? 10 : 3;

  // Immediate hydration from local cache + live updates from storage events
  const refreshFromLocal = useCallback(() => {
    if (authLoading || !user?.id) return;
    setNotebooks(dedupeNotebooksById(loadUserNotebooks(user.id)));
  }, [authLoading, user?.id]);

  // Lightweight collection metadata sync from backend (?view=shelf excludes page body blobs)
  const syncCollectionSummariesFromBackend = useCallback(
    async (force = false) => {
      if (!user?.id) return;
      const uidKey = String(user.id);
      const lastSynced = lastCollectionSyncByUser.get(uidKey) || 0;
      if (!force && Date.now() - lastSynced < COLLECTION_SYNC_TTL_MS) {
        setSyncReady(true);
        return;
      }

      try {
        const res: any = await api.journal.listShelfNotebooks().catch(() => null);
        if (res && Array.isArray(res.notebooks)) {
          const merged = mergeShelfSummariesIntoLocalNotebooks(
            res.notebooks,
            user.id
          );
          setNotebooks(dedupeNotebooksById(merged));
          lastCollectionSyncByUser.set(uidKey, Date.now());
        }
      } finally {
        setSyncReady(true);
      }
    },
    [user?.id]
  );

  useEffect(() => {
    const clearSyncCache = () => {
      lastCollectionSyncByUser.clear();
    };
    window.addEventListener(SESSION_CLEARED_EVENT, clearSyncCache);
    return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, clearSyncCache);
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user?.id) {
      setNotebooks([]);
      setSyncReady(true);
      return;
    }
    refreshFromLocal();
    void syncCollectionSummariesFromBackend(false);

    const onUpdated = (evt: Event) => {
      const source = (evt as CustomEvent<{ source?: string }>)?.detail?.source;
      if (source === "shelf-sync") return;
      lastCollectionSyncByUser.delete(String(user.id));
      refreshFromLocal();
    };
    window.addEventListener(JOURNAL_UPDATED_EVENT, onUpdated);
    window.addEventListener("storage", refreshFromLocal);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, onUpdated);
      window.removeEventListener("storage", refreshFromLocal);
    };
  }, [authLoading, user?.id, refreshFromLocal, syncCollectionSummariesFromBackend]);

  // Redirect ?create=1 directly into the Cover Editor creation workflow
  useEffect(() => {
    if (authLoading || !user?.id || typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("create") === "1") {
        router.replace("/cover-editor?create=1&from=my-collection");
      }
    } catch {}
  }, [authLoading, user?.id, router]);

  const collectionItems = useMemo(
    () => notebooks.map((nb) => mapNotebookToCollectionItem(nb)),
    [notebooks]
  );

  const handlePersistLayouts = useCallback(
    (addedLayouts: Record<string, JournalCollectionLayout>) => {
      if (!user?.id || Object.keys(addedLayouts).length === 0) return;
      api.journal.saveCollectionLayouts(addedLayouts).catch(() => {});
    },
    [user?.id]
  );

  const handleEditCover = useCallback(
    (journal: CollectionJournalItem) => {
      playPaperSound();
      try {
        window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, journal.id);
      } catch {}
      router.push(
        `/cover-editor?id=${encodeURIComponent(journal.id)}&from=my-collection`
      );
    },
    [router]
  );

  const handleWrite = useCallback(
    (journal: CollectionJournalItem) => {
      playPaperSound();
      const fullNb = notebooks.find((n) => n.id === journal.id);
      const writtenCount = fullNb
        ? filterWrittenPages(fullNb.paginas).length
        : journal.pageCount;
      const targetPage = writtenCount > 0 ? writtenCount - 1 : 0;

      try {
        window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, journal.id);
        window.localStorage.setItem(ACTIVE_NOTEBOOK_PAGE_KEY, String(targetPage));
      } catch {}

      router.push(
        `/journal?notebook=${encodeURIComponent(journal.id)}&page=${targetPage}&mode=write`
      );
    },
    [notebooks, router]
  );

  const handleView3D = useCallback(
    (journal: CollectionJournalItem) => {
      playPaperSound();
      try {
        window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, journal.id);
      } catch {}
      router.push(`/notebook?id=${encodeURIComponent(journal.id)}`);
    },
    [router]
  );

  const handleRenameJournal = useCallback(
    async (journal: CollectionJournalItem, nextName: string) => {
      if (!user?.id) return;
      await renameUserNotebookAsync(journal.id, nextName, user.id);
      setNotebooks(dedupeNotebooksById(loadUserNotebooks(user.id)));
    },
    [user?.id]
  );

  const handleDeleteJournal = useCallback(
    async (journal: CollectionJournalItem) => {
      if (!user?.id) return;
      await deleteUserNotebookAsync(journal.id, user.id);
      setNotebooks(dedupeNotebooksById(loadUserNotebooks(user.id)));
    },
    [user?.id]
  );

  if (authLoading || (!syncReady && user && notebooks.length === 0)) {
    return (
      <div
        className="mc-env"
        style={{
          alignItems: "center",
          justifyContent: "center",
          padding: "32px",
        }}
      >
        <div className="mc-desk-wood-bg" aria-hidden="true" />
        <div className="mc-desk-ambient-lighting" aria-hidden="true" />
        <span
          style={{
            position: "relative",
            zIndex: 2,
            fontFamily: "var(--serif, Georgia, serif)",
            fontSize: "17px",
            fontStyle: "italic",
            color: "#d4bea0",
          }}
        >
          Arranging your collection…
        </span>
      </div>
    );
  }

  if (!user) {
    return (
      <div
        className="mc-env"
        style={{
          alignItems: "center",
          justifyContent: "center",
          padding: "36px 20px",
        }}
      >
        <div className="mc-desk-wood-bg" aria-hidden="true" />
        <div className="mc-desk-ambient-lighting" aria-hidden="true" />
        <div style={{ position: "relative", zIndex: 2, width: "100%", maxWidth: "560px" }}>
          <GuestAccountPromptCard variant="shelf" />
        </div>
      </div>
    );
  }

  return (
    <CollectionTableEnvironment
      userId={user.id}
      items={collectionItems}
      quotaLimit={limiteCadernos}
      isPro={isPro}
      onPersistLayouts={handlePersistLayouts}
      onEditCover={handleEditCover}
      onWrite={handleWrite}
      onView3D={handleView3D}
      onRenameJournal={handleRenameJournal}
      onDeleteJournal={handleDeleteJournal}
    />
  );
}
