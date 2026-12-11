"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useSaveDestination } from "@/components/SaveDestinationProvider";
import { api } from "@/services/api";
import {
  mergeUserUploadedPhotos,
  type ApiMediaItem,
  type UserUploadedPhoto,
} from "@/lib/user-uploaded-photos";
import {
  ACTIVE_NOTEBOOK_ID_KEY,
  JOURNAL_UPDATED_EVENT,
  NOTEBOOK_COLOR_OPTIONS,
  createNotebookVolume,
  getNotebookTheme,
  hydrateUserDataFromBackend,
  loadUserNotebooks,
  playPaperSound,
  saveNotebookCoverLocally,
  type Notebook,
  type NotebookCoverColor,
  type NotebookPage,
} from "@/lib/journal-storage";
import { registerJournalNavigationGuard } from "@/lib/journal-navigation-guard";
import {
  buildJournalReturnHref,
  type JournalEditorReturnMode,
} from "@/lib/journal-cover-navigation";
import {
  COVER_CANVAS_HEIGHT,
  COVER_CANVAS_WIDTH,
  COVER_MAX_ELEMENTS,
  COVER_SPINE_SAFE_LEFT,
  createBlankCoverDesign,
  createCoverTextElement,
  normalizeCoverDesign,
  serializeCoverDesignForComparison,
  validateCoverDesign,
  type CoverElement,
  type CoverImageElement,
  type CoverTextElement,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import JournalCoverSurface from "@/components/cover/JournalCoverSurface";
import CoverEditorSidebar, {
  type CoverSidebarTabId,
} from "@/components/cover/CoverEditorSidebar";
import type { StickerDefinition } from "@/lib/scrapbook-stickers";
import { useStickerDragDrop } from "@/components/journal/useStickerDragDrop";
import {
  clearInspectorSelection,
  createEmptyInspectorSelection,
  dismissCanvasSelection,
  reconcileInspectorSelection,
  selectCanvasElement,
  type InspectorSelectionState,
} from "@/lib/editor-inspector-selection";
import "@/components/journal/edit-studio/journal-edit-studio.css";
import "@/components/cover/cover-editor.css";

const ALLOWED_UPLOAD_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_UNDO_STEPS = 40;
const SELECTION_THUMB_WIDTH = 112;
const SELECTION_THUMB_SCALE = SELECTION_THUMB_WIDTH / COVER_CANVAS_WIDTH;

type CoverEditorFlowState =
  | "select-journal"
  | "pick-new-color"
  | "edit-existing"
  | "edit-new";

function measureImageDimensions(
  src: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || 400,
        height: img.naturalHeight || 300,
      });
    };
    img.onerror = () => resolve({ width: 400, height: 300 });
    img.src = src;
  });
}

function getNextZIndex(elements: CoverElement[]): number {
  if (elements.length === 0) return 1;
  return Math.max(...elements.map((e) => e.zIndex || 1)) + 1;
}

export interface JournalCoverEditorProps {
  notebookIdParam?: string | null;
  createModeParam?: boolean;
  fromParam?: string | null;
  returnModeParam?: JournalEditorReturnMode | null;
  returnPageParam?: number | null;
}

