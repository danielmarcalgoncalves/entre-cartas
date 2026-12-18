"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Sticker } from "@/components/paper-kit";
import PullInspirationModal from "@/components/journal/PullInspirationModal";
import { getPromptById, getRandomPrompt, type JournalPrompt } from "@/lib/prompts";
import { useAuth } from "@/hooks/useAuth";
import { useGuestDemo } from "@/hooks/useGuestDemo";
import { useSaveDestination } from "@/components/SaveDestinationProvider";
import {
  type Point2D,
  type SaveAnimationContext,
} from "@/lib/save-destination-animation";
import { api } from "@/services/api";
import GuestSavePromptModal, { type GuestPromptVariant } from "@/components/GuestSavePromptModal";
import {
  guardJournalNavigation,
  registerJournalNavigationGuard,
} from "@/lib/journal-navigation-guard";
import { buildCoverEditorHref } from "@/lib/journal-cover-navigation";
import {
  createJournalTextBlock,
  type JournalAttachment,
  type JournalSticker,
  type JournalTextBlock,
  type JournalTextRun,
} from "@/lib/journal-storage";
import {
  ScrapbookLayer,
  type SelectedScrapbookItem,
} from "@/components/journal/ScrapbookLayer";
import {
  RichJournalEditor,
  type RichJournalEditorHandle,
  type WritingSelectionRange,
} from "@/components/journal/RichJournalEditor";
import { RichJournalTextView } from "@/components/journal/RichJournalTextView";
import {
  applyFontToRange,
  getSelectionFontState,
  normalizeFontId,
  normalizeRichRunsForStorage,
  resolvePageRuns,
  runsToPlainText,
  sliceRichRuns,
} from "@/lib/journal-rich-text";
import { StickerCatalogDrawer } from "@/components/journal/StickerCatalogDrawer";
import { PhotoUploadModal } from "@/components/journal/PhotoUploadModal";
import PaperInkModal from "@/components/journal/PaperInkModal";
import MobileJournalOverlays from "@/components/journal/MobileJournalOverlays";
import { BetweenLettersSealIcon } from "@/components/auth/AuthSessionLoadingScreen";
import { useWritingCaretFollow } from "@/components/journal/useWritingCaretFollow";
import { WritingInspirationSlot } from "@/components/journal/WritingInspirationSlot";
import { WritingVolumeSwitcher } from "@/components/journal/WritingVolumeSwitcher";
import { WritingStylePopover } from "@/components/journal/WritingStylePopover";
import JournalEditSidebar, {
  type EditStudioTab,
  type PhotoPreviewCandidate,
} from "@/components/journal/edit-studio/JournalEditSidebar";
import {
  mergeUserUploadedPhotos,
  type ApiMediaItem,
  type UserUploadedPhoto,
} from "@/lib/user-uploaded-photos";
import { useMobileJournalGestures } from "@/components/journal/useMobileJournalGestures";
import { useStickerDragDrop } from "@/components/journal/useStickerDragDrop";
import {
  clearInspectorSelection,
  createEmptyInspectorSelection,
  dismissCanvasSelection,
  reconcileInspectorSelection,
  selectCanvasElement,
  type InspectorSelectionState,
} from "@/lib/editor-inspector-selection";
import "./journal/journal-sidebar.css";
import "./journal/journal-modes.css";
import "./journal/mobile-journal.css";
import "./journal/edit-studio/journal-edit-studio.css";
import { getStickerById, type StickerDefinition } from "@/lib/scrapbook-stickers";
import {
  JOURNAL_MAX_CHARS_PER_PAGE,
  JOURNAL_MAX_LINES_PER_PAGE,
  JOURNAL_PAGE_HEIGHT,
  JOURNAL_PAGE_WIDTH,
  countNonNewlineChars,
  hasMeaningfulJournalText,
  isJournalPageMeaningful,
  normalizeJournalContentForStorage,
  normalizeJournalLineEndings,
  splitJournalPageOverflow,
  splitJournalPagesRecursive,
} from "@/lib/journal-page-layout";
import {
  getCanonicalPageNumber,
  resolveNextUnwrittenPage,
} from "@/lib/journal-next-page";
import {
  applyOptimisticPageLike,
  LIKED_HEART_WIGGLE_DURATION_MS,
  resolveTargetPageIndex,
  rollbackOptimisticPageLike,
  shouldTriggerLikeHeartAnimation,
} from "@/lib/liked-pages";
import {
  buildInspirationSessionStorageKey,
  clearAllInspirationSessionStorage,
  clearInspirationSessionState,
  loadInspirationSessionState,
  saveInspirationSessionState,
  validateCustomPromptText,
  type InspirationSessionState,
} from "@/lib/journal-inspiration-session";
import {
  ACTIVE_NOTEBOOK_ID_KEY,
  ACTIVE_NOTEBOOK_PAGE_KEY,
  FONT_OPTIONS,
  INK_OPTIONS,
  JOURNAL_EDIT_MODE_EVENT,
  JOURNAL_UPDATED_EVENT,
  NOTEBOOK_COLOR_OPTIONS,
  NOTEBOOKS_STORAGE_KEY,
  PAPER_OPTIONS,
  PINNED_THEME_STORAGE_KEY,
  PROMPTS,
  SESSION_CLEARED_EVENT,
  createNotebookVolume,
  filterWrittenPages,
  getFontFamilyById,
  getInkColorById,
  getNotebookDates,
  getNotebookTheme,
  getPaperColorById,
  loadUserNotebooks,
  normalizeNotebookPageForStorage,
  playPaperSound,
  renameUserNotebook,
  saveAllNotebooks,
  loadAllRawNotebooks,
  type Notebook,
  type NotebookColorOption,
  type NotebookCoverColor,
  type NotebookPage,
} from "@/lib/journal-storage";

export {
  ACTIVE_NOTEBOOK_ID_KEY,
  ACTIVE_NOTEBOOK_PAGE_KEY,
  FONT_OPTIONS,
  INK_OPTIONS,
  JOURNAL_EDIT_MODE_EVENT,
  JOURNAL_UPDATED_EVENT,
  NOTEBOOK_COLOR_OPTIONS,
  NOTEBOOKS_STORAGE_KEY,
  PAPER_OPTIONS,
  PINNED_THEME_STORAGE_KEY,
  PROMPTS,
  getNotebookTheme,
  type Notebook,
  type NotebookColorOption,
  type NotebookCoverColor,
  type NotebookPage,
};

// Exact line count & char capacity shared with the cinematic 3D viewer
const MAX_LINES_PER_PAGE = JOURNAL_MAX_LINES_PER_PAGE;
const MAX_CHARS_PER_PAGE = JOURNAL_MAX_CHARS_PER_PAGE;

function EyeIcon({ className = "", filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r={filled ? "3.2" : "3"} fill={filled ? "currentColor" : "none"} />
      {filled && <circle cx="13.2" cy="10.8" r="0.9" fill="#0d0b09" />}
    </svg>
  );
}

function SaveIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

type AutosaveStatus = "idle" | "saving" | "saved" | "error";

interface PageSignatureEntry {
  contentSig: string;
  fullSig: string;
}

interface ConfirmedNotebookSnapshot {
  pagesById: Map<string, PageSignatureEntry>;
  orderedIds: string[];
}

function getPageQualifyingContentSignature(page: NotebookPage): string {
  return JSON.stringify({
    titulo: (page.titulo || "").trim(),
    conteudo: normalizeJournalContentForStorage(page.conteudo || ""),
    polaroid: (page as any).polaroid_url || "",
    attachments: (page.attachments || []).map((a) => ({
      id: a.id,
      objectKey: a.objectKey,
      x: a.x,
      y: a.y,
      width: a.width,
      height: a.height,
      rotation: a.rotation,
      zIndex: a.zIndex,
      style: a.style,
      caption: a.caption || "",
    })),
    stickers: (page.stickers || []).map((s) => ({
      id: s.id,
      stickerId: s.stickerId,
      x: s.x,
      y: s.y,
      scale: s.scale,
      rotation: s.rotation,
      zIndex: s.zIndex,
    })),
    textBlocks: (page.textBlocks || []).map((tb) => ({
      id: tb.id,
      text: tb.text,
      x: tb.x,
      y: tb.y,
      width: tb.width,
      height: tb.height,
      rotation: tb.rotation,
      zIndex: tb.zIndex,
      fontFamilyId: tb.fontFamilyId,
      fontSize: tb.fontSize,
      color: tb.color,
      align: tb.align,
      fontWeight: tb.fontWeight || 400,
      italic: Boolean(tb.italic),
    })),
  });
}

function getPageFullPersistenceSignature(page: NotebookPage): string {
  return JSON.stringify({
    titulo: (page.titulo || "").trim(),
    conteudo: normalizeJournalContentForStorage(page.conteudo || ""),
    richRuns: page.richRuns || [],
    favoritado: Boolean(page.favoritado),
    tipoPapel: page.tipoPapel || "",
    corTinta: page.corTinta || "",
    fonte: page.fonte || "",
    polaroid: (page as any).polaroid_url || "",
    polaroidLegenda: (page as any).polaroid_legenda || "",
    attachments: page.attachments || [],
    stickers: page.stickers || [],
    textBlocks: page.textBlocks || [],
    inspirationPromptId: page.inspirationPromptId ?? null,
  });
}

function buildSnapshotFromWrittenPages(
  writtenPages: NotebookPage[]
): ConfirmedNotebookSnapshot {
  const pagesById = new Map<string, PageSignatureEntry>();
  const orderedIds: string[] = [];
  for (const p of writtenPages) {
    pagesById.set(p.id, {
      contentSig: getPageQualifyingContentSignature(p),
      fullSig: getPageFullPersistenceSignature(p),
    });
    orderedIds.push(p.id);
  }
  return { pagesById, orderedIds };
}