export default function JournalCoverEditor({
  notebookIdParam,
  createModeParam = false,
  fromParam = null,
  returnModeParam = null,
  returnPageParam = null,
}: JournalCoverEditorProps) {
  const router = useRouter();
  const { user, loading: authLoading, isPro } = useAuth();
  const { captureSaveOrigin, triggerPersistedSaveFeedback } =
    useSaveDestination();

  const [allNotebooks, setAllNotebooks] = useState<Notebook[]>([]);
  const [notebook, setNotebook] = useState<Notebook | null>(null);
  const [flowState, setFlowState] = useState<CoverEditorFlowState>(
    createModeParam
      ? "pick-new-color"
      : notebookIdParam
      ? "edit-existing"
      : "select-journal"
  );
  const [loadingNotebook, setLoadingNotebook] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // New journal creation state
  const [newJournalTitle, setNewJournalTitle] = useState<string>("");
  const [newJournalColor, setNewJournalColor] =
    useState<NotebookCoverColor | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const pendingNewClientIdRef = useRef<string | null>(null);
  const pendingNewFilesRef = useRef<Map<string, File>>(new Map());
  const objectUrlsToCleanupRef = useRef<string[]>([]);

  // Cover design state
  const [draft, setDraft] = useState<NotebookCoverDesign>(() =>
    createBlankCoverDesign("marrom")
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    serializeCoverDesignForComparison(createBlankCoverDesign("marrom"))
  );

  // Undo / Redo state stacks
  const [undoStack, setUndoStack] = useState<NotebookCoverDesign[]>([]);
  const [redoStack, setRedoStack] = useState<NotebookCoverDesign[]>([]);
  const dragStartSnapshotRef = useRef<NotebookCoverDesign | null>(null);

  // Studio UI state
  const [activeTab, setActiveTab] = useState<CoverSidebarTabId>("photos");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(false);
  const [coverSelection, setCoverSelection] = useState<
    InspectorSelectionState<string>
  >(() => createEmptyInspectorSelection());
  const selectedElementId = coverSelection.canvasSelected;
  const inspectedElementId =
    coverSelection.inspectorTarget ?? coverSelection.canvasSelected;
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Bounded canvas scale state measured from workspace container
  const canvasAreaRef = useRef<HTMLElement | null>(null);
  const coverStageRef = useRef<HTMLDivElement>(null);
  const journalCoverSaveRef = useRef<HTMLButtonElement | null>(null);
  const coverSaveInFlightRef = useRef(false);
  const [canvasScale, setCanvasScale] = useState<number>(0.82);

  // Upload & Save state
  const [apiUserPhotos, setApiUserPhotos] = useState<ApiMediaItem[]>([]);
  const [sessionUploadedPhotos, setSessionUploadedPhotos] = useState<
    UserUploadedPhoto[]
  >([]);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Modals
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<(() => void) | null>(
    null
  );

  const hasLoadedInitialRef = useRef(false);
  const journalLimit = isPro ? 10 : 3;

  // Cleanup any temporary blob URLs on unmount
  useEffect(() => {
    return () => {
      for (const url of objectUrlsToCleanupRef.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      }
    };
  }, []);

  // Track responsive viewport for drawer collapse behavior
  useEffect(() => {
    const checkViewport = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobileViewport(mobile);
      if (mobile && !hasLoadedInitialRef.current) {
        setDrawerOpen(false);
      }
    };
    checkViewport();
    window.addEventListener("resize", checkViewport);
    return () => window.removeEventListener("resize", checkViewport);
  }, []);

  // Deterministically measure available canvas area so the cover never overflows or stretches
  useEffect(() => {
    const node = canvasAreaRef.current;
    if (!node) return;

    const updateCanvasMetrics = () => {
      const availW = node.clientWidth || window.innerWidth;
      const availH = node.clientHeight || window.innerHeight - 110;
      const padX = window.innerWidth <= 768 ? 36 : 96;
      const padY = window.innerWidth <= 768 ? 72 : 84;
      const maxW = Math.max(180, availW - padX);
      const maxH = Math.max(250, availH - padY);
      const nextScale = Math.min(
        1,
        Math.max(
          0.42,
          Number(
            Math.min(
              maxW / COVER_CANVAS_WIDTH,
              maxH / COVER_CANVAS_HEIGHT
            ).toFixed(4)
          )
        )
      );
      setCanvasScale(nextScale);
    };

    updateCanvasMetrics();
    const ro = new ResizeObserver(updateCanvasMetrics);
    ro.observe(node);
    window.addEventListener("resize", updateCanvasMetrics);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateCanvasMetrics);
    };
  }, [drawerOpen, isMobileViewport, flowState]);

  const loadExistingJournalIntoEditor = useCallback((target: Notebook) => {
    const initialDesign = target.capa
      ? normalizeCoverDesign(target.capa, target.corCapa)
      : createBlankCoverDesign(target.corCapa);

    try {
      window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, target.id);
    } catch {}

    pendingNewClientIdRef.current = null;
    pendingNewFilesRef.current.clear();
    setNotebook(target);
    setDraft(initialDesign);
    setSavedSnapshot(serializeCoverDesignForComparison(initialDesign));
    setUndoStack([]);
    setRedoStack([]);
    setCoverSelection(clearInspectorSelection());
    setEditingTextId(null);
    setSaveFeedback(null);
    setUploadError(null);
    setFlowState("edit-existing");
  }, []);

  const beginNewJournalFlow = useCallback(
    (currentNotebooks: Notebook[]) => {
      setQuotaError(null);
      if (currentNotebooks.length >= journalLimit) {
        setQuotaError(
          isPro
            ? `You have reached the Pro Sender limit of ${journalLimit} journals (${currentNotebooks.length}/${journalLimit}).`
            : `You have reached the Standard Plan limit of ${journalLimit} journals (${currentNotebooks.length}/${journalLimit}). Upgrade to the Pro Sender Club to bind up to 10 journals.`
        );
      }
      pendingNewClientIdRef.current = null;
      pendingNewFilesRef.current.clear();
      setNotebook(null);
      setNewJournalTitle("");
      setNewJournalColor(null);
      setUndoStack([]);
      setRedoStack([]);
      setCoverSelection(clearInspectorSelection());
      setEditingTextId(null);
      setSaveFeedback(null);
      setUploadError(null);
      setFlowState("pick-new-color");
    },
    [journalLimit, isPro]
  );

  // Load user's journals and initialize appropriate state
  useEffect(() => {
    if (authLoading) return;
    if (!user?.id) {
      setLoadingNotebook(false);
      return;
    }

    let cancelled = false;

    const initStudio = async () => {
      setLoadingNotebook(true);
      setLoadError(null);
      try {
        await hydrateUserDataFromBackend(user.id);
        if (cancelled) return;

        const userNbs = loadUserNotebooks(user.id);
        setAllNotebooks(userNbs);
        hasLoadedInitialRef.current = true;

        if (createModeParam) {
          beginNewJournalFlow(userNbs);
          setLoadingNotebook(false);
          return;
        }

        if (notebookIdParam) {
          const matched = userNbs.find((nb) => nb.id === notebookIdParam);
          if (matched) {
            loadExistingJournalIntoEditor(matched);
            setLoadingNotebook(false);
            return;
          }
        }

        // Default when accessed from main submenu without an explicit journal query param:
        // preserve the user's currently selected journal and load its saved cover directly.
        if (userNbs.length > 0) {
          let activeId: string | null = null;
          try {
            activeId = window.localStorage.getItem(ACTIVE_NOTEBOOK_ID_KEY);
          } catch {}
          const matchedActive = activeId
            ? userNbs.find((n) => n.id === activeId)
            : null;
          if (matchedActive) {
            loadExistingJournalIntoEditor(matchedActive);
            setLoadingNotebook(false);
            return;
          }
          const fallbackNb = userNbs[0];
          const bgDesign = fallbackNb.capa
            ? normalizeCoverDesign(fallbackNb.capa, fallbackNb.corCapa)
            : createBlankCoverDesign(fallbackNb.corCapa);
          setNotebook(fallbackNb);
          setDraft(bgDesign);
          setSavedSnapshot(serializeCoverDesignForComparison(bgDesign));
        } else {
          setNotebook(null);
        }
        setFlowState("select-journal");
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || "Unable to load your journals.");
        }
      } finally {
        if (!cancelled) {
          setLoadingNotebook(false);
        }
      }
    };

    void initStudio();
    return () => {
      cancelled = true;
    };
  }, [
    authLoading,
    user?.id,
    notebookIdParam,
    createModeParam,
    beginNewJournalFlow,
    loadExistingJournalIntoEditor,
  ]);

  // Keep allNotebooks list synchronized when storage updates
  useEffect(() => {
    if (!user?.id) return;
    const syncList = () => {
      setAllNotebooks(loadUserNotebooks(user.id));
    };
    window.addEventListener(JOURNAL_UPDATED_EVENT, syncList);
    window.addEventListener("storage", syncList);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, syncList);
      window.removeEventListener("storage", syncList);
    };
  }, [user?.id]);

  // Fetch user's own uploaded media from MinIO
  useEffect(() => {
    if (authLoading || !user?.id) {
      setApiUserPhotos([]);
      setSessionUploadedPhotos([]);
      return;
    }
    let cancelled = false;
    api.journal
      .listMedia()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.items)) {
          setApiUserPhotos(res.items);
        }
      })
      .catch(() => {
        if (!cancelled) setApiUserPhotos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user?.id]);

  const userPhotos = useMemo(
    () =>
      mergeUserUploadedPhotos(apiUserPhotos, allNotebooks, sessionUploadedPhotos),
    [apiUserPhotos, allNotebooks, sessionUploadedPhotos]
  );

  const currentSnapshot = useMemo(
    () => serializeCoverDesignForComparison(draft),
    [draft]
  );

  const isDirty = useMemo(() => {
    if (flowState === "edit-existing" && notebook) {
      return currentSnapshot !== savedSnapshot;
    }
    if (flowState === "edit-new") {
      return draft.elements.length > 0 || newJournalTitle.trim().length > 0;
    }
    return false;
  }, [flowState, notebook, currentSnapshot, savedSnapshot, draft.elements.length, newJournalTitle]);

  // Re-open the journal selection modal if the user clicks "Cover Editor" in the submenu while already on /cover-editor
  useEffect(() => {
    const onOpenSelector = () => {
      if (isDirty) {
        setPendingLeaveAction(() => () => setFlowState("select-journal"));
      } else {
        setFlowState("select-journal");
      }
    };
    window.addEventListener("entre-cartas:open-cover-selector", onOpenSelector);
    return () => {
      window.removeEventListener("entre-cartas:open-cover-selector", onOpenSelector);
    };
  }, [isDirty]);

  const handleSelectInitialNewColor = useCallback((colorId: NotebookCoverColor) => {
    playPaperSound();
    const blank = createBlankCoverDesign(colorId);
    setNewJournalColor(colorId);
    setDraft(blank);
    setSavedSnapshot("");
    setUndoStack([]);
    setRedoStack([]);
    setCoverSelection(clearInspectorSelection());
    setEditingTextId(null);
    setSaveFeedback(null);
    setFlowState("edit-new");
  }, []);

  const commitDesignChange = useCallback(
    (updater: (prev: NotebookCoverDesign) => NotebookCoverDesign) => {
      setSaveFeedback(null);
      setDraft((prev) => {
        const next = normalizeCoverDesign(updater(prev), prev.backgroundColorId);
        if (
          serializeCoverDesignForComparison(prev) !==
          serializeCoverDesignForComparison(next)
        ) {
          setUndoStack((hist) => [...hist.slice(-(MAX_UNDO_STEPS - 1)), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setDraft((cur) => {
        setRedoStack((r) => [...r, cur]);
        return previous;
      });
      setSaveFeedback(null);
      return hist.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((fut) => {
      if (fut.length === 0) return fut;
      const nextDesign = fut[fut.length - 1];
      setDraft((cur) => {
        setUndoStack((h) => [...h, cur]);
        return nextDesign;
      });
      setSaveFeedback(null);
      return fut.slice(0, -1);
    });
  }, []);

  const handleCanvasElementsChange = useCallback(
    (nextElements: CoverElement[], commit = true) => {
      if (!commit) {
        if (!dragStartSnapshotRef.current) {
          dragStartSnapshotRef.current = draft;
        }
        setDraft((prev) => ({
          ...prev,
          elements: nextElements,
        }));
        return;
      }

      const preDrag = dragStartSnapshotRef.current;
      dragStartSnapshotRef.current = null;
      setSaveFeedback(null);

      setDraft((prev) => {
        const baseForHistory = preDrag || prev;
        const normalizedNext = normalizeCoverDesign(
          {
            ...prev,
            elements: nextElements,
          },
          prev.backgroundColorId
        );
        if (
          serializeCoverDesignForComparison(baseForHistory) !==
          serializeCoverDesignForComparison(normalizedNext)
        ) {
          setUndoStack((hist) => [
            ...hist.slice(-(MAX_UNDO_STEPS - 1)),
            baseForHistory,
          ]);
          setRedoStack([]);
        }
        return normalizedNext;
      });
    },
    [draft]
  );

  const resolveReturnDestination = useCallback(
    (createdNotebookId?: string) =>
      buildJournalReturnHref({
        from: fromParam,
        notebookId: createdNotebookId ?? notebook?.id ?? notebookIdParam,
        returnMode: returnModeParam,
        returnPage: returnPageParam,
      }),
    [fromParam, notebook?.id, notebookIdParam, returnModeParam, returnPageParam]
  );

  const handleSaveCover = useCallback(async (): Promise<boolean> => {
    if (!user?.id || saving || coverSaveInFlightRef.current) return false;
    setEditingTextId(null);
    const capturedOrigin = captureSaveOrigin(journalCoverSaveRef.current);

    // Branch A: Completing Creation of a New Journal
    if (flowState === "edit-new") {
      if (!newJournalColor) {
        setSaveFeedback({
          type: "error",
          message: "Please choose a leather cover color first.",
        });
        return false;
      }

      const resolvedTitle =
        newJournalTitle.trim() || `Journal Volume ${allNotebooks.length + 1}`;

      coverSaveInFlightRef.current = true;
      setSaving(true);
      setSaveFeedback(null);

      try {
        if (!pendingNewClientIdRef.current) {
          pendingNewClientIdRef.current = "caderno-" + Date.now();
        }
        const targetClientId = pendingNewClientIdRef.current;

        let initialPages: NotebookPage[] = [];
        try {
          const stashed = window.sessionStorage.getItem(
            "entre-cartas:pending-first-page-draft"
          );
          if (stashed) {
            const parsedPage = JSON.parse(stashed);
            if (parsedPage && typeof parsedPage === "object") {
              initialPages = [parsedPage];
            }
          }
        } catch {}

        const normalizedDraft = normalizeCoverDesign(
          {
            ...draft,
            elements: draft.elements.filter(
              (el) => el.kind !== "text" || el.text.trim().length > 0
            ),
          },
          draft.backgroundColorId || newJournalColor
        );

        const hasPendingDeviceUploads = normalizedDraft.elements.some(
          (el) =>
            el.kind === "image" &&
            pendingNewFilesRef.current.has(el.id)
        );

        let finalizedDesign = normalizedDraft;
        let createdNb: Notebook;

        if (hasPendingDeviceUploads) {
          // 1. Create the journal volume first so MinIO upload ownership validation passes
          createdNb = await createNotebookVolume({
            name: resolvedTitle,
            coverColor: normalizedDraft.backgroundColorId,
            userId: user.id,
            isPro,
            initialPages,
            coverDesign: createBlankCoverDesign(normalizedDraft.backgroundColorId),
            clientId: targetClientId,
            source: "cover-editor",
          });

          // 2. Upload any device photos to MinIO and replace temporary blob URLs
          const uploadedElements: CoverElement[] = [];
          for (const el of normalizedDraft.elements) {
            if (el.kind === "image" && pendingNewFilesRef.current.has(el.id)) {
              const file = pendingNewFilesRef.current.get(el.id)!;
              const uploaded = await api.journal.uploadMedia(targetClientId, file);
              pendingNewFilesRef.current.delete(el.id);
              uploadedElements.push({
                ...el,
                objectKey: uploaded.objectKey,
                url: uploaded.url,
              });
            } else {
              uploadedElements.push(el);
            }
          }

          finalizedDesign = normalizeCoverDesign(
            {
              ...normalizedDraft,
              elements: uploadedElements,
            },
            normalizedDraft.backgroundColorId
          );

          const check = validateCoverDesign(finalizedDesign);
          if (!check.valid) {
            throw new Error(check.error || "Invalid cover configuration.");
          }

          const res = await api.journal.updateNotebookCover(
            targetClientId,
            finalizedDesign
          );
          const persistedCover = res?.capa
            ? normalizeCoverDesign(res.capa, res.corCapa || finalizedDesign.backgroundColorId)
            : finalizedDesign;
          const updatedLocal = saveNotebookCoverLocally(
            targetClientId,
            persistedCover,
            user.id,
            "cover-editor"
          );
          if (updatedLocal) createdNb = updatedLocal;
          finalizedDesign = persistedCover;
        } else {
          const check = validateCoverDesign(finalizedDesign);
          if (!check.valid) {
            setSaveFeedback({
              type: "error",
              message: check.error || "Invalid cover configuration.",
            });
            setSaving(false);
            return false;
          }

          createdNb = await createNotebookVolume({
            name: resolvedTitle,
            coverColor: finalizedDesign.backgroundColorId,
            userId: user.id,
            isPro,
            initialPages,
            coverDesign: finalizedDesign,
            clientId: targetClientId,
            source: "cover-editor",
          });
        }

        try {
          window.sessionStorage.removeItem("entre-cartas:pending-first-page-draft");
        } catch {}

        playPaperSound();
        const refreshedList = loadUserNotebooks(user.id);
        setAllNotebooks(refreshedList);
        setNotebook(createdNb);
        setDraft(finalizedDesign);
        setSavedSnapshot(serializeCoverDesignForComparison(finalizedDesign));
        setFlowState("edit-existing");

        if (
          fromParam === "my-shelf" ||
          fromParam === "my-collection" ||
          fromParam === "journal" ||
          fromParam === "my-desk"
        ) {
          router.push(resolveReturnDestination(createdNb.id));
        } else {
          triggerPersistedSaveFeedback({
            context: "journalCoverEditMode",
            contentType: "cover",
            journalId: createdNb.id,
            journalName: createdNb.nome,
            sourceOrigin:
              capturedOrigin ?? captureSaveOrigin(journalCoverSaveRef.current),
            sourceButtonRef: journalCoverSaveRef,
          });
        }
        return true;
      } catch (err: any) {
        setSaveFeedback({
          type: "error",
          message:
            err?.message || "Failed to create journal and save cover. Please try again.",
        });
        return false;
      } finally {
        coverSaveInFlightRef.current = false;
        setSaving(false);
      }
    }

    // Branch B: Updating an Existing Journal's Cover
    if (!notebook) return false;

    const normalizedToSave = normalizeCoverDesign(
      {
        ...draft,
        elements: draft.elements.filter(
          (el) => el.kind !== "text" || el.text.trim().length > 0
        ),
      },
      draft.backgroundColorId
    );
    const check = validateCoverDesign(normalizedToSave);
    if (!check.valid) {
      setSaveFeedback({
        type: "error",
        message: check.error || "Unable to save cover configuration.",
      });
      return false;
    }

    coverSaveInFlightRef.current = true;
    setSaving(true);
    setSaveFeedback(null);

    try {
      const response = await api.journal.updateNotebookCover(
        notebook.id,
        normalizedToSave
      );
      const savedDesign = response?.capa
        ? normalizeCoverDesign(
            response.capa,
            response.corCapa || normalizedToSave.backgroundColorId
          )
        : normalizedToSave;

      saveNotebookCoverLocally(notebook.id, savedDesign, user.id, "cover-editor");
      setNotebook((prev) =>
        prev
          ? {
              ...prev,
              corCapa: savedDesign.backgroundColorId,
              capa: savedDesign,
            }
          : prev
      );
      setAllNotebooks(loadUserNotebooks(user.id));
      setDraft(savedDesign);
      setSavedSnapshot(serializeCoverDesignForComparison(savedDesign));
      playPaperSound();
      triggerPersistedSaveFeedback({
        context: "journalCoverEditMode",
        contentType: "cover",
        journalId: notebook.id,
        journalName: notebook.nome,
        sourceOrigin:
          capturedOrigin ?? captureSaveOrigin(journalCoverSaveRef.current),
        sourceButtonRef: journalCoverSaveRef,
      });
      return true;
    } catch (err: any) {
      setSaveFeedback({
        type: "error",
        message: err?.message || "Failed to save journal cover. Please try again.",
      });
      return false;
    } finally {
      coverSaveInFlightRef.current = false;
      setSaving(false);
    }
  }, [
    user?.id,
    saving,
    flowState,
    newJournalColor,
    newJournalTitle,
    allNotebooks.length,
    draft,
    isPro,
    fromParam,
    router,
    resolveReturnDestination,
    notebook,
    captureSaveOrigin,
    triggerPersistedSaveFeedback,
  ]);

  // Warn user on browser close/reload when unsaved changes exist
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  // Integrate with global SiteShell navigation guard
  useEffect(() => {
    const unregister = registerJournalNavigationGuard({
      hasPendingChanges: () => isDirty,
      flushBeforeNavigation: async () => false,
      promptSaveFailureModal: (onProceed) => {
        setPendingLeaveAction(() => onProceed);
      },
      interceptPendingPhoto: (onProceed) => {
        if (!isDirty) return false;
        setPendingLeaveAction(() => onProceed);
        return true;
      },
    });
    return unregister;
  }, [isDirty]);

  const handleRequestActionWithGuard = useCallback(
    (action: () => void) => {
      if (isDirty) {
        setPendingLeaveAction(() => action);
      } else {
        action();
      }
    },
    [isDirty]
  );

  // Element manipulation actions
  const handleSelectElement = useCallback((id: string | null) => {
    if (id) {
      setCoverSelection(selectCanvasElement(id));
      setActiveTab("element");
      setDrawerOpen(true);
    } else {
      setCoverSelection((prev) => dismissCanvasSelection(prev));
    }
  }, []);

  const handleDeleteElement = useCallback(
    (id: string) => {
      playPaperSound();
      pendingNewFilesRef.current.delete(id);
      commitDesignChange((prev) => ({
        ...prev,
        elements: prev.elements.filter((el) => el.id !== id),
      }));
      setCoverSelection((prev) =>
        reconcileInspectorSelection(prev, (refId) => refId !== id)
      );
      if (editingTextId === id) setEditingTextId(null);
    },
    [commitDesignChange, editingTextId]
  );

  const handleDuplicateElement = useCallback(
    (id: string) => {
      const target = draft.elements.find((el) => el.id === id);
      if (!target || draft.elements.length >= COVER_MAX_ELEMENTS) return;
      playPaperSound();
      const newId = `${
        target.kind === "image" ? "cover-img" : "cover-txt"
      }-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (target.kind === "image" && pendingNewFilesRef.current.has(target.id)) {
        pendingNewFilesRef.current.set(
          newId,
          pendingNewFilesRef.current.get(target.id)!
        );
      }
      const copy: CoverElement = {
        ...target,
        id: newId,
        x: Math.min(COVER_CANVAS_WIDTH - 48, target.x + 18),
        y: Math.min(COVER_CANVAS_HEIGHT - 48, target.y + 18),
        zIndex: getNextZIndex(draft.elements),
      };
      commitDesignChange((prev) => ({
        ...prev,
        elements: [...prev.elements, copy],
      }));
      setCoverSelection(selectCanvasElement(copy.id));
    },
    [draft.elements, commitDesignChange]
  );

  const handleUpdateElement = useCallback(
    (id: string, patch: Partial<CoverElement>, commit = true) => {
      if (!commit) {
        setDraft((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === id ? ({ ...el, ...patch } as CoverElement) : el
          ),
        }));
        return;
      }
      commitDesignChange((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === id ? ({ ...el, ...patch } as CoverElement) : el
        ),
      }));
    },
    [commitDesignChange]
  );

  const handleCenterElement = useCallback(
    (id: string) => {
      const printableCenterX =
        COVER_SPINE_SAFE_LEFT + (COVER_CANVAS_WIDTH - COVER_SPINE_SAFE_LEFT) / 2;
      commitDesignChange((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === id
            ? {
                ...el,
                x: Math.round(printableCenterX - el.width / 2),
              }
            : el
        ),
      }));
    },
    [commitDesignChange]
  );

  const handleShiftLayer = useCallback(
    (id: string, dir: "forward" | "backward" | "front" | "back") => {
      playPaperSound();
      commitDesignChange((prev) => {
        const sorted = [...prev.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === id);
        if (idx === -1) return prev;
        const nextOrder = [...sorted];
        const [item] = nextOrder.splice(idx, 1);

        if (dir === "forward") {
          nextOrder.splice(Math.min(sorted.length - 1, idx + 1), 0, item);
        } else if (dir === "backward") {
          nextOrder.splice(Math.max(0, idx - 1), 0, item);
        } else if (dir === "front") {
          nextOrder.push(item);
        } else {
          nextOrder.unshift(item);
        }

        return {
          ...prev,
          elements: nextOrder.map((el, i) => ({ ...el, zIndex: i + 1 })),
        };
      });
    },
    [commitDesignChange]
  );

  const handleUploadPhotoFile = useCallback(
    async (file: File) => {
      if (!user?.id) return;
      setUploadError(null);

      if (!ALLOWED_UPLOAD_MIMES.has(file.type)) {
        setUploadError("Please select a JPEG, PNG, or WebP photograph.");
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setUploadError("Photograph exceeds the 5 MB size limit.");
        return;
      }

      setUploadingPhoto(true);
      try {
        if (flowState === "edit-new") {
          const previewUrl = URL.createObjectURL(file);
          objectUrlsToCleanupRef.current.push(previewUrl);
          const stagedItem: UserUploadedPhoto = {
            id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            objectKey: `pending-upload:${file.name}`,
            url: previewUrl,
            label: file.name,
            uploadedAt: new Date().toISOString(),
            pendingFile: file,
          };
          playPaperSound();
          setSessionUploadedPhotos((prev) => [stagedItem, ...prev]);
          return;
        }

        if (!notebook) return;
        const uploaded = await api.journal.uploadMedia(notebook.id, file);
        const uploadedItem: UserUploadedPhoto = {
          id: uploaded.objectKey,
          objectKey: uploaded.objectKey,
          url: uploaded.url,
          label: file.name,
          uploadedAt: new Date().toISOString(),
        };
        playPaperSound();
        setSessionUploadedPhotos((prev) => [
          uploadedItem,
          ...prev.filter((item) => item.objectKey !== uploadedItem.objectKey),
        ]);
      } catch (err: any) {
        setUploadError(err?.message || "Failed to upload cover photograph.");
      } finally {
        setUploadingPhoto(false);
      }
    },
    [user?.id, flowState, notebook]
  );

  const handleSelectUserPhoto = useCallback(
    async (photo: UserUploadedPhoto) => {
      if (draft.elements.length >= COVER_MAX_ELEMENTS) {
        setUploadError(`Covers support up to ${COVER_MAX_ELEMENTS} elements.`);
        return;
      }
      setUploadError(null);

      const printableCenterX =
        COVER_SPINE_SAFE_LEFT + (COVER_CANVAS_WIDTH - COVER_SPINE_SAFE_LEFT) / 2;
      const elemId = `cover-img-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      try {
        let resolvedObjectKey = photo.objectKey;
        let resolvedUrl = photo.url;

        if (photo.pendingFile && flowState === "edit-existing" && notebook) {
          setUploadingPhoto(true);
          const uploaded = await api.journal.uploadMedia(
            notebook.id,
            photo.pendingFile
          );
          resolvedObjectKey = uploaded.objectKey;
          resolvedUrl = uploaded.url;
          setSessionUploadedPhotos((prev) =>
            prev.map((item) =>
              item.id === photo.id
                ? {
                    ...item,
                    id: uploaded.objectKey,
                    objectKey: uploaded.objectKey,
                    url: uploaded.url,
                    pendingFile: null,
                  }
                : item
            )
          );
        } else if (photo.pendingFile && flowState === "edit-new") {
          pendingNewFilesRef.current.set(elemId, photo.pendingFile);
        }

        const dims = await measureImageDimensions(resolvedUrl);
        const ratio = dims.height > 0 ? dims.width / dims.height : 1;
        const w = Math.min(220, Math.max(120, Math.round(dims.width * 0.38)));
        const h = Math.min(280, Math.max(96, Math.round(w / ratio)));

        const nextImage: CoverImageElement = {
          id: elemId,
          kind: "image",
          objectKey: resolvedObjectKey,
          url: resolvedUrl,
          width: w,
          height: h,
          x: Math.round(printableCenterX - w / 2),
          y: Math.round((COVER_CANVAS_HEIGHT - h) / 2),
          rotation: 0,
          zIndex: getNextZIndex(draft.elements),
          style: "plain",
          borderlessContour: "none",
          filter: "none",
          caption: "",
        };

        playPaperSound();
        commitDesignChange((prev) => ({
          ...prev,
          elements: [...prev.elements, nextImage],
        }));
        setCoverSelection(selectCanvasElement(nextImage.id));
        setActiveTab("element");
        setDrawerOpen(true);
      } catch (err: any) {
        setUploadError(err?.message || "Failed to place cover photograph.");
      } finally {
        setUploadingPhoto(false);
      }
    },
    [draft.elements, flowState, notebook, commitDesignChange]
  );

  const handleInsertSticker = useCallback(
    (sticker: StickerDefinition, dropPos?: { x: number; y: number }) => {
      if (!sticker.url) return;
      if (draft.elements.length >= COVER_MAX_ELEMENTS) {
        setUploadError(`Covers support up to ${COVER_MAX_ELEMENTS} elements.`);
        return;
      }
      setUploadError(null);

      const printableCenterX =
        COVER_SPINE_SAFE_LEFT + (COVER_CANVAS_WIDTH - COVER_SPINE_SAFE_LEFT) / 2;
      const elemId = `cover-stk-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      const w = sticker.defaultWidth;
      const h = sticker.defaultHeight;
      const offset = (draft.elements.length % 5) * 14 - 28;

      const nextStickerEl: CoverImageElement = {
        id: elemId,
        kind: "image",
        objectKey: `sticker:${sticker.id}`,
        url: sticker.url,
        width: w,
        height: h,
        x: dropPos ? dropPos.x : Math.round(printableCenterX - w / 2 + offset),
        y: dropPos ? dropPos.y : Math.round((COVER_CANVAS_HEIGHT - h) / 2 + offset),
        rotation: 0,
        zIndex: getNextZIndex(draft.elements),
        style: "plain",
        borderlessContour: "none",
        filter: "none",
        caption: "",
      };

      playPaperSound();
      commitDesignChange((prev) => ({
        ...prev,
        elements: [...prev.elements, nextStickerEl],
      }));
      setEditingTextId(null);
    },
    [draft.elements, commitDesignChange]
  );

  const {
    isOverCanvas: isStickerDropOverCanvas,
    startStickerDrag,
    shouldSuppressStickerClick,
    stickerDragPreview,
  } = useStickerDragDrop({
    enabled:
      !authLoading &&
      !loadingNotebook &&
      Boolean(user) &&
      !loadError &&
      (flowState === "edit-existing" || flowState === "edit-new"),
    getCanvasElement: () => coverStageRef.current,
    canonicalWidth: COVER_CANVAS_WIDTH,
    canonicalHeight: COVER_CANVAS_HEIGHT,
    clampMode: "cover-bleed",
    requireStickerUrl: true,
    cancelKey: `${notebook?.id ?? flowState}:${activeTab}:${drawerOpen}:${flowState}`,
    onDropSticker: (stk, pos) => {
      handleInsertSticker(stk, pos);
    },
  });

  const handleAddTextElement = useCallback(
    (preset?: Partial<CoverTextElement>) => {
      if (draft.elements.length >= COVER_MAX_ELEMENTS) return;
      const el = createCoverTextElement(getNextZIndex(draft.elements), preset);
      commitDesignChange((prev) => ({
        ...prev,
        elements: [...prev.elements, el],
      }));
      setCoverSelection(selectCanvasElement(el.id));
      setEditingTextId(el.id);
      setActiveTab("element");
      setDrawerOpen(true);
    },
    [draft.elements, commitDesignChange]
  );

  // Studio keyboard shortcuts
  useEffect(() => {
    if (flowState !== "edit-existing" && flowState !== "edit-new") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingInField = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
      );

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveCover();
        return;
      }

      if (isTypingInField) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedElementId) {
        e.preventDefault();
        handleDeleteElement(selectedElementId);
        return;
      }
      if (e.key === "Escape") {
        if (editingTextId) {
          setEditingTextId(null);
        } else if (selectedElementId) {
          setCoverSelection((prev) => dismissCanvasSelection(prev));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    flowState,
    handleSaveCover,
    handleUndo,
    handleRedo,
    handleDeleteElement,
    selectedElementId,
    editingTextId,
  ]);

  const selectedElement = useMemo(
    () => draft.elements.find((el) => el.id === inspectedElementId) || null,
    [draft.elements, inspectedElementId]
  );

  // Ephemeral inspector reconciliation: drop deleted/undone IDs cleanly without persisting selection.
  useEffect(() => {
    setCoverSelection((prev) =>
      reconcileInspectorSelection(prev, (id) =>
        draft.elements.some((el) => el.id === id)
      )
    );
  }, [draft.elements]);

  // Loading & auth gates
  if (authLoading || loadingNotebook) {
    return (
      <div className="ce-center-state">
        <div className="ce-center-card">
          <strong style={{ fontSize: "19px", fontFamily: "var(--serif-title, Georgia, serif)" }}>
            Preparing Cover Studio...
          </strong>
          <p style={{ fontSize: "13px", opacity: 0.78, margin: 0 }}>
            Loading your personal journals and saved cover designs.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ce-center-state">
        <div className="ce-center-card">
          <strong style={{ fontSize: "21px", fontFamily: "var(--serif-title, Georgia, serif)" }}>
            Sign In to Customize Your Cover
          </strong>
          <p style={{ fontSize: "13.5px", opacity: 0.82, margin: 0, lineHeight: 1.55 }}>
            Custom journal covers are saved securely to your personal Between Letters archive.
          </p>
          <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
            <Link href="/login" className="edit-primary-btn" style={{ textDecoration: "none" }}>
              Sign In
            </Link>
            <Link
              href="/my-desk"
              className="edit-secondary-btn"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
            >
              Back to My Desk
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="ce-center-state">
        <div className="ce-center-card">
          <strong style={{ fontSize: "20px" }}>Unable to Open Cover Editor</strong>
          <p style={{ fontSize: "13.5px", opacity: 0.82, margin: 0 }}>{loadError}</p>
          <Link href="/my-desk" className="edit-primary-btn" style={{ textDecoration: "none" }}>
            Return to My Desk
          </Link>
        </div>
      </div>
    );
  }

  const scaledBookWidth = Math.round(COVER_CANVAS_WIDTH * canvasScale);
  const scaledBookHeight = Math.round(COVER_CANVAS_HEIGHT * canvasScale);
  const isEditingCanvasActive =
    flowState === "edit-existing" || flowState === "edit-new";

  return (
    <div className="writing-desk-wrap is-edit-studio ce-studio-wrap">
      {/* Top Studio Bar */}
      <div className="edit-studio-topbar" role="toolbar" aria-label="Cover Editor actions">
        <div className="edit-studio-topbar-left">
          <button
            type="button"
            className="edit-topbar-icon-btn"
            onClick={() =>
              handleRequestActionWithGuard(() =>
                router.push(resolveReturnDestination(notebook?.id))
              )
            }
            title="Return to previous screen"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>
              {fromParam === "my-shelf" || fromParam === "my-collection"
                ? "Back to My Collection"
                : fromParam === "journal"
                ? "Back to Journal"
                : "Back to My Desk"}
            </span>
          </button>

          <span className="edit-topbar-divider" aria-hidden="true" />

          {flowState === "edit-new" ? (
            <input
              type="text"
              className="ce-topbar-title-input"
              value={newJournalTitle}
              maxLength={80}
              placeholder={`Journal Volume ${allNotebooks.length + 1}`}
              aria-label="New journal title"
              onChange={(e) => setNewJournalTitle(e.target.value)}
            />
          ) : (
            <span
              className="ce-topbar-badge"
              title={notebook ? `${notebook.nome} Cover` : "Journal Cover Editor"}
            >
              {notebook ? `${notebook.nome} · Cover` : "Journal Cover Editor"}
            </span>
          )}

          {allNotebooks.length > 0 && (
            <button
              type="button"
              className="edit-topbar-icon-btn"
              onClick={() =>
                handleRequestActionWithGuard(() => setFlowState("select-journal"))
              }
              title="Choose a different journal to edit"
            >
              Choose Journal
            </button>
          )}
        </div>

        <div className="edit-studio-topbar-center">
          <button
            type="button"
            className="edit-topbar-icon-btn"
            onClick={handleUndo}
            disabled={!isEditingCanvasActive || undoStack.length === 0}
            title="Undo (Ctrl+Z)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7v6h6" />
              <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
            </svg>
            <span>Undo</span>
          </button>
          <button
            type="button"
            className="edit-topbar-icon-btn"
            onClick={handleRedo}
            disabled={!isEditingCanvasActive || redoStack.length === 0}
            title="Redo (Ctrl+Y)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 7v6h-6" />
              <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" />
            </svg>
            <span>Redo</span>
          </button>

          <span className="edit-topbar-divider" aria-hidden="true" />

          <button
            type="button"
            className="edit-topbar-icon-btn"
            disabled={!isEditingCanvasActive}
            onClick={() => {
              playPaperSound();
              handleAddTextElement();
            }}
            title="Insert text box on cover"
          >
            + Text
          </button>
          <button
            type="button"
            className="edit-topbar-icon-btn"
            disabled={!isEditingCanvasActive}
            onClick={() => {
              setActiveTab("photos");
              setDrawerOpen(true);
            }}
            title="Browse or upload cover photographs"
          >
            + Image
          </button>
        </div>

        <div className="edit-studio-topbar-right">
          {isEditingCanvasActive && (
            <span
              className={`ce-status-pill ${isDirty || flowState === "edit-new" ? "is-dirty" : "is-saved"}`}
              aria-live="polite"
            >
              <span className="ce-status-dot" aria-hidden="true" />
              <span>
                {flowState === "edit-new"
                  ? "New Journal"
                  : isDirty
                  ? "Unsaved changes"
                  : "Saved"}
              </span>
            </span>
          )}

          <button
            type="button"
            className="edit-topbar-icon-btn ce-clear-cover-btn"
            onClick={() => setConfirmResetOpen(true)}
            disabled={!isEditingCanvasActive || draft.elements.length === 0}
            title="Clear all elements back to a blank cover"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
            <span>Clear Cover</span>
          </button>
        </div>
      </div>

      {/* Main Canva-style Dual-Sidebar + Central Cover Canvas Workspace */}
      <div className="writing-desk-container is-edit-studio ce-workspace">
        <CoverEditorSidebar
          activeTab={activeTab}
          drawerOpen={drawerOpen}
          isMobileViewport={isMobileViewport}
          uploadingPhoto={uploadingPhoto}
          uploadError={uploadError}
          userPhotos={userPhotos}
          backgroundColorId={draft.backgroundColorId}
          elements={draft.elements}
          selectedElement={selectedElement}
          onSelectTab={(tab) => {
            if (activeTab === tab) {
              setDrawerOpen((prev) => !prev);
              return;
            }
            setActiveTab(tab);
            setDrawerOpen(true);
          }}
          onCloseDrawer={() => setDrawerOpen(false)}
          onToggleDrawer={() => setDrawerOpen((prev) => !prev)}
          onUploadPhotoFile={(file) => void handleUploadPhotoFile(file)}
          onSelectUserPhoto={(photo) => void handleSelectUserPhoto(photo)}
          onInsertSticker={handleInsertSticker}
          onStartStickerDrag={startStickerDrag}
          shouldSuppressStickerClick={shouldSuppressStickerClick}
          onAddTextElement={handleAddTextElement}
          onSelectElement={handleSelectElement}
          onRequestEditText={(id) => {
            setCoverSelection(selectCanvasElement(id));
            setEditingTextId(id);
          }}
          onUpdateElement={handleUpdateElement}
          onCenterElement={handleCenterElement}
          onShiftLayer={handleShiftLayer}
          onDuplicateElement={handleDuplicateElement}
          onDeleteElement={handleDeleteElement}
          onChangeBackgroundColor={(colorId: NotebookCoverColor) => {
            if (flowState === "edit-new") {
              setNewJournalColor(colorId);
            }
            commitDesignChange((prev) => ({
              ...prev,
              backgroundColorId: colorId,
            }));
          }}
        />

        <section
          ref={canvasAreaRef}
          className="ce-canvas-area"
          aria-label="Journal Cover Canvas"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setCoverSelection((prev) => dismissCanvasSelection(prev));
              setEditingTextId(null);
            }
          }}
        >
          {saveFeedback && (
            <div
              className={`ce-save-feedback is-${saveFeedback.type}`}
              role="status"
            >
              {saveFeedback.message}
            </div>
          )}

          {isEditingCanvasActive && (
            <>
              <div
                className="ce-canvas-book-wrap"
                style={{
                  width: `${scaledBookWidth}px`,
                  height: `${scaledBookHeight}px`,
                }}
              >
                <div
                  className={`ce-book-backboard ce-book-backboard--${draft.backgroundColorId}`}
                  aria-hidden="true"
                />
                <div className="ce-book-pages-right" aria-hidden="true" />
                <div className="ce-book-pages-bottom" aria-hidden="true" />
                <div
                  className={`ce-book-ribbon ce-book-ribbon--${draft.backgroundColorId}`}
                  aria-hidden="true"
                />

                <div className="ce-book-front-shell">
                  <JournalCoverSurface
                    coverDesign={draft}
                    fallbackColorId={draft.backgroundColorId}
                    readonly={false}
                    explicitScale={canvasScale}
                    stageRef={coverStageRef}
                    isStickerDropTarget={isStickerDropOverCanvas}
                    selectedElementId={selectedElementId}
                    editingTextId={editingTextId}
                    showBlankHintWhenEmpty
                    onSelectElement={handleSelectElement}
                    onRequestEditText={setEditingTextId}
                    onChangeElements={handleCanvasElementsChange}
                    onDeleteElement={handleDeleteElement}
                  />
                </div>
              </div>

              <p className="ce-canvas-helper-note">
                Drag to position · Drag corners to resize · Double-click text to edit directly · Ctrl+S to save
              </p>
            </>
          )}
        </section>
      </div>

      {isEditingCanvasActive && (
        <div className="edit-studio-floating-save-anchor">
          <button
            ref={journalCoverSaveRef}
            type="button"
            className="edit-studio-save-btn"
            onClick={() => void handleSaveCover()}
            disabled={!isEditingCanvasActive || saving || uploadingPhoto}
            title="Save your journal cover design (Ctrl+S)"
            aria-label="Save Cover"
          >
            <svg
              className="edit-studio-save-btn__icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>{saving ? "Saving..." : "Save Cover"}</span>
          </button>
        </div>
      )}

      {/* ====================================================================
          STATE 1: "CHOOSE A JOURNAL TO EDIT" SELECTION MODAL
          Displayed first when opening Journal Cover Editor without a target ID
          ==================================================================== */}
      {flowState === "select-journal" && (
        <div
          className="ce-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ce-select-journal-title"
        >
          <div
            className="ce-modal-card ce-modal-card--wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ce-modal-header">
              <div>
                <h2 id="ce-select-journal-title" className="ce-modal-title">
                  Choose a Journal to Edit
                </h2>
                <p className="ce-modal-desc">
                  Select one of your journals to customize its cover.
                </p>
              </div>
              {notebook && (
                <button
                  type="button"
                  className="edit-drawer-close-btn"
                  onClick={() => setFlowState("edit-existing")}
                  aria-label="Close journal selection modal"
                  title="Close"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>

            {allNotebooks.length === 0 ? (
              <div
                style={{
                  padding: "28px 18px",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <strong
                  style={{
                    fontFamily: "var(--serif-title, Georgia, serif)",
                    fontSize: "21px",
                  }}
                >
                  No journals created yet
                </strong>
                <p style={{ margin: 0, fontSize: "13.5px", opacity: 0.84, maxWidth: "380px", lineHeight: 1.5 }}>
                  You need to create a journal first before editing an existing cover. Choose a leather binding color to create your first journal now.
                </p>
                <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
                  <button
                    type="button"
                    className="edit-primary-btn"
                    onClick={() => beginNewJournalFlow(allNotebooks)}
                  >
                    + Create a Journal
                  </button>
                  <Link
                    href="/my-desk"
                    className="edit-secondary-btn"
                    style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                  >
                    Back to My Desk
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="ce-journal-select-scroll">
                  <div className="ce-journal-select-grid" role="list">
                    {allNotebooks.map((nb) => {
                      const theme = getNotebookTheme(
                        nb.capa?.backgroundColorId || nb.corCapa
                      );
                      const resolvedCover = normalizeCoverDesign(
                        nb.capa,
                        nb.corCapa
                      );
                      const isCurrent = notebook?.id === nb.id;

                      return (
                        <button
                          key={nb.id}
                          type="button"
                          role="listitem"
                          className={`ce-journal-select-card ${
                            isCurrent ? "is-selected" : ""
                          }`}
                          onClick={() => {
                            playPaperSound();
                            loadExistingJournalIntoEditor(nb);
                          }}
                        >
                          <div className="ce-journal-select-thumb" aria-hidden="true">
                            <JournalCoverSurface
                              coverDesign={resolvedCover}
                              fallbackColorId={theme.id}
                              readonly
                              explicitScale={SELECTION_THUMB_SCALE}
                            />
                          </div>

                          <div className="ce-journal-select-info">
                            <span className="ce-journal-select-name" title={nb.nome}>
                              {nb.nome}
                            </span>
                            <span className="ce-journal-select-theme">
                              <span
                                className="ce-journal-select-dot"
                                style={{ backgroundColor: theme.corHex }}
                                aria-hidden="true"
                              />
                              <span>
                                {theme.nome} · {theme.etiqueta}
                              </span>
                            </span>
                            <span className="ce-journal-select-cta">
                              Customize Cover →
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="ce-modal-footer">
                  <span style={{ fontSize: "12px", opacity: 0.78 }}>
                    {allNotebooks.length} of {journalLimit} journals bound
                  </span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="edit-secondary-btn"
                      onClick={() => beginNewJournalFlow(allNotebooks)}
                    >
                      + Create New Journal
                    </button>
                    {notebook ? (
                      <button
                        type="button"
                        className="edit-secondary-btn"
                        onClick={() => setFlowState("edit-existing")}
                      >
                        Keep Current Journal
                      </button>
                    ) : (
                      <Link
                        href="/my-desk"
                        className="edit-secondary-btn"
                        style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                      >
                        Back to My Desk
                      </Link>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          NEW JOURNAL CREATION STEP 1: CHOOSE COVER BACKGROUND COLOR
          Initializes a blank cover canvas only after a color is chosen
          ==================================================================== */}
      {flowState === "pick-new-color" && (
        <div
          className="ce-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ce-new-journal-color-title"
        >
          <div
            className="ce-modal-card ce-modal-card--wide"
            style={{ maxWidth: "560px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ce-modal-header">
              <div>
                <h2 id="ce-new-journal-color-title" className="ce-modal-title">
                  Create a New Journal
                </h2>
                <p className="ce-modal-desc">
                  Choose a leather cover color to open your blank cover canvas.
                </p>
              </div>
            </div>

            {quotaError ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  padding: "14px",
                  borderRadius: "10px",
                  background: "rgba(150, 42, 42, 0.18)",
                  border: "1px solid rgba(218, 102, 102, 0.42)",
                }}
                role="alert"
              >
                <span style={{ fontSize: "13.5px", lineHeight: 1.5 }}>{quotaError}</span>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {!isPro && (
                    <Link
                      href="/clube-pro"
                      className="edit-primary-btn"
                      style={{ textDecoration: "none" }}
                    >
                      Upgrade to Pro Club →
                    </Link>
                  )}
                  {allNotebooks.length > 0 && (
                    <button
                      type="button"
                      className="edit-secondary-btn"
                      onClick={() => setFlowState("select-journal")}
                    >
                      Edit an Existing Journal
                    </button>
                  )}
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => router.push(resolveReturnDestination())}
                  >
                    Return
                  </button>
                </div>
              </div>
            ) : (
              <>
                <label className="edit-field-stack">
                  <span className="edit-field-caption">Journal Title (optional now, editable in toolbar)</span>
                  <input
                    type="text"
                    className="edit-drawer-input"
                    value={newJournalTitle}
                    maxLength={80}
                    placeholder={`e.g., Autumn Reflections (defaults to Journal Volume ${
                      allNotebooks.length + 1
                    })`}
                    aria-label="Journal Title"
                    onChange={(e) => setNewJournalTitle(e.target.value)}
                  />
                </label>

                <div className="edit-field-stack">
                  <span className="edit-field-caption">Select Leather Cover Color</span>
                  <div
                    className="ce-new-color-grid"
                    role="group"
                    aria-label="Choose leather cover color"
                  >
                    {NOTEBOOK_COLOR_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`ce-new-color-option ${
                          newJournalColor === opt.id ? "is-selected" : ""
                        }`}
                        onClick={() => handleSelectInitialNewColor(opt.id)}
                      >
                        <span
                          className="ce-new-color-book"
                          style={{ background: opt.cardGradient }}
                          aria-hidden="true"
                        >
                          <span
                            className="ce-cover-color-spine"
                            style={{ backgroundColor: opt.shelfSpine2 }}
                          />
                          <span
                            className="ce-cover-color-ribbon"
                            style={{ backgroundColor: opt.ribbonColor }}
                          />
                        </span>
                        <span className="ce-new-color-copy">
                          <strong>{opt.nome}</strong>
                          <small>{opt.etiqueta}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ce-modal-footer">
                  <span style={{ fontSize: "12px", opacity: 0.76 }}>
                    Collection capacity: {allNotebooks.length}/{journalLimit} volumes
                  </span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {allNotebooks.length > 0 && (
                      <button
                        type="button"
                        className="edit-secondary-btn"
                        onClick={() => setFlowState("select-journal")}
                      >
                        Edit Existing Journal
                      </button>
                    )}
                    <button
                      type="button"
                      className="edit-secondary-btn"
                      onClick={() => router.push(resolveReturnDestination())}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Confirm Reset Cover Modal */}
      {confirmResetOpen && (
        <div
          className="ce-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ce-reset-title"
          onClick={() => setConfirmResetOpen(false)}
        >
          <div className="ce-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 id="ce-reset-title" className="ce-modal-title">
              Clear Cover Artwork?
            </h3>
            <p className="ce-modal-desc">
              This will remove all images and text from this cover preview, returning it to a blank{" "}
              {draft.backgroundColorId === "verde"
                ? "green"
                : draft.backgroundColorId === "vinho"
                ? "burgundy"
                : draft.backgroundColorId === "preto"
                ? "black"
                : "brown"}{" "}
              leather cover. You can still Undo or click Save Cover to apply.
            </p>
            <div className="ce-modal-actions">
              <button
                type="button"
                className="edit-secondary-btn"
                onClick={() => setConfirmResetOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="edit-danger-btn"
                onClick={() => {
                  pendingNewFilesRef.current.clear();
                  commitDesignChange((prev) => ({
                    ...prev,
                    elements: [],
                  }));
                  setCoverSelection(clearInspectorSelection());
                  setEditingTextId(null);
                  setConfirmResetOpen(false);
                }}
              >
                Clear All Elements
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Protection Modal */}
      {pendingLeaveAction && (
        <div
          className="ce-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ce-unsaved-title"
          onClick={() => setPendingLeaveAction(null)}
        >
          <div className="ce-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 id="ce-unsaved-title" className="ce-modal-title">
              Unsaved Cover Changes
            </h3>
            <p className="ce-modal-desc">
              You have customized this cover since your last save. Would you like to save your cover before leaving?
            </p>
            <div className="ce-modal-actions">
              <button
                type="button"
                className="edit-secondary-btn"
                onClick={() => {
                  const action = pendingLeaveAction;
                  setPendingLeaveAction(null);
                  action();
                }}
              >
                Discard Changes
              </button>
              <button
                type="button"
                className="edit-secondary-btn"
                onClick={() => setPendingLeaveAction(null)}
              >
                Keep Editing
              </button>
              <button
                type="button"
                className="edit-primary-btn"
                disabled={saving}
                onClick={async () => {
                  const action = pendingLeaveAction;
                  const ok = await handleSaveCover();
                  if (ok) {
                    setPendingLeaveAction(null);
                    action();
                  }
                }}
              >
                {saving ? "Saving..." : "Save & Continue"}
              </button>
            </div>
          </div>
        </div>
      )}
      {stickerDragPreview}
    </div>
  );
}