export default function JournalEditor() {
  const router = useRouter();
  const { user, loading: authLoading, isPro } = useAuth();
  const isGuestMode = !authLoading && !user;
  const {
    captureSaveOrigin,
    triggerPersistedSaveFeedback,
    triggerLikedPagesFeedback,
    showSaveErrorToast,
  } = useSaveDestination();
  const {
    guestNotebooks,
    setGuestNotebooks,
    guestActiveNotebookId,
    setGuestActiveNotebookId,
    guestSelectedPromptId,
    setGuestSelectedPromptId,
  } = useGuestDemo();

  const [guestPromptOpen, setGuestPromptOpen] = useState(false);
  const [guestPromptVariant, setGuestPromptVariant] = useState<GuestPromptVariant>("save");
  const [sheetScale, setSheetScale] = useState(1);

  // Scrapbook studio state (selection & inspector memory are ephemeral frontend UI state only)
  const [stickerDrawerOpen, setStickerDrawerOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [guestPhotoNoticeOpen, setGuestPhotoNoticeOpen] = useState(false);
  const [scrapbookSelection, setScrapbookSelection] =
    useState<InspectorSelectionState<Exclude<SelectedScrapbookItem, null>>>(() =>
      createEmptyInspectorSelection()
    );
  const selectedScrapbookItem: SelectedScrapbookItem = scrapbookSelection.canvasSelected;
  const inspectedScrapbookItem: SelectedScrapbookItem =
    scrapbookSelection.inspectorTarget ?? scrapbookSelection.canvasSelected;
  const [editingTextBlockId, setEditingTextBlockId] = useState<string | null>(null);
  const [scrapbookUndoStack, setScrapbookUndoStack] = useState<
    Array<{
      attachments: JournalAttachment[];
      stickers: JournalSticker[];
      textBlocks: JournalTextBlock[];
    }>
  >([]);
  const [scrapbookRedoStack, setScrapbookRedoStack] = useState<
    Array<{
      attachments: JournalAttachment[];
      stickers: JournalSticker[];
      textBlocks: JournalTextBlock[];
    }>
  >([]);
  const lastCommittedScrapbookRef = useRef<{
    attachments: JournalAttachment[];
    stickers: JournalSticker[];
    textBlocks: JournalTextBlock[];
  } | null>(null);

  const openGuestPrompt = (variant: GuestPromptVariant) => {
    setGuestPromptVariant(variant);
    setGuestPromptOpen(true);
  };

  // Focus Mode (Pro Sender Club server-verified feature)
  const [modoFoco, setModoFoco] = useState(false);
  const [focusModeVerified, setFocusModeVerified] = useState(false);
  const [checkingFocusAccess, setCheckingFocusAccess] = useState(false);
  const [focusUpgradeModalOpen, setFocusUpgradeModalOpen] = useState(false);
  const writingDeskWrapRef = useRef<HTMLElement>(null);

  // Notebooks and Pages
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string>("");
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [notebookDrawerOpen, setNotebookDrawerOpen] = useState(false);
  const [newNotebookTitle, setNewNotebookTitle] = useState("");
  const [newNotebookNameError, setNewNotebookNameError] = useState<string | null>(null);
  const [newNotebookCover, setNewNotebookCover] = useState<NotebookCoverColor>("marrom");
  const [creatingNotebook, setCreatingNotebook] = useState(false);
  const [cadernoPromptNotice, setCadernoPromptNotice] = useState<string | null>(null);
  const [pendingSaveAfterCreation, setPendingSaveAfterCreation] = useState(false);

  // Inline rename inside drawer
  const [renamingNotebookId, setRenamingNotebookId] = useState<string | null>(null);
  const [renameDraftValue, setRenameDraftValue] = useState("");

  // Active Journal Page Content
  const [cadernoTitulo, setCadernoTitulo] = useState("");
  const [cadernoConteudo, setCadernoConteudo] = useState("");
  const [cadernoRichRuns, setCadernoRichRuns] = useState<JournalTextRun[]>([]);
  const [writingSelection, setWritingSelection] = useState<WritingSelectionRange>({
    start: 0,
    end: 0,
  });
  const [isMixedSelectionFont, setIsMixedSelectionFont] = useState(false);
  const [cadernoFavoritado, setCadernoFavoritado] = useState(false);
  const [cadernoPaginas, setCadernoPaginas] = useState<NotebookPage[]>([]);

  const [dataFormatada, setDataFormatada] = useState("");

  // Customization Menu
  const [customMenuOpen, setCustomMenuOpen] = useState(false);
  const [sheetBgId, setSheetBgId] = useState("marfim");
  const [sheetBgColor, setSheetBgColor] = useState("#FCFBF7");
  const [inkColorId, setInkColorId] = useState("nanquim");
  const [inkColor, setInkColor] = useState("#262626");
  const [fontFamilyId, setFontFamilyId] = useState("caveat");

  // Inspiration Modal (100 prompts backed by prompts.json + temporary session custom prompts) & Instant Like state
  const [inspiracaoModal, setInspiracaoModal] = useState(false);
  const [togglingLike, setTogglingLike] = useState(false);
  const [likePulseActive, setLikePulseActive] = useState(false);
  const likeInFlightRef = useRef(false);
  const likePulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [inspirationState, setInspirationState] = useState<InspirationSessionState>({
    activePrompt: null,
    isHidden: false,
  });
  const [candidatePrompt, setCandidatePrompt] = useState<JournalPrompt | null>(null);
  const recentPromptIdsRef = useRef<number[]>([]);
  const [notebooksReady, setNotebooksReady] = useState(false);
  const handledIncomingSearchRef = useRef<string | null>(null);

  // Feedback, Autosave & Navigation Protection
  const [salvando, setSalvando] = useState(false);
  const [mensagemSucesso, setMensagemSucesso] = useState("");
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>("idle");
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [navFailureModalOpen, setNavFailureModalOpen] = useState(false);
  const [navFailureContextLabel, setNavFailureContextLabel] = useState("leaving the editor");
  const [retryingNavSave, setRetryingNavSave] = useState(false);
  const [editRevision, setEditRevision] = useState(0);

  const menuRef = useRef<HTMLDivElement>(null);
  const richEditorRef = useRef<RichJournalEditorHandle>(null);
  const richEditorDomRef = useRef<HTMLElement | null>(null);
  const pendingTypingFontPosRef = useRef<number | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const newNotebookInputRef = useRef<HTMLInputElement>(null);
  const leftColRef = useRef<HTMLDivElement>(null);
  const rightColRef = useRef<HTMLElement>(null);
  const sheetCardRef = useRef<HTMLDivElement>(null);
  const journalSheetCanvasRef = useRef<HTMLDivElement>(null);
  const journalPageSaveRef = useRef<HTMLButtonElement | null>(null);
  const journalWritingSaveRef = useRef<HTMLButtonElement | null>(null);
  const manualSaveInFlightRef = useRef(false);
  const lastSaveErrorRef = useRef<string | null>(null);

  // Dedicated mobile-first Journal state (<= 768px) and unified Edit / Writing Mode
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [desktopEditorMode, setDesktopEditorMode] = useState<"edit" | "writing">("writing");
  const [editStudioTab, setEditStudioTab] = useState<EditStudioTab>("photos");
  const [editDrawerOpen, setEditDrawerOpen] = useState<boolean>(true);
  const editCanvasStageRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const canUseFocusMode = Boolean(user && isPro && focusModeVerified);
  const isFocusModeActive = modoFoco && canUseFocusMode;
  const isWritingMode = desktopEditorMode === "writing";
  const isEditStudio = !isWritingMode && !isFocusModeActive;
  const isWritingModeRef = useRef(isWritingMode);
  isWritingModeRef.current = isWritingMode;
  const isEditStudioRef = useRef(isEditStudio);
  isEditStudioRef.current = isEditStudio;

  const selectScrapbookElement = useCallback(
    (
      item: Exclude<SelectedScrapbookItem, null>,
      options?: { openInspector?: boolean }
    ) => {
      setScrapbookSelection(selectCanvasElement(item));
      if (options?.openInspector && isEditStudioRef.current) {
        setEditStudioTab("element");
        if (typeof window !== "undefined" && window.innerWidth > 1024) {
          setEditDrawerOpen(true);
        }
      }
    },
    []
  );

  const dismissScrapbookCanvasSelection = useCallback(() => {
    setScrapbookSelection((prev) => dismissCanvasSelection(prev));
  }, []);

  const clearAllScrapbookSelection = useCallback(() => {
    setScrapbookSelection(clearInspectorSelection());
  }, []);

  const handleSelectCanvasScrapbookItem = useCallback(
    (item: SelectedScrapbookItem) => {
      if (item !== null) {
        selectScrapbookElement(item, { openInspector: true });
      } else {
        dismissScrapbookCanvasSelection();
      }
    },
    [selectScrapbookElement, dismissScrapbookCanvasSelection]
  );

  useEffect(() => {
    richEditorDomRef.current = richEditorRef.current?.getElement() ?? null;
  });

  useEffect(() => {
    return () => {
      if (likePulseTimerRef.current) {
        clearTimeout(likePulseTimerRef.current);
        likePulseTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!user || !isPro) {
      setFocusModeVerified(false);
      setModoFoco(false);
    }
  }, [user, isPro]);

  const handleActivateFocusMode = useCallback(async () => {
    if (isEditStudio || checkingFocusAccess) return;

    if (isFocusModeActive) {
      setModoFoco(false);
      playPaperSound();
      return;
    }

    if (isGuestMode || !user) {
      playPaperSound();
      setFocusUpgradeModalOpen(true);
      return;
    }

    setCheckingFocusAccess(true);
    try {
      const res = await api.journal.checkFocusModeAccess();
      if (res?.allowed) {
        setFocusModeVerified(true);
        setModoFoco(true);
        playPaperSound();
        requestAnimationFrame(() => {
          richEditorRef.current?.focus();
        });
      } else {
        setFocusModeVerified(false);
        setModoFoco(false);
        setFocusUpgradeModalOpen(true);
      }
    } catch {
      setFocusModeVerified(false);
      setModoFoco(false);
      playPaperSound();
      setFocusUpgradeModalOpen(true);
    } finally {
      setCheckingFocusAccess(false);
    }
  }, [checkingFocusAccess, isEditStudio, isFocusModeActive, isGuestMode, user]);

  // Live Photo Preview state (isolated from permanent pages, LocalStorage, autosave, and Journal3D)
  interface PendingPhotoPreviewState {
    attachment: JournalAttachment;
    pendingFile: File | null;
    objectUrlToRevoke: string | null;
    sourceLabel: string;
    previousSelection: SelectedScrapbookItem;
  }

  interface PendingPreviewDecisionState {
    title: string;
    description: string;
    confirmLabel: string;
    discardLabel: string;
    stayLabel: string;
    onAfterConfirm: () => void | Promise<void>;
    onAfterDiscard: () => void | Promise<void>;
    onStay?: () => void;
  }

  const [pendingPhotoPreview, setPendingPhotoPreview] =
    useState<PendingPhotoPreviewState | null>(null);
  const pendingPhotoPreviewRef = useRef<PendingPhotoPreviewState | null>(null);
  pendingPhotoPreviewRef.current = pendingPhotoPreview;
  const [committingPendingPhoto, setCommittingPendingPhoto] = useState(false);
  const [pendingPhotoError, setPendingPhotoError] = useState<string | null>(null);
  const [pendingPreviewDecision, setPendingPreviewDecision] =
    useState<PendingPreviewDecisionState | null>(null);

  // User-only uploaded photo library (fetched from user's MinIO media + saved attachments)
  const [apiUserPhotos, setApiUserPhotos] = useState<ApiMediaItem[]>([]);
  const [sessionUploadedPhotos, setSessionUploadedPhotos] = useState<UserUploadedPhoto[]>([]);
  const [uploadingLibraryPhoto, setUploadingLibraryPhoto] = useState(false);
  const [photoLibraryError, setPhotoLibraryError] = useState<string | null>(null);

  // Subtle Between Letters transition state when switching Edit Mode <-> Writing Mode (~380ms)
  const [modeTransition, setModeTransition] = useState<{
    phase: "idle" | "out" | "in";
    targetMode: "edit" | "writing";
  }>({ phase: "idle", targetMode: "edit" });
  const modeTransitionRef = useRef(modeTransition);
  modeTransitionRef.current = modeTransition;
  const modeTransitionTimersRef = useRef<number[]>([]);

  const clearModeTransitionTimers = useCallback(() => {
    modeTransitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    modeTransitionTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearModeTransitionTimers();
    };
  }, [clearModeTransitionTimers]);
  const guardPendingPhotoPreviewRef = useRef<
    (
      config: {
        title: string;
        description: string;
        confirmLabel?: string;
        discardLabel?: string;
        stayLabel?: string;
        onStay?: () => void;
      },
      proceedFn: () => void | Promise<void>
    ) => boolean
  >(() => false);

  useEffect(() => {
    return () => {
      if (pendingPhotoPreviewRef.current?.objectUrlToRevoke) {
        URL.revokeObjectURL(pendingPhotoPreviewRef.current.objectUrlToRevoke);
      }
    };
  }, []);
  const selectedRandomPrompt =
    inspirationState.activePrompt?.kind === "random"
      ? inspirationState.activePrompt.prompt
      : null;
  const selectedRandomPromptId = selectedRandomPrompt ? selectedRandomPrompt.id : null;
  const hasActiveWritingPrompt =
    isWritingMode &&
    !selectedScrapbookItem &&
    !photoModalOpen &&
    !stickerDrawerOpen &&
    Boolean(inspirationState.activePrompt);
  const showPersistentPromptCard = !isFocusModeActive && hasActiveWritingPrompt;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth <= 1024) {
      setEditDrawerOpen(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(JOURNAL_EDIT_MODE_EVENT, {
        detail: { isEditMode: isEditStudio },
      })
    );
    document.documentElement.dataset.journalEditMode = isEditStudio ? "true" : "false";
    return () => {
      window.dispatchEvent(
        new CustomEvent(JOURNAL_EDIT_MODE_EVENT, {
          detail: { isEditMode: false },
        })
      );
      delete document.documentElement.dataset.journalEditMode;
    };
  }, [isEditStudio]);

  // Preserve identical canonical 580x820 sheet layout via proportional scaling
  useEffect(() => {
    const updateSheetScale = () => {
      const vw = window.innerWidth;
      const stageWidth = editCanvasStageRef.current?.clientWidth || vw;
      const deskWidth = writingDeskWrapRef.current?.clientWidth || vw;

      if (isFocusModeActive && !isMobileViewport) {
        const sideBudget =
          vw >= 1180 && hasActiveWritingPrompt ? 370 : vw >= 769 ? 96 : 36;
        const availFocusWidth = Math.max(320, Math.min(vw, deskWidth) - sideBudget);
        const maxFocusWidth = Math.min(
          availFocusWidth,
          Math.round(JOURNAL_PAGE_WIDTH * 1.62)
        );
        const focusScale = Math.max(
          0.42,
          Number((maxFocusWidth / JOURNAL_PAGE_WIDTH).toFixed(4))
        );
        setSheetScale(focusScale);
        return;
      }

      if (isWritingMode && !isEditStudio && !isMobileViewport) {
        let reservedSideWidth = 112;
        if (vw >= 1200) {
          reservedSideWidth = 564;
        } else if (vw >= 980) {
          reservedSideWidth = 338;
        } else if (vw >= 769) {
          reservedSideWidth = 120;
        }
        const availWritingWidth = Math.max(280, deskWidth - reservedSideWidth);
        const cappedMaxWidth = Math.min(
          availWritingWidth,
          Math.round(JOURNAL_PAGE_WIDTH * 1.52)
        );
        const writingScale = Math.max(
          0.42,
          Number((cappedMaxWidth / JOURNAL_PAGE_WIDTH).toFixed(4))
        );
        setSheetScale(writingScale);
        return;
      }

      const availableWidth = isEditStudio
        ? Math.max(240, stageWidth - (vw <= 768 ? 36 : 96))
        : vw < 680
        ? vw - 64
        : vw - 140;
      const nextScale =
        availableWidth < JOURNAL_PAGE_WIDTH
          ? Math.max(0.42, Number((availableWidth / JOURNAL_PAGE_WIDTH).toFixed(4)))
          : 1;
      setSheetScale(nextScale);
    };

    updateSheetScale();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateSheetScale);
      if (editCanvasStageRef.current) ro.observe(editCanvasStageRef.current);
      if (writingDeskWrapRef.current) ro.observe(writingDeskWrapRef.current);
    }
    window.addEventListener("resize", updateSheetScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateSheetScale);
    };
  }, [
    isEditStudio,
    editDrawerOpen,
    isWritingMode,
    isFocusModeActive,
    isMobileViewport,
    hasActiveWritingPrompt,
  ]);

  // Desktop scroll-following for Edit Mode side columns (Writing Mode wings use CSS position: sticky)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncSideRailsWithScroll = () => {
      const leftEl = leftColRef.current;
      const rightEl = rightColRef.current;
      const sheetEl = sheetCardRef.current;
      if (!leftEl || !rightEl || !sheetEl) return;

      if (
        isWritingMode ||
        isFocusModeActive ||
        isMobileViewport ||
        window.innerWidth <= 1210
      ) {
        leftEl.style.transform = "";
        rightEl.style.transform = "";
        return;
      }

      const sheetRect = sheetEl.getBoundingClientRect();
      const stickyTop = 20;
      const desiredOffset = Math.max(0, stickyTop - sheetRect.top);

      const leftMax = Math.max(0, sheetRect.height - leftEl.offsetHeight);
      const rightMax = Math.max(0, sheetRect.height - rightEl.offsetHeight);

      const leftY = Math.round(Math.min(leftMax, desiredOffset));
      const rightY = Math.round(Math.min(rightMax, desiredOffset));

      leftEl.style.transform = `translate3d(0, ${leftY}px, 0)`;
      rightEl.style.transform = `translate3d(0, ${rightY}px, 0)`;
    };

    syncSideRailsWithScroll();
    window.addEventListener("scroll", syncSideRailsWithScroll, { passive: true });
    window.addEventListener("resize", syncSideRailsWithScroll);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(syncSideRailsWithScroll);
      if (leftColRef.current) resizeObserver.observe(leftColRef.current);
      if (rightColRef.current) resizeObserver.observe(rightColRef.current);
      if (sheetCardRef.current) resizeObserver.observe(sheetCardRef.current);
    }
    return () => {
      window.removeEventListener("scroll", syncSideRailsWithScroll);
      window.removeEventListener("resize", syncSideRailsWithScroll);
      resizeObserver?.disconnect();
    };
  }, [
    isMobileViewport,
    isFocusModeActive,
    isWritingMode,
    selectedScrapbookItem,
    currentPageIndex,
    inspirationState.activePrompt,
    inspirationState.isHidden,
  ]);
  const [mobileSheetMetrics, setMobileSheetMetrics] = useState({
    scale: 0.65,
    width: Math.round(JOURNAL_PAGE_WIDTH * 0.65),
    height: Math.round(JOURNAL_PAGE_HEIGHT * 0.65),
  });
  const lockedMobileViewportRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 768px)");

    const computeMobileMetrics = (forceResetHeight = false) => {
      const matches = mq.matches;
      setIsMobileViewport(matches);
      if (!matches) return;

      const vw = document.documentElement.clientWidth || window.innerWidth;
      const rawVh = window.innerHeight;
      const prev = lockedMobileViewportRef.current;
      const widthChanged = Math.abs(vw - prev.width) > 24;
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      const isEditingText = activeTag === "textarea" || activeTag === "input";

      // Lock layout height while virtual keyboard is open on the same orientation
      // so the paper never shrinks or changes aspect ratio when typing
      let effectiveVh = rawVh;
      if (forceResetHeight || widthChanged || prev.height === 0) {
        effectiveVh = rawVh;
      } else if (isEditingText && rawVh < prev.height) {
        effectiveVh = prev.height;
      } else {
        effectiveVh = Math.max(prev.height, rawVh);
      }

      lockedMobileViewportRef.current = {
        width: vw,
        height: effectiveVh,
      };

      const horizontalMargin = vw < 360 ? 12 : vw < 480 ? 16 : 24;
      const availW = Math.max(220, vw - horizontalMargin);

      // Use available screen width while preserving exact 580:820 (29:41) physical aspect ratio;
      // when scaled height exceeds viewport height, the mobile container scrolls vertically.
      const scaleW = availW / JOURNAL_PAGE_WIDTH;
      const uniformScale = Math.min(1, Math.max(0.46, Number(scaleW.toFixed(4))));

      setMobileSheetMetrics({
        scale: uniformScale,
        width: Math.round(JOURNAL_PAGE_WIDTH * uniformScale),
        height: Math.round(JOURNAL_PAGE_HEIGHT * uniformScale),
      });
    };

    computeMobileMetrics(true);
    const onResize = () => computeMobileMetrics(false);
    const onOrientationChange = () => {
      setTimeout(() => computeMobileMetrics(true), 80);
    };

    mq.addEventListener("change", onResize);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onOrientationChange);
    return () => {
      mq.removeEventListener("change", onResize);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onOrientationChange);
    };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("mobile-journal-active", isMobileViewport && !isEditStudio);
    return () => {
      document.body.classList.remove("mobile-journal-active");
    };
  }, [isMobileViewport, isEditStudio]);

  const {
    activeOverlay: mobileActiveOverlay,
    closeOverlay: closeMobileOverlay,
    cursorOffsetY: mobileCursorOffsetY,
    syncCursorVisibility,
    gestureHandlers: mobileGestureHandlers,
  } = useMobileJournalGestures({
    enabled: isMobileViewport && !isFocusModeActive,
    isMediaSelected: Boolean(selectedScrapbookItem),
    textareaRef: richEditorDomRef,
    titleInputRef,
  });

  const {
    notifyUserTyping,
    notifyCaretMove,
  } = useWritingCaretFollow({
    enabled: !isMobileViewport && (isWritingMode || isFocusModeActive),
    isFocusMode: isFocusModeActive,
    textareaRef: richEditorDomRef,
    focusContainerRef: writingDeskWrapRef,
    sheetScale,
  });

  const handleMobileNavigate = useCallback(
    (href: string) => {
      void guardJournalNavigation(() => {
        router.push(href);
      });
    },
    [router]
  );
  const hasInitialLoadedRef = useRef(false);
  const appliedUrlNotebookRef = useRef<string | null>(null);
  const activeNotebookIdRef = useRef(activeNotebookId);
  activeNotebookIdRef.current = activeNotebookId;

  const editRevisionRef = useRef(0);
  const confirmedSnapshotsRef = useRef<Record<string, ConfirmedNotebookSnapshot>>({});
  const inFlightSavePromiseRef = useRef<Promise<boolean> | null>(null);
  const pendingNavActionRef = useRef<(() => void) | null>(null);

  const createBlankPage = (dateLabel?: string): NotebookPage => ({
    id: "pag-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    titulo: "",
    conteudo: "",
    dataFormatada: dateLabel || dataFormatada || "Today",
    favoritado: false,
    criadoEm: new Date().toISOString(),
    tipoPapel: sheetBgId,
    corTinta: inkColorId,
    fonte: fontFamilyId,
  });

  const applyPageFormatting = (page?: NotebookPage) => {
    if (!page) return;
    if (page.tipoPapel) {
      setSheetBgId(page.tipoPapel);
      setSheetBgColor(getPaperColorById(page.tipoPapel));
    }
    if (page.corTinta) {
      setInkColorId(page.corTinta);
      setInkColor(getInkColorById(page.corTinta));
    }
    if (page.fonte) {
      setFontFamilyId(page.fonte);
    }
    const resolvedRuns = resolvePageRuns(
      page.conteudo || "",
      page.richRuns,
      page.fonte || fontFamilyId
    );
    latestStateRef.current.cadernoRichRuns = resolvedRuns;
    setCadernoRichRuns(resolvedRuns);
    setIsMixedSelectionFont(false);
    pendingTypingFontPosRef.current = null;
    setWritingSelection({ start: 0, end: 0 });
    setEditingTextBlockId(null);
  };

  // Current date formatted in English
  useEffect(() => {
    const hoje = new Date();
    const opcoes: Intl.DateTimeFormatOptions = {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    };
    const dataExtenso = hoje.toLocaleDateString("en-US", opcoes);
    setDataFormatada(dataExtenso);
  }, []);

  // Sync temporary browser-session inspiration prompt with the current User / Journal context
  useEffect(() => {
    if (authLoading || !notebooksReady) return;

    if (typeof window !== "undefined") {
      const rawSearch = window.location.search;
      if (rawSearch && handledIncomingSearchRef.current !== rawSearch) {
        const params = new URLSearchParams(rawSearch);
        if (params.get("prompt") !== null && getPromptById(params.get("prompt"))) {
          return;
        }
      }
    }

    const sessionState = loadInspirationSessionState(
      user?.id,
      activeNotebookId,
      isGuestMode
    );
    if (!sessionState.activePrompt && !sessionState.isHidden && isGuestMode) {
      const guestPrompt = getPromptById(guestSelectedPromptId);
      if (guestPrompt) {
        setInspirationState({
          activePrompt: { kind: "random", prompt: guestPrompt },
          isHidden: false,
        });
        return;
      }
    }
    setInspirationState(sessionState);
  }, [
    authLoading,
    notebooksReady,
    isGuestMode,
    user?.id,
    activeNotebookId,
    guestSelectedPromptId,
  ]);

  // Close customization menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setCustomMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
  return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Exit Focus Mode, Focus Upgrade Modal, or Guest Photo Notice on Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (guestPhotoNoticeOpen) {
        setGuestPhotoNoticeOpen(false);
      } else if (isFocusModeActive) {
        setModoFoco(false);
      } else if (focusUpgradeModalOpen) {
        setFocusUpgradeModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [guestPhotoNoticeOpen, isFocusModeActive, focusUpgradeModalOpen]);

  // Initialize notebooks from in-memory guest store (for guests) or LocalStorage (for authenticated users)
  const carregarCadernos = (event?: any) => {
    if (authLoading) return;
    if (event?.detail?.source === "editor") return;

    if (isGuestMode) {
      setNotebooks(guestNotebooks);
      const currentId = activeNotebookIdRef.current;
      const exists = guestNotebooks.some((n) => n.id === currentId);
      if (!hasInitialLoadedRef.current || !exists) {
        hasInitialLoadedRef.current = true;
        const targetId = guestNotebooks.some((n) => n.id === guestActiveNotebookId)
          ? guestActiveNotebookId
          : guestNotebooks[0]?.id || "";
        setActiveNotebookId(targetId);
        const active =
          guestNotebooks.find((n) => n.id === targetId) || guestNotebooks[0];
        const pages =
          active?.paginas && active.paginas.length > 0
            ? active.paginas
            : [createBlankPage()];
        setCadernoPaginas(pages);
        setCurrentPageIndex(0);
        setCadernoTitulo(pages[0]?.titulo || "");
        setCadernoConteudo(pages[0]?.conteudo || "");
        setCadernoFavoritado(Boolean(pages[0]?.favoritado));
        applyPageFormatting(pages[0]);
      }
      setNotebooksReady(true);
      return;
    }

    const userOnlyNotebooks = loadUserNotebooks(user?.id);
    setNotebooks(userOnlyNotebooks);

    let urlNotebookId: string | null = null;
    let urlPageId: string | null = null;
    let urlPageIndex: number | null = null;
    let urlMode: string | null = null;
    let urlTarget: string | null = null;
    let shouldOpenCreate = false;

    if (typeof window !== "undefined") {
      try {
        const params = new URLSearchParams(window.location.search);
        urlNotebookId = params.get("notebook");
        urlPageId = params.get("pageId");
        urlMode = params.get("mode");
        urlTarget = params.get("target");
        const pageParam = params.get("page");
        if (pageParam !== null && !Number.isNaN(Number(pageParam))) {
          urlPageIndex = Number(pageParam);
        }
        if (params.get("create") === "1") {
          shouldOpenCreate = true;
        }
      } catch {}
    }

    if (shouldOpenCreate && !hasInitialLoadedRef.current) {
      hasInitialLoadedRef.current = true;
      router.replace("/cover-editor?create=1&from=journal");
      return;
    }

    const urlTargetKey = urlNotebookId
      ? `${urlNotebookId}::${urlPageId || ""}::${urlPageIndex ?? ""}::${urlTarget || ""}`
      : null;
    const currentId = activeNotebookIdRef.current;
    const notebookAindaExiste = userOnlyNotebooks.some((n: Notebook) => n.id === currentId);
    const shouldApplyUrlNotebook =
      Boolean(urlTargetKey) && appliedUrlNotebookRef.current !== urlTargetKey;

    if (!hasInitialLoadedRef.current || !notebookAindaExiste || shouldApplyUrlNotebook) {
      hasInitialLoadedRef.current = true;
      if (shouldApplyUrlNotebook && (urlMode === "writing" || urlMode === "write")) {
        setDesktopEditorMode("writing");
      } else if (shouldApplyUrlNotebook && urlMode === "edit") {
        setDesktopEditorMode("edit");
      }
      if (userOnlyNotebooks.length > 0) {
        let savedActiveId: string | null = null;
        let savedPageIdx: number | null = null;
        try {
          savedActiveId = window.localStorage.getItem(ACTIVE_NOTEBOOK_ID_KEY);
          const rawPage = window.localStorage.getItem(ACTIVE_NOTEBOOK_PAGE_KEY);
          if (rawPage !== null && !Number.isNaN(Number(rawPage))) {
            savedPageIdx = Number(rawPage);
            window.localStorage.removeItem(ACTIVE_NOTEBOOK_PAGE_KEY);
          }
        } catch {}

        const preferredId = urlNotebookId || savedActiveId;
        const matchedUrlNotebook = Boolean(
          urlNotebookId && userOnlyNotebooks.some((n: Notebook) => n.id === urlNotebookId)
        );
        if (urlTargetKey && matchedUrlNotebook) {
          appliedUrlNotebookRef.current = urlTargetKey;
        }
        const targetActiveId = userOnlyNotebooks.some((n: Notebook) => n.id === preferredId)
          ? (preferredId as string)
          : userOnlyNotebooks[0].id;

        setActiveNotebookId(targetActiveId);
        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, targetActiveId);
        } catch {}

        const active =
          userOnlyNotebooks.find((n: Notebook) => n.id === targetActiveId) ||
          userOnlyNotebooks[0];
        const paginasEscritas = filterWrittenPages(active?.paginas);
        if (!confirmedSnapshotsRef.current[targetActiveId]) {
          confirmedSnapshotsRef.current[targetActiveId] =
            buildSnapshotFromWrittenPages(paginasEscritas);
        }

        let targetPages: NotebookPage[];
        let safeIdx: number;

        if (urlTarget === "next-blank" && matchedUrlNotebook) {
          const resolution = resolveNextUnwrittenPage(active?.paginas, () =>
            createBlankPage()
          );
          targetPages = resolution.pages;
          safeIdx = resolution.targetPageIndex;
          setDesktopEditorMode("writing");
        } else {
          targetPages =
            paginasEscritas.length > 0 ? paginasEscritas : [createBlankPage()];
          safeIdx = resolveTargetPageIndex(targetPages, {
            pageId: urlPageId,
            pageIndex: urlPageIndex ?? savedPageIdx,
          });
        }

        setCadernoPaginas(targetPages);
        setCurrentPageIndex(safeIdx);
        setCadernoTitulo(targetPages[safeIdx]?.titulo || "");
        setCadernoConteudo(targetPages[safeIdx]?.conteudo || "");
        setCadernoFavoritado(Boolean(targetPages[safeIdx]?.favoritado));
        applyPageFormatting(targetPages[safeIdx]);
      } else {
        setActiveNotebookId("");
        const initialPage = createBlankPage();
        setCadernoPaginas([initialPage]);
        setCurrentPageIndex(0);
        setCadernoTitulo("");
        setCadernoConteudo("");
        setCadernoRichRuns([]);
        setCadernoFavoritado(false);
        setIsMixedSelectionFont(false);
        pendingTypingFontPosRef.current = null;
      }
    }
    setNotebooksReady(true);
  };

  useEffect(() => {
    hasInitialLoadedRef.current = false;
    appliedUrlNotebookRef.current = null;
    handledIncomingSearchRef.current = null;
    setNotebooksReady(false);
    confirmedSnapshotsRef.current = {};
    setAutosaveStatus("idle");
    setSaveErrorMessage(null);
  }, [user?.id, isGuestMode]);

  useEffect(() => {
    const resetEditorMemory = () => {
      hasInitialLoadedRef.current = false;
      appliedUrlNotebookRef.current = null;
      handledIncomingSearchRef.current = null;
      setNotebooksReady(false);
      confirmedSnapshotsRef.current = {};
      inFlightSavePromiseRef.current = null;
      setAutosaveStatus("idle");
      setSaveErrorMessage(null);
      setNotebooks([]);
      setActiveNotebookId("");
      setCadernoPaginas([createBlankPage()]);
      setCurrentPageIndex(0);
      setCadernoTitulo("");
      setCadernoConteudo("");
      setCadernoRichRuns([]);
      setCadernoFavoritado(false);
      setIsMixedSelectionFont(false);
      pendingTypingFontPosRef.current = null;
      setEditingTextBlockId(null);
      setInspirationState({ activePrompt: null, isHidden: false });
      clearAllInspirationSessionStorage();
      setCandidatePrompt(null);
      setInspiracaoModal(false);
      recentPromptIdsRef.current = [];
    };
    window.addEventListener(SESSION_CLEARED_EVENT, resetEditorMemory);
  return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, resetEditorMemory);
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    carregarCadernos();
    if (isGuestMode) return;
    window.addEventListener(JOURNAL_UPDATED_EVENT, carregarCadernos);
    window.addEventListener("storage", carregarCadernos);
  return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, carregarCadernos);
      window.removeEventListener("storage", carregarCadernos);
    };
  }, [user?.id, authLoading, isGuestMode]);

  useEffect(() => {
    if (authLoading || isGuestMode || !user?.id) {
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
  }, [user?.id, authLoading, isGuestMode]);

  const userPhotos = useMemo(() => {
    if (isGuestMode) return [];
    return mergeUserUploadedPhotos(apiUserPhotos, notebooks, sessionUploadedPhotos);
  }, [isGuestMode, apiUserPhotos, notebooks, sessionUploadedPhotos]);

  const activeNotebook: Notebook | null =
    notebooks.find((n) => n.id === activeNotebookId) ||
    (notebooks.length > 0 ? notebooks[0] : null);

  // Authoritative synchronous mirror of latest editor state to prevent stale-closure races
  const latestStateRef = useRef({
    user,
    isGuestMode,
    activeNotebook,
    cadernoPaginas,
    currentPageIndex,
    cadernoTitulo,
    cadernoConteudo,
    cadernoRichRuns,
    cadernoFavoritado,
    sheetBgId,
    inkColorId,
    fontFamilyId,
  });
  latestStateRef.current = {
    user,
    isGuestMode,
    activeNotebook,
    cadernoPaginas,
    currentPageIndex,
    cadernoTitulo,
    cadernoConteudo,
    cadernoRichRuns,
    cadernoFavoritado,
    sheetBgId,
    inkColorId,
    fontFamilyId,
  };

  const getMergedPagesSnapshot = useCallback(
    (overridePages?: NotebookPage[]): NotebookPage[] => {
      const s = latestStateRef.current;
      const basePages = overridePages ? [...overridePages] : [...s.cadernoPaginas];
      if (!overridePages && basePages[s.currentPageIndex]) {
        const resolvedPromptId = basePages[s.currentPageIndex].inspirationPromptId;
        basePages[s.currentPageIndex] = {
          ...basePages[s.currentPageIndex],
          titulo: s.cadernoTitulo,
          conteudo: s.cadernoConteudo,
          richRuns: s.cadernoRichRuns.length > 0 ? s.cadernoRichRuns : undefined,
          favoritado: s.cadernoFavoritado,
          atualizadoEm: basePages[s.currentPageIndex].atualizadoEm || new Date().toISOString(),
          tipoPapel: s.sheetBgId,
          corTinta: s.inkColorId,
          fonte: s.fontFamilyId,
          ...(resolvedPromptId !== undefined ? { inspirationPromptId: resolvedPromptId } : {}),
        };
      }
      return basePages;
    },
    []
  );

  const getQualifyingModifiedPagesCount = useCallback(
    (nbId: string, pages: NotebookPage[]): number => {
      const confirmed = confirmedSnapshotsRef.current[nbId];
      let count = 0;
      for (const p of pages) {
        if (!isJournalPageMeaningful(p)) continue;
        const currentSig = getPageQualifyingContentSignature(p);
        const savedSig = confirmed?.pagesById.get(p.id)?.contentSig;
        if (savedSig !== currentSig) {
          count++;
        }
      }
      return count;
    },
    []
  );

  const hasUnsavedBackendChanges = useCallback((): boolean => {
    const s = latestStateRef.current;
    if (s.isGuestMode || !s.user?.id) return false;
    if (!s.activeNotebook) {
  return (
        hasMeaningfulJournalText(s.cadernoConteudo) ||
        hasMeaningfulJournalText(s.cadernoTitulo)
      );
    }
    const confirmed = confirmedSnapshotsRef.current[s.activeNotebook.id];
    const merged = getMergedPagesSnapshot();
    const written = filterWrittenPages(merged).map(normalizeNotebookPageForStorage);
    if (!confirmed) {
      return written.length > 0;
    }
    if (written.length !== confirmed.orderedIds.length) {
      return true;
    }
    for (let i = 0; i < written.length; i++) {
      const p = written[i];
      if (confirmed.orderedIds[i] !== p.id) return true;
      const entry = confirmed.pagesById.get(p.id);
      if (!entry || entry.fullSig !== getPageFullPersistenceSignature(p)) {
        return true;
      }
    }
    return false;
  }, [getMergedPagesSnapshot]);

  const hasPendingSaveWork = useCallback((): boolean => {
    const s = latestStateRef.current;
    if (s.isGuestMode || !s.user?.id) return false;
    return Boolean(inFlightSavePromiseRef.current) || hasUnsavedBackendChanges();
  }, [hasUnsavedBackendChanges]);

  const syncLocalNotebooksStorage = useCallback(
    (
      targetNotebookId: string,
      paginasAtuais: NotebookPage[],
      markUpdatedTimestamp = true
    ) => {
      const s = latestStateRef.current;
      if (authLoading) return;
      const nowIso = new Date().toISOString();

      if (s.isGuestMode) {
        const paginasTemp = paginasAtuais.map((p) => ({
          ...p,
          atualizadoEm: p.atualizadoEm || nowIso,
        }));
        setNotebooks((prev) => {
          const updatedGuest = prev.map((nb) =>
            nb.id === targetNotebookId
              ? {
                  ...nb,
                  paginas: paginasTemp,
                  criadoEm: nb.criadoEm || nowIso,
                  atualizadoEm: markUpdatedTimestamp ? nowIso : nb.atualizadoEm || nowIso,
                }
              : nb
          );
          setGuestNotebooks(updatedGuest);
          return updatedGuest;
        });
        return;
      }

      if (!s.user?.id) return;

      const paginasEscritas = filterWrittenPages(paginasAtuais).map((p) => ({
        ...normalizeNotebookPageForStorage(p),
        atualizadoEm: p.atualizadoEm || nowIso,
      }));

      const allStored = loadAllRawNotebooks();
      const atualizados = allStored.map((nb) => {
        if (nb.id === targetNotebookId) {
          return {
            ...nb,
            paginas: paginasEscritas,
            criadoEm: nb.criadoEm || nowIso,
            atualizadoEm: markUpdatedTimestamp ? nowIso : nb.atualizadoEm || nowIso,
            ownerId: nb.ownerId || s.user!.id,
          };
        }
        return nb;
      });

      setNotebooks(
        atualizados.filter((nb) =>
          Boolean(nb.ownerId && String(nb.ownerId) === String(s.user!.id))
        )
      );
      saveAllNotebooks(atualizados, "editor");
    },
    [authLoading, setGuestNotebooks]
  );

  // Single-flight backend persistence queue: guarantees no conflicting concurrent writes,
  // preserves newer edits made while saving, and resets counter only after backend confirmation.
  const flushBackendSave = useCallback(
    async (overridePages?: NotebookPage[]): Promise<boolean> => {
      const s = latestStateRef.current;
      if (s.isGuestMode || !s.user?.id) return true;
      if (!s.activeNotebook) {
        return !(
          hasMeaningfulJournalText(s.cadernoConteudo) ||
          hasMeaningfulJournalText(s.cadernoTitulo)
        );
      }

      if (inFlightSavePromiseRef.current) {
        const prevOk = await inFlightSavePromiseRef.current;
        if (!prevOk) return false;
        if (!hasUnsavedBackendChanges() && !overridePages) {
          return true;
        }
      }

      const runSaveChain = async (): Promise<boolean> => {
        let loopOverride = overridePages;
        while (true) {
          const cur = latestStateRef.current;
          const targetNb = cur.activeNotebook;
          const curUser = cur.user;
          if (cur.isGuestMode || !curUser?.id || !targetNb) {
            return true;
          }

          const capturedRevision = editRevisionRef.current;
          const mergedPages = getMergedPagesSnapshot(loopOverride);
          loopOverride = undefined;
          const nowIso = new Date().toISOString();
          const paginasParaPersistir = filterWrittenPages(mergedPages).map((p) => ({
            ...normalizeNotebookPageForStorage(p),
            atualizadoEm: p.atualizadoEm || nowIso,
          }));
          const nextSnapshot = buildSnapshotFromWrittenPages(paginasParaPersistir);

          setAutosaveStatus("saving");
          lastSaveErrorRef.current = null;
          setSaveErrorMessage(null);

          try {
            await api.journal.upsertNotebook(targetNb.id, {
              nome: targetNb.nome,
              corCapa: targetNb.corCapa,
              paginas: paginasParaPersistir,
            });

            // Confirm snapshot only after backend responds 2xx
            confirmedSnapshotsRef.current[targetNb.id] = nextSnapshot;
            syncLocalNotebooksStorage(targetNb.id, paginasParaPersistir, true);

            // If user continued writing while this save request was in flight,
            // immediately save the newer pending changes before marking "Saved".
            if (editRevisionRef.current !== capturedRevision && hasUnsavedBackendChanges()) {
              continue;
            }

            setAutosaveStatus("saved");
            lastSaveErrorRef.current = null;
            setSaveErrorMessage(null);
            return true;
          } catch (err: any) {
            const msg =
              err?.message || "Unable to save your latest journal changes to the server.";
            setAutosaveStatus("error");
            lastSaveErrorRef.current = msg;
            setSaveErrorMessage(msg);
            return false;
          }
        }
      };

      const promise = runSaveChain();
      inFlightSavePromiseRef.current = promise;
      try {
        return await promise;
      } finally {
        if (inFlightSavePromiseRef.current === promise) {
          inFlightSavePromiseRef.current = null;
        }
      }
    },
    [getMergedPagesSnapshot, hasUnsavedBackendChanges, syncLocalNotebooksStorage]
  );

  // Two-page autosave trigger: automatically saves once 2 qualifying pages have new/modified meaningful content
  useEffect(() => {
    if (authLoading || isGuestMode || !user?.id || !activeNotebook) return;
    if (editRevision === 0) return;

    const merged = getMergedPagesSnapshot();
    const qualifyingModified = getQualifyingModifiedPagesCount(
      activeNotebook.id,
      merged
    );

    if (qualifyingModified >= 2 && !inFlightSavePromiseRef.current) {
      void flushBackendSave();
      return;
    }

    if (autosaveStatus === "saved" && hasUnsavedBackendChanges()) {
      setAutosaveStatus("idle");
    }
  }, [
    editRevision,
    authLoading,
    isGuestMode,
    user?.id,
    activeNotebook,
    autosaveStatus,
    getMergedPagesSnapshot,
    getQualifyingModifiedPagesCount,
    hasUnsavedBackendChanges,
    flushBackendSave,
  ]);

  const openNavFailureModal = useCallback(
    (pendingAction: () => void, contextLabel = "leaving the editor") => {
      pendingNavActionRef.current = pendingAction;
      setNavFailureContextLabel(contextLabel);
      setNavFailureModalOpen(true);
    },
    []
  );

  const handleRetryNavSave = async () => {
    if (retryingNavSave) return;
    setRetryingNavSave(true);
    try {
      const ok = await flushBackendSave();
      if (ok) {
        setNavFailureModalOpen(false);
        const action = pendingNavActionRef.current;
        pendingNavActionRef.current = null;
        if (action) action();
      }
    } finally {
      setRetryingNavSave(false);
    }
  };

  const handleStayInEditor = () => {
    pendingNavActionRef.current = null;
    setNavFailureModalOpen(false);
  };

  // Register navigation guard for SiteShell actions (search, Sign Out) and intercept all internal <Link> clicks
  useEffect(() => {
    if (authLoading) return;

    const unregister = registerJournalNavigationGuard({
      hasPendingChanges: () => (isGuestMode ? false : hasPendingSaveWork()),
      flushBeforeNavigation: () => (isGuestMode ? Promise.resolve(true) : flushBackendSave()),
      promptSaveFailureModal: (pendingAction) =>
        openNavFailureModal(pendingAction, "leaving the editor"),
      interceptPendingPhoto: (pendingAction) => {
        if (!pendingPhotoPreviewRef.current) return false;
        guardPendingPhotoPreviewRef.current(
          {
            title: "Leave the journal with an unconfirmed preview?",
            description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to your page or discard it before leaving.`,
            confirmLabel: "Add to Page & Continue",
            discardLabel: "Discard Preview & Continue",
            stayLabel: "Stay Here",
          },
          () => {
            if (!isGuestMode && hasPendingSaveWork()) {
              void flushBackendSave().then((ok) => {
                if (ok) pendingAction();
                else openNavFailureModal(pendingAction, "leaving the editor");
              });
              return;
            }
            pendingAction();
          }
        );
        return true;
      },
    });

    const handleDocumentLinkClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }
      if (parsed.origin !== window.location.origin) return;

      const nextPath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextPath === currentPath) return;

      if (pendingPhotoPreviewRef.current) {
        e.preventDefault();
        e.stopPropagation();
        guardPendingPhotoPreviewRef.current(
          {
            title: "Leave the journal with an unconfirmed preview?",
            description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to your page or discard it before navigating away.`,
            confirmLabel: "Add to Page & Continue",
            discardLabel: "Discard Preview & Continue",
            stayLabel: "Stay Here",
          },
          async () => {
            if (!isGuestMode && hasPendingSaveWork()) {
              if (!latestStateRef.current.activeNotebook) {
                setSaveErrorMessage(
                  "Your writing is not yet saved inside a journal. Create a journal to keep it before leaving."
                );
                openNavFailureModal(() => router.push(nextPath), "leaving the editor");
                return;
              }
              const ok = await flushBackendSave();
              if (!ok) {
                openNavFailureModal(() => router.push(nextPath), "leaving the editor");
                return;
              }
            }
            router.push(nextPath);
          }
        );
        return;
      }

      if (isGuestMode || !hasPendingSaveWork()) return;

      e.preventDefault();
      e.stopPropagation();

      if (!latestStateRef.current.activeNotebook) {
        setSaveErrorMessage(
          "Your writing is not yet saved inside a journal. Create a journal to keep it before leaving."
        );
        openNavFailureModal(() => router.push(nextPath), "leaving the editor");
        return;
      }

      void (async () => {
        const ok = await flushBackendSave();
        if (ok) {
          router.push(nextPath);
        } else {
          openNavFailureModal(() => router.push(nextPath), "leaving the editor");
        }
      })();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!pendingPhotoPreviewRef.current && (isGuestMode || !hasPendingSaveWork())) return;
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("click", handleDocumentLinkClick, true);
    window.addEventListener("beforeunload", handleBeforeUnload);
  return () => {
      unregister();
      document.removeEventListener("click", handleDocumentLinkClick, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [
    authLoading,
    isGuestMode,
    hasPendingSaveWork,
    flushBackendSave,
    openNavFailureModal,
    router,
  ]);

  // Listen to EDIT request from reading room
  useEffect(() => {
    const handleEditRequest = (e: any) => {
      const { notebookId, pageIndex } = e.detail || {};
      if (!notebookId) return;

      const applyTarget = () => {
        setActiveNotebookId(notebookId);
        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, notebookId);
        } catch {}

        const targetNb = notebooks.find((n) => n.id === notebookId);
        if (targetNb) {
          const written = filterWrittenPages(targetNb.paginas);
          confirmedSnapshotsRef.current[targetNb.id] =
            buildSnapshotFromWrittenPages(written);
          const paginas =
            written.length > 0 ? written : [createBlankPage()];
          setCadernoPaginas(paginas);
          const idx = typeof pageIndex === "number" && paginas[pageIndex] ? pageIndex : 0;
          setCurrentPageIndex(idx);
          const pag = paginas[idx];
          if (pag) {
            setCadernoTitulo(pag.titulo || "");
            setCadernoConteudo(pag.conteudo || "");
            setCadernoFavoritado(Boolean(pag.favoritado));
            applyPageFormatting(pag);
          }
        }

        const deskElem = document.getElementById("mesa-de-escrita");
        if (deskElem) {
          deskElem.scrollIntoView({ behavior: "smooth", block: "start" });
        }

        setTimeout(() => {
          if (isWritingModeRef.current) {
            richEditorRef.current?.focus();
          }
        }, 350);
      };

      const runSwitchTarget = () => {
        if (activeNotebookIdRef.current !== notebookId && hasPendingSaveWork()) {
          void (async () => {
            const ok = await flushBackendSave();
            if (ok) {
              applyTarget();
            } else {
              openNavFailureModal(applyTarget, "switching journals");
            }
          })();
          return;
        }
        applyTarget();
      };

      if (pendingPhotoPreviewRef.current) {
        guardPendingPhotoPreviewRef.current(
          {
            title: "Switch journals with an active preview?",
            description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to your page or discard it before opening another journal.`,
            confirmLabel: "Add to Page & Switch",
            discardLabel: "Discard Preview & Switch",
            stayLabel: "Stay Here",
          },
          runSwitchTarget
        );
        return;
      }

      runSwitchTarget();
    };

    window.addEventListener("entre-cartas:abrir-edicao-caderno", handleEditRequest);
  return () => {
      window.removeEventListener("entre-cartas:abrir-edicao-caderno", handleEditRequest);
    };
  }, [notebooks, hasPendingSaveWork, flushBackendSave, openNavFailureModal]);

  const salvarCadernosNoStorage = (paginasAtuais: NotebookPage[]) => {
    if (!activeNotebook || authLoading) return;
    syncLocalNotebooksStorage(activeNotebook.id, paginasAtuais, true);
  };

  const atualizarRascunhoCaderno = (
    novoTexto?: string,
    novoTitulo?: string,
    novoFav?: boolean,
    customStyle?: {
      tipoPapel?: string;
      corTinta?: string;
      fonte?: string;
      richRuns?: JournalTextRun[];
    }
  ) => {
    const cur = latestStateRef.current;
    const textoSalvar = novoTexto !== undefined ? novoTexto : cur.cadernoConteudo;
    const tituloSalvar = novoTitulo !== undefined ? novoTitulo : cur.cadernoTitulo;
    const favSalvar = novoFav !== undefined ? novoFav : cur.cadernoFavoritado;
    const runsSalvar =
      customStyle?.richRuns !== undefined
        ? customStyle.richRuns
        : novoTexto !== undefined
        ? resolvePageRuns(textoSalvar, cur.cadernoRichRuns, customStyle?.fonte ?? cur.fontFamilyId)
        : cur.cadernoRichRuns;

    const nextPages = [...cur.cadernoPaginas];
    if (nextPages[cur.currentPageIndex]) {
      const resolvedPromptId = nextPages[cur.currentPageIndex].inspirationPromptId;
      nextPages[cur.currentPageIndex] = {
        ...nextPages[cur.currentPageIndex],
        titulo: tituloSalvar,
        conteudo: textoSalvar,
        richRuns: runsSalvar.length > 0 ? runsSalvar : undefined,
        favoritado: favSalvar,
        atualizadoEm: new Date().toISOString(),
        tipoPapel: customStyle?.tipoPapel ?? cur.sheetBgId,
        corTinta: customStyle?.corTinta ?? cur.inkColorId,
        fonte: customStyle?.fonte ?? cur.fontFamilyId,
        ...(resolvedPromptId !== undefined ? { inspirationPromptId: resolvedPromptId } : {}),
      };
    }

    latestStateRef.current.cadernoPaginas = nextPages;
    latestStateRef.current.cadernoTitulo = tituloSalvar;
    latestStateRef.current.cadernoConteudo = textoSalvar;
    latestStateRef.current.cadernoRichRuns = runsSalvar;
    latestStateRef.current.cadernoFavoritado = favSalvar;

    setCadernoPaginas(nextPages);
    if (cur.activeNotebook) {
      syncLocalNotebooksStorage(cur.activeNotebook.id, nextPages, true);
    }
    editRevisionRef.current += 1;
    setEditRevision((r) => r + 1);
  };

  // Pagination rule: allow advancing up to 3 blank pages beyond the last written/decorated page
  const ultimoIndiceEscrito = (() => {
    let ultimo = -1;
    cadernoPaginas.forEach((pag, idx) => {
      const isCurrent = idx === currentPageIndex;
      const texto = isCurrent ? cadernoConteudo : pag.conteudo || "";
      const titulo = isCurrent ? cadernoTitulo : pag.titulo || "";
      const hasMedia =
        (pag.attachments && pag.attachments.length > 0) ||
        (pag.stickers && pag.stickers.length > 0) ||
        (pag.textBlocks && pag.textBlocks.some((tb) => hasMeaningfulJournalText(tb.text)));
      if (hasMeaningfulJournalText(texto) || hasMeaningfulJournalText(titulo) || hasMedia) {
        if (idx > ultimo) ultimo = idx;
      }
    });
    if (hasMeaningfulJournalText(cadernoConteudo) || hasMeaningfulJournalText(cadernoTitulo)) {
      if (currentPageIndex > ultimo) ultimo = currentPageIndex;
    }
    return ultimo;
  })();

  const maxAllowedIndex = (ultimoIndiceEscrito >= 0 ? ultimoIndiceEscrito : 0) + 3;
  const podeAvancarPagina = currentPageIndex < maxAllowedIndex;

  const resetScrapbookSelectionAndHistory = () => {
    clearAllScrapbookSelection();
    setEditingTextBlockId(null);
    setScrapbookUndoStack([]);
    setScrapbookRedoStack([]);
    lastCommittedScrapbookRef.current = null;
  };

  const currentPageObj = cadernoPaginas[currentPageIndex];
  const currentPageAttachments = currentPageObj?.attachments ?? [];
  const currentPageStickers = currentPageObj?.stickers ?? [];
  const currentPageTextBlocks = currentPageObj?.textBlocks ?? [];
  const displayPageNumber = getCanonicalPageNumber(cadernoPaginas, currentPageIndex);

  const getNextScrapbookZIndex = (
    attachmentsList: JournalAttachment[] = currentPageAttachments,
    stickersList: JournalSticker[] = currentPageStickers,
    textBlocksList: JournalTextBlock[] = currentPageTextBlocks
  ) => {
    const maxAttachmentZ = attachmentsList.reduce((max, item) => Math.max(max, item.zIndex || 1), 0);
    const maxStickerZ = stickersList.reduce((max, item) => Math.max(max, item.zIndex || 1), 0);
    const maxTextZ = textBlocksList.reduce((max, item) => Math.max(max, item.zIndex || 1), 0);
    return Math.max(1, maxAttachmentZ, maxStickerZ, maxTextZ) + 1;
  };

  const applyCurrentPageScrapbook = (
    nextAttachments: JournalAttachment[],
    nextStickers: JournalSticker[],
    nextTextBlocks: JournalTextBlock[],
    options?: { commit?: boolean; recordUndo?: boolean }
  ) => {
    const commit = options?.commit !== false;
    const recordUndo = options?.recordUndo !== false;
    const cur = latestStateRef.current;
    const nextPages = [...cur.cadernoPaginas];
    const existing = nextPages[cur.currentPageIndex] || createBlankPage();

    if (commit && recordUndo) {
      const baseline = lastCommittedScrapbookRef.current ?? {
        attachments: existing.attachments ?? [],
        stickers: existing.stickers ?? [],
        textBlocks: existing.textBlocks ?? [],
      };
      setScrapbookUndoStack((prev) => [...prev.slice(-24), baseline]);
      setScrapbookRedoStack([]);
      lastCommittedScrapbookRef.current = null;
    } else if (!commit && !lastCommittedScrapbookRef.current) {
      lastCommittedScrapbookRef.current = {
        attachments: existing.attachments ?? [],
        stickers: existing.stickers ?? [],
        textBlocks: existing.textBlocks ?? [],
      };
    }

    nextPages[cur.currentPageIndex] = {
      ...existing,
      titulo: cur.cadernoTitulo,
      conteudo: cur.cadernoConteudo,
      richRuns: cur.cadernoRichRuns.length > 0 ? cur.cadernoRichRuns : undefined,
      favoritado: cur.cadernoFavoritado,
      atualizadoEm: new Date().toISOString(),
      tipoPapel: cur.sheetBgId,
      corTinta: cur.inkColorId,
      fonte: cur.fontFamilyId,
      attachments: nextAttachments,
      stickers: nextStickers,
      textBlocks: nextTextBlocks,
    };

    latestStateRef.current.cadernoPaginas = nextPages;
    setCadernoPaginas(nextPages);

    if (commit) {
      if (cur.activeNotebook) {
        syncLocalNotebooksStorage(cur.activeNotebook.id, nextPages, true);
      }
      editRevisionRef.current += 1;
      setEditRevision((r) => r + 1);
    }
  };

  const discardPendingPhotoInternal = useCallback(() => {
    const draft = pendingPhotoPreviewRef.current;
    if (!draft) return;
    if (draft.objectUrlToRevoke) {
      URL.revokeObjectURL(draft.objectUrlToRevoke);
    }
    const prevSel = draft.previousSelection;
    pendingPhotoPreviewRef.current = null;
    setPendingPhotoPreview(null);
    setPendingPhotoError(null);

    const curPage =
      latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const prevStillExists =
      prevSel &&
      (prevSel.kind === "attachment"
        ? curPage?.attachments?.some((a) => a.id === prevSel.id)
        : prevSel.kind === "sticker"
        ? curPage?.stickers?.some((s) => s.id === prevSel.id)
        : curPage?.textBlocks?.some((tb) => tb.id === prevSel.id));
    setScrapbookSelection((prev) =>
      prevStillExists && prevSel
        ? selectCanvasElement(prevSel)
        : dismissCanvasSelection(prev)
    );
    playPaperSound();
  }, []);

  const commitPendingPhotoInternal = useCallback(async (): Promise<boolean> => {
    const draft = pendingPhotoPreviewRef.current;
    if (!draft) return true;
    if (committingPendingPhoto) return false;

    const s = latestStateRef.current;
    if (draft.pendingFile) {
      if (s.isGuestMode) {
        setGuestPhotoNoticeOpen(true);
        return false;
      }
      if (!s.activeNotebook) {
        setPendingPhotoError(
          "Create or select a journal volume before adding this upload."
        );
        return false;
      }
    }

    setCommittingPendingPhoto(true);
    setPendingPhotoError(null);

    try {
      let finalAttachment: JournalAttachment = { ...draft.attachment };

      if (draft.pendingFile && s.activeNotebook) {
        const uploaded = await api.journal.uploadMedia(
          s.activeNotebook.id,
          draft.pendingFile
        );
        await new Promise<void>((resolve) => {
          const preloader = new Image();
          preloader.onload = () => resolve();
          preloader.onerror = () => resolve();
          preloader.src = uploaded.url;
        });
        finalAttachment = {
          ...finalAttachment,
          objectKey: uploaded.objectKey,
          url: uploaded.url,
        };
      }

      const curPage =
        latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
      const existingAttachments = curPage?.attachments ?? [];
      const existingStickers = curPage?.stickers ?? [];
      const existingTextBlocks = curPage?.textBlocks ?? [];

      applyCurrentPageScrapbook(
        [...existingAttachments, finalAttachment],
        existingStickers,
        existingTextBlocks,
        {
          commit: true,
        }
      );

      if (draft.objectUrlToRevoke) {
        const urlToClean = draft.objectUrlToRevoke;
        setTimeout(() => URL.revokeObjectURL(urlToClean), 250);
      }

      pendingPhotoPreviewRef.current = null;
      setPendingPhotoPreview(null);
      selectScrapbookElement({ kind: "attachment", id: finalAttachment.id }, { openInspector: true });
      playPaperSound();
      return true;
    } catch (err: any) {
      setPendingPhotoError(err?.message || "Unable to add photograph to page.");
      return false;
    } finally {
      setCommittingPendingPhoto(false);
    }
  }, [committingPendingPhoto]);

  const guardPendingPhotoPreview = useCallback(
    (
      config: {
        title: string;
        description: string;
        confirmLabel?: string;
        discardLabel?: string;
        stayLabel?: string;
        onStay?: () => void;
      },
      proceedFn: () => void | Promise<void>
    ): boolean => {
      if (!pendingPhotoPreviewRef.current) {
        void proceedFn();
        return false;
      }

      setPendingPreviewDecision({
        title: config.title,
        description: config.description,
        confirmLabel: config.confirmLabel || "Add to Page & Continue",
        discardLabel: config.discardLabel || "Discard Preview & Continue",
        stayLabel: config.stayLabel || "Keep Editing Preview",
        onAfterConfirm: async () => {
          const ok = await commitPendingPhotoInternal();
          if (ok) {
            setPendingPreviewDecision(null);
            await proceedFn();
          } else {
            setPendingPreviewDecision(null);
          }
        },
        onAfterDiscard: async () => {
          discardPendingPhotoInternal();
          setPendingPreviewDecision(null);
          await proceedFn();
        },
        onStay: config.onStay,
      });
      return true;
    },
    [commitPendingPhotoInternal, discardPendingPhotoInternal]
  );
  guardPendingPhotoPreviewRef.current = guardPendingPhotoPreview;

  const activatePhotoPreview = useCallback(
    (candidate: PhotoPreviewCandidate, previousSelection: SelectedScrapbookItem) => {
      const curPage =
        latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
      const existingAttachments = curPage?.attachments ?? [];
      const existingStickers = curPage?.stickers ?? [];
      const existingTextBlocks = curPage?.textBlocks ?? [];
      const offset = (existingAttachments.length % 4) * 20;
      const placedDraft: JournalAttachment = {
        ...candidate.attachment,
        x: Math.min(340, 120 + offset),
        y: Math.min(520, 140 + offset),
        zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers, existingTextBlocks),
      };
      setPendingPhotoError(null);
      setPendingPhotoPreview({
        attachment: placedDraft,
        pendingFile: candidate.pendingFile ?? null,
        objectUrlToRevoke: candidate.objectUrlToRevoke ?? null,
        sourceLabel: candidate.sourceLabel,
        previousSelection,
      });
      selectScrapbookElement({ kind: "attachment", id: placedDraft.id }, { openInspector: true });
      if (typeof window !== "undefined") {
        setEditDrawerOpen(window.innerWidth > 1024);
      }
      playPaperSound();
    },
    []
  );

  const handleStartPhotoPreview = useCallback(
    (candidate: PhotoPreviewCandidate) => {
      const existingDraft = pendingPhotoPreviewRef.current;
      if (existingDraft) {
        guardPendingPhotoPreview(
          {
            title: "Replace current photo preview?",
            description: `You have an unconfirmed preview ("${existingDraft.sourceLabel}") on this page. Commit it or discard it before previewing "${candidate.sourceLabel}".`,
            confirmLabel: "Add to Page & Switch",
            discardLabel: "Discard Current & Switch",
            stayLabel: "Keep Current Preview",
            onStay: () => {
              if (candidate.objectUrlToRevoke) {
                URL.revokeObjectURL(candidate.objectUrlToRevoke);
              }
            },
          },
          () => activatePhotoPreview(candidate, null)
        );
        return;
      }
      activatePhotoPreview(candidate, inspectedScrapbookItem);
    },
    [activatePhotoPreview, guardPendingPhotoPreview, inspectedScrapbookItem]
  );

  const handleUploadLibraryPhoto = useCallback(
    async (file: File) => {
      const s = latestStateRef.current;
      if (s.isGuestMode || !s.user?.id) {
        setGuestPhotoNoticeOpen(true);
        return;
      }
      if (!s.activeNotebook) {
        setPhotoLibraryError("Create or select a journal volume before uploading photos.");
        return;
      }
      setUploadingLibraryPhoto(true);
      setPhotoLibraryError(null);
      try {
        const uploaded = await api.journal.uploadMedia(s.activeNotebook.id, file);
        playPaperSound();
        setSessionUploadedPhotos((prev) => [
          {
            id: uploaded.objectKey,
            objectKey: uploaded.objectKey,
            url: uploaded.url,
            label: file.name,
            uploadedAt: new Date().toISOString(),
          },
          ...prev.filter((item) => item.objectKey !== uploaded.objectKey),
        ]);
      } catch (err: any) {
        setPhotoLibraryError(err?.message || "Failed to upload photograph.");
      } finally {
        setUploadingLibraryPhoto(false);
      }
    },
    []
  );

  const handleSelectLibraryPhoto = useCallback(
    (photo: UserUploadedPhoto) => {
      setPhotoLibraryError(null);
      const curPage =
        latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
      const existingAttachments = curPage?.attachments ?? [];
      const existingStickers = curPage?.stickers ?? [];
      const existingTextBlocks = curPage?.textBlocks ?? [];
      const nextZ = getNextScrapbookZIndex(
        existingAttachments,
        existingStickers,
        existingTextBlocks
      );

      const img = new Image();
      img.onload = () => {
        const naturalW = img.naturalWidth || 320;
        const naturalH = img.naturalHeight || 240;
        const ratio = naturalH > 0 ? naturalW / naturalH : 1;
        const w = Math.min(196, Math.max(110, naturalW));
        const h = Math.min(250, Math.max(90, Math.round(w / ratio)));
        const attachment: JournalAttachment = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          objectKey: photo.objectKey,
          url: photo.url,
          width: w,
          height: h + 24,
          x: Math.round((JOURNAL_PAGE_WIDTH - w) / 2),
          y: 120,
          rotation: -2,
          zIndex: nextZ,
          style: "polaroid",
          filter: "none",
          caption: "",
        };
        handleStartPhotoPreview({
          attachment,
          pendingFile: photo.pendingFile ?? null,
          sourceLabel: photo.label,
        });
      };
      img.onerror = () => {
        setPhotoLibraryError("Unable to load this photograph for preview.");
      };
      img.src = photo.url;
    },
    [handleStartPhotoPreview]
  );

  const handleSwitchDesktopMode = useCallback(
    (nextMode: "edit" | "writing") => {
      const activeTarget =
        modeTransitionRef.current.phase !== "idle"
          ? modeTransitionRef.current.targetMode
          : desktopEditorMode;
      if (nextMode === activeTarget) return;

      const commitModeChange = (target: "edit" | "writing") => {
        if (target === "writing") {
          setStickerDrawerOpen(false);
          setPhotoModalOpen(false);
          setCustomMenuOpen(false);
          dismissScrapbookCanvasSelection();
          setEditingTextBlockId(null);
        } else {
          setEditingTextBlockId(null);
          richEditorRef.current?.getElement()?.blur();
        }
        setDesktopEditorMode(target);
      };

      const runSwitch = () => {
        clearModeTransitionTimers();
        playPaperSound();

        const reducedMotion =
          Boolean(prefersReducedMotion) ||
          (typeof window !== "undefined" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches);

        if (reducedMotion) {
          commitModeChange(nextMode);
          setModeTransition({ phase: "idle", targetMode: nextMode });
          return;
        }

        // If user reversed direction before the mid-point layout swap, reveal immediately
        if (
          modeTransitionRef.current.phase === "out" &&
          nextMode === desktopEditorMode
        ) {
          setModeTransition({ phase: "in", targetMode: nextMode });
          const revealId = window.setTimeout(() => {
            setModeTransition({ phase: "idle", targetMode: nextMode });
          }, 230);
          modeTransitionTimersRef.current.push(revealId);
          return;
        }

        // Phase 1 (0 -> 150ms): gently soften current interface and raise Between Letters veil
        setModeTransition({ phase: "out", targetMode: nextMode });

        const swapTimerId = window.setTimeout(() => {
          // Phase 2 (150ms): swap workspace & global nav behind opaque veil so both never appear together
          commitModeChange(nextMode);
          setModeTransition({ phase: "in", targetMode: nextMode });

          const doneTimerId = window.setTimeout(() => {
            // Phase 3 (380ms): finish destination reveal
            setModeTransition({ phase: "idle", targetMode: nextMode });
          }, 230);
          modeTransitionTimersRef.current.push(doneTimerId);
        }, 150);

        modeTransitionTimersRef.current.push(swapTimerId);
      };

      if (nextMode === "writing" && pendingPhotoPreviewRef.current) {
        guardPendingPhotoPreview(
          {
            title: "Leave Edit Mode with an active preview?",
            description: `You have an unconfirmed preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to your page or discard it before switching to Writing Mode.`,
            confirmLabel: "Add to Page & Switch",
            discardLabel: "Discard Preview & Switch",
            stayLabel: "Stay in Edit Mode",
          },
          runSwitch
        );
        return;
      }

      runSwitch();
    },
    [
      clearModeTransitionTimers,
      desktopEditorMode,
      guardPendingPhotoPreview,
      prefersReducedMotion,
    ]
  );

  const handleViewJournal3D = useCallback(() => {
    const proceedTo3D = () => {
      playPaperSound();
      if (activeNotebookId) {
        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, activeNotebookId);
        } catch {}
      }
      const target = activeNotebookId
        ? `/notebook?id=${encodeURIComponent(activeNotebookId)}`
        : "/notebook";
      void guardJournalNavigation(() => {
        router.push(target);
      });
    };

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Open 3D Journal with an active preview?",
          description: `Unconfirmed preview "${pendingPhotoPreviewRef.current.sourceLabel}" is not shown in the 3D Journal until added to the page.`,
          confirmLabel: "Add to Page & View",
          discardLabel: "Discard Preview & View",
          stayLabel: "Keep Previewing",
        },
        proceedTo3D
      );
      return;
    }

    proceedTo3D();
  }, [activeNotebookId, guardPendingPhotoPreview, router]);

  const handleEditCover = useCallback(() => {
    const proceedToCoverEditor = () => {
      playPaperSound();
      if (activeNotebookId) {
        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, activeNotebookId);
        } catch {}
      }
      try {
        window.localStorage.setItem(
          ACTIVE_NOTEBOOK_PAGE_KEY,
          String(currentPageIndex)
        );
      } catch {}
      const target = buildCoverEditorHref({
        notebookId: activeNotebookId,
        mode: desktopEditorMode,
        pageIndex: currentPageIndex,
      });
      void guardJournalNavigation(() => {
        router.push(target);
      });
    };

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Edit Cover with an active preview?",
          description: `Unconfirmed preview "${pendingPhotoPreviewRef.current.sourceLabel}" is not saved to your page until added.`,
          confirmLabel: "Add to Page & Edit Cover",
          discardLabel: "Discard Preview & Edit Cover",
          stayLabel: "Keep Previewing",
        },
        proceedToCoverEditor
      );
      return;
    }

    proceedToCoverEditor();
  }, [
    activeNotebookId,
    currentPageIndex,
    desktopEditorMode,
    guardPendingPhotoPreview,
    router,
  ]);

  const handleChangePageAttachments = (nextAttachments: JournalAttachment[], commit = true) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    applyCurrentPageScrapbook(
      nextAttachments,
      curPage?.stickers ?? [],
      curPage?.textBlocks ?? [],
      { commit }
    );
  };

  const handleChangePageStickers = (nextStickers: JournalSticker[], commit = true) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    applyCurrentPageScrapbook(
      curPage?.attachments ?? [],
      nextStickers,
      curPage?.textBlocks ?? [],
      { commit }
    );
  };

  const handleChangePageTextBlocks = (nextTextBlocks: JournalTextBlock[], commit = true) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    applyCurrentPageScrapbook(
      curPage?.attachments ?? [],
      curPage?.stickers ?? [],
      nextTextBlocks,
      { commit }
    );
  };

  const handleAddTextBlock = (preset?: Partial<JournalTextBlock>) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const existingAttachments = curPage?.attachments ?? [];
    const existingStickers = curPage?.stickers ?? [];
    const existingTextBlocks = curPage?.textBlocks ?? [];
    const nextZ = getNextScrapbookZIndex(
      existingAttachments,
      existingStickers,
      existingTextBlocks
    );
    const offset = (existingTextBlocks.length % 4) * 18;
    const defaultInk = sheetBgId === "nocturne" ? "#EFE4CE" : "#262626";
    const newBlock = createJournalTextBlock(nextZ, {
      color: defaultInk,
      ...preset,
      y:
        preset?.y ??
        Math.min(
          JOURNAL_PAGE_HEIGHT - 120,
          Math.round(JOURNAL_PAGE_HEIGHT * 0.28 + offset)
        ),
    });
    applyCurrentPageScrapbook(
      existingAttachments,
      existingStickers,
      [...existingTextBlocks, newBlock],
      { commit: true }
    );
    selectScrapbookElement({ kind: "text", id: newBlock.id }, { openInspector: true });
    setEditingTextBlockId(newBlock.id);
    playPaperSound();
  };

  const handleInsertSticker = (
    def: StickerDefinition,
    dropPos?: { x: number; y: number }
  ) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const existingAttachments = curPage?.attachments ?? [];
    const existingStickers = curPage?.stickers ?? [];
    const existingTextBlocks = curPage?.textBlocks ?? [];
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `stk_${crypto.randomUUID()}`
        : `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const offset = (existingStickers.length % 5) * 18;
    const newSticker: JournalSticker = {
      id,
      stickerId: def.id,
      x: dropPos ? dropPos.x : 210 + offset,
      y: dropPos ? dropPos.y : 190 + offset,
      scale: 1,
      rotation: dropPos ? 0 : (existingStickers.length % 3 - 1) * 4,
      zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers, existingTextBlocks),
    };
    applyCurrentPageScrapbook(
      existingAttachments,
      [...existingStickers, newSticker],
      existingTextBlocks,
      { commit: true }
    );
    setEditingTextBlockId(null);
    setStickerDrawerOpen(false);
    playPaperSound();
  };

  const {
    isOverCanvas: isStickerDropOverCanvas,
    startStickerDrag,
    shouldSuppressStickerClick,
    stickerDragPreview,
  } = useStickerDragDrop({
    enabled: isEditStudio,
    getCanvasElement: () => journalSheetCanvasRef.current,
    canonicalWidth: JOURNAL_PAGE_WIDTH,
    canonicalHeight: JOURNAL_PAGE_HEIGHT,
    clampMode: "contain",
    cancelKey: `${activeNotebookId}:${currentPageIndex}:${desktopEditorMode}:${editStudioTab}:${editDrawerOpen}:${isFocusModeActive}`,
    onDropSticker: (def, pos) => {
      handleInsertSticker(def, pos);
    },
  });

  const handleInsertAttachment = (attachment: JournalAttachment) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const existingAttachments = curPage?.attachments ?? [];
    const existingStickers = curPage?.stickers ?? [];
    const existingTextBlocks = curPage?.textBlocks ?? [];
    const offset = (existingAttachments.length % 4) * 20;
    const placed: JournalAttachment = {
      ...attachment,
      x: Math.min(340, 120 + offset),
      y: Math.min(520, 140 + offset),
      zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers, existingTextBlocks),
    };
    applyCurrentPageScrapbook(
      [...existingAttachments, placed],
      existingStickers,
      existingTextBlocks,
      { commit: true }
    );
    selectScrapbookElement({ kind: "attachment", id: placed.id }, { openInspector: true });
    setEditingTextBlockId(null);
    setPhotoModalOpen(false);
    playPaperSound();
  };

  const handleUndoScrapbook = () => {
    if (scrapbookUndoStack.length === 0) return;
    const previous = scrapbookUndoStack[scrapbookUndoStack.length - 1];
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    setScrapbookRedoStack((prev) => [
      ...prev.slice(-24),
      {
        attachments: curPage?.attachments ?? [],
        stickers: curPage?.stickers ?? [],
        textBlocks: curPage?.textBlocks ?? [],
      },
    ]);
    setScrapbookUndoStack((prev) => prev.slice(0, -1));
    applyCurrentPageScrapbook(previous.attachments, previous.stickers, previous.textBlocks, {
      commit: true,
      recordUndo: false,
    });
    setEditingTextBlockId(null);
    if (pendingPhotoPreviewRef.current) {
      selectScrapbookElement({
        kind: "attachment",
        id: pendingPhotoPreviewRef.current.attachment.id,
      });
    } else {
      setScrapbookSelection((prev) =>
        reconcileInspectorSelection(prev, (ref) => {
          if (ref.kind === "attachment") return previous.attachments.some((a) => a.id === ref.id);
          if (ref.kind === "sticker") return previous.stickers.some((s) => s.id === ref.id);
          return previous.textBlocks.some((tb) => tb.id === ref.id);
        })
      );
    }
  };

  const handleRedoScrapbook = () => {
    if (scrapbookRedoStack.length === 0) return;
    const next = scrapbookRedoStack[scrapbookRedoStack.length - 1];
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    setScrapbookUndoStack((prev) => [
      ...prev.slice(-24),
      {
        attachments: curPage?.attachments ?? [],
        stickers: curPage?.stickers ?? [],
        textBlocks: curPage?.textBlocks ?? [],
      },
    ]);
    setScrapbookRedoStack((prev) => prev.slice(0, -1));
    applyCurrentPageScrapbook(next.attachments, next.stickers, next.textBlocks, {
      commit: true,
      recordUndo: false,
    });
    setEditingTextBlockId(null);
    if (pendingPhotoPreviewRef.current) {
      selectScrapbookElement({
        kind: "attachment",
        id: pendingPhotoPreviewRef.current.attachment.id,
      });
    } else {
      setScrapbookSelection((prev) =>
        reconcileInspectorSelection(prev, (ref) => {
          if (ref.kind === "attachment") return next.attachments.some((a) => a.id === ref.id);
          if (ref.kind === "sticker") return next.stickers.some((s) => s.id === ref.id);
          return next.textBlocks.some((tb) => tb.id === ref.id);
        })
      );
    }
  };

  const handleShiftSelectedZIndex = (direction: "forward" | "backward") => {
    if (!inspectedScrapbookItem) return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    const allZ = [
      ...attachmentsList.map((a) => a.zIndex),
      ...stickersList.map((s) => s.zIndex),
      ...textBlocksList.map((tb) => tb.zIndex),
    ];
    const maxZ = allZ.length > 0 ? Math.max(...allZ) : 1;
    const minZ = allZ.length > 0 ? Math.min(...allZ) : 1;

    if (inspectedScrapbookItem.kind === "attachment") {
      const next = attachmentsList.map((item) =>
        item.id === inspectedScrapbookItem.id
          ? { ...item, zIndex: direction === "forward" ? maxZ + 1 : Math.max(1, minZ - 1) }
          : item
      );
      applyCurrentPageScrapbook(next, stickersList, textBlocksList, { commit: true });
    } else if (inspectedScrapbookItem.kind === "sticker") {
      const next = stickersList.map((item) =>
        item.id === inspectedScrapbookItem.id
          ? { ...item, zIndex: direction === "forward" ? maxZ + 1 : Math.max(1, minZ - 1) }
          : item
      );
      applyCurrentPageScrapbook(attachmentsList, next, textBlocksList, { commit: true });
    } else {
      const next = textBlocksList.map((item) =>
        item.id === inspectedScrapbookItem.id
          ? { ...item, zIndex: direction === "forward" ? maxZ + 1 : Math.max(1, minZ - 1) }
          : item
      );
      applyCurrentPageScrapbook(attachmentsList, stickersList, next, { commit: true });
    }
  };

  const handleUpdatePendingAttachment = useCallback((nextAtt: JournalAttachment) => {
    setPendingPhotoPreview((prev) =>
      prev && prev.attachment.id === nextAtt.id
        ? { ...prev, attachment: nextAtt }
        : prev
    );
  }, []);

  const handleUpdateSelectedAttachment = (
    patch: Partial<
      Pick<
        JournalAttachment,
        "style" | "borderlessContour" | "filter" | "caption" | "width" | "height" | "rotation"
      >
    >
  ) => {
    if (!inspectedScrapbookItem || inspectedScrapbookItem.kind !== "attachment") return;
    const draft = pendingPhotoPreviewRef.current;
    if (draft && draft.attachment.id === inspectedScrapbookItem.id) {
      setPendingPhotoPreview((prev) =>
        prev && prev.attachment.id === inspectedScrapbookItem.id
          ? { ...prev, attachment: { ...prev.attachment, ...patch } }
          : prev
      );
      return;
    }
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    const next = attachmentsList.map((item) =>
      item.id === inspectedScrapbookItem.id ? { ...item, ...patch } : item
    );
    applyCurrentPageScrapbook(next, stickersList, textBlocksList, { commit: true });
  };

  const handleUpdateSelectedSticker = (
    patch: Partial<Pick<JournalSticker, "scale" | "rotation">>
  ) => {
    if (!inspectedScrapbookItem || inspectedScrapbookItem.kind !== "sticker") return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    const next = stickersList.map((item) =>
      item.id === inspectedScrapbookItem.id ? { ...item, ...patch } : item
    );
    applyCurrentPageScrapbook(attachmentsList, next, textBlocksList, { commit: true });
  };

  const handleUpdateSelectedTextBlock = (
    patch: Partial<
      Pick<
        JournalTextBlock,
        "text" | "fontFamilyId" | "fontSize" | "color" | "align" | "fontWeight" | "italic" | "width" | "height" | "rotation"
      >
    >
  ) => {
    if (!inspectedScrapbookItem || inspectedScrapbookItem.kind !== "text") return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    const next = textBlocksList.map((item) =>
      item.id === inspectedScrapbookItem.id ? { ...item, ...patch } : item
    );
    applyCurrentPageScrapbook(attachmentsList, stickersList, next, { commit: true });
  };

  const handleDeleteSelectedScrapbookItem = () => {
    if (!inspectedScrapbookItem) return;
    const deletedRef = inspectedScrapbookItem;
    if (
      deletedRef.kind === "attachment" &&
      pendingPhotoPreviewRef.current?.attachment.id === deletedRef.id
    ) {
      discardPendingPhotoInternal();
      return;
    }
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    if (deletedRef.kind === "attachment") {
      applyCurrentPageScrapbook(
        attachmentsList.filter((item) => item.id !== deletedRef.id),
        stickersList,
        textBlocksList,
        { commit: true }
      );
    } else if (deletedRef.kind === "sticker") {
      applyCurrentPageScrapbook(
        attachmentsList,
        stickersList.filter((item) => item.id !== deletedRef.id),
        textBlocksList,
        { commit: true }
      );
    } else {
      applyCurrentPageScrapbook(
        attachmentsList,
        stickersList,
        textBlocksList.filter((item) => item.id !== deletedRef.id),
        { commit: true }
      );
      if (editingTextBlockId === deletedRef.id) {
        setEditingTextBlockId(null);
      }
    }
    setScrapbookSelection((prev) =>
      reconcileInspectorSelection(
        prev,
        (ref) => !(ref.kind === deletedRef.kind && ref.id === deletedRef.id)
      )
    );
  };

  const handleDuplicateSelectedScrapbookItem = () => {
    if (!inspectedScrapbookItem) return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const textBlocksList = curPage?.textBlocks ?? [];
    const nextZ = getNextScrapbookZIndex(attachmentsList, stickersList, textBlocksList);

    if (inspectedScrapbookItem.kind === "attachment") {
      const source = attachmentsList.find((a) => a.id === inspectedScrapbookItem.id);
      if (!source) return;
      const newId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `att_${crypto.randomUUID()}`
          : `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cloned: JournalAttachment = {
        ...source,
        id: newId,
        x: Math.min(Math.max(0, JOURNAL_PAGE_WIDTH - source.width), source.x + 18),
        y: Math.min(Math.max(0, JOURNAL_PAGE_HEIGHT - source.height), source.y + 18),
        zIndex: nextZ,
      };
      applyCurrentPageScrapbook(
        [...attachmentsList, cloned],
        stickersList,
        textBlocksList,
        { commit: true }
      );
      selectScrapbookElement({ kind: "attachment", id: cloned.id });
      playPaperSound();
      return;
    }

    if (inspectedScrapbookItem.kind === "text") {
      const source = textBlocksList.find((tb) => tb.id === inspectedScrapbookItem.id);
      if (!source) return;
      const newId = `jtxt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cloned: JournalTextBlock = {
        ...source,
        id: newId,
        x: Math.min(Math.max(0, JOURNAL_PAGE_WIDTH - source.width), source.x + 18),
        y: Math.min(Math.max(0, JOURNAL_PAGE_HEIGHT - source.height), source.y + 18),
        zIndex: nextZ,
      };
      applyCurrentPageScrapbook(
        attachmentsList,
        stickersList,
        [...textBlocksList, cloned],
        { commit: true }
      );
      selectScrapbookElement({ kind: "text", id: cloned.id });
      setEditingTextBlockId(null);
      playPaperSound();
      return;
    }

    const source = stickersList.find((s) => s.id === inspectedScrapbookItem.id);
    if (!source) return;
    const def = getStickerById(source.stickerId);
    const w = (def?.defaultWidth || 84) * (source.scale || 1);
    const h = (def?.defaultHeight || 84) * (source.scale || 1);
    const newId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `stk_${crypto.randomUUID()}`
        : `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cloned: JournalSticker = {
      ...source,
      id: newId,
      x: Math.min(Math.max(0, JOURNAL_PAGE_WIDTH - w), source.x + 18),
      y: Math.min(Math.max(0, JOURNAL_PAGE_HEIGHT - h), source.y + 18),
      zIndex: nextZ,
    };
    applyCurrentPageScrapbook(
      attachmentsList,
      [...stickersList, cloned],
      textBlocksList,
      { commit: true }
    );
    selectScrapbookElement({ kind: "sticker", id: cloned.id });
    playPaperSound();
  };

  const handleSelectEditTab = (tab: EditStudioTab) => {
    playPaperSound();
    if (editStudioTab === tab) {
      setEditDrawerOpen((prev) => !prev);
      return;
    }
    setEditStudioTab(tab);
    setEditDrawerOpen(true);
  };

  const activePendingAttachment =
    isEditStudio && pendingPhotoPreview ? pendingPhotoPreview.attachment : null;

  const selectedAttachmentObj =
    inspectedScrapbookItem?.kind === "attachment"
      ? activePendingAttachment && activePendingAttachment.id === inspectedScrapbookItem.id
        ? activePendingAttachment
        : currentPageAttachments.find((a) => a.id === inspectedScrapbookItem.id) ?? null
      : null;

  const isSelectedAttachmentPending = Boolean(
    activePendingAttachment && selectedAttachmentObj?.id === activePendingAttachment.id
  );
  const selectedStickerObj =
    inspectedScrapbookItem?.kind === "sticker"
      ? currentPageStickers.find((s) => s.id === inspectedScrapbookItem.id) ?? null
      : null;
  const selectedTextBlockObj =
    inspectedScrapbookItem?.kind === "text"
      ? currentPageTextBlocks.find((tb) => tb.id === inspectedScrapbookItem.id) ?? null
      : null;

  // Automatically clear stale canvas or inspector references if an element is deleted or no longer on this page.
  useEffect(() => {
    setScrapbookSelection((prev) =>
      reconcileInspectorSelection(prev, (ref) => {
        if (ref.kind === "attachment") {
          if (activePendingAttachment && activePendingAttachment.id === ref.id) {
            return true;
          }
          return currentPageAttachments.some((a) => a.id === ref.id);
        }
        if (ref.kind === "sticker") {
          return currentPageStickers.some((s) => s.id === ref.id);
        }
        return currentPageTextBlocks.some((tb) => tb.id === ref.id);
      })
    );
  }, [
    currentPageAttachments,
    currentPageStickers,
    currentPageTextBlocks,
    activePendingAttachment,
  ]);

  const handleOpenPhotoUpload = () => {
    if (isGuestMode) {
      setGuestPhotoNoticeOpen(true);
      return;
    }
    setStickerDrawerOpen(false);
    setPhotoModalOpen(true);
  };

  const navegarAnterior = () => {
    if (currentPageIndex <= 0) return;
    const runPrevPage = () => {
      resetScrapbookSelectionAndHistory();

      const cur = latestStateRef.current;
      const paginasAtuais = [...cur.cadernoPaginas];
      if (paginasAtuais[cur.currentPageIndex]) {
        paginasAtuais[cur.currentPageIndex] = {
          ...paginasAtuais[cur.currentPageIndex],
          titulo: cur.cadernoTitulo,
          conteudo: cur.cadernoConteudo,
          richRuns: cur.cadernoRichRuns.length > 0 ? cur.cadernoRichRuns : undefined,
          favoritado: cur.cadernoFavoritado,
          atualizadoEm: new Date().toISOString(),
          tipoPapel: cur.sheetBgId,
          corTinta: cur.inkColorId,
          fonte: cur.fontFamilyId,
        };
      }

      const anteriorIndex = cur.currentPageIndex - 1;
      if (anteriorIndex < 0) return;
      const antPag = paginasAtuais[anteriorIndex];
      latestStateRef.current.cadernoPaginas = paginasAtuais;
      latestStateRef.current.currentPageIndex = anteriorIndex;
      latestStateRef.current.cadernoTitulo = antPag?.titulo || "";
      latestStateRef.current.cadernoConteudo = antPag?.conteudo || "";
      latestStateRef.current.cadernoFavoritado = Boolean(antPag?.favoritado);

      setCadernoPaginas(paginasAtuais);
      setCurrentPageIndex(anteriorIndex);
      setCadernoTitulo(antPag?.titulo || "");
      setCadernoConteudo(antPag?.conteudo || "");
      setCadernoFavoritado(Boolean(antPag?.favoritado));
      applyPageFormatting(antPag);
      playPaperSound();
      salvarCadernosNoStorage(paginasAtuais);
    };

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Change page with an active preview?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to this page or discard it before turning pages.`,
          confirmLabel: "Add to Page & Go Back",
          discardLabel: "Discard Preview & Go Back",
          stayLabel: "Stay on Page",
        },
        runPrevPage
      );
      return;
    }

    runPrevPage();
  };

  const handleGoToPage = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= cadernoPaginas.length) return;
    if (targetIndex === currentPageIndex) return;
    const runGoToPage = () => {
      resetScrapbookSelectionAndHistory();

      const cur = latestStateRef.current;
      const paginasAtuais = [...cur.cadernoPaginas];
      if (paginasAtuais[cur.currentPageIndex]) {
        paginasAtuais[cur.currentPageIndex] = {
          ...paginasAtuais[cur.currentPageIndex],
          titulo: cur.cadernoTitulo,
          conteudo: cur.cadernoConteudo,
          richRuns: cur.cadernoRichRuns.length > 0 ? cur.cadernoRichRuns : undefined,
          favoritado: cur.cadernoFavoritado,
          atualizadoEm: new Date().toISOString(),
          tipoPapel: cur.sheetBgId,
          corTinta: cur.inkColorId,
          fonte: cur.fontFamilyId,
        };
      }

      const nextPage = paginasAtuais[targetIndex];
      latestStateRef.current.cadernoPaginas = paginasAtuais;
      latestStateRef.current.currentPageIndex = targetIndex;
      latestStateRef.current.cadernoTitulo = nextPage?.titulo || "";
      latestStateRef.current.cadernoConteudo = nextPage?.conteudo || "";
      latestStateRef.current.cadernoFavoritado = Boolean(nextPage?.favoritado);

      setCadernoPaginas(paginasAtuais);
      setCurrentPageIndex(targetIndex);
      setCadernoTitulo(nextPage?.titulo || "");
      setCadernoConteudo(nextPage?.conteudo || "");
      setCadernoFavoritado(Boolean(nextPage?.favoritado));
      applyPageFormatting(nextPage);
      playPaperSound();
      salvarCadernosNoStorage(paginasAtuais);
    };

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Switch page with an active preview?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it or discard it before opening Page ${targetIndex + 1}.`,
          confirmLabel: "Add to Page & Switch",
          discardLabel: "Discard Preview & Switch",
          stayLabel: "Stay on Page",
        },
        runGoToPage
      );
      return;
    }

    runGoToPage();
  };

  const navegarProximo = () => {
    if (!podeAvancarPagina) return;
    const runNextPage = () => {
      resetScrapbookSelectionAndHistory();

      const cur = latestStateRef.current;
      const paginasAtuais = [...cur.cadernoPaginas];
      if (paginasAtuais[cur.currentPageIndex]) {
        paginasAtuais[cur.currentPageIndex] = {
          ...paginasAtuais[cur.currentPageIndex],
          titulo: cur.cadernoTitulo,
          conteudo: cur.cadernoConteudo,
          richRuns: cur.cadernoRichRuns.length > 0 ? cur.cadernoRichRuns : undefined,
          favoritado: cur.cadernoFavoritado,
          atualizadoEm: new Date().toISOString(),
          tipoPapel: cur.sheetBgId,
          corTinta: cur.inkColorId,
          fonte: cur.fontFamilyId,
        };
      }

      const proximoIndex = cur.currentPageIndex + 1;

      if (proximoIndex < paginasAtuais.length) {
        const proxPag = paginasAtuais[proximoIndex];
        latestStateRef.current.cadernoPaginas = paginasAtuais;
        latestStateRef.current.currentPageIndex = proximoIndex;
        latestStateRef.current.cadernoTitulo = proxPag?.titulo || "";
        latestStateRef.current.cadernoConteudo = proxPag?.conteudo || "";
        latestStateRef.current.cadernoFavoritado = Boolean(proxPag?.favoritado);

        setCadernoPaginas(paginasAtuais);
        setCurrentPageIndex(proximoIndex);
        setCadernoTitulo(proxPag?.titulo || "");
        setCadernoConteudo(proxPag?.conteudo || "");
        setCadernoFavoritado(Boolean(proxPag?.favoritado));
        applyPageFormatting(proxPag);
        playPaperSound();
        salvarCadernosNoStorage(paginasAtuais);
      } else {
        const novaPagina = createBlankPage();
        const novasPaginas = [...paginasAtuais, novaPagina];
        latestStateRef.current.cadernoPaginas = novasPaginas;
        latestStateRef.current.currentPageIndex = proximoIndex;
        latestStateRef.current.cadernoTitulo = "";
        latestStateRef.current.cadernoConteudo = "";
        latestStateRef.current.cadernoRichRuns = [];
        latestStateRef.current.cadernoFavoritado = false;

        setCadernoPaginas(novasPaginas);
        setCurrentPageIndex(proximoIndex);
        setCadernoTitulo("");
        setCadernoConteudo("");
        setCadernoRichRuns([]);
        setCadernoFavoritado(false);
        setIsMixedSelectionFont(false);
        pendingTypingFontPosRef.current = null;
        playPaperSound();
        salvarCadernosNoStorage(novasPaginas);
      }
    };

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Turn page with an active preview?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to this page or discard it before moving to the next page.`,
          confirmLabel: "Add to Page & Continue",
          discardLabel: "Discard Preview & Continue",
          stayLabel: "Stay on Page",
        },
        runNextPage
      );
      return;
    }

    runNextPage();
  };

  const avancarParaProximaPaginaComTexto = (
    textoExcedente: string,
    textoAtualPreenchido?: string,
    runsExcedentes?: JournalTextRun[],
    runsAtuaisPreenchidos?: JournalTextRun[]
  ) => {
    playPaperSound();

    const cur = latestStateRef.current;
    if (!cur.activeNotebook) {
      setCadernoPromptNotice(
        "Please create a journal first to save and advance to the next page."
      );
      setPendingSaveAfterCreation(true);
      setNotebookDrawerOpen(true);
      return;
    }

    const textoAtual =
      textoAtualPreenchido !== undefined ? textoAtualPreenchido : cur.cadernoConteudo;
    const runsAtuais =
      runsAtuaisPreenchidos !== undefined
        ? runsAtuaisPreenchidos
        : resolvePageRuns(textoAtual, cur.cadernoRichRuns, cur.fontFamilyId);
    const tituloAtual = cur.cadernoTitulo;

    const paginasAtualizadas = [...cur.cadernoPaginas];
    if (paginasAtualizadas[cur.currentPageIndex]) {
      paginasAtualizadas[cur.currentPageIndex] = {
        ...paginasAtualizadas[cur.currentPageIndex],
        titulo: tituloAtual,
        conteudo: textoAtual,
        richRuns: runsAtuais.length > 0 ? runsAtuais : undefined,
        favoritado: cur.cadernoFavoritado,
        atualizadoEm: new Date().toISOString(),
        tipoPapel: cur.sheetBgId,
        corTinta: cur.inkColorId,
        fonte: cur.fontFamilyId,
      };
    }

    const normalizedOverflowText = normalizeJournalLineEndings(textoExcedente || "");
    const sourceOverflowRuns = resolvePageRuns(
      normalizedOverflowText,
      runsExcedentes,
      cur.fontFamilyId
    );
    const chunks = hasMeaningfulJournalText(normalizedOverflowText)
      ? splitJournalPagesRecursive(normalizedOverflowText)
      : [normalizedOverflowText];

    const chunkRunsList: JournalTextRun[][] = [];
    let consumeOffset = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk) {
        chunkRunsList.push([]);
        continue;
      }
      const foundAt = normalizedOverflowText.indexOf(chunk, consumeOffset);
      if (foundAt !== -1) {
        chunkRunsList.push(sliceRichRuns(sourceOverflowRuns, foundAt, foundAt + chunk.length));
        consumeOffset = foundAt + chunk.length;
      } else {
        chunkRunsList.push(resolvePageRuns(chunk, undefined, cur.fontFamilyId));
      }
    }

    let targetIndex = cur.currentPageIndex + 1;
    let finalNextTitle = "";
    let finalNextContent = chunks[0] ?? "";
    let finalNextRuns: JournalTextRun[] = chunkRunsList[0] ?? [];
    let finalNextFav = false;
    let pageForFormatting: NotebookPage | undefined;

    if (targetIndex < paginasAtualizadas.length && chunks.length === 1) {
      const proximaPag = paginasAtualizadas[targetIndex];
      const existingNextRuns = resolvePageRuns(
        proximaPag.conteudo || "",
        proximaPag.richRuns,
        proximaPag.fonte || cur.fontFamilyId
      );
      const separatorRuns: JournalTextRun[] =
        chunks[0] && proximaPag.conteudo
          ? [{ text: "\n", fontId: normalizeFontId(cur.fontFamilyId) }]
          : [];
      const combinedRuns = [
        ...(chunkRunsList[0] ?? []),
        ...separatorRuns,
        ...existingNextRuns,
      ];
      const combined = runsToPlainText(combinedRuns);

      const splitCombined = splitJournalPagesRecursive(combined);
      const splitRunsList: JournalTextRun[][] = [];
      let cOffset = 0;
      for (const part of splitCombined) {
        if (!part) {
          splitRunsList.push([]);
          continue;
        }
        const at = combined.indexOf(part, cOffset);
        if (at !== -1) {
          splitRunsList.push(sliceRichRuns(combinedRuns, at, at + part.length));
          cOffset = at + part.length;
        } else {
          splitRunsList.push(resolvePageRuns(part, undefined, proximaPag.fonte || cur.fontFamilyId));
        }
      }

      paginasAtualizadas[targetIndex] = {
        ...proximaPag,
        conteudo: splitCombined[0],
        richRuns: splitRunsList[0].length > 0 ? splitRunsList[0] : undefined,
        atualizadoEm: new Date().toISOString(),
      };
      for (let i = 1; i < splitCombined.length; i++) {
        paginasAtualizadas.splice(targetIndex + i, 0, {
          ...createBlankPage(),
          conteudo: splitCombined[i],
          richRuns: splitRunsList[i].length > 0 ? splitRunsList[i] : undefined,
        });
      }
      finalNextTitle = proximaPag.titulo || "";
      finalNextContent = splitCombined[0];
      finalNextRuns = splitRunsList[0];
      finalNextFav = Boolean(proximaPag.favoritado);
      pageForFormatting = paginasAtualizadas[targetIndex];
    } else {
      for (let i = 0; i < chunks.length; i++) {
        const insertAt = targetIndex + i;
        const chunkRuns = chunkRunsList[i] ?? [];
        if (insertAt < paginasAtualizadas.length && !isJournalPageMeaningful(paginasAtualizadas[insertAt])) {
          paginasAtualizadas[insertAt] = {
            ...paginasAtualizadas[insertAt],
            conteudo: chunks[i],
            richRuns: chunkRuns.length > 0 ? chunkRuns : undefined,
            atualizadoEm: new Date().toISOString(),
          };
        } else {
          paginasAtualizadas.splice(insertAt, 0, {
            ...createBlankPage(),
            conteudo: chunks[i],
            richRuns: chunkRuns.length > 0 ? chunkRuns : undefined,
          });
        }
      }
      targetIndex = targetIndex + chunks.length - 1;
      finalNextTitle = paginasAtualizadas[targetIndex]?.titulo || "";
      finalNextContent = paginasAtualizadas[targetIndex]?.conteudo || "";
      finalNextRuns = chunkRunsList[chunks.length - 1] ?? [];
      finalNextFav = Boolean(paginasAtualizadas[targetIndex]?.favoritado);
      pageForFormatting = paginasAtualizadas[targetIndex];
    }

    latestStateRef.current.cadernoPaginas = paginasAtualizadas;
    latestStateRef.current.currentPageIndex = targetIndex;
    latestStateRef.current.cadernoTitulo = finalNextTitle;
    latestStateRef.current.cadernoConteudo = finalNextContent;
    latestStateRef.current.cadernoRichRuns = finalNextRuns;
    latestStateRef.current.cadernoFavoritado = finalNextFav;

    setCadernoPaginas(paginasAtualizadas);
    setCurrentPageIndex(targetIndex);
    setCadernoTitulo(finalNextTitle);
    setCadernoConteudo(finalNextContent);
    setCadernoRichRuns(finalNextRuns);
    setCadernoFavoritado(finalNextFav);
    if (pageForFormatting) {
      applyPageFormatting(pageForFormatting);
    }

    salvarCadernosNoStorage(paginasAtualizadas);
    editRevisionRef.current += 1;
    setEditRevision((r) => r + 1);

    setTimeout(() => {
      if (isWritingModeRef.current && richEditorRef.current) {
        richEditorRef.current.focus();
        const cursorEnd = finalNextContent.length;
        richEditorRef.current.setSelectionRange(cursorEnd, cursorEnd);
        if (!isMobileViewport) {
          notifyCaretMove(true);
        }
      }
    }, 50);
  };

  const handleCadernoTituloChange = (novoTitulo: string) => {
    setCadernoTitulo(novoTitulo);
    atualizarRascunhoCaderno(undefined, novoTitulo);
  };

  const handleRichContentChange = (
    nextText: string,
    nextRuns: JournalTextRun[],
    nextSelection: WritingSelectionRange
  ) => {
    pendingTypingFontPosRef.current = null;
    latestStateRef.current.cadernoConteudo = nextText;
    latestStateRef.current.cadernoRichRuns = nextRuns;
    setCadernoConteudo(nextText);
    setCadernoRichRuns(nextRuns);
    setWritingSelection(nextSelection);
    atualizarRascunhoCaderno(nextText, undefined, undefined, {
      richRuns: nextRuns,
    });
    if (isMobileViewport) {
      requestAnimationFrame(() => syncCursorVisibility());
    }
  };

  const handleRichOverflow = (
    overflowText: string,
    overflowRuns: JournalTextRun[],
    currentPageText: string,
    currentPageRuns: JournalTextRun[]
  ) => {
    avancarParaProximaPaginaComTexto(
      overflowText,
      currentPageText,
      overflowRuns,
      currentPageRuns
    );
  };

  const handleRichSelectionChange = (sel: WritingSelectionRange) => {
    setWritingSelection(sel);
    const curRuns = latestStateRef.current.cadernoRichRuns;
    const curFont = latestStateRef.current.fontFamilyId;

    if (sel.end > sel.start) {
      pendingTypingFontPosRef.current = null;
      const state = getSelectionFontState(curRuns, sel.start, sel.end, curFont);
      setIsMixedSelectionFont(state.isMixed);
      if (!state.isMixed && state.fontId) {
        latestStateRef.current.fontFamilyId = state.fontId;
        setFontFamilyId(state.fontId);
      }
      return;
    }

    setIsMixedSelectionFont(false);
    if (
      pendingTypingFontPosRef.current !== null &&
      pendingTypingFontPosRef.current === sel.start
    ) {
      return;
    }
    pendingTypingFontPosRef.current = null;
    if (curRuns.length > 0) {
      const state = getSelectionFontState(curRuns, sel.start, sel.end, curFont);
      if (state.fontId && state.fontId !== curFont) {
        latestStateRef.current.fontFamilyId = state.fontId;
        setFontFamilyId(state.fontId);
      }
    }
  };

  const handleEditorBlurNormalize = () => {
    const cur = latestStateRef.current;
    const currentRuns = resolvePageRuns(
      cur.cadernoConteudo,
      cur.cadernoRichRuns,
      cur.fontFamilyId
    );
    const { conteudo: cleaned, richRuns: cleanedRuns } = normalizeRichRunsForStorage(
      currentRuns,
      cur.fontFamilyId
    );
    const safeRuns = cleanedRuns ?? [];
    if (cleaned !== cur.cadernoConteudo) {
      latestStateRef.current.cadernoConteudo = cleaned;
      latestStateRef.current.cadernoRichRuns = safeRuns;
      setCadernoConteudo(cleaned);
      setCadernoRichRuns(safeRuns);
      atualizarRascunhoCaderno(cleaned, undefined, undefined, {
        richRuns: safeRuns,
      });
    }
  };

  const triggerLocalLikeButtonPulse = useCallback((activate: boolean) => {
    if (likePulseTimerRef.current) {
      clearTimeout(likePulseTimerRef.current);
      likePulseTimerRef.current = null;
    }
    if (!activate) {
      setLikePulseActive(false);
      return;
    }
    setLikePulseActive(true);
    likePulseTimerRef.current = setTimeout(() => {
      setLikePulseActive(false);
      likePulseTimerRef.current = null;
    }, LIKED_HEART_WIGGLE_DURATION_MS);
  }, []);

  const toggleFavoritoCaderno = async () => {
    playPaperSound();
    if (isGuestMode || !user?.id) {
      openGuestPrompt("save");
      return;
    }
    if (likeInFlightRef.current) return;

    const cur = latestStateRef.current;
    if (!cur.activeNotebook) {
      setCadernoPromptNotice("You must create or select a journal before liking this page.");
      setNotebookDrawerOpen(true);
      return;
    }

    const mergedSnapshot = getMergedPagesSnapshot();
    const targetPage = mergedSnapshot[cur.currentPageIndex];
    if (!targetPage || !isJournalPageMeaningful(targetPage)) {
      showSaveErrorToast("Write or add something to this page before adding it to Liked Pages.");
      return;
    }

    const targetNotebookId = cur.activeNotebook.id;
    const targetPageId = String(targetPage.id);
    const previousLiked = Boolean(cur.cadernoFavoritado);
    const nextLiked = !previousLiked;
    const nowIso = new Date().toISOString();

    const { nextPages, previousLikedAt } = applyOptimisticPageLike(
      mergedSnapshot,
      targetPageId,
      nextLiked,
      nowIso
    );

    // Apply immediate optimistic UI state with zero confirmation dialog
    latestStateRef.current.cadernoFavoritado = nextLiked;
    latestStateRef.current.cadernoPaginas = nextPages;
    setCadernoFavoritado(nextLiked);
    setCadernoPaginas(nextPages);
    triggerLocalLikeButtonPulse(nextLiked);

    likeInFlightRef.current = true;
    setTogglingLike(true);

    try {
      let persisted = false;
      if (!hasUnsavedBackendChanges()) {
        try {
          await api.journal.setPageLike(targetNotebookId, targetPageId, nextLiked);
          persisted = true;
        } catch (err: any) {
          if (err?.status === 404) {
            persisted = await flushBackendSave(nextPages);
          } else {
            throw err;
          }
        }
      } else {
        persisted = await flushBackendSave(nextPages);
      }

      if (!persisted) {
        throw new Error(
          lastSaveErrorRef.current || "Unable to update Like status. Please try again."
        );
      }

      confirmedSnapshotsRef.current[targetNotebookId] =
        buildSnapshotFromWrittenPages(filterWrittenPages(nextPages));

      syncLocalNotebooksStorage(targetNotebookId, nextPages, false);

      if (
        shouldTriggerLikeHeartAnimation({
          isAuthenticated: true,
          isGuestMode: false,
          previousLiked,
          nextLiked,
          persisted: true,
        })
      ) {
        triggerLikedPagesFeedback();
      }
    } catch (err: any) {
      // Roll back optimistically updated page state if backend persistence fails
      const rolledBackPages = rollbackOptimisticPageLike(
        latestStateRef.current.cadernoPaginas,
        targetPageId,
        previousLiked,
        previousLikedAt
      );
      latestStateRef.current.cadernoPaginas = rolledBackPages;
      setCadernoPaginas(rolledBackPages);

      const currentAfter = latestStateRef.current;
      const currentViewedPage = currentAfter.cadernoPaginas[currentAfter.currentPageIndex];
      if (
        currentAfter.activeNotebook?.id === targetNotebookId &&
        currentViewedPage &&
        String(currentViewedPage.id) === targetPageId
      ) {
        latestStateRef.current.cadernoFavoritado = previousLiked;
        setCadernoFavoritado(previousLiked);
      }

      triggerLocalLikeButtonPulse(false);
      showSaveErrorToast(
        err?.message || "Unable to update Like status. Please try again."
      );
    } finally {
      likeInFlightRef.current = false;
      setTogglingLike(false);
    }
  };

  const executeSavePage = async (
    context: SaveAnimationContext,
    capturedOrigin: Point2D | null,
    btnRef?: React.RefObject<HTMLButtonElement | null>
  ) => {
    if (manualSaveInFlightRef.current) return;

    const s = latestStateRef.current;
    const curPage = s.cadernoPaginas[s.currentPageIndex];
    const hasScrapbookMedia =
      Boolean(curPage?.attachments && curPage.attachments.length > 0) ||
      Boolean(curPage?.stickers && curPage.stickers.length > 0) ||
      Boolean(
        curPage?.textBlocks &&
          curPage.textBlocks.some((tb) => hasMeaningfulJournalText(tb.text))
      );

    if (
      !hasMeaningfulJournalText(s.cadernoConteudo) &&
      !hasMeaningfulJournalText(s.cadernoTitulo) &&
      !hasScrapbookMedia
    ) {
      alert("Please write something on the page before saving.");
      return;
    }

    if (!s.activeNotebook) {
      setCadernoPromptNotice("You must create a journal before saving this page.");
      setPendingSaveAfterCreation(true);
      setNotebookDrawerOpen(true);
      playPaperSound();
      return;
    }

    manualSaveInFlightRef.current = true;
    setSalvando(true);
    playPaperSound();

    try {
      const tituloFinal =
        s.cadernoTitulo.trim() || `Memory of ${dataFormatada || "Today"}`;
      const resolvedRuns = resolvePageRuns(
        s.cadernoConteudo,
        s.cadernoRichRuns,
        s.fontFamilyId
      );
      const { conteudo: conteudoNormalizado, richRuns: runsNormalizados } =
        normalizeRichRunsForStorage(resolvedRuns, s.fontFamilyId);
      setCadernoTitulo(tituloFinal);

      const paginasAtualizadas = [...s.cadernoPaginas];
      if (paginasAtualizadas[s.currentPageIndex]) {
        paginasAtualizadas[s.currentPageIndex] = {
          ...paginasAtualizadas[s.currentPageIndex],
          titulo: tituloFinal,
          conteudo: conteudoNormalizado,
          richRuns: runsNormalizados,
          favoritado: s.cadernoFavoritado,
          atualizadoEm: new Date().toISOString(),
          tipoPapel: s.sheetBgId,
          corTinta: s.inkColorId,
          fonte: s.fontFamilyId,
        };
      }

      latestStateRef.current.cadernoTitulo = tituloFinal;
      latestStateRef.current.cadernoConteudo = conteudoNormalizado;
      latestStateRef.current.cadernoRichRuns = runsNormalizados ?? [];
      latestStateRef.current.cadernoPaginas = paginasAtualizadas;
      setCadernoConteudo(conteudoNormalizado);
      setCadernoRichRuns(runsNormalizados ?? []);
      setCadernoPaginas(paginasAtualizadas);

      const savedOk = await flushBackendSave(paginasAtualizadas);

      if (savedOk) {
        triggerPersistedSaveFeedback({
          context,
          contentType: "page",
          journalId: s.activeNotebook.id,
          journalName: s.activeNotebook.nome,
          sourceOrigin:
            capturedOrigin ?? captureSaveOrigin(btnRef?.current ?? null),
          sourceButtonRef: btnRef,
        });
      } else {
        showSaveErrorToast(
          lastSaveErrorRef.current ||
            "Unable to save your journal page. Please try again."
        );
      }
    } finally {
      manualSaveInFlightRef.current = false;
      setSalvando(false);
    }
  };

  const salvarPagina = async (
    explicitContext?: SaveAnimationContext,
    explicitBtnRef?: React.RefObject<HTMLButtonElement | null>
  ) => {
    if (isGuestMode) {
      playPaperSound();
      openGuestPrompt("save");
      return;
    }

    if (salvando || manualSaveInFlightRef.current) {
      return;
    }

    const context: SaveAnimationContext =
      explicitContext ??
      (isEditStudioRef.current ? "journalPageEditMode" : "journalWritingMode");
    const btnRef =
      explicitBtnRef ??
      (context === "journalPageEditMode"
        ? journalPageSaveRef
        : journalWritingSaveRef);
    const capturedOrigin = captureSaveOrigin(btnRef.current);

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Include active photo preview in save?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to the page before saving, or discard it to save only committed elements.`,
          confirmLabel: "Add to Page & Save",
          discardLabel: "Discard Preview & Save Page",
          stayLabel: "Keep Previewing",
        },
        () => executeSavePage(context, capturedOrigin, btnRef)
      );
      return;
    }

    await executeSavePage(context, capturedOrigin, btnRef);
  };

  const applyNotebookSelection = (nb: Notebook) => {
    setActiveNotebookId(nb.id);
    try {
      window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, nb.id);
    } catch {}

    const written = filterWrittenPages(nb.paginas);
    confirmedSnapshotsRef.current[nb.id] = buildSnapshotFromWrittenPages(written);
    const paginas = written.length > 0 ? written : [createBlankPage()];

    latestStateRef.current.cadernoPaginas = paginas;
    latestStateRef.current.currentPageIndex = 0;
    latestStateRef.current.cadernoTitulo = paginas[0]?.titulo || "";
    latestStateRef.current.cadernoConteudo = paginas[0]?.conteudo || "";
    latestStateRef.current.cadernoFavoritado = Boolean(paginas[0]?.favoritado);

    setCadernoPaginas(paginas);
    setCurrentPageIndex(0);
    setCadernoTitulo(paginas[0]?.titulo || "");
    setCadernoConteudo(paginas[0]?.conteudo || "");
    setCadernoFavoritado(Boolean(paginas[0]?.favoritado));
    applyPageFormatting(paginas[0]);
    setAutosaveStatus("idle");
    setSaveErrorMessage(null);

    setNotebookDrawerOpen(false);
    setNewNotebookNameError(null);
    playPaperSound();
  };

  const selecionarCaderno = async (nb: Notebook) => {
    if (isGuestMode) {
      playPaperSound();
      openGuestPrompt("notebook-open");
      return;
    }

    const proceedSelectNotebook = async () => {
      if (activeNotebook && activeNotebook.id !== nb.id && hasPendingSaveWork()) {
        const ok = await flushBackendSave();
        if (!ok) {
          setNotebookDrawerOpen(false);
          openNavFailureModal(() => applyNotebookSelection(nb), "switching journals");
          return;
        }
      }

      applyNotebookSelection(nb);
    };

    if (activeNotebook && activeNotebook.id !== nb.id && pendingPhotoPreviewRef.current) {
      setNotebookDrawerOpen(false);
      guardPendingPhotoPreview(
        {
          title: "Switch journals with an active preview?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to this page or discard it before switching to "${nb.nome}".`,
          confirmLabel: "Add to Page & Switch",
          discardLabel: "Discard Preview & Switch",
          stayLabel: "Stay Here",
        },
        proceedSelectNotebook
      );
      return;
    }

    await proceedSelectNotebook();
  };

  const criarNovoCaderno = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingNotebook) return;

    if (isGuestMode) {
      playPaperSound();
      openGuestPrompt("notebook-manage");
      return;
    }

    const trimmedName = newNotebookTitle.trim();
    if (!trimmedName) {
      setNewNotebookNameError("Notebook name is required.");
      newNotebookInputRef.current?.focus();
      return;
    }
    setNewNotebookNameError(null);

    const limiteCadernos = isPro ? 10 : 3;
    if (notebooks.length >= limiteCadernos) {
      setCadernoPromptNotice(
        isPro
          ? `You have reached the Premium Plan limit of ${limiteCadernos} journals (${notebooks.length}/${limiteCadernos}).`
          : `You have reached the Free Plan limit of ${limiteCadernos} journals (${notebooks.length}/${limiteCadernos}). Upgrade to the Pro Sender Club to create up to 10 journals.`
      );
      return;
    }

    const proceedCreateNotebook = async () => {
      setCreatingNotebook(true);
      try {
        const cur = latestStateRef.current;
        const nowIso = new Date().toISOString();

        // If user had written text before creating their very first journal, preserve that page into the new journal
        const hasPendingWrittenText =
          !cur.activeNotebook &&
          (hasMeaningfulJournalText(cur.cadernoConteudo) ||
            hasMeaningfulJournalText(cur.cadernoTitulo));

        const initialPagesForNewNotebook: NotebookPage[] = hasPendingWrittenText
          ? (() => {
              const resolved = resolvePageRuns(
                cur.cadernoConteudo,
                cur.cadernoRichRuns,
                cur.fontFamilyId
              );
              const { conteudo: cleanText, richRuns: cleanRuns } =
                normalizeRichRunsForStorage(resolved, cur.fontFamilyId);
              return [
                {
                  id: "pag-" + Date.now(),
                  titulo:
                    cur.cadernoTitulo.trim() || `Memory of ${dataFormatada || "Today"}`,
                  conteudo: cleanText,
                  richRuns: cleanRuns,
                  dataFormatada: dataFormatada || "Today",
                  favoritado: cur.cadernoFavoritado,
                  criadoEm: nowIso,
                  atualizadoEm: nowIso,
                  tipoPapel: cur.sheetBgId,
                  corTinta: cur.inkColorId,
                  fonte: cur.fontFamilyId,
                },
              ];
            })()
          : [];

        const novoCaderno = await createNotebookVolume({
          name: trimmedName,
          coverColor: newNotebookCover,
          userId: user!.id,
          isPro,
          initialPages: initialPagesForNewNotebook,
          source: "editor",
        });

        setNotebooks(loadUserNotebooks(user?.id));

        confirmedSnapshotsRef.current[novoCaderno.id] =
          buildSnapshotFromWrittenPages(initialPagesForNewNotebook);

        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, novoCaderno.id);
        } catch {}

        setActiveNotebookId(novoCaderno.id);
        setCurrentPageIndex(0);

        if (hasPendingWrittenText && initialPagesForNewNotebook[0]) {
          const initialRuns = resolvePageRuns(
            initialPagesForNewNotebook[0].conteudo,
            initialPagesForNewNotebook[0].richRuns,
            initialPagesForNewNotebook[0].fonte
          );
          latestStateRef.current.cadernoPaginas = initialPagesForNewNotebook;
          latestStateRef.current.cadernoTitulo = initialPagesForNewNotebook[0].titulo;
          latestStateRef.current.cadernoConteudo = initialPagesForNewNotebook[0].conteudo;
          latestStateRef.current.cadernoRichRuns = initialRuns;
          latestStateRef.current.cadernoFavoritado = initialPagesForNewNotebook[0].favoritado;

          setCadernoPaginas(initialPagesForNewNotebook);
          setCadernoTitulo(initialPagesForNewNotebook[0].titulo);
          setCadernoConteudo(initialPagesForNewNotebook[0].conteudo);
          setCadernoRichRuns(initialRuns);
          setCadernoFavoritado(initialPagesForNewNotebook[0].favoritado);
        } else {
          const blank = createBlankPage();
          latestStateRef.current.cadernoPaginas = [blank];
          latestStateRef.current.cadernoTitulo = "";
          latestStateRef.current.cadernoConteudo = "";
          latestStateRef.current.cadernoRichRuns = [];
          latestStateRef.current.cadernoFavoritado = false;

          setCadernoPaginas([blank]);
          setCadernoTitulo("");
          setCadernoConteudo("");
          setCadernoRichRuns([]);
          setCadernoFavoritado(false);
        }

        setAutosaveStatus(hasPendingWrittenText ? "saved" : "idle");
        setSaveErrorMessage(null);
        setNewNotebookTitle("");
        setNewNotebookNameError(null);
        setNewNotebookCover("marrom");
        setNotebookDrawerOpen(false);
        setCadernoPromptNotice(null);
        setPendingSaveAfterCreation(false);
        playPaperSound();

        setMensagemSucesso(
          hasPendingWrittenText
            ? `Journal "${novoCaderno.nome}" created and your page was saved!`
            : `Journal "${novoCaderno.nome}" created and ready for your story.`
        );
        setTimeout(() => setMensagemSucesso(""), 3200);
      } catch (err: any) {
        setCadernoPromptNotice(
          err?.message || "Unable to create journal on the server. Please try again."
        );
      } finally {
        setCreatingNotebook(false);
      }
    };

    // Save any pending changes in the currently active notebook BEFORE creating & switching to a new one
    if (activeNotebook && hasPendingSaveWork()) {
      setCreatingNotebook(true);
      const savedCurrentOk = await flushBackendSave();
      setCreatingNotebook(false);
      if (!savedCurrentOk) {
        setNotebookDrawerOpen(false);
        openNavFailureModal(
          () => {
            void proceedCreateNotebook();
          },
          "creating a new journal"
        );
        return;
      }
    }

    await proceedCreateNotebook();
  };

  const confirmarRenomearCaderno = (notebookId: string) => {
    if (isGuestMode) {
      playPaperSound();
      setRenamingNotebookId(null);
      openGuestPrompt("notebook-manage");
      return;
    }
    if (!renameDraftValue.trim()) return;
    renameUserNotebook(notebookId, renameDraftValue);
    setNotebooks(loadUserNotebooks(user?.id));
    setRenamingNotebookId(null);
    setRenameDraftValue("");
    playPaperSound();
    setMensagemSucesso("Journal title updated.");
    setTimeout(() => setMensagemSucesso(""), 2500);
  };

  const recordRecentPromptId = useCallback((promptId: number) => {
    const filtered = recentPromptIdsRef.current.filter((id) => id !== promptId);
    recentPromptIdsRef.current = [promptId, ...filtered].slice(0, 40);
  }, []);

  // Activate Writing Mode and load an incoming ?prompt=<id>&mode=write handoff from Gallery or My Desk
  useEffect(() => {
    if (authLoading || !notebooksReady || typeof window === "undefined") return;
    const rawSearch = window.location.search;
    if (!rawSearch || handledIncomingSearchRef.current === rawSearch) return;

    const params = new URLSearchParams(rawSearch);
    const rawPrompt = params.get("prompt");
    const rawMode = params.get("mode");
    const rawTarget = params.get("target");
    const rawNotebook = params.get("notebook");
    if (rawPrompt === null && rawMode === null && rawTarget === null) return;
    if (rawNotebook && activeNotebookId !== rawNotebook && notebooks.length === 0) return;

    handledIncomingSearchRef.current = rawSearch;

    if (rawMode === "write" || rawMode === "writing") {
      clearAllScrapbookSelection();
      setStickerDrawerOpen(false);
      setPhotoModalOpen(false);
      setCustomMenuOpen(false);
      setDesktopEditorMode("writing");
      if (!isMobileViewport) {
        requestAnimationFrame(() => {
          richEditorRef.current?.focus();
        });
      }
    } else if (rawMode === "edit") {
      setDesktopEditorMode("edit");
    }

    if (rawPrompt !== null) {
      const resolved = getPromptById(rawPrompt);
      if (resolved) {
        const nextState: InspirationSessionState = {
          activePrompt: { kind: "random", prompt: resolved },
          isHidden: false,
        };
        setInspirationState(nextState);
        saveInspirationSessionState(user?.id, activeNotebookId, isGuestMode, nextState);
        recordRecentPromptId(resolved.id);
        if (isGuestMode) {
          setGuestSelectedPromptId(resolved.id);
        }
      }
    }

    try {
      params.delete("prompt");
      params.delete("mode");
      params.delete("target");
      const remaining = params.toString();
      const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", cleanUrl);
    } catch {}
  }, [
    authLoading,
    notebooksReady,
    isGuestMode,
    user?.id,
    activeNotebookId,
    notebooks.length,
    isMobileViewport,
    recordRecentPromptId,
    setGuestSelectedPromptId,
  ]);

  const inspirationContextKey = buildInspirationSessionStorageKey(
    user?.id,
    activeNotebookId,
    isGuestMode
  );

  const handlePullRandomPromptInline = () => {
    const excluded = [selectedRandomPromptId, ...recentPromptIdsRef.current];
    const nextPrompt = getRandomPrompt(excluded);
    recordRecentPromptId(nextPrompt.id);
    const nextState: InspirationSessionState = {
      activePrompt: { kind: "random", prompt: nextPrompt },
      isHidden: false,
    };
    setInspirationState(nextState);
    saveInspirationSessionState(user?.id, activeNotebookId, isGuestMode, nextState);
    if (isGuestMode) {
      setGuestSelectedPromptId(nextPrompt.id);
    }
    playPaperSound();
  };

  const handleConfirmCustomPrompt = (rawText: string) => {
    const check = validateCustomPromptText(rawText);
    if (!check.valid) return;
    const nextState: InspirationSessionState = {
      activePrompt: { kind: "custom", text: check.normalized },
      isHidden: false,
    };
    setInspirationState(nextState);
    saveInspirationSessionState(user?.id, activeNotebookId, isGuestMode, nextState);
    if (isGuestMode) {
      setGuestSelectedPromptId(null);
    }
    playPaperSound();
  };

  const handleClearInspirationPrompt = () => {
    setInspirationState({ activePrompt: null, isHidden: false });
    clearInspirationSessionState(user?.id, activeNotebookId, isGuestMode);
    if (isGuestMode) {
      setGuestSelectedPromptId(null);
    }
    playPaperSound();
  };

  const handleToggleInspirationHidden = (hidden: boolean) => {
    setInspirationState((prev) => {
      const next: InspirationSessionState = { ...prev, isHidden: hidden };
      saveInspirationSessionState(user?.id, activeNotebookId, isGuestMode, next);
      return next;
    });
  };

  const sortearInspiracao = () => {
    const excluded = [selectedRandomPromptId, candidatePrompt?.id, ...recentPromptIdsRef.current];
    const nextPrompt = getRandomPrompt(excluded);
    recordRecentPromptId(nextPrompt.id);
    setCandidatePrompt(nextPrompt);
    setInspiracaoModal(true);
    playPaperSound();
  };

  const handleOpenSavedInspiration = () => {
    if (selectedRandomPrompt) {
      setCandidatePrompt(selectedRandomPrompt);
      setInspiracaoModal(true);
      playPaperSound();
      return;
    }
    sortearInspiracao();
  };

  const handlePullAnotherPrompt = () => {
    const excluded = [
      candidatePrompt?.id,
      ...recentPromptIdsRef.current,
      selectedRandomPromptId,
    ];
    const nextPrompt = getRandomPrompt(excluded);
    recordRecentPromptId(nextPrompt.id);
    setCandidatePrompt(nextPrompt);
    playPaperSound();
  };

  const handleKeepPromptAndWrite = (prompt: JournalPrompt) => {
    const valid = getPromptById(prompt.id);
    if (!valid) return;

    const nextState: InspirationSessionState = {
      activePrompt: { kind: "random", prompt: valid },
      isHidden: false,
    };
    setInspirationState(nextState);
    saveInspirationSessionState(user?.id, activeNotebookId, isGuestMode, nextState);
    if (isGuestMode) {
      setGuestSelectedPromptId(valid.id);
    }

    setInspiracaoModal(false);
    playPaperSound();

    if (desktopEditorMode !== "writing") {
      handleSwitchDesktopMode("writing");
    }

    if (!pendingPhotoPreviewRef.current && isWritingModeRef.current) {
      requestAnimationFrame(() => {
        richEditorRef.current?.focus();
      });
    }
  };

  const handleSelectPaperStyle = (paperId: string, color: string) => {
    setSheetBgId(paperId);
    setSheetBgColor(color);
    atualizarRascunhoCaderno(undefined, undefined, undefined, {
      tipoPapel: paperId,
    });
  };

  const handleSelectInkStyle = (inkId: string, color: string) => {
    setInkColorId(inkId);
    setInkColor(color);
    atualizarRascunhoCaderno(undefined, undefined, undefined, {
      corTinta: inkId,
    });
  };

  const handleSelectFontStyle = (fontId: string) => {
    const normalizedTarget = normalizeFontId(fontId);
    const sel = richEditorRef.current?.getSelectionRange() ?? writingSelection;
    const curRuns = latestStateRef.current.cadernoRichRuns;
    const curText = latestStateRef.current.cadernoConteudo;

    if (sel.end > sel.start) {
      const nextRuns = applyFontToRange(curRuns, sel.start, sel.end, normalizedTarget);
      pendingTypingFontPosRef.current = null;
      latestStateRef.current.cadernoRichRuns = nextRuns;
      latestStateRef.current.fontFamilyId = normalizedTarget;
      setCadernoRichRuns(nextRuns);
      setFontFamilyId(normalizedTarget);
      setIsMixedSelectionFont(false);
      atualizarRascunhoCaderno(curText, undefined, undefined, {
        fonte: normalizedTarget,
        richRuns: nextRuns,
      });
      requestAnimationFrame(() => {
        if (isWritingModeRef.current && richEditorRef.current) {
          richEditorRef.current.focus();
          richEditorRef.current.setSelectionRange(sel.start, sel.end);
        }
      });
      return;
    }

    pendingTypingFontPosRef.current = sel.start;
    latestStateRef.current.fontFamilyId = normalizedTarget;
    setFontFamilyId(normalizedTarget);
    setIsMixedSelectionFont(false);
    atualizarRascunhoCaderno(undefined, undefined, undefined, {
      fonte: normalizedTarget,
    });
    requestAnimationFrame(() => {
      if (isWritingModeRef.current && richEditorRef.current) {
        richEditorRef.current.focus();
        richEditorRef.current.setSelectionRange(sel.start, sel.start);
      }
    });
  };

  const renderModeSwitcher = () => {
    const activeTabMode =
      modeTransition.phase !== "idle" ? modeTransition.targetMode : desktopEditorMode;
    const isWritingTabActive = activeTabMode === "writing";

    return (
      <div
        className="journal-mode-switcher"
        role="tablist"
        aria-label="Journal editor mode"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isWritingTabActive}
          className={`journal-mode-btn ${!isWritingTabActive ? "is-active" : ""}`}
          onClick={() => handleSwitchDesktopMode("edit")}
        >
          {!isWritingTabActive && (
            <motion.span
              layoutId="journal-mode-pill"
              className="journal-mode-pill"
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { type: "spring", stiffness: 420, damping: 34 }
              }
            />
          )}
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="M21 15l-5-5L5 21" />
          </svg>
          <span>Edit Mode</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={isWritingTabActive}
          className={`journal-mode-btn ${isWritingTabActive ? "is-active" : ""}`}
          onClick={() => handleSwitchDesktopMode("writing")}
        >
          {isWritingTabActive && (
            <motion.span
              layoutId="journal-mode-pill"
              className="journal-mode-pill"
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { type: "spring", stiffness: 420, damping: 34 }
              }
            />
          )}
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 19l7-7 3 3-7 7-3-3z" />
            <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
            <path d="M2 2l7.586 7.586" />
          </svg>
          <span>Writing Mode</span>
        </button>
      </div>
    );
  };

  return (
    <>
    <section
      ref={writingDeskWrapRef}
      className={`writing-desk-wrap ${isFocusModeActive ? "is-focus-mode" : ""} ${
        isMobileViewport && !isEditStudio ? "is-mobile-journal" : ""
      } ${isWritingMode ? "is-desktop-writing-mode" : ""} ${
        isEditStudio ? "is-edit-studio" : ""
      } ${modeTransition.phase === "out" ? "is-mode-transition-out" : ""} ${
        modeTransition.phase === "in" ? "is-mode-transition-in" : ""
      }`}
      id="mesa-de-escrita"
      aria-label="Personal Journal Writing Desk"
    >
      {/* Persistent Unsaved-Content Notice for Unauthenticated Guest/Test Mode */}
      {isGuestMode && !isFocusModeActive && !isEditStudio && (
        <div className="guest-writing-notice" role="status" aria-live="polite">
          <p className="guest-writing-notice__text">
            You&apos;re currently exploring Between Letters as a guest. Your writing won&apos;t be saved when you leave this session.
          </p>
          <div className="guest-writing-notice__actions">
            <Link
              href="/login"
              className="guest-writing-notice__btn guest-writing-notice__btn--login"
            >
              Log In
            </Link>
            <Link
              href="/login?mode=register"
              className="guest-writing-notice__btn guest-writing-notice__btn--signup"
            >
              Sign Up
            </Link>
          </div>
        </div>
      )}

      {/* Meaningful Journal Empty State Banner when no journals exist yet (Writing Mode) */}
      {notebooks.length === 0 && !isFocusModeActive && !isEditStudio && (
        <motion.div
          className="architecture-empty-banner"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="architecture-empty-banner__art" aria-hidden="true">
            <div className="mini-leather-emblem">
              <span className="mini-leather-emblem__ribbon" />
              <span className="mini-leather-emblem__glyph">✎</span>
            </div>
          </div>
          <div className="architecture-empty-banner__copy">
            <span className="section-kicker">PERSONAL JOURNAL SANCTUARY</span>
            <h2>Your story begins here.</h2>
            <p>Create a journal and give your thoughts a place to live.</p>
          </div>
          <div className="architecture-empty-banner__actions">
            <button
              type="button"
              className="sober-save-btn"
              onClick={() => {
                playPaperSound();
                if (isGuestMode) {
                  openGuestPrompt("notebook-manage");
                  return;
                }
                void guardJournalNavigation(() => {
                  router.push("/cover-editor?create=1&from=journal");
                });
              }}
            >
              Create a Journal
            </button>
          </div>
        </motion.div>
      )}

      {/* Top Bar for Premium Focus Mode */}
      {isFocusModeActive && (
        <div className="focus-mode-topbar">
          <button
            type="button"
            className="focus-mode-eye-btn is-active"
            onClick={() => {
              setModoFoco(false);
              playPaperSound();
            }}
            title="Exit Focus Mode (Esc)"
            aria-label="Exit Focus Mode"
          >
            <EyeIcon className="focus-mode-eye-icon" filled={true} />
            <span>Exit Focus</span>
          </button>

          <div className="focus-mode-menu-container">
            <WritingStylePopover
              variant="focus-topbar"
              sheetBgId={sheetBgId}
              inkColorId={inkColorId}
              fontFamilyId={fontFamilyId}
              isMixedFont={isMixedSelectionFont}
              onSelectPaper={handleSelectPaperStyle}
              onSelectInk={handleSelectInkStyle}
              onSelectFont={handleSelectFontStyle}
            />
          </div>
        </div>
      )}

      {/* Compact Edit Studio Top Toolbar (Focus Mode strictly absent in Edit Mode) */}
      {isEditStudio && (
        <header className="edit-studio-topbar" aria-label="Edit studio toolbar">
          <div className="edit-studio-topbar-left">
            <button
              type="button"
              className="edit-topbar-icon-btn"
              onClick={handleUndoScrapbook}
              disabled={scrapbookUndoStack.length === 0}
              title="Undo last scrapbook change"
              aria-label="Undo"
            >
              ↶ <span>Undo</span>
            </button>
            <button
              type="button"
              className="edit-topbar-icon-btn"
              onClick={handleRedoScrapbook}
              disabled={scrapbookRedoStack.length === 0}
              title="Redo scrapbook change"
              aria-label="Redo"
            >
              ↷ <span>Redo</span>
            </button>
            <span className="edit-topbar-divider" aria-hidden="true" />
            <span className="edit-topbar-meta">
              {pendingPhotoPreview
                ? "1 preview (unsaved)"
                : selectedScrapbookItem
                ? "1 selected"
                : `${currentPageAttachments.length} photo${
                    currentPageAttachments.length === 1 ? "" : "s"
                  } · ${currentPageStickers.length} sticker${
                    currentPageStickers.length === 1 ? "" : "s"
                  } · ${currentPageTextBlocks.length} text block${
                    currentPageTextBlocks.length === 1 ? "" : "s"
                  }`}
            </span>
          </div>

          <div className="edit-studio-topbar-center">
            <div className="journal-mode-toolbar">{renderModeSwitcher()}</div>
          </div>

          <div className="edit-studio-topbar-right">
            {!isGuestMode && autosaveStatus !== "idle" && (
              <span className="edit-topbar-meta" role="status" aria-live="polite">
                {autosaveStatus === "saving"
                  ? "Saving..."
                  : autosaveStatus === "saved"
                  ? "✓ Saved"
                  : "Unsaved"}
              </span>
            )}
          </div>
        </header>
      )}

      <div className={`writing-desk-container ${isEditStudio ? "is-edit-studio" : ""}`}>
        {/* Column 1: Dual Sidebar Studio (Edit Mode) or Original Left Tools (Writing Mode) */}
        {isEditStudio ? (
          <JournalEditSidebar
            activeTab={editStudioTab}
            drawerOpen={editDrawerOpen}
            isGuestMode={isGuestMode}
            isMobileViewport={isMobileViewport}
            activeNotebookId={activeNotebookId}
            userPhotos={userPhotos}
            uploadingPhoto={uploadingLibraryPhoto}
            photoUploadError={photoLibraryError}
            selectedAttachment={selectedAttachmentObj}
            selectedSticker={selectedStickerObj}
            selectedTextBlock={selectedTextBlockObj}
            isPendingPhotoPreview={isSelectedAttachmentPending}
            committingPhotoPreview={committingPendingPhoto}
            pendingPhotoError={pendingPhotoError}
            nextZIndex={getNextScrapbookZIndex()}
            sheetBgId={sheetBgId}
            onSelectTab={handleSelectEditTab}
            onToggleDrawer={() => {
              playPaperSound();
              setEditDrawerOpen((prev) => !prev);
            }}
            onCloseDrawer={() => setEditDrawerOpen(false)}
            onGuestUploadLocked={() => setGuestPhotoNoticeOpen(true)}
            onUploadDevicePhoto={(file) => {
              void handleUploadLibraryPhoto(file);
            }}
            onSelectUserPhoto={handleSelectLibraryPhoto}
            onCommitPhotoPreview={() => {
              void commitPendingPhotoInternal();
            }}
            onCancelPhotoPreview={discardPendingPhotoInternal}
            onInsertSticker={handleInsertSticker}
            onStartStickerDrag={startStickerDrag}
            shouldSuppressStickerClick={shouldSuppressStickerClick}
            onAddTextBlock={handleAddTextBlock}
            onRequestEditTextBlock={(id) => {
              selectScrapbookElement({ kind: "text", id }, { openInspector: true });
              setEditingTextBlockId(id);
            }}
            onUpdateAttachment={handleUpdateSelectedAttachment}
            onUpdateSticker={handleUpdateSelectedSticker}
            onUpdateTextBlock={handleUpdateSelectedTextBlock}
            onShiftZIndex={handleShiftSelectedZIndex}
            onDuplicateElement={handleDuplicateSelectedScrapbookItem}
            onDeleteElement={handleDeleteSelectedScrapbookItem}
            onSelectPaper={(paperId, color) => {
              setSheetBgId(paperId);
              setSheetBgColor(color);
              atualizarRascunhoCaderno(undefined, undefined, undefined, {
                tipoPapel: paperId,
              });
            }}
            onEditCover={handleEditCover}
          />
        ) : isFocusModeActive ? (
          hasActiveWritingPrompt && inspirationState.activePrompt && !inspirationState.isHidden ? (
            <aside
              className="writing-left-wing is-focus-left-wing"
              aria-label="Active inspiration prompt"
            >
              <WritingInspirationSlot
                isFocusMode
                activePrompt={inspirationState.activePrompt}
                showActiveCard={true}
                isHidden={false}
                contextKey={inspirationContextKey}
                onToggleHidden={handleToggleInspirationHidden}
                onConfirmCustomPrompt={handleConfirmCustomPrompt}
                onPullRandomPrompt={handlePullRandomPromptInline}
                onChangeRandomPrompt={handleOpenSavedInspiration}
                onClearPrompt={handleClearInspirationPrompt}
              />
            </aside>
          ) : null
        ) : (
          <aside className="writing-left-wing" aria-label="Writing inspiration">
            <WritingInspirationSlot
              activePrompt={inspirationState.activePrompt}
              showActiveCard={Boolean(showPersistentPromptCard)}
              isHidden={inspirationState.isHidden}
              contextKey={inspirationContextKey}
              onToggleHidden={handleToggleInspirationHidden}
              onConfirmCustomPrompt={handleConfirmCustomPrompt}
              onPullRandomPrompt={handlePullRandomPromptInline}
              onChangeRandomPrompt={handleOpenSavedInspiration}
              onClearPrompt={handleClearInspirationPrompt}
            />
          </aside>
        )}

        {/* Center Column: Canonical 580x820 Ruled Notebook Sheet (never unmounts across mode toggles) */}
        <div
          ref={editCanvasStageRef}
          className={`desk-center-col ${
            isEditStudio
              ? "is-edit-studio-canvas"
              : isWritingMode
              ? "is-writing-immersive"
              : ""
          }`}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setEditingTextBlockId(null);
              if (pendingPhotoPreviewRef.current) {
                selectScrapbookElement({
                  kind: "attachment",
                  id: pendingPhotoPreviewRef.current.attachment.id,
                });
              } else {
                dismissScrapbookCanvasSelection();
              }
            }
          }}
        >
          {!isMobileViewport && !isFocusModeActive && !isEditStudio && (
            <div className="journal-mode-toolbar">{renderModeSwitcher()}</div>
          )}

          <div
            className="sheet-stage-wrapper"
            {...(isMobileViewport && !isFocusModeActive ? mobileGestureHandlers : {})}
          >
            <button
              type="button"
              className="sheet-nav-arrow sheet-nav-arrow--left"
              onClick={navegarAnterior}
              disabled={currentPageIndex === 0}
              title="Previous page (←)"
              aria-label="Previous page"
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            {isMobileViewport &&
              !isFocusModeActive &&
              !isEditStudio &&
              !selectedScrapbookItem &&
              !photoModalOpen &&
              !stickerDrawerOpen && (
                <div className="writing-mobile-inspiration-strip">
                  <WritingInspirationSlot
                    compact
                    activePrompt={inspirationState.activePrompt}
                    showActiveCard={Boolean(showPersistentPromptCard)}
                    isHidden={inspirationState.isHidden}
                    contextKey={inspirationContextKey}
                    onToggleHidden={handleToggleInspirationHidden}
                    onConfirmCustomPrompt={handleConfirmCustomPrompt}
                    onPullRandomPrompt={handlePullRandomPromptInline}
                    onChangeRandomPrompt={handleOpenSavedInspiration}
                    onClearPrompt={handleClearInspirationPrompt}
                  />
                </div>
              )}

            <div
              ref={sheetCardRef}
              className="caderno-sheet-viewport-box"
              style={
                isMobileViewport
                  ? {
                      width: `${mobileSheetMetrics.width}px`,
                      height: `${mobileSheetMetrics.height}px`,
                      position: "relative",
                      flexShrink: 0,
                      transform:
                        mobileCursorOffsetY > 0
                          ? `translateY(-${mobileCursorOffsetY}px)`
                          : undefined,
                    }
                  : sheetScale !== 1
                  ? {
                      width: `${Math.round(JOURNAL_PAGE_WIDTH * sheetScale)}px`,
                      height: `${Math.round(JOURNAL_PAGE_HEIGHT * sheetScale)}px`,
                      position: "relative",
                      flexShrink: 0,
                    }
                  : { width: "100%", maxWidth: `${JOURNAL_PAGE_WIDTH}px` }
              }
            >
              <div
                style={
                  isMobileViewport
                    ? {
                        width: `${JOURNAL_PAGE_WIDTH}px`,
                        height: `${JOURNAL_PAGE_HEIGHT}px`,
                        transform: `scale(${mobileSheetMetrics.scale})`,
                        transformOrigin: "top left",
                      }
                    : sheetScale !== 1
                    ? {
                        width: `${JOURNAL_PAGE_WIDTH}px`,
                        height: `${JOURNAL_PAGE_HEIGHT}px`,
                        transform: `scale(${sheetScale})`,
                        transformOrigin: "top left",
                      }
                    : undefined
                }
              >
                <motion.div
                  ref={journalSheetCanvasRef}
                  key={`${activeNotebookId}-${currentPageIndex}`}
                  className={`writing-sheet-card mode-caderno${
                    isStickerDropOverCanvas ? " is-sticker-drop-active" : ""
                  }`}
                  data-paper-tone={sheetBgId === "nocturne" ? "dark" : "light"}
                  style={
                    {
                      backgroundColor: sheetBgColor,
                      color: inkColor,
                      "--journal-sheet-bg": sheetBgColor,
                    } as React.CSSProperties
                  }
                  onPointerDown={() => {
                    setEditingTextBlockId(null);
                    if (pendingPhotoPreviewRef.current) {
                      selectScrapbookElement({
                        kind: "attachment",
                        id: pendingPhotoPreviewRef.current.attachment.id,
                      });
                    } else {
                      dismissScrapbookCanvasSelection();
                    }
                    if (isMobileViewport && mobileActiveOverlay !== "closed") {
                      closeMobileOverlay();
                    }
                  }}
                  onClick={(e) => {
                    if (!isWritingMode) return;
                    const target = e.target as HTMLElement | null;
                    if (target?.closest("input, textarea, button, a, [contenteditable='true']")) return;
                    const editor = richEditorRef.current;
                    if (!editor) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const isUpperHalf = e.clientY - rect.top < rect.height * 0.45;
                    const pos =
                      !hasMeaningfulJournalText(cadernoConteudo) || isUpperHalf
                        ? 0
                        : cadernoConteudo.length;
                    editor.focus();
                    requestAnimationFrame(() => {
                      richEditorRef.current?.setSelectionRange(pos, pos);
                    });
                  }}
                  initial={{ opacity: 0.9, scale: 0.99 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="caderno-content-inner">
                    {/* Top Decorative Notebook Border (32px, y = 0..32px) */}
                    <div className="journal-sheet-decorative-border is-top" aria-hidden="true">
                      <span className="journal-sheet-border-rule" />
                      <svg
                        className="journal-sheet-border-emblem"
                        width="14"
                        height="10"
                        viewBox="0 0 14 10"
                        fill="none"
                      >
                        <path
                          d="M7 1L10 5L7 9L4 5L7 1Z"
                          stroke="currentColor"
                          strokeWidth="1.1"
                        />
                        <path d="M0 5H3M11 5H14" stroke="currentColor" strokeWidth="1" />
                      </svg>
                      <span className="journal-sheet-border-rule" />
                    </div>

                    {/* Full-Sheet 27-Line Ruled Area: Interactive Rich Editor in Writing Mode; Read-Only Background in Edit Mode */}
                    {isEditStudio ? (
                      <RichJournalTextView
                        className="caderno-rich-readonly"
                        conteudo={cadernoConteudo}
                        richRuns={cadernoRichRuns}
                        fallbackFontId={fontFamilyId}
                      />
                    ) : (
                      <RichJournalEditor
                        ref={richEditorRef}
                        pageKey={`${activeNotebookId}-${currentPageIndex}`}
                        value={cadernoConteudo}
                        runs={cadernoRichRuns}
                        activeFontId={fontFamilyId}
                        placeholder="Write your journal entry here..."
                        ariaLabel="Journal page content"
                        onChangeContent={handleRichContentChange}
                        onOverflow={handleRichOverflow}
                        onSelectionChange={handleRichSelectionChange}
                        onTypingActivity={() => {
                          if (!isMobileViewport) notifyUserTyping();
                        }}
                        onCaretMoveActivity={(resumeFromPause) => {
                          if (!isMobileViewport) notifyCaretMove(resumeFromPause);
                        }}
                        onFocusEditor={() => {
                          if (isMobileViewport) {
                            requestAnimationFrame(() => syncCursorVisibility());
                          }
                        }}
                        onBlurEditor={handleEditorBlurNormalize}
                      />
                    )}

                    {/* Bottom Decorative Notebook Border (32px, y = 788..820px) */}
                    <div className="journal-sheet-decorative-border is-bottom" aria-hidden="true">
                      <span className="journal-sheet-border-rule" />
                      <svg
                        className="journal-sheet-border-emblem"
                        width="14"
                        height="10"
                        viewBox="0 0 14 10"
                        fill="none"
                      >
                        <path
                          d="M7 1L10 5L7 9L4 5L7 1Z"
                          stroke="currentColor"
                          strokeWidth="1.1"
                        />
                        <path d="M0 5H3M11 5H14" stroke="currentColor" strokeWidth="1" />
                      </svg>
                      <span className="journal-sheet-border-rule" />
                    </div>
                  </div>
                  <ScrapbookLayer
                    attachments={currentPageAttachments}
                    pendingAttachment={activePendingAttachment}
                    stickers={currentPageStickers}
                    textBlocks={currentPageTextBlocks}
                    readonly={isWritingMode || isFocusModeActive}
                    sheetScale={isMobileViewport ? mobileSheetMetrics.scale : sheetScale}
                    selectedItem={
                      isWritingMode || isFocusModeActive ? null : selectedScrapbookItem
                    }
                    editingTextBlockId={
                      isWritingMode || isFocusModeActive ? null : editingTextBlockId
                    }
                    onSelectItem={handleSelectCanvasScrapbookItem}
                    onRequestEditTextBlock={setEditingTextBlockId}
                    onChangeAttachments={handleChangePageAttachments}
                    onChangePendingAttachment={handleUpdatePendingAttachment}
                    onCancelPendingAttachment={discardPendingPhotoInternal}
                    onChangeStickers={handleChangePageStickers}
                    onChangeTextBlocks={handleChangePageTextBlocks}
                  />
                  <span
                    className="journal-sheet-page-number"
                    data-testid="journal-sheet-page-number"
                    data-page-number={displayPageNumber}
                    data-editor-mode={desktopEditorMode}
                    aria-label={`Page ${displayPageNumber}`}
                  >
                    {displayPageNumber}
                  </span>
                </motion.div>
              </div>
            </div>

            {isMobileViewport && !isFocusModeActive && (
              <nav
                className="mobile-journal-bottom-nav"
                aria-label="Journal page navigation"
              >
                <button
                  type="button"
                  className="mobile-journal-page-nav-btn"
                  onClick={navegarAnterior}
                  disabled={currentPageIndex === 0}
                  aria-label="Previous page"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                  <span>Previous</span>
                </button>

                <button
                  type="button"
                  className="mobile-journal-page-nav-btn"
                  onClick={navegarProximo}
                  disabled={!podeAvancarPagina}
                  aria-label="Next page"
                >
                  <span>Next</span>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </nav>
            )}

            <button
              type="button"
              className="sheet-nav-arrow sheet-nav-arrow--right"
              onClick={navegarProximo}
              disabled={!podeAvancarPagina}
              title={
                podeAvancarPagina
                  ? "Next page (→)"
                  : "You can advance up to 3 blank pages after a written page. Write something on this page to advance further."
              }
              aria-label="Next page"
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>

          {isEditStudio && pendingPhotoPreview && (
            <div
              className="edit-canvas-preview-bar"
              role="region"
              aria-label="Live photo preview controls"
            >
              <div className="edit-canvas-preview-label">
                <span className="edit-preview-badge">Preview</span>
                <span
                  className="edit-canvas-preview-name"
                  title={pendingPhotoPreview.sourceLabel}
                >
                  {pendingPhotoPreview.sourceLabel}
                </span>
              </div>
              <div className="edit-canvas-preview-btns">
                {(!editDrawerOpen || editStudioTab !== "element") && (
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => {
                      selectScrapbookElement(
                        {
                          kind: "attachment",
                          id: pendingPhotoPreview.attachment.id,
                        },
                        { openInspector: true }
                      );
                    }}
                  >
                    Style
                  </button>
                )}
                <button
                  type="button"
                  className="edit-secondary-btn"
                  onClick={discardPendingPhotoInternal}
                  disabled={committingPendingPhoto}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="edit-primary-btn"
                  onClick={() => {
                    void commitPendingPhotoInternal();
                  }}
                  disabled={committingPendingPhoto}
                >
                  {committingPendingPhoto ? "Adding..." : "Add to Page"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Wing (Writing Mode only — subtle sticky controls & Pro Focus Mode gate) */}
        {!isEditStudio && !isFocusModeActive && (
          <aside
            ref={rightColRef}
            className="writing-right-wing"
            aria-label="Writing mode tools"
          >
            <div className="writing-right-wing-stack">
              {!isGuestMode && (
                <div className="writing-wing-group">
                  <WritingVolumeSwitcher
                    notebooks={notebooks}
                    activeNotebookId={activeNotebookId}
                    isGuestMode={isGuestMode}
                    onSelectNotebook={(nbId) => {
                      const target = notebooks.find((n) => n.id === nbId);
                      if (target) {
                        void selecionarCaderno(target);
                      }
                    }}
                    onCreateNewInShelf={() => {
                      void guardJournalNavigation(() => {
                        router.push("/cover-editor?create=1&from=journal");
                      });
                    }}
                  />
                </div>
              )}

              <div className="writing-wing-group">
                <span className="writing-wing-label">Style &amp; Page</span>
                <WritingStylePopover
                  variant="wing"
                  sheetBgId={sheetBgId}
                  inkColorId={inkColorId}
                  fontFamilyId={fontFamilyId}
                  isMixedFont={isMixedSelectionFont}
                  onSelectPaper={handleSelectPaperStyle}
                  onSelectInk={handleSelectInkStyle}
                  onSelectFont={handleSelectFontStyle}
                />

                {!isGuestMode && (
                  <div className="writing-wing-secondary-row">
                    <button
                      type="button"
                      className={`writing-wing-icon-btn ${cadernoFavoritado ? "is-liked" : ""} ${
                        likePulseActive ? "is-like-just-activated" : ""
                      }`}
                      disabled={togglingLike}
                      onClick={() => {
                        void toggleFavoritoCaderno();
                      }}
                      title={
                        cadernoFavoritado
                          ? "Remove Like from this journal page"
                          : "Like this journal page"
                      }
                      aria-label={
                        cadernoFavoritado
                          ? "Unlike this journal page"
                          : "Like this journal page"
                      }
                      aria-pressed={cadernoFavoritado}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill={cadernoFavoritado ? "currentColor" : "none"}
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                      </svg>
                      <span>{cadernoFavoritado ? "Liked" : "Like"}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="writing-wing-actions">
                {!isGuestMode && (
                  <button
                    type="button"
                    className="focus-mode-trigger-btn writing-wing-focus-btn"
                    onClick={() => {
                      void handleActivateFocusMode();
                    }}
                    disabled={checkingFocusAccess}
                    title={
                      !isPro
                        ? "Focus Mode is a Pro Sender Club benefit"
                        : "Enter distraction-free Focus Mode"
                    }
                    aria-label="Activate Focus Mode"
                  >
                    <EyeIcon className="focus-mode-eye-icon" />
                    <span>{checkingFocusAccess ? "Checking..." : "Focus Mode"}</span>
                    {!isPro && (
                      <span className="writing-pro-badge" aria-label="Pro Sender Club feature">
                        PRO
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  className="writing-wing-view-btn"
                  onClick={handleViewJournal3D}
                  title="Open this journal in the 3D notebook viewer"
                  aria-label="View Journal in 3D"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                  </svg>
                  <span>View</span>
                </button>

                <button
                  type="button"
                  className="writing-wing-view-btn writing-wing-edit-cover-btn"
                  onClick={handleEditCover}
                  title="Edit the cover of this journal"
                  aria-label="Edit Cover"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v20H6.5a2.5 2.5 0 0 1 0-5H19" />
                    <path d="M12 8h4" />
                    <path d="M10 12h6" />
                  </svg>
                  <span>Edit Cover</span>
                </button>

                <button
                  ref={journalWritingSaveRef}
                  type="button"
                  className="sober-save-btn writing-wing-save-btn"
                  onClick={() =>
                    void salvarPagina("journalWritingMode", journalWritingSaveRef)
                  }
                  disabled={salvando}
                  title="Save current page in your active journal"
                >
                  <SaveIcon className="save-btn-icon" />
                  <span>{salvando ? "SAVING..." : "SAVE PAGE"}</span>
                </button>

                {!isGuestMode && autosaveStatus !== "idle" && (
                  <div
                    className={`journal-autosave-status is-${autosaveStatus}`}
                    role={autosaveStatus === "error" ? "alert" : "status"}
                    aria-live="polite"
                  >
                    {autosaveStatus === "saving" && (
                      <>
                        <span className="journal-autosave-dot" aria-hidden="true" />
                        <span>Saving...</span>
                      </>
                    )}
                    {autosaveStatus === "saved" && <span>✓ Saved</span>}
                    {autosaveStatus === "error" && (
                      <>
                        <span>Unable to save —</span>
                        <button
                          type="button"
                          className="journal-autosave-retry-btn"
                          onClick={() => void flushBackendSave()}
                        >
                          Retry
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      {isEditStudio && (
        <div className="edit-studio-floating-save-anchor">
          <button
            ref={journalPageSaveRef}
            type="button"
            className="edit-studio-save-btn"
            onClick={() =>
              void salvarPagina("journalPageEditMode", journalPageSaveRef)
            }
            disabled={salvando}
            title="Save current page in your active journal"
            aria-label="Save Page"
          >
            <SaveIcon className="edit-studio-save-btn__icon" />
            <span>{salvando ? "Saving..." : "Save Page"}</span>
          </button>
        </div>
      )}

      {/* Paper & Ink Customization Modal */}
      <PaperInkModal
        isOpen={customMenuOpen}
        onClose={() => setCustomMenuOpen(false)}
        sheetBgId={sheetBgId}
        sheetBgColor={sheetBgColor}
        inkColorId={inkColorId}
        inkColor={inkColor}
        fontFamilyId={fontFamilyId}
        isMixedFont={isMixedSelectionFont}
        onSelectPaper={handleSelectPaperStyle}
        onSelectInk={handleSelectInkStyle}
        onSelectFont={handleSelectFontStyle}
      />

      {/* Journal Volumes Drawer */}
      <AnimatePresence>
        {notebookDrawerOpen && (
          <div
            className="notebook-drawer-backdrop"
            onClick={() => {
              setNotebookDrawerOpen(false);
              setCadernoPromptNotice(null);
              setNewNotebookNameError(null);
              setPendingSaveAfterCreation(false);
              setRenamingNotebookId(null);
            }}
          >
            <motion.div
              className="notebook-drawer-sheet"
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.92, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 15 }}
            >
              <button
                type="button"
                className="drawer-close-btn"
                onClick={() => {
                  setNotebookDrawerOpen(false);
                  setCadernoPromptNotice(null);
                  setNewNotebookNameError(null);
                  setPendingSaveAfterCreation(false);
                  setRenamingNotebookId(null);
                }}
                title="Close"
              >
                ✕
              </button>
              <h3 className="drawer-title">Your Journals</h3>
              <p className="drawer-subtitle">
                Select an existing journal to continue writing or bind a new leather volume.
                <br />
                <span
                  style={{
                    display: "inline-block",
                    marginTop: "4px",
                    fontSize: "11px",
                    letterSpacing: "0.06em",
                    color: "#8a6b2d",
                    fontWeight: 700,
                    textTransform: "uppercase",
                  }}
                >
                  Quota: {notebooks.length}/{isPro ? 10 : 3} journals (
                  {isPro ? "Premium Plan" : "Standard Plan"})
                </span>
              </p>

              {cadernoPromptNotice && (
                <div className="drawer-mandatory-alert">
                  <span className="drawer-alert-icon">!</span>
                  <div className="drawer-alert-body">
                    <strong>{notebooks.length >= (isPro ? 10 : 3) ? "Plan Limit Reached:" : "Journal Notice:"}</strong>
                    <span>{cadernoPromptNotice}</span>
                    {!isPro && notebooks.length >= 3 && (
                      <div style={{ marginTop: "8px" }}>
                        <Link
                          href="/clube-pro"
                          className="stamp-button compact"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            background: "var(--color-red-sands, #ad5b30)",
                            color: "#fcfbf7",
                            textDecoration: "none",
                          }}
                        >
                          Upgrade to Pro Club (up to 10 journals) →
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="notebooks-list">
                {notebooks.length === 0 ? (
                  <div className="drawer-empty-state-hint">
                    <span className="empty-hint-title">Your story begins here.</span>
                    <p className="empty-hint-text">
                      Name your volume below and choose a leather cover to create your first journal.
                    </p>
                  </div>
                ) : (
                  notebooks.map((nb) => {
                    const theme = getNotebookTheme(nb.corCapa);
                    const totalPags = filterWrittenPages(nb.paginas).length;
                    const isRenaming = renamingNotebookId === nb.id;

  return (
                      <div
                        key={nb.id}
                        className={`notebook-item-card ${
                          activeNotebook?.id === nb.id ? "is-active" : ""
                        }`}
                        onClick={() => {
                          if (!isRenaming) selecionarCaderno(nb);
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          <div
                            className="notebook-item-mini-swatch"
                            style={{
                              background: theme.cardGradient,
                              borderLeft: `3px solid ${theme.shelfSpine2}`,
                            }}
                          >
                            <div
                              className="mini-swatch-ribbon"
                              style={{ backgroundColor: theme.ribbonColor }}
                            />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            {isRenaming ? (
                              <div
                                style={{ display: "flex", gap: "6px", alignItems: "center" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  className="new-notebook-input"
                                  style={{ padding: "4px 8px", fontSize: "13px" }}
                                  value={renameDraftValue}
                                  onChange={(e) => setRenameDraftValue(e.target.value)}
                                  maxLength={50}
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      confirmarRenomearCaderno(nb.id);
                                    } else if (e.key === "Escape") {
                                      setRenamingNotebookId(null);
                                    }
                                  }}
                                />
                                <button
                                  type="button"
                                  className="stamp-button compact"
                                  onClick={() => confirmarRenomearCaderno(nb.id)}
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="notebook-item-name">{nb.nome}</span>
                                <div className="notebook-item-count">
                                  {totalPags}{" "}
                                  {totalPags === 1 ? "page written" : "pages written"}
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {!isRenaming && (
                          <div
                            style={{ display: "flex", alignItems: "center", gap: "8px" }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="stamp-button compact"
                              style={{ padding: "3px 8px", fontSize: "9px" }}
                              onClick={() => {
                                if (isGuestMode) {
                                  playPaperSound();
                                  openGuestPrompt("notebook-manage");
                                  return;
                                }
                                setRenamingNotebookId(nb.id);
                                setRenameDraftValue(nb.nome);
                              }}
                              title="Rename this journal"
                            >
                              Rename
                            </button>
                            {activeNotebook?.id === nb.id && (
                              <span
                                style={{
                                  color: "var(--color-pollen, #cfa96f)",
                                  fontWeight: 700,
                                  fontSize: "11px",
                                }}
                              >
                                ✓ Active
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="new-notebook-form">
                <button
                  type="button"
                  className="new-notebook-btn"
                  style={{ marginTop: "6px" }}
                  onClick={() => {
                    playPaperSound();
                    if (isGuestMode) {
                      openGuestPrompt("notebook-manage");
                      return;
                    }
                    const cur = latestStateRef.current;
                    if (
                      !cur.activeNotebook &&
                      (hasMeaningfulJournalText(cur.cadernoConteudo) ||
                        hasMeaningfulJournalText(cur.cadernoTitulo))
                    ) {
                      try {
                        const nowIso = new Date().toISOString();
                        const resolved = resolvePageRuns(
                          cur.cadernoConteudo,
                          cur.cadernoRichRuns,
                          cur.fontFamilyId
                        );
                        const { conteudo: cleanText, richRuns: cleanRuns } =
                          normalizeRichRunsForStorage(resolved, cur.fontFamilyId);
                        window.sessionStorage.setItem(
                          "entre-cartas:pending-first-page-draft",
                          JSON.stringify({
                            id: "pag-" + Date.now(),
                            titulo:
                              cur.cadernoTitulo.trim() ||
                              `Memory of ${dataFormatada || "Today"}`,
                            conteudo: cleanText,
                            richRuns: cleanRuns,
                            dataFormatada: dataFormatada || "Today",
                            favoritado: cur.cadernoFavoritado,
                            criadoEm: nowIso,
                            atualizadoEm: nowIso,
                            tipoPapel: cur.sheetBgId,
                            corTinta: cur.inkColorId,
                            fonte: cur.fontFamilyId,
                          })
                        );
                      } catch {}
                    }
                    setNotebookDrawerOpen(false);
                    void guardJournalNavigation(() => {
                      router.push("/cover-editor?create=1&from=journal");
                    });
                  }}
                >
                  + Create New Journal
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Writing Inspiration Selector Modal (FlipCard + 100 Prompts) */}
      <PullInspirationModal
        isOpen={inspiracaoModal}
        candidatePrompt={candidatePrompt}
        savedPromptId={selectedRandomPromptId}
        onClose={() => setInspiracaoModal(false)}
        onPullAnother={handlePullAnotherPrompt}
        onKeepPrompt={handleKeepPromptAndWrite}
      />

      {/* Toast Feedback */}
      <AnimatePresence>
        {mensagemSucesso && (
          <motion.div
            className="journal-feedback-toast"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <Sticker>{mensagemSucesso}</Sticker>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Save Failure Warning Modal */}
      <AnimatePresence>
        {navFailureModalOpen && (
          <div
            className="delete-notebook-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="journal-save-warning-title"
          >
            <motion.div
              className="delete-notebook-modal-sheet journal-save-warning-modal"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.18 }}
            >
              <div className="delete-modal-warning-header">
                <span className="delete-modal-icon" aria-hidden="true">
                  !
                </span>
                <h3
                  id="journal-save-warning-title"
                  className="delete-modal-title"
                >
                  Unable to Save Latest Changes
                </h3>
              </div>

              <div className="delete-modal-body">
                <p className="delete-modal-notice-text">
                  Your latest journal changes could not be saved before{" "}
                  {navFailureContextLabel}. Your writing is still safe in the
                  editor.
                </p>
                {saveErrorMessage && (
                  <div className="delete-modal-danger-box">
                    <strong>Details:</strong>
                    <p>{saveErrorMessage}</p>
                  </div>
                )}
              </div>

              <div className="delete-modal-actions">
                <button
                  type="button"
                  className="delete-modal-cancel-btn"
                  onClick={handleStayInEditor}
                  disabled={retryingNavSave}
                >
                  Stay in the editor
                </button>
                <button
                  type="button"
                  className="journal-save-retry-modal-btn"
                  onClick={() => void handleRetryNavSave()}
                  disabled={retryingNavSave}
                >
                  {retryingNavSave ? "Retrying..." : "Retry saving"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sticker Catalog Drawer */}
      <StickerCatalogDrawer
        open={stickerDrawerOpen}
        isGuestMode={isGuestMode}
        onClose={() => setStickerDrawerOpen(false)}
        onSelectSticker={handleInsertSticker}
      />

      {/* Photo Upload Modal (Authenticated Users) */}
      <PhotoUploadModal
        open={photoModalOpen}
        notebookId={activeNotebookId}
        nextZIndex={getNextScrapbookZIndex()}
        onClose={() => setPhotoModalOpen(false)}
        onInsertAttachment={handleInsertAttachment}
      />

      {/* Guest Photo Upload Restriction Modal (Portal-centered in viewport) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {guestPhotoNoticeOpen && (
              <motion.div
                className="guest-photo-notice-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setGuestPhotoNoticeOpen(false)}
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="guest-photo-notice-title"
                  className="guest-photo-notice-card"
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.97 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <h3 id="guest-photo-notice-title" className="guest-photo-notice-title">
                    Account Required for Photo Uploads
                  </h3>
                  <p className="guest-photo-notice-desc">
                    In guest mode, you can freely write and decorate pages with predefined vintage
                    stickers in temporary memory. Sign in or create a free account to upload personal
                    photographs and save your scrapbook journal permanently.
                  </p>
                  <div className="guest-photo-notice-actions">
                    <button
                      type="button"
                      onClick={() => setGuestPhotoNoticeOpen(false)}
                      className="guest-photo-notice-btn-secondary"
                    >
                      Continue as Guest
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGuestPhotoNoticeOpen(false);
                        openGuestPrompt("save");
                      }}
                      className="guest-photo-notice-btn-primary"
                    >
                      Sign In / Create Account
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Mobile-First Contextual Overlays (Writing Mode <= 768px only) */}
      {isMobileViewport && !isFocusModeActive && !isEditStudio && (
        <MobileJournalOverlays
          activeOverlay={mobileActiveOverlay}
          onCloseOverlay={closeMobileOverlay}
          activeNotebookName={activeNotebook?.nome || "Personal Journal"}
          activeNotebookColor={activeNotebook?.corCapa}
          activeNotebookUpdated={
            activeNotebook ? getNotebookDates(activeNotebook).updated : "Active Volume"
          }
          currentPageIndex={currentPageIndex}
          totalPages={cadernoPaginas.length}
          canAdvancePage={podeAvancarPagina}
          onPrevPage={navegarAnterior}
          onNextPage={navegarProximo}
          onOpenVolumes={() => {
            if (isGuestMode) {
              playPaperSound();
              openGuestPrompt("notebook-open");
              return;
            }
            setCadernoPromptNotice(null);
            setNotebookDrawerOpen(true);
            playPaperSound();
          }}
          onOpenPaperInk={() => {
            playPaperSound();
            setCustomMenuOpen(true);
          }}
          onOpenStickers={() => {
            playPaperSound();
            setStickerDrawerOpen(true);
          }}
          onOpenPhotos={() => {
            handleOpenPhotoUpload();
          }}
          onSavePage={() => {
            void salvarPagina();
          }}
          saving={salvando}
          autosaveStatus={autosaveStatus}
          onNavigate={handleMobileNavigate}
          editorMode={desktopEditorMode}
          onSwitchEditorMode={handleSwitchDesktopMode}
          onViewJournal3D={handleViewJournal3D}
          onEditCover={handleEditCover}
          onPullInspiration={sortearInspiracao}
          onToggleLikePage={
            isGuestMode
              ? undefined
              : () => {
                  void toggleFavoritoCaderno();
                }
          }
          isTogglingLike={togglingLike}
          isPageLiked={cadernoFavoritado}
          isGuestMode={isGuestMode}
        />
      )}

      {/* Pending Live Photo Preview Resolution Modal */}
      <AnimatePresence>
        {pendingPreviewDecision && (
          <motion.div
            className="drawer-backdrop edit-decision-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (committingPendingPhoto) return;
              pendingPreviewDecision.onStay?.();
              setPendingPreviewDecision(null);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-decision-title"
              className="edit-decision-card"
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="edit-preview-badge">Unconfirmed Photo Preview</span>
              <h3 id="edit-decision-title" className="edit-decision-title">
                {pendingPreviewDecision.title}
              </h3>
              <p className="edit-decision-desc">{pendingPreviewDecision.description}</p>
              <div className="edit-decision-actions">
                <button
                  type="button"
                  className="edit-primary-btn"
                  disabled={committingPendingPhoto}
                  onClick={() => void pendingPreviewDecision.onAfterConfirm()}
                >
                  {committingPendingPhoto ? "Adding..." : pendingPreviewDecision.confirmLabel}
                </button>
                <button
                  type="button"
                  className="edit-danger-btn"
                  disabled={committingPendingPhoto}
                  onClick={() => void pendingPreviewDecision.onAfterDiscard()}
                >
                  {pendingPreviewDecision.discardLabel}
                </button>
                <button
                  type="button"
                  className="edit-secondary-btn"
                  disabled={committingPendingPhoto}
                  onClick={() => {
                    pendingPreviewDecision.onStay?.();
                    setPendingPreviewDecision(null);
                  }}
                >
                  {pendingPreviewDecision.stayLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Account Required Prompt for Guest Save & Notebook Restrictions */}
      <GuestSavePromptModal
        isOpen={guestPromptOpen}
        onClose={() => setGuestPromptOpen(false)}
        variant={guestPromptVariant}
      />

      {/* Pro Sender Club Upgrade Modal for Premium Focus Mode */}
      <AnimatePresence>
        {focusUpgradeModalOpen && (
          <motion.div
            className="drawer-backdrop focus-upgrade-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFocusUpgradeModalOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="focus-upgrade-title"
              className="focus-upgrade-card"
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="focus-upgrade-kicker">PRO SENDER CLUB EXCLUSIVE</span>
              <h3 id="focus-upgrade-title" className="focus-upgrade-title">
                Distraction-Free Focus Mode
              </h3>
              <p className="focus-upgrade-desc">
                {isGuestMode
                  ? "Sign in with a Pro Sender Club membership to unlock full-screen Focus Mode, an enlarged distraction-free writing canvas, and expanded notebook quotas."
                  : "Focus Mode immerses you in an enlarged darkroom writing canvas with your active prompt by your side. Upgrade to the Pro Sender Club to unlock Focus Mode, 10 journals, 10 correspondence folders, and 30 saved letters."}
              </p>

              <div className="focus-upgrade-actions">
                <Link
                  href="/clube-pro"
                  className="focus-upgrade-primary-btn"
                  onClick={() => setFocusUpgradeModalOpen(false)}
                >
                  Upgrade to Pro Club
                </Link>
                {isGuestMode && (
                  <Link
                    href="/login"
                    className="focus-upgrade-secondary-btn"
                    onClick={() => setFocusUpgradeModalOpen(false)}
                  >
                    Sign In
                  </Link>
                )}
                <button
                  type="button"
                  className="focus-upgrade-dismiss-btn"
                  onClick={() => setFocusUpgradeModalOpen(false)}
                >
                  Continue Writing
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>

    {/* Subtle Between Letters transition veil between Edit Mode and Writing Mode */}
    {modeTransition.phase !== "idle" && (
      <div
        className={`journal-mode-transition-veil ${
          modeTransition.phase === "out" ? "is-entering" : "is-exiting"
        }`}
        role="status"
        aria-live="polite"
        aria-label={
          modeTransition.targetMode === "writing"
            ? "Switching to Writing Mode"
            : "Switching to Edit Mode"
        }
      >
        <div className="journal-mode-transition-brand">
          <BetweenLettersSealIcon className="journal-mode-transition-seal" />
          <div className="journal-mode-transition-copy">
            <span className="journal-mode-transition-wordmark">between letters</span>
            <span className="journal-mode-transition-mode">
              {modeTransition.targetMode === "writing" ? "Writing Mode" : "Edit Mode"}
            </span>
          </div>
        </div>
      </div>
    )}
    {stickerDragPreview}
    </>
  );
}
