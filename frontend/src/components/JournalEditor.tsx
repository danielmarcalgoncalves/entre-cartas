"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Tape, Sticker } from "@/components/paper-kit";
import PullInspirationModal from "@/components/journal/PullInspirationModal";
import { getPromptById, getRandomPrompt, type JournalPrompt } from "@/lib/prompts";
import { useAuth } from "@/hooks/useAuth";
import { useGuestDemo } from "@/hooks/useGuestDemo";
import { api } from "@/services/api";
import GuestSavePromptModal, { type GuestPromptVariant } from "@/components/GuestSavePromptModal";
import {
  guardJournalNavigation,
  registerJournalNavigationGuard,
} from "@/lib/journal-navigation-guard";
import {
  type JournalAttachment,
  type JournalSticker,
} from "@/lib/journal-storage";
import {
  ScrapbookLayer,
  type SelectedScrapbookItem,
} from "@/components/journal/ScrapbookLayer";
import { ScrapbookInspectorPanel } from "@/components/journal/ScrapbookInspectorPanel";
import { StickerCatalogDrawer } from "@/components/journal/StickerCatalogDrawer";
import { PhotoUploadModal } from "@/components/journal/PhotoUploadModal";
import PaperInkModal from "@/components/journal/PaperInkModal";
import MobileJournalOverlays from "@/components/journal/MobileJournalOverlays";
import { BetweenLettersSealIcon } from "@/components/auth/AuthSessionLoadingScreen";
import JournalEditSidebar, {
  type EditStudioTab,
  type PhotoPreviewCandidate,
} from "@/components/journal/edit-studio/JournalEditSidebar";
import { useMobileJournalGestures } from "@/components/journal/useMobileJournalGestures";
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
  filterWrittenPages,
  getFontFamilyById,
  getInkColorById,
  getNotebookDates,
  getNotebookTheme,
  getPaperColorById,
  loadSelectedPromptIdForContext,
  loadUserNotebooks,
  normalizeNotebookPageForStorage,
  playPaperSound,
  renameUserNotebook,
  saveAllNotebooks,
  saveSelectedPromptIdForContext,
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

interface VisualLineSegment {
  start: number;
  end: number;
  text: string;
}

/**
 * Computes wrapped visual lines with their exact character offsets in `text`.
 */
function getVisualLinesForTextarea(
  text: string,
  maxWidth: number,
  ctx: CanvasRenderingContext2D
): VisualLineSegment[] {
  const result: VisualLineSegment[] = [];
  const paragraphs = text.split("\n");
  let offset = 0;

  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    if (para.length === 0) {
      result.push({ start: offset, end: offset, text: "" });
      offset += 1;
      continue;
    }

    const tokens = para.match(/\S+|\s+/g) || [para];
    let lineStart = offset;
    let lineText = "";

    for (const token of tokens) {
      const candidate = lineText + token;
      if (lineText.length > 0 && ctx.measureText(candidate).width > maxWidth) {
        result.push({
          start: lineStart,
          end: lineStart + lineText.length,
          text: lineText,
        });
        lineStart += lineText.length;
        lineText = token;
      } else {
        lineText = candidate;
      }

      // Break single oversized token across lines if wider than the sheet
      while (ctx.measureText(lineText).width > maxWidth && lineText.length > 1) {
        let cut = lineText.length - 1;
        while (cut > 1 && ctx.measureText(lineText.slice(0, cut)).width > maxWidth) {
          cut--;
        }
        const part = lineText.slice(0, cut);
        result.push({
          start: lineStart,
          end: lineStart + part.length,
          text: part,
        });
        lineStart += part.length;
        lineText = lineText.slice(cut);
      }
    }

    result.push({
      start: lineStart,
      end: lineStart + lineText.length,
      text: lineText,
    });
    offset += para.length + 1;
  }

  return result;
}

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
  });
}

function getPageFullPersistenceSignature(page: NotebookPage): string {
  return JSON.stringify({
    titulo: (page.titulo || "").trim(),
    conteudo: normalizeJournalContentForStorage(page.conteudo || ""),
    favoritado: Boolean(page.favoritado),
    tipoPapel: page.tipoPapel || "",
    corTinta: page.corTinta || "",
    fonte: page.fonte || "",
    polaroid: (page as any).polaroid_url || "",
    polaroidLegenda: (page as any).polaroid_legenda || "",
    attachments: page.attachments || [],
    stickers: page.stickers || [],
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

  // Scrapbook studio state
  const [stickerDrawerOpen, setStickerDrawerOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [guestPhotoNoticeOpen, setGuestPhotoNoticeOpen] = useState(false);
  const [selectedScrapbookItem, setSelectedScrapbookItem] = useState<SelectedScrapbookItem>(null);
  const [scrapbookUndoStack, setScrapbookUndoStack] = useState<
    Array<{ attachments: JournalAttachment[]; stickers: JournalSticker[] }>
  >([]);
  const [scrapbookRedoStack, setScrapbookRedoStack] = useState<
    Array<{ attachments: JournalAttachment[]; stickers: JournalSticker[] }>
  >([]);
  const lastCommittedScrapbookRef = useRef<{
    attachments: JournalAttachment[];
    stickers: JournalSticker[];
  } | null>(null);

  const openGuestPrompt = (variant: GuestPromptVariant) => {
    setGuestPromptVariant(variant);
    setGuestPromptOpen(true);
  };

  // Focus Mode
  const [modoFoco, setModoFoco] = useState(false);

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

  // Inspiration & Like Modals (100 prompts backed by prompts.json)
  const [inspiracaoModal, setInspiracaoModal] = useState(false);
  const [likeModalOpen, setLikeModalOpen] = useState(false);
  const [selectedPromptId, setSelectedPromptId] = useState<number | null>(null);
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const newNotebookInputRef = useRef<HTMLInputElement>(null);
  const leftColRef = useRef<HTMLDivElement>(null);
  const rightColRef = useRef<HTMLElement>(null);
  const sheetCardRef = useRef<HTMLDivElement>(null);

  // Dedicated mobile-first Journal state (<= 768px) and unified Edit / Writing Mode
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [desktopEditorMode, setDesktopEditorMode] = useState<"edit" | "writing">("edit");
  const [editStudioTab, setEditStudioTab] = useState<EditStudioTab>("photos");
  const [editDrawerOpen, setEditDrawerOpen] = useState<boolean>(true);
  const editCanvasStageRef = useRef<HTMLDivElement>(null);
  const prevSelectedScrapbookKeyRef = useRef<string | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const isWritingMode = desktopEditorMode === "writing";
  const isEditStudio = !isWritingMode && !modoFoco;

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
  const selectedPrompt =
    selectedPromptId !== null ? getPromptById(selectedPromptId) : null;
  const showPersistentPromptCard =
    isWritingMode &&
    !modoFoco &&
    !selectedScrapbookItem &&
    !photoModalOpen &&
    !stickerDrawerOpen &&
    Boolean(selectedPrompt);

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

  useEffect(() => {
    const nextKey = selectedScrapbookItem
      ? `${selectedScrapbookItem.kind}:${selectedScrapbookItem.id}`
      : null;
    if (nextKey && nextKey !== prevSelectedScrapbookKeyRef.current && isEditStudio) {
      setEditStudioTab("element");
      if (typeof window !== "undefined" && window.innerWidth > 1024) {
        setEditDrawerOpen(true);
      }
    }
    prevSelectedScrapbookKeyRef.current = nextKey;
  }, [selectedScrapbookItem, isEditStudio]);

  // Preserve identical canonical 580x820 sheet layout via proportional scaling
  useEffect(() => {
    const updateSheetScale = () => {
      const vw = window.innerWidth;
      const stageWidth = editCanvasStageRef.current?.clientWidth || vw;
      const availableWidth = isEditStudio
        ? Math.max(240, stageWidth - 112)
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
    if (typeof ResizeObserver !== "undefined" && editCanvasStageRef.current) {
      ro = new ResizeObserver(updateSheetScale);
      ro.observe(editCanvasStageRef.current);
    }
    window.addEventListener("resize", updateSheetScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateSheetScale);
    };
  }, [isEditStudio, editDrawerOpen]);

  // Desktop scroll-following for Left and Right side elements, clamped strictly to the 580x820 sheet bottom boundary
  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncSideRailsWithScroll = () => {
      const leftEl = leftColRef.current;
      const rightEl = rightColRef.current;
      const sheetEl = sheetCardRef.current;
      if (!leftEl || !rightEl || !sheetEl) return;

      if (isMobileViewport || modoFoco || window.innerWidth <= (isWritingMode ? 979 : 1210)) {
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

      leftEl.style.transform = isWritingMode
        ? `translate3d(-14px, ${leftY}px, 0)`
        : `translate3d(0, ${leftY}px, 0)`;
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
  }, [isMobileViewport, modoFoco, isWritingMode, selectedScrapbookItem, currentPageIndex, selectedPromptId]);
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
    document.body.classList.toggle("mobile-journal-active", isMobileViewport);
    return () => {
      document.body.classList.remove("mobile-journal-active");
    };
  }, [isMobileViewport]);

  const {
    activeOverlay: mobileActiveOverlay,
    closeOverlay: closeMobileOverlay,
    cursorOffsetY: mobileCursorOffsetY,
    syncCursorVisibility,
    gestureHandlers: mobileGestureHandlers,
  } = useMobileJournalGestures({
    enabled: isMobileViewport && !modoFoco,
    isMediaSelected: Boolean(selectedScrapbookItem),
    textareaRef,
    titleInputRef,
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

  // Sync active inspiration prompt ID with the current Journal / page context
  useEffect(() => {
    if (authLoading) return;
    const curPage = latestStateRef.current.cadernoPaginas[currentPageIndex];
    const pagePrompt = getPromptById(curPage?.inspirationPromptId);
    if (pagePrompt) {
      setSelectedPromptId(pagePrompt.id);
      return;
    }
    if (isGuestMode) {
      const guestPrompt = getPromptById(guestSelectedPromptId);
      setSelectedPromptId(guestPrompt ? guestPrompt.id : null);
      return;
    }
    setSelectedPromptId(loadSelectedPromptIdForContext(user?.id, activeNotebookId));
  }, [
    authLoading,
    isGuestMode,
    user?.id,
    activeNotebookId,
    currentPageIndex,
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

  // Exit Focus Mode on Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && modoFoco) {
        setModoFoco(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modoFoco]);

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
    let urlPageIndex: number | null = null;
    let shouldOpenCreate = false;

    if (typeof window !== "undefined") {
      try {
        const params = new URLSearchParams(window.location.search);
        urlNotebookId = params.get("notebook");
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
      setNotebookDrawerOpen(true);
    }

    const currentId = activeNotebookIdRef.current;
    const notebookAindaExiste = userOnlyNotebooks.some((n: Notebook) => n.id === currentId);
    const shouldApplyUrlNotebook =
      Boolean(urlNotebookId) && appliedUrlNotebookRef.current !== urlNotebookId;

    if (!hasInitialLoadedRef.current || !notebookAindaExiste || shouldApplyUrlNotebook) {
      hasInitialLoadedRef.current = true;
      if (urlNotebookId) {
        appliedUrlNotebookRef.current = urlNotebookId;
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
        const writtenPages =
          paginasEscritas.length > 0 ? paginasEscritas : [createBlankPage()];

        const desiredIdx = urlPageIndex ?? savedPageIdx ?? 0;
        const safeIdx =
          desiredIdx >= 0 && desiredIdx < writtenPages.length ? desiredIdx : 0;

        setCadernoPaginas(writtenPages);
        setCurrentPageIndex(safeIdx);
        setCadernoTitulo(writtenPages[safeIdx]?.titulo || "");
        setCadernoConteudo(writtenPages[safeIdx]?.conteudo || "");
        setCadernoFavoritado(Boolean(writtenPages[safeIdx]?.favoritado));
        applyPageFormatting(writtenPages[safeIdx]);
      } else {
        setActiveNotebookId("");
        const initialPage = createBlankPage();
        setCadernoPaginas([initialPage]);
        setCurrentPageIndex(0);
        setCadernoTitulo("");
        setCadernoConteudo("");
        setCadernoFavoritado(false);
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
      setCadernoFavoritado(false);
      setSelectedPromptId(null);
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
    cadernoFavoritado,
    sheetBgId,
    inkColorId,
    fontFamilyId,
    selectedPromptId,
  });
  latestStateRef.current = {
    user,
    isGuestMode,
    activeNotebook,
    cadernoPaginas,
    currentPageIndex,
    cadernoTitulo,
    cadernoConteudo,
    cadernoFavoritado,
    sheetBgId,
    inkColorId,
    fontFamilyId,
    selectedPromptId,
  };

  const getMergedPagesSnapshot = useCallback(
    (overridePages?: NotebookPage[]): NotebookPage[] => {
      const s = latestStateRef.current;
      const basePages = overridePages ? [...overridePages] : [...s.cadernoPaginas];
      if (!overridePages && basePages[s.currentPageIndex]) {
        const resolvedPromptId =
          basePages[s.currentPageIndex].inspirationPromptId ?? s.selectedPromptId ?? undefined;
        basePages[s.currentPageIndex] = {
          ...basePages[s.currentPageIndex],
          titulo: s.cadernoTitulo,
          conteudo: s.cadernoConteudo,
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
            setSaveErrorMessage(null);
            return true;
          } catch (err: any) {
            const msg =
              err?.message || "Unable to save your latest journal changes to the server.";
            setAutosaveStatus("error");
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
          if (textareaRef.current) {
            textareaRef.current.focus();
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
    customStyle?: { tipoPapel?: string; corTinta?: string; fonte?: string }
  ) => {
    const cur = latestStateRef.current;
    const textoSalvar = novoTexto !== undefined ? novoTexto : cur.cadernoConteudo;
    const tituloSalvar = novoTitulo !== undefined ? novoTitulo : cur.cadernoTitulo;
    const favSalvar = novoFav !== undefined ? novoFav : cur.cadernoFavoritado;

    const nextPages = [...cur.cadernoPaginas];
    if (nextPages[cur.currentPageIndex]) {
      const resolvedPromptId =
        nextPages[cur.currentPageIndex].inspirationPromptId ?? cur.selectedPromptId ?? undefined;
      nextPages[cur.currentPageIndex] = {
        ...nextPages[cur.currentPageIndex],
        titulo: tituloSalvar,
        conteudo: textoSalvar,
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
        (pag.stickers && pag.stickers.length > 0);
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
    setSelectedScrapbookItem(null);
    setScrapbookUndoStack([]);
    setScrapbookRedoStack([]);
    lastCommittedScrapbookRef.current = null;
  };

  const currentPageObj = cadernoPaginas[currentPageIndex];
  const currentPageAttachments = currentPageObj?.attachments ?? [];
  const currentPageStickers = currentPageObj?.stickers ?? [];

  const getNextScrapbookZIndex = (
    attachmentsList: JournalAttachment[] = currentPageAttachments,
    stickersList: JournalSticker[] = currentPageStickers
  ) => {
    const maxAttachmentZ = attachmentsList.reduce((max, item) => Math.max(max, item.zIndex || 1), 0);
    const maxStickerZ = stickersList.reduce((max, item) => Math.max(max, item.zIndex || 1), 0);
    return Math.max(1, maxAttachmentZ, maxStickerZ) + 1;
  };

  const applyCurrentPageScrapbook = (
    nextAttachments: JournalAttachment[],
    nextStickers: JournalSticker[],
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
      };
      setScrapbookUndoStack((prev) => [...prev.slice(-24), baseline]);
      setScrapbookRedoStack([]);
      lastCommittedScrapbookRef.current = null;
    } else if (!commit && !lastCommittedScrapbookRef.current) {
      lastCommittedScrapbookRef.current = {
        attachments: existing.attachments ?? [],
        stickers: existing.stickers ?? [],
      };
    }

    nextPages[cur.currentPageIndex] = {
      ...existing,
      titulo: cur.cadernoTitulo,
      conteudo: cur.cadernoConteudo,
      favoritado: cur.cadernoFavoritado,
      atualizadoEm: new Date().toISOString(),
      tipoPapel: cur.sheetBgId,
      corTinta: cur.inkColorId,
      fonte: cur.fontFamilyId,
      attachments: nextAttachments,
      stickers: nextStickers,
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
        : curPage?.stickers?.some((s) => s.id === prevSel.id));
    setSelectedScrapbookItem(prevStillExists ? prevSel : null);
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

      applyCurrentPageScrapbook([...existingAttachments, finalAttachment], existingStickers, {
        commit: true,
      });

      if (draft.objectUrlToRevoke) {
        const urlToClean = draft.objectUrlToRevoke;
        setTimeout(() => URL.revokeObjectURL(urlToClean), 250);
      }

      pendingPhotoPreviewRef.current = null;
      setPendingPhotoPreview(null);
      setSelectedScrapbookItem({ kind: "attachment", id: finalAttachment.id });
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
      const offset = (existingAttachments.length % 4) * 20;
      const placedDraft: JournalAttachment = {
        ...candidate.attachment,
        x: Math.min(340, 120 + offset),
        y: Math.min(520, 140 + offset),
        zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers),
      };
      setPendingPhotoError(null);
      setPendingPhotoPreview({
        attachment: placedDraft,
        pendingFile: candidate.pendingFile ?? null,
        objectUrlToRevoke: candidate.objectUrlToRevoke ?? null,
        sourceLabel: candidate.sourceLabel,
        previousSelection,
      });
      setSelectedScrapbookItem({ kind: "attachment", id: placedDraft.id });
      setEditStudioTab("element");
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
      activatePhotoPreview(candidate, selectedScrapbookItem);
    },
    [activatePhotoPreview, guardPendingPhotoPreview, selectedScrapbookItem]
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
          confirmLabel: "Add to Page & View 3D",
          discardLabel: "Discard Preview & View 3D",
          stayLabel: "Keep Previewing",
        },
        proceedTo3D
      );
      return;
    }

    proceedTo3D();
  }, [activeNotebookId, guardPendingPhotoPreview, router]);

  const handleChangePageAttachments = (nextAttachments: JournalAttachment[], commit = true) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    applyCurrentPageScrapbook(nextAttachments, curPage?.stickers ?? [], { commit });
  };

  const handleChangePageStickers = (nextStickers: JournalSticker[], commit = true) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    applyCurrentPageScrapbook(curPage?.attachments ?? [], nextStickers, { commit });
  };

  const handleInsertSticker = (def: StickerDefinition) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const existingAttachments = curPage?.attachments ?? [];
    const existingStickers = curPage?.stickers ?? [];
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `stk_${crypto.randomUUID()}`
        : `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const offset = (existingStickers.length % 5) * 18;
    const newSticker: JournalSticker = {
      id,
      stickerId: def.id,
      x: 210 + offset,
      y: 190 + offset,
      scale: 1,
      rotation: (existingStickers.length % 3 - 1) * 4,
      zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers),
    };
    applyCurrentPageScrapbook(existingAttachments, [...existingStickers, newSticker], {
      commit: true,
    });
    setSelectedScrapbookItem({ kind: "sticker", id });
    setStickerDrawerOpen(false);
    playPaperSound();
  };

  const handleInsertAttachment = (attachment: JournalAttachment) => {
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const existingAttachments = curPage?.attachments ?? [];
    const existingStickers = curPage?.stickers ?? [];
    const offset = (existingAttachments.length % 4) * 20;
    const placed: JournalAttachment = {
      ...attachment,
      x: Math.min(340, 120 + offset),
      y: Math.min(520, 140 + offset),
      zIndex: getNextScrapbookZIndex(existingAttachments, existingStickers),
    };
    applyCurrentPageScrapbook([...existingAttachments, placed], existingStickers, {
      commit: true,
    });
    setSelectedScrapbookItem({ kind: "attachment", id: placed.id });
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
      },
    ]);
    setScrapbookUndoStack((prev) => prev.slice(0, -1));
    applyCurrentPageScrapbook(previous.attachments, previous.stickers, {
      commit: true,
      recordUndo: false,
    });
    setSelectedScrapbookItem(
      pendingPhotoPreviewRef.current
        ? { kind: "attachment", id: pendingPhotoPreviewRef.current.attachment.id }
        : null
    );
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
      },
    ]);
    setScrapbookRedoStack((prev) => prev.slice(0, -1));
    applyCurrentPageScrapbook(next.attachments, next.stickers, {
      commit: true,
      recordUndo: false,
    });
    setSelectedScrapbookItem(
      pendingPhotoPreviewRef.current
        ? { kind: "attachment", id: pendingPhotoPreviewRef.current.attachment.id }
        : null
    );
  };

  const handleShiftSelectedZIndex = (direction: "forward" | "backward") => {
    if (!selectedScrapbookItem) return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const allZ = [...attachmentsList.map((a) => a.zIndex), ...stickersList.map((s) => s.zIndex)];
    const maxZ = allZ.length > 0 ? Math.max(...allZ) : 1;
    const minZ = allZ.length > 0 ? Math.min(...allZ) : 1;

    if (selectedScrapbookItem.kind === "attachment") {
      const next = attachmentsList.map((item) =>
        item.id === selectedScrapbookItem.id
          ? { ...item, zIndex: direction === "forward" ? maxZ + 1 : Math.max(1, minZ - 1) }
          : item
      );
      applyCurrentPageScrapbook(next, stickersList, { commit: true });
    } else {
      const next = stickersList.map((item) =>
        item.id === selectedScrapbookItem.id
          ? { ...item, zIndex: direction === "forward" ? maxZ + 1 : Math.max(1, minZ - 1) }
          : item
      );
      applyCurrentPageScrapbook(attachmentsList, next, { commit: true });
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
    if (!selectedScrapbookItem || selectedScrapbookItem.kind !== "attachment") return;
    const draft = pendingPhotoPreviewRef.current;
    if (draft && draft.attachment.id === selectedScrapbookItem.id) {
      setPendingPhotoPreview((prev) =>
        prev && prev.attachment.id === selectedScrapbookItem.id
          ? { ...prev, attachment: { ...prev.attachment, ...patch } }
          : prev
      );
      return;
    }
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const next = attachmentsList.map((item) =>
      item.id === selectedScrapbookItem.id ? { ...item, ...patch } : item
    );
    applyCurrentPageScrapbook(next, stickersList, { commit: true });
  };

  const handleUpdateSelectedSticker = (
    patch: Partial<Pick<JournalSticker, "scale" | "rotation">>
  ) => {
    if (!selectedScrapbookItem || selectedScrapbookItem.kind !== "sticker") return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const next = stickersList.map((item) =>
      item.id === selectedScrapbookItem.id ? { ...item, ...patch } : item
    );
    applyCurrentPageScrapbook(attachmentsList, next, { commit: true });
  };

  const handleDeleteSelectedScrapbookItem = () => {
    if (!selectedScrapbookItem) return;
    if (
      selectedScrapbookItem.kind === "attachment" &&
      pendingPhotoPreviewRef.current?.attachment.id === selectedScrapbookItem.id
    ) {
      discardPendingPhotoInternal();
      return;
    }
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    if (selectedScrapbookItem.kind === "attachment") {
      applyCurrentPageScrapbook(
        attachmentsList.filter((item) => item.id !== selectedScrapbookItem.id),
        stickersList,
        { commit: true }
      );
    } else {
      applyCurrentPageScrapbook(
        attachmentsList,
        stickersList.filter((item) => item.id !== selectedScrapbookItem.id),
        { commit: true }
      );
    }
    setSelectedScrapbookItem(null);
  };

  const handleDuplicateSelectedScrapbookItem = () => {
    if (!selectedScrapbookItem) return;
    const curPage = latestStateRef.current.cadernoPaginas[latestStateRef.current.currentPageIndex];
    const attachmentsList = curPage?.attachments ?? [];
    const stickersList = curPage?.stickers ?? [];
    const nextZ = getNextScrapbookZIndex(attachmentsList, stickersList);

    if (selectedScrapbookItem.kind === "attachment") {
      const source = attachmentsList.find((a) => a.id === selectedScrapbookItem.id);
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
      applyCurrentPageScrapbook([...attachmentsList, cloned], stickersList, {
        commit: true,
      });
      setSelectedScrapbookItem({ kind: "attachment", id: cloned.id });
      playPaperSound();
      return;
    }

    const source = stickersList.find((s) => s.id === selectedScrapbookItem.id);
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
    applyCurrentPageScrapbook(attachmentsList, [...stickersList, cloned], {
      commit: true,
    });
    setSelectedScrapbookItem({ kind: "sticker", id: cloned.id });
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
    selectedScrapbookItem?.kind === "attachment"
      ? activePendingAttachment && activePendingAttachment.id === selectedScrapbookItem.id
        ? activePendingAttachment
        : currentPageAttachments.find((a) => a.id === selectedScrapbookItem.id) ?? null
      : null;

  const isSelectedAttachmentPending = Boolean(
    activePendingAttachment && selectedAttachmentObj?.id === activePendingAttachment.id
  );
  const selectedStickerObj =
    selectedScrapbookItem?.kind === "sticker"
      ? currentPageStickers.find((s) => s.id === selectedScrapbookItem.id) ?? null
      : null;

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
        latestStateRef.current.cadernoFavoritado = false;

        setCadernoPaginas(novasPaginas);
        setCurrentPageIndex(proximoIndex);
        setCadernoTitulo("");
        setCadernoConteudo("");
        setCadernoFavoritado(false);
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
    textoAtualPreenchido?: string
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
    const tituloAtual = cur.cadernoTitulo;

    const paginasAtualizadas = [...cur.cadernoPaginas];
    if (paginasAtualizadas[cur.currentPageIndex]) {
      paginasAtualizadas[cur.currentPageIndex] = {
        ...paginasAtualizadas[cur.currentPageIndex],
        titulo: tituloAtual,
        conteudo: textoAtual,
        favoritado: cur.cadernoFavoritado,
        atualizadoEm: new Date().toISOString(),
        tipoPapel: cur.sheetBgId,
        corTinta: cur.inkColorId,
        fonte: cur.fontFamilyId,
      };
    }

    const chunks = hasMeaningfulJournalText(textoExcedente)
      ? splitJournalPagesRecursive(textoExcedente)
      : [textoExcedente];

    let targetIndex = cur.currentPageIndex + 1;
    let finalNextTitle = "";
    let finalNextContent = chunks[0] ?? "";
    let finalNextFav = false;
    let pageForFormatting: NotebookPage | undefined;

    if (targetIndex < paginasAtualizadas.length && chunks.length === 1) {
      const proximaPag = paginasAtualizadas[targetIndex];
      const combined = chunks[0]
        ? proximaPag.conteudo
          ? chunks[0] + "\n" + proximaPag.conteudo
          : chunks[0]
        : proximaPag.conteudo;

      const splitCombined = splitJournalPagesRecursive(combined);
      paginasAtualizadas[targetIndex] = {
        ...proximaPag,
        conteudo: splitCombined[0],
        atualizadoEm: new Date().toISOString(),
      };
      for (let i = 1; i < splitCombined.length; i++) {
        paginasAtualizadas.splice(targetIndex + i, 0, {
          ...createBlankPage(),
          conteudo: splitCombined[i],
        });
      }
      finalNextTitle = proximaPag.titulo || "";
      finalNextContent = splitCombined[0];
      finalNextFav = Boolean(proximaPag.favoritado);
      pageForFormatting = proximaPag;
    } else {
      for (let i = 0; i < chunks.length; i++) {
        const insertAt = targetIndex + i;
        if (insertAt < paginasAtualizadas.length && !isJournalPageMeaningful(paginasAtualizadas[insertAt])) {
          paginasAtualizadas[insertAt] = {
            ...paginasAtualizadas[insertAt],
            conteudo: chunks[i],
            atualizadoEm: new Date().toISOString(),
          };
        } else {
          paginasAtualizadas.splice(insertAt, 0, {
            ...createBlankPage(),
            conteudo: chunks[i],
          });
        }
      }
      targetIndex = targetIndex + chunks.length - 1;
      finalNextTitle = paginasAtualizadas[targetIndex]?.titulo || "";
      finalNextContent = paginasAtualizadas[targetIndex]?.conteudo || "";
      finalNextFav = Boolean(paginasAtualizadas[targetIndex]?.favoritado);
      pageForFormatting = paginasAtualizadas[targetIndex];
    }

    latestStateRef.current.cadernoPaginas = paginasAtualizadas;
    latestStateRef.current.currentPageIndex = targetIndex;
    latestStateRef.current.cadernoTitulo = finalNextTitle;
    latestStateRef.current.cadernoConteudo = finalNextContent;
    latestStateRef.current.cadernoFavoritado = finalNextFav;

    setCadernoPaginas(paginasAtualizadas);
    setCurrentPageIndex(targetIndex);
    setCadernoTitulo(finalNextTitle);
    setCadernoConteudo(finalNextContent);
    setCadernoFavoritado(finalNextFav);
    if (pageForFormatting) {
      applyPageFormatting(pageForFormatting);
    }

    salvarCadernosNoStorage(paginasAtualizadas);
    editRevisionRef.current += 1;
    setEditRevision((r) => r + 1);

    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const cursorEnd = finalNextContent.length;
        textareaRef.current.setSelectionRange(cursorEnd, cursorEnd);
      }
    }, 50);
  };

  const isSheetFull = (
    text: string,
    textareaEl?: HTMLTextAreaElement | null
  ): boolean => {
    if (!hasMeaningfulJournalText(text)) return false;
    if (countNonNewlineChars(text) >= MAX_CHARS_PER_PAGE) return true;

    const normalizedContent = normalizeJournalContentForStorage(text);
    const meaningfulLines = normalizedContent.split("\n");
    if (
      meaningfulLines.length >= MAX_LINES_PER_PAGE &&
      hasMeaningfulJournalText(meaningfulLines[MAX_LINES_PER_PAGE - 1])
    ) {
      return true;
    }

    if (textareaEl && textareaEl.scrollHeight > textareaEl.clientHeight + 2) {
      const rawLines = normalizeJournalLineEndings(text).split("\n");
      const lastRawLine = rawLines[rawLines.length - 1] ?? "";
      if (hasMeaningfulJournalText(lastRawLine) || rawLines.length <= MAX_LINES_PER_PAGE) {
        return true;
      }
    }
    return false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // TAB indentation inside the active journal editor (4 spaces, preserves selections)
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;

      const INDENT = "    ";
      const start = textarea.selectionStart ?? cadernoConteudo.length;
      const end = textarea.selectionEnd ?? cadernoConteudo.length;
      const normalized = normalizeJournalLineEndings(cadernoConteudo);

      let nextText: string;
      let nextSelectionStart: number;
      let nextSelectionEnd: number;

      if (start === end) {
        nextText = normalized.slice(0, start) + INDENT + normalized.slice(end);
        nextSelectionStart = start + INDENT.length;
        nextSelectionEnd = nextSelectionStart;
      } else {
        const lineStart = normalized.lastIndexOf("\n", start - 1) + 1;
        const selectedBlock = normalized.slice(lineStart, end);
        const linesInBlock = selectedBlock.split("\n");
        const indentedBlock = linesInBlock.map((line) => INDENT + line).join("\n");
        nextText = normalized.slice(0, lineStart) + indentedBlock + normalized.slice(end);
        nextSelectionStart = start + INDENT.length;
        nextSelectionEnd = end + INDENT.length * linesInBlock.length;
      }

      const overflow = splitJournalPageOverflow(nextText);
      if (overflow.exceeded) {
        return;
      }

      setCadernoConteudo(nextText);
      atualizarRascunhoCaderno(nextText);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextSelectionStart, nextSelectionEnd);
        }
      });
      return;
    }

    const isDeleteKey = e.key === "Backspace" || e.key === "Delete";
    const isNavKey = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
      "PageUp",
      "PageDown",
      "Tab",
    ].includes(e.key);
    const isShortcut = e.ctrlKey || e.metaKey || e.altKey;

    if (isDeleteKey || isNavKey || isShortcut) {
      return;
    }

    // Never trigger overflow on modifier/control/function keys (Shift, CapsLock, Escape, etc.)
    if (e.key !== "Enter" && e.key.length !== 1) {
      return;
    }

    const textarea = textareaRef.current;
    if (!textarea || textarea.selectionStart !== textarea.selectionEnd) {
      return;
    }

    const pos = textarea.selectionStart ?? cadernoConteudo.length;
    const normalized = normalizeJournalLineEndings(cadernoConteudo);
    const beforeCursor = normalized.slice(0, pos);
    const afterCursor = normalized.slice(pos);
    const currentLineStart = beforeCursor.lastIndexOf("\n") + 1;
    const nextNewlineOffset = afterCursor.indexOf("\n");
    const currentLineEnd =
      nextNewlineOffset === -1 ? normalized.length : pos + nextNewlineOffset;
    const currentLineText = normalized.slice(currentLineStart, currentLineEnd);
    const isCursorOnEmptyLine = !hasMeaningfulJournalText(currentLineText);
    const hasContentAfterCursor = hasMeaningfulJournalText(afterCursor);
    const lines = normalized.split("\n");

    if (e.key === "Enter") {
      // An empty / whitespace-only page must never overflow into a new page on Enter.
      if (!hasMeaningfulJournalText(normalized)) {
        if (lines.length >= MAX_LINES_PER_PAGE) {
          e.preventDefault();
        }
        return;
      }

      if (
        lines.length >= MAX_LINES_PER_PAGE ||
        textarea.scrollHeight > textarea.clientHeight + 2
      ) {
        // Stay on the current page when pressing Enter on a trailing empty line.
        if (isCursorOnEmptyLine && !hasContentAfterCursor) {
          e.preventDefault();
          return;
        }

        // If inserting a blank line mid-page when trailing empty lines exist at the bottom,
        // absorb one trailing empty line so the user stays on this sheet without creating a ghost page.
        const lastLine = lines[lines.length - 1] ?? "";
        if (!hasMeaningfulJournalText(lastLine) && lines.length >= MAX_LINES_PER_PAGE) {
          const lastNewlineIdx = normalized.lastIndexOf("\n");
          if (lastNewlineIdx >= pos) {
            e.preventDefault();
            const nextText =
              normalized.slice(0, pos) +
              "\n" +
              normalized.slice(pos, lastNewlineIdx) +
              normalized.slice(lastNewlineIdx + 1);
            setCadernoConteudo(nextText);
            atualizarRascunhoCaderno(nextText);
            requestAnimationFrame(() => {
              if (textareaRef.current) {
                textareaRef.current.selectionStart = pos + 1;
                textareaRef.current.selectionEnd = pos + 1;
              }
            });
            return;
          }
        }

        // Actual content reaches/exceeds the 23-line writing area -> advance cleanly to next page.
        if (
          textarea.scrollHeight > textarea.clientHeight + 2 ||
          (lines.length >= MAX_LINES_PER_PAGE && !hasContentAfterCursor)
        ) {
          e.preventDefault();
          avancarParaProximaPaginaComTexto("", normalized);
          return;
        }
      }
      return;
    }

    // Printable character: an empty line is ALWAYS reusable for typing.
    if (isCursorOnEmptyLine) {
      return;
    }

    const atBottomWithOverflow =
      (textarea.scrollHeight > textarea.clientHeight + 2 ||
        countNonNewlineChars(normalized) >= MAX_CHARS_PER_PAGE) &&
      !hasContentAfterCursor;

    if (atBottomWithOverflow) {
      e.preventDefault();
      avancarParaProximaPaginaComTexto(e.key, normalized);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData.getData("text");
    if (!pastedText) return;

    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? cadernoConteudo.length;
    const end = textarea?.selectionEnd ?? cadernoConteudo.length;
    const textoProjetado =
      cadernoConteudo.slice(0, start) + pastedText + cadernoConteudo.slice(end);

    const overflow = splitJournalPageOverflow(textoProjetado);
    if (overflow.exceeded) {
      e.preventDefault();
      setCadernoConteudo(overflow.currentPageText);
      atualizarRascunhoCaderno(overflow.currentPageText);
      avancarParaProximaPaginaComTexto(
        overflow.overflowText,
        overflow.currentPageText
      );
    } else if (overflow.currentPageText !== normalizeJournalLineEndings(textoProjetado)) {
      e.preventDefault();
      setCadernoConteudo(overflow.currentPageText);
      atualizarRascunhoCaderno(overflow.currentPageText);
    }
  };

  const handleCadernoTituloChange = (novoTitulo: string) => {
    setCadernoTitulo(novoTitulo);
    atualizarRascunhoCaderno(undefined, novoTitulo);
  };

  const handleCadernoConteudoChange = (
    e: React.ChangeEvent<HTMLTextAreaElement>
  ) => {
    const novoTexto = e.target.value;
    const overflow = splitJournalPageOverflow(novoTexto);

    if (overflow.exceeded) {
      setCadernoConteudo(overflow.currentPageText);
      atualizarRascunhoCaderno(overflow.currentPageText);
      avancarParaProximaPaginaComTexto(
        overflow.overflowText,
        overflow.currentPageText
      );
      return;
    }

    setCadernoConteudo(overflow.currentPageText);
    atualizarRascunhoCaderno(overflow.currentPageText);
    if (isMobileViewport) {
      requestAnimationFrame(() => syncCursorVisibility());
    }
  };

  const handleKeyUp = () => {
    if (isMobileViewport) {
      requestAnimationFrame(() => syncCursorVisibility());
    }
    const textarea = textareaRef.current;
    if (!textarea) return;

    const texto = normalizeJournalLineEndings(textarea.value);
    if (!hasMeaningfulJournalText(texto)) {
      const lines = texto.split("\n");
      if (lines.length > MAX_LINES_PER_PAGE) {
        const clamped = lines.slice(0, MAX_LINES_PER_PAGE).join("\n");
        setCadernoConteudo(clamped);
        atualizarRascunhoCaderno(clamped);
      }
      return;
    }

    if (textarea.scrollHeight > textarea.clientHeight + 2) {
      const cursorPos = textarea.selectionStart ?? texto.length;
      const lines = texto.split("\n");
      const lastLine = lines[lines.length - 1] ?? "";

      // Absorb trailing empty lines at the bottom before overflowing real text.
      if (!hasMeaningfulJournalText(lastLine)) {
        const lastNewlineIdx = texto.lastIndexOf("\n");
        if (lastNewlineIdx !== -1 && cursorPos <= lastNewlineIdx) {
          const reduced = texto.slice(0, lastNewlineIdx);
          setCadernoConteudo(reduced);
          atualizarRascunhoCaderno(reduced);
          requestAnimationFrame(() => {
            if (textareaRef.current) {
              const safePos = Math.min(cursorPos, reduced.length);
              textareaRef.current.setSelectionRange(safePos, safePos);
            }
          });
          return;
        }
      }

      const lastBreak = Math.max(texto.lastIndexOf(" "), texto.lastIndexOf("\n"));
      if (lastBreak > 0) {
        const textoQueCabe = texto.slice(0, lastBreak);
        const excedente = texto.slice(lastBreak + 1);
        if (hasMeaningfulJournalText(excedente)) {
          setCadernoConteudo(textoQueCabe);
          atualizarRascunhoCaderno(textoQueCabe);
          avancarParaProximaPaginaComTexto(excedente, textoQueCabe);
        }
      }
    }
  };

  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const handleTextareaMouseDown = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleTextareaClick = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const down = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
      return;
    }
    if (textarea.selectionStart !== textarea.selectionEnd) {
      return;
    }

    const rect = textarea.getBoundingClientRect();
    const scaleX = textarea.clientWidth > 0 ? rect.width / textarea.clientWidth : 1;
    const scaleY = textarea.clientHeight > 0 ? rect.height / textarea.clientHeight : 1;
    const localX = (e.clientX - rect.left) / scaleX;
    const localY = (e.clientY - rect.top) / scaleY;

    const cs = window.getComputedStyle(textarea);
    const paddingTop = parseFloat(cs.paddingTop) || 0;
    const paddingLeft = parseFloat(cs.paddingLeft) || 0;
    const paddingRight = parseFloat(cs.paddingRight) || 0;
    const fontSize = parseFloat(cs.fontSize) || 18;
    const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.5;
    const contentWidth = Math.max(40, textarea.clientWidth - paddingLeft - paddingRight);

    const clickedLine = Math.max(
      0,
      Math.min(
        MAX_LINES_PER_PAGE - 1,
        Math.floor((localY - paddingTop + textarea.scrollTop) / lineHeight)
      )
    );
    const clickedX = Math.max(0, localX - paddingLeft);

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.font =
      cs.font && cs.font.trim()
        ? cs.font
        : `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;

    const text = normalizeJournalLineEndings(cadernoConteudo);
    const visualLines = getVisualLinesForTextarea(text, contentWidth, ctx);
    const spaceW = Math.max(4, ctx.measureText(" ").width);

    if (clickedLine < visualLines.length) {
      const target = visualLines[clickedLine];
      const lineW = ctx.measureText(target.text).width;

      if (isWritingMode) {
        if (!hasMeaningfulJournalText(text)) {
          textarea.setSelectionRange(0, 0);
          return;
        }
        if (clickedX > lineW) {
          textarea.setSelectionRange(target.end, target.end);
        }
        return;
      }

      if (clickedX <= lineW) {
        let bestIdx = 0;
        let bestDiff = clickedX;
        for (let i = 1; i <= target.text.length; i++) {
          const w = ctx.measureText(target.text.slice(0, i)).width;
          const diff = Math.abs(w - clickedX);
          if (diff <= bestDiff) {
            bestDiff = diff;
            bestIdx = i;
          } else {
            break;
          }
        }
        const pos = target.start + bestIdx;
        textarea.setSelectionRange(pos, pos);
        return;
      }

      // Clicked past the end of an existing line: pad spaces up to clickedX
      const rawExtra = Math.round((clickedX - lineW) / spaceW);
      const remainingChars = Math.max(0, MAX_CHARS_PER_PAGE - countNonNewlineChars(text));
      let spacesCount = Math.min(rawExtra, remainingChars);
      while (
        spacesCount > 0 &&
        ctx.measureText(target.text + " ".repeat(spacesCount)).width > contentWidth - 2
      ) {
        spacesCount--;
      }

      if (spacesCount > 0) {
        const padding = " ".repeat(spacesCount);
        const nextText = text.slice(0, target.end) + padding + text.slice(target.end);
        const nextPos = target.end + spacesCount;
        setCadernoConteudo(nextText);
        atualizarRascunhoCaderno(nextText);
        requestAnimationFrame(() => {
          textareaRef.current?.setSelectionRange(nextPos, nextPos);
        });
      } else {
        textarea.setSelectionRange(target.end, target.end);
      }
      return;
    }

    // Writing Mode: clicking empty lower area places cursor at end of existing text (or 0 if empty)
    if (isWritingMode) {
      const nextPos = hasMeaningfulJournalText(text) ? text.length : 0;
      textarea.setSelectionRange(nextPos, nextPos);
      return;
    }

    // Clicked below the last existing line: add newlines + spaces to reach line & X
    const linesToAdd = Math.min(
      MAX_LINES_PER_PAGE - visualLines.length,
      clickedLine - (visualLines.length - 1)
    );
    if (linesToAdd <= 0) {
      textarea.setSelectionRange(text.length, text.length);
      return;
    }

    const remainingChars = Math.max(0, MAX_CHARS_PER_PAGE - countNonNewlineChars(text));
    let spacesCount = Math.min(Math.max(0, Math.round(clickedX / spaceW)), remainingChars);
    while (spacesCount > 0 && ctx.measureText(" ".repeat(spacesCount)).width > contentWidth - 2) {
      spacesCount--;
    }

    const nextText = text + "\n".repeat(linesToAdd) + " ".repeat(spacesCount);
    setCadernoConteudo(nextText);
    atualizarRascunhoCaderno(nextText);
    requestAnimationFrame(() => {
      textareaRef.current?.setSelectionRange(nextText.length, nextText.length);
    });
  };

  const handleTextareaBlur = () => {
    const cleaned = normalizeJournalContentForStorage(cadernoConteudo);
    if (cleaned !== cadernoConteudo) {
      setCadernoConteudo(cleaned);
      atualizarRascunhoCaderno(cleaned);
    }
  };

  const toggleFavoritoCaderno = () => {
    playPaperSound();
    const novoStatus = !cadernoFavoritado;
    setCadernoFavoritado(novoStatus);
    atualizarRascunhoCaderno(undefined, undefined, novoStatus);
  };

  const executeSavePage = async () => {
    const s = latestStateRef.current;
    const curPage = s.cadernoPaginas[s.currentPageIndex];
    const hasScrapbookMedia =
      Boolean(curPage?.attachments && curPage.attachments.length > 0) ||
      Boolean(curPage?.stickers && curPage.stickers.length > 0);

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

    setSalvando(true);
    playPaperSound();

    const tituloFinal =
      s.cadernoTitulo.trim() || `Memory of ${dataFormatada || "Today"}`;
    const conteudoNormalizado = normalizeJournalContentForStorage(s.cadernoConteudo);
    setCadernoTitulo(tituloFinal);

    const paginasAtualizadas = [...s.cadernoPaginas];
    if (paginasAtualizadas[s.currentPageIndex]) {
      paginasAtualizadas[s.currentPageIndex] = {
        ...paginasAtualizadas[s.currentPageIndex],
        titulo: tituloFinal,
        conteudo: conteudoNormalizado,
        favoritado: s.cadernoFavoritado,
        atualizadoEm: new Date().toISOString(),
        tipoPapel: s.sheetBgId,
        corTinta: s.inkColorId,
        fonte: s.fontFamilyId,
      };
    }

    latestStateRef.current.cadernoTitulo = tituloFinal;
    latestStateRef.current.cadernoPaginas = paginasAtualizadas;
    setCadernoPaginas(paginasAtualizadas);

    const savedOk = await flushBackendSave(paginasAtualizadas);

    setSalvando(false);
    if (savedOk) {
      setMensagemSucesso(
        `Page saved in journal "${s.activeNotebook.nome}".`
      );
      setTimeout(() => setMensagemSucesso(""), 3000);
    }
  };

  const salvarPagina = async () => {
    if (isGuestMode) {
      playPaperSound();
      openGuestPrompt("save");
      return;
    }

    if (pendingPhotoPreviewRef.current) {
      guardPendingPhotoPreview(
        {
          title: "Include active photo preview in save?",
          description: `You have an unconfirmed photo preview ("${pendingPhotoPreviewRef.current.sourceLabel}") on this page. Add it to the page before saving, or discard it to save only committed elements.`,
          confirmLabel: "Add to Page & Save",
          discardLabel: "Discard Preview & Save Page",
          stayLabel: "Keep Previewing",
        },
        executeSavePage
      );
      return;
    }

    await executeSavePage();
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
          ? [
              {
                id: "pag-" + Date.now(),
                titulo:
                  cur.cadernoTitulo.trim() || `Memory of ${dataFormatada || "Today"}`,
                conteudo: normalizeJournalContentForStorage(cur.cadernoConteudo),
                dataFormatada: dataFormatada || "Today",
                favoritado: cur.cadernoFavoritado,
                criadoEm: nowIso,
                atualizadoEm: nowIso,
                tipoPapel: cur.sheetBgId,
                corTinta: cur.inkColorId,
                fonte: cur.fontFamilyId,
                ...(selectedPromptId !== null ? { inspirationPromptId: selectedPromptId } : {}),
              },
            ]
          : [];

        const novoCaderno: Notebook = {
          id: "caderno-" + Date.now(),
          nome: trimmedName,
          corCapa: newNotebookCover,
          paginas: initialPagesForNewNotebook,
          criadoEm: nowIso,
          atualizadoEm: nowIso,
          ownerId: user?.id,
        };

        await api.journal.upsertNotebook(novoCaderno.id, {
          nome: novoCaderno.nome,
          corCapa: novoCaderno.corCapa,
          paginas: initialPagesForNewNotebook,
        });

        const allStored = loadAllRawNotebooks();
        const listaFinal = [...allStored, novoCaderno];
        saveAllNotebooks(listaFinal, "editor");
        setNotebooks(
          listaFinal.filter(
            (nb) => Boolean(user?.id && nb.ownerId && String(nb.ownerId) === String(user.id))
          )
        );

        confirmedSnapshotsRef.current[novoCaderno.id] =
          buildSnapshotFromWrittenPages(initialPagesForNewNotebook);

        try {
          window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, novoCaderno.id);
          if (selectedPromptId !== null) {
            saveSelectedPromptIdForContext(user?.id, novoCaderno.id, selectedPromptId);
          }
        } catch {}

        setActiveNotebookId(novoCaderno.id);
        setCurrentPageIndex(0);

        if (hasPendingWrittenText && initialPagesForNewNotebook[0]) {
          latestStateRef.current.cadernoPaginas = initialPagesForNewNotebook;
          latestStateRef.current.cadernoTitulo = initialPagesForNewNotebook[0].titulo;
          latestStateRef.current.cadernoConteudo = initialPagesForNewNotebook[0].conteudo;
          latestStateRef.current.cadernoFavoritado = initialPagesForNewNotebook[0].favoritado;

          setCadernoPaginas(initialPagesForNewNotebook);
          setCadernoTitulo(initialPagesForNewNotebook[0].titulo);
          setCadernoConteudo(initialPagesForNewNotebook[0].conteudo);
          setCadernoFavoritado(initialPagesForNewNotebook[0].favoritado);
        } else {
          const blank = createBlankPage();
          latestStateRef.current.cadernoPaginas = [blank];
          latestStateRef.current.cadernoTitulo = "";
          latestStateRef.current.cadernoConteudo = "";
          latestStateRef.current.cadernoFavoritado = false;

          setCadernoPaginas([blank]);
          setCadernoTitulo("");
          setCadernoConteudo("");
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
    if (rawPrompt === null && rawMode === null) return;

    handledIncomingSearchRef.current = rawSearch;

    if (rawMode === "write" || rawMode === "writing") {
      setSelectedScrapbookItem(null);
      setStickerDrawerOpen(false);
      setPhotoModalOpen(false);
      setCustomMenuOpen(false);
      setDesktopEditorMode("writing");
      if (!isMobileViewport) {
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
    }

    if (rawPrompt !== null) {
      const resolved = getPromptById(rawPrompt);
      if (resolved) {
        setSelectedPromptId(resolved.id);
        recordRecentPromptId(resolved.id);
        if (isGuestMode) {
          setGuestSelectedPromptId(resolved.id);
        } else {
          saveSelectedPromptIdForContext(user?.id, activeNotebookId, resolved.id);
        }

        const cur = latestStateRef.current;
        const nextPages = [...cur.cadernoPaginas];
        const curPage = nextPages[cur.currentPageIndex];
        if (curPage) {
          nextPages[cur.currentPageIndex] = {
            ...curPage,
            inspirationPromptId: resolved.id,
          };
          latestStateRef.current.cadernoPaginas = nextPages;
          setCadernoPaginas(nextPages);
        }
      }
    }

    try {
      params.delete("prompt");
      params.delete("mode");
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
    isMobileViewport,
    recordRecentPromptId,
    setGuestSelectedPromptId,
  ]);

  const sortearInspiracao = () => {
    const excluded = [selectedPromptId, candidatePrompt?.id, ...recentPromptIdsRef.current];
    const nextPrompt = getRandomPrompt(excluded);
    recordRecentPromptId(nextPrompt.id);
    setCandidatePrompt(nextPrompt);
    setInspiracaoModal(true);
    playPaperSound();
  };

  const handleOpenSavedInspiration = () => {
    if (selectedPrompt) {
      setCandidatePrompt(selectedPrompt);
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
      selectedPromptId,
    ];
    const nextPrompt = getRandomPrompt(excluded);
    recordRecentPromptId(nextPrompt.id);
    setCandidatePrompt(nextPrompt);
    playPaperSound();
  };

  const handleKeepPromptAndWrite = (prompt: JournalPrompt) => {
    const valid = getPromptById(prompt.id);
    if (!valid) return;

    setSelectedPromptId(valid.id);
    if (isGuestMode) {
      setGuestSelectedPromptId(valid.id);
    } else {
      saveSelectedPromptIdForContext(user?.id, activeNotebookId, valid.id);
    }

    const cur = latestStateRef.current;
    const nextPages = [...cur.cadernoPaginas];
    if (nextPages[cur.currentPageIndex]) {
      const updatedPage: NotebookPage = {
        ...nextPages[cur.currentPageIndex],
        inspirationPromptId: valid.id,
      };
      nextPages[cur.currentPageIndex] = updatedPage;
      latestStateRef.current.cadernoPaginas = nextPages;
      setCadernoPaginas(nextPages);

      if (cur.activeNotebook && isJournalPageMeaningful(updatedPage)) {
        syncLocalNotebooksStorage(cur.activeNotebook.id, nextPages, true);
        editRevisionRef.current += 1;
        setEditRevision((r) => r + 1);
      }
    }

    setInspiracaoModal(false);
    playPaperSound();

    if (desktopEditorMode !== "writing") {
      handleSwitchDesktopMode("writing");
    }

    if (!pendingPhotoPreviewRef.current) {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  };

  const renderCustomizationMenu = (isInFocus = false) => (
    <div className={`vintage-menu-wrapper ${isInFocus ? "is-focus-mode" : ""}`}>
      <button
        type="button"
        className={isInFocus ? "focus-paper-ink-btn" : "vintage-menu-btn"}
        onClick={() => {
          playPaperSound();
          setCustomMenuOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={customMenuOpen}
        title="Customize paper, ink, and calligraphy"
      >
        <span>Paper &amp; Ink</span>
      </button>
    </div>
  );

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
      className={`writing-desk-wrap ${modoFoco ? "is-focus-mode" : ""} ${
        isMobileViewport ? "is-mobile-journal" : ""
      } ${isWritingMode ? "is-desktop-writing-mode" : ""} ${
        isEditStudio ? "is-edit-studio" : ""
      } ${modeTransition.phase === "out" ? "is-mode-transition-out" : ""} ${
        modeTransition.phase === "in" ? "is-mode-transition-in" : ""
      }`}
      id="mesa-de-escrita"
      aria-label="Personal Journal Writing Desk"
    >
      {/* Meaningful Journal Empty State Banner when no journals exist yet (Writing Mode) */}
      {notebooks.length === 0 && !modoFoco && !isEditStudio && (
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
                setCadernoPromptNotice(null);
                setNotebookDrawerOpen(true);
                playPaperSound();
              }}
            >
              Create a Journal
            </button>
          </div>
        </motion.div>
      )}

      {/* Top Bar for Focus Mode */}
      {modoFoco && (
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
            {renderCustomizationMenu(true)}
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
            <button
              type="button"
              className="edit-topbar-save-btn"
              onClick={salvarPagina}
              disabled={salvando}
              title="Save current page in your active journal"
            >
              <SaveIcon className="save-btn-icon" />
              <span>{salvando ? "Saving..." : "Save Journal Page"}</span>
            </button>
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
            activeNotebook={activeNotebook}
            activeNotebookId={activeNotebookId}
            pages={cadernoPaginas}
            currentPageIndex={currentPageIndex}
            canAdvancePage={podeAvancarPagina}
            selectedAttachment={selectedAttachmentObj}
            selectedSticker={selectedStickerObj}
            isPendingPhotoPreview={isSelectedAttachmentPending}
            committingPhotoPreview={committingPendingPhoto}
            pendingPhotoError={pendingPhotoError}
            nextZIndex={getNextScrapbookZIndex()}
            sheetBgId={sheetBgId}
            inkColorId={inkColorId}
            fontFamilyId={fontFamilyId}
            activePrompt={selectedPrompt}
            isLikedPage={cadernoFavoritado}
            onSelectTab={handleSelectEditTab}
            onToggleDrawer={() => {
              playPaperSound();
              setEditDrawerOpen((prev) => !prev);
            }}
            onCloseDrawer={() => setEditDrawerOpen(false)}
            onGuestUploadLocked={() => setGuestPhotoNoticeOpen(true)}
            onStartPhotoPreview={handleStartPhotoPreview}
            onCommitPhotoPreview={() => {
              void commitPendingPhotoInternal();
            }}
            onCancelPhotoPreview={discardPendingPhotoInternal}
            onInsertSticker={handleInsertSticker}
            onUpdateAttachment={handleUpdateSelectedAttachment}
            onUpdateSticker={handleUpdateSelectedSticker}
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
            onSelectInk={(inkId, color) => {
              setInkColorId(inkId);
              setInkColor(color);
              atualizarRascunhoCaderno(undefined, undefined, undefined, {
                corTinta: inkId,
              });
            }}
            onSelectFont={(fontId) => {
              setFontFamilyId(fontId);
              atualizarRascunhoCaderno(undefined, undefined, undefined, {
                fonte: fontId,
              });
            }}
            onOpenNotebookDrawer={() => {
              if (isGuestMode) {
                playPaperSound();
                openGuestPrompt("notebook-open");
                return;
              }
              setCadernoPromptNotice(null);
              setNotebookDrawerOpen(true);
            }}
            onSelectPage={handleGoToPage}
            onNextPage={navegarProximo}
            onViewJournal3D={handleViewJournal3D}
            onOpenLikeModal={() => {
              playPaperSound();
              setLikeModalOpen(true);
            }}
            onPullInspiration={sortearInspiracao}
          />
        ) : (
        <div ref={leftColRef} className="desk-left-col">
          {/* Creative Tools Section (directly above Element Studio) */}
          <section
            className={`scrapbook-creative-panel ${isGuestMode ? "is-guest-view" : ""}`}
            role="toolbar"
            aria-label="Scrapbook creative tools"
          >
            <div className="scrapbook-creative-header">
              <span className="scrapbook-inspector-eyebrow">CREATIVE TOOLS</span>
              <span className="scrapbook-creative-count">
                {currentPageAttachments.length} photo
                {currentPageAttachments.length === 1 ? "" : "s"} · {currentPageStickers.length}{" "}
                sticker{currentPageStickers.length === 1 ? "" : "s"}
              </span>
            </div>

            <div
              className={`scrapbook-creative-primary-grid ${
                isGuestMode ? "has-guest-account" : ""
              }`}
            >
              <button
                type="button"
                className={`scrapbook-creative-btn is-primary ${isGuestMode ? "is-guest-locked" : ""}`}
                onClick={handleOpenPhotoUpload}
                title={
                  isGuestMode
                    ? "Sign in to upload personal photos to your journal"
                    : "Upload a photograph to this page"
                }
              >
                <span className="scrapbook-creative-btn-main">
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
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  <span className="scrapbook-creative-btn-label">Add Photo</span>
                </span>
                {isGuestMode && <span className="scrapbook-creative-badge">Account</span>}
              </button>

              <button
                type="button"
                className="scrapbook-creative-btn"
                onClick={() => {
                  setPhotoModalOpen(false);
                  setStickerDrawerOpen(true);
                  playPaperSound();
                }}
                title="Open vintage sticker & pressed botanical catalog"
              >
                <span className="scrapbook-creative-btn-main">
                  <span aria-hidden="true">✦</span>
                  <span className="scrapbook-creative-btn-label">Stickers</span>
                </span>
              </button>
            </div>

            <div className="scrapbook-creative-history-row">
              <button
                type="button"
                className="scrapbook-creative-history-btn"
                onClick={handleUndoScrapbook}
                disabled={scrapbookUndoStack.length === 0}
                title="Undo last scrapbook change"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                className="scrapbook-creative-history-btn"
                onClick={handleRedoScrapbook}
                disabled={scrapbookRedoStack.length === 0}
                title="Redo scrapbook change"
              >
                ↷ Redo
              </button>
            </div>

            {isGuestMode && (
              <div className="scrapbook-creative-guest-note">
                Guest preview (not saved)
              </div>
            )}
          </section>

          <ScrapbookInspectorPanel
            selectedAttachment={selectedAttachmentObj}
            selectedSticker={selectedStickerObj}
            onUpdateAttachment={handleUpdateSelectedAttachment}
            onUpdateSticker={handleUpdateSelectedSticker}
            onShiftZIndex={handleShiftSelectedZIndex}
            onDelete={handleDeleteSelectedScrapbookItem}
          />
        </div>
        )}

        {/* Center Column: Canonical 580x820 Ruled Notebook Sheet (never unmounts across mode toggles) */}
        <div
          ref={editCanvasStageRef}
          className={`desk-center-col ${isEditStudio ? "is-edit-studio-canvas" : ""}`}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget && selectedScrapbookItem) {
              if (pendingPhotoPreviewRef.current) {
                setSelectedScrapbookItem({
                  kind: "attachment",
                  id: pendingPhotoPreviewRef.current.attachment.id,
                });
              } else {
                setSelectedScrapbookItem(null);
              }
            }
          }}
        >
          {!isMobileViewport && !modoFoco && !isEditStudio && (
            <div className="journal-mode-toolbar">{renderModeSwitcher()}</div>
          )}

          <div
            className="sheet-stage-wrapper"
            {...(isMobileViewport && !modoFoco ? mobileGestureHandlers : {})}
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

            {isMobileViewport && showPersistentPromptCard && selectedPrompt && (
              <button
                type="button"
                className="journal-mobile-prompt-card"
                onClick={handleOpenSavedInspiration}
                aria-label={`Active inspiration prompt: ${selectedPrompt.prompt}. Tap to review or pull another prompt.`}
              >
                <span className="journal-mobile-prompt-copy">
                  <span className="journal-mobile-prompt-cat">
                    {selectedPrompt.category} · #{String(selectedPrompt.id).padStart(2, "0")}
                  </span>
                  <span className="journal-mobile-prompt-text">“{selectedPrompt.prompt}”</span>
                </span>
                <span className="journal-mobile-prompt-action">Review ↻</span>
              </button>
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
                  : sheetScale < 1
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
                    : sheetScale < 1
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
                  key={`${activeNotebookId}-${currentPageIndex}`}
                  className="writing-sheet-card mode-caderno"
                  style={{
                    backgroundColor: sheetBgColor,
                    color: inkColor,
                    fontFamily: getFontFamilyById(fontFamilyId),
                  }}
                  onPointerDown={() => {
                    if (pendingPhotoPreviewRef.current) {
                      setSelectedScrapbookItem({
                        kind: "attachment",
                        id: pendingPhotoPreviewRef.current.attachment.id,
                      });
                    } else if (selectedScrapbookItem) {
                      setSelectedScrapbookItem(null);
                    }
                    if (isMobileViewport && mobileActiveOverlay !== "closed") {
                      closeMobileOverlay();
                    }
                  }}
                  onClick={(e) => {
                    if (!isWritingMode) return;
                    const target = e.target as HTMLElement | null;
                    if (target?.closest("input, textarea, button, a")) return;
                    const ta = textareaRef.current;
                    if (!ta) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const isUpperHalf = e.clientY - rect.top < rect.height * 0.45;
                    const pos =
                      !hasMeaningfulJournalText(cadernoConteudo) || isUpperHalf
                        ? 0
                        : cadernoConteudo.length;
                    ta.focus();
                    requestAnimationFrame(() => {
                      textareaRef.current?.setSelectionRange(pos, pos);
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

                    {/* Full-Sheet 27-Line Ruled Editable Writing Area (756px = 27 * 28px, y = 32..788px) */}
                    <textarea
                      ref={textareaRef}
                      className="caderno-textarea-ruled"
                      value={cadernoConteudo}
                      onChange={handleCadernoConteudoChange}
                      onKeyDown={handleKeyDown}
                      onPaste={handlePaste}
                      onKeyUp={handleKeyUp}
                      onFocus={() => {
                        if (isMobileViewport) {
                          requestAnimationFrame(() => syncCursorVisibility());
                        }
                      }}
                      onMouseDown={handleTextareaMouseDown}
                      onClick={(e) => {
                        handleTextareaClick(e);
                        if (isMobileViewport) {
                          requestAnimationFrame(() => syncCursorVisibility());
                        }
                      }}
                      onBlur={handleTextareaBlur}
                      placeholder="Write your journal entry here..."
                      aria-label="Journal page content"
                      rows={MAX_LINES_PER_PAGE}
                    />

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
                    readonly={isWritingMode}
                    sheetScale={isMobileViewport ? mobileSheetMetrics.scale : sheetScale}
                    selectedItem={isWritingMode ? null : selectedScrapbookItem}
                    onSelectItem={setSelectedScrapbookItem}
                    onChangeAttachments={handleChangePageAttachments}
                    onChangePendingAttachment={handleUpdatePendingAttachment}
                    onCancelPendingAttachment={discardPendingPhotoInternal}
                    onChangeStickers={handleChangePageStickers}
                  />
                </motion.div>
              </div>
            </div>

            {isMobileViewport && !modoFoco && !isEditStudio && (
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
                      setSelectedScrapbookItem({
                        kind: "attachment",
                        id: pendingPhotoPreview.attachment.id,
                      });
                      setEditStudioTab("element");
                      setEditDrawerOpen(true);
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

        {/* Right Column (Writing Mode only — Edit Studio uses Left Dual Sidebar) */}
        {!isEditStudio && (
        <aside
          ref={rightColRef}
          className="desk-right-col journal-right-rail"
          aria-label="Journal controls"
        >
          <div className="journal-rail-stack">
            {/* Group 1: Journal Identity */}
            <div className="journal-rail-group">
              <span className="journal-rail-group-label">Current Volume</span>
              {activeNotebook ? (
                (() => {
                  const theme = getNotebookTheme(activeNotebook.corCapa);
                  const dates = getNotebookDates(activeNotebook);
                  const handleOpenVolume = () => {
                    if (isGuestMode) {
                      playPaperSound();
                      openGuestPrompt("notebook-open");
                      return;
                    }
                    setCadernoPromptNotice(null);
                    setNotebookDrawerOpen(true);
                  };
                  return (
                    <div
                      className={`journal-volume-card leather-notebook-color--${theme.id}`}
                      style={
                        {
                          background: theme.cardGradient,
                          "--volume-spine": theme.shelfSpine2,
                        } as React.CSSProperties
                      }
                      onClick={handleOpenVolume}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOpenVolume();
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      title={
                        isGuestMode
                          ? "Sign in or create an account to open saved journals"
                          : "Click to switch, rename, or create a journal"
                      }
                    >
                      <div
                        className="journal-volume-ribbon"
                        aria-hidden="true"
                        style={{ backgroundColor: theme.ribbonColor }}
                      />
                      <span className="journal-volume-kicker">ACTIVE JOURNAL</span>
                      <span className="journal-volume-title">{activeNotebook.nome}</span>
                      <div className="journal-volume-meta">
                        <span>{dates.updated}</span>
                        <span className="journal-volume-switch-cue">Switch ▾</span>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div
                  className="journal-volume-card is-empty-state"
                  onClick={() => {
                    if (isGuestMode) {
                      playPaperSound();
                      openGuestPrompt("notebook-manage");
                      return;
                    }
                    setCadernoPromptNotice(null);
                    setNotebookDrawerOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (isGuestMode) {
                        playPaperSound();
                        openGuestPrompt("notebook-manage");
                        return;
                      }
                      setCadernoPromptNotice(null);
                      setNotebookDrawerOpen(true);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  title={
                    isGuestMode
                      ? "Sign in or create an account to create personal journals"
                      : "Click to create your first journal"
                  }
                >
                  <div className="journal-volume-ribbon" aria-hidden="true" />
                  <span className="journal-volume-kicker">NEW VOLUME</span>
                  <span className="journal-volume-title">+ Create Journal</span>
                  <div className="journal-volume-meta">
                    <span>No active volume</span>
                    <span className="journal-volume-switch-cue">Begin →</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="journal-secondary-tool-btn journal-view-journal-rail-btn"
                onClick={handleViewJournal3D}
                title="Open this journal in the 3D notebook viewer"
              >
                <span className="journal-secondary-tool-icon" aria-hidden="true">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                  </svg>
                </span>
                <span>View Journal</span>
              </button>

              <div className="journal-tools-pair">
                <button
                  type="button"
                  className="journal-secondary-tool-btn"
                  onClick={sortearInspiracao}
                  title="Pull an inspiring writing prompt from the archive"
                >
                  <span className="journal-secondary-tool-icon" aria-hidden="true">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 3v3" />
                      <path d="M12 18v3" />
                      <path d="m4.9 4.9 2.1 2.1" />
                      <path d="m17 17 2.1 2.1" />
                      <path d="M3 12h3" />
                      <path d="M18 12h3" />
                      <path d="m4.9 19.1 2.1-2.1" />
                      <path d="m17 7 2.1-2.1" />
                    </svg>
                  </span>
                  <span>Pull Inspiration</span>
                </button>

                <button
                  type="button"
                  className={`journal-secondary-tool-btn ${
                    cadernoFavoritado ? "is-liked" : ""
                  }`}
                  onClick={() => {
                    playPaperSound();
                    setLikeModalOpen(true);
                  }}
                  title={
                    cadernoFavoritado
                      ? "This page is liked — click to view or update"
                      : "Like this journal page"
                  }
                >
                  <span className="journal-secondary-tool-icon" aria-hidden="true">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill={cadernoFavoritado ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                    </svg>
                  </span>
                  <span>{cadernoFavoritado ? "Liked" : "Like"}</span>
                </button>
              </div>
            </div>

            {/* Group 2: Writing & Customization Tools */}
            <AnimatePresence mode="wait" initial={false}>
              {!isWritingMode ? (
                <motion.div
                  key="journal-rail-edit-tools"
                  className="journal-rail-group"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.01 }
                      : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
                  }
                >
                  <span className="journal-rail-group-label">Writing Tools</span>

              {!modoFoco && (
                <button
                  type="button"
                  className="journal-paper-ink-trigger"
                  onClick={() => {
                    playPaperSound();
                    setCustomMenuOpen(true);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={customMenuOpen}
                  title="Customize sheet paper, ink color, and typography"
                >
                  <span className="journal-paper-ink-left">
                    <span className="journal-paper-ink-swatches" aria-hidden="true">
                      <span
                        className="journal-mini-paper-chip"
                        style={{ backgroundColor: sheetBgColor }}
                      />
                      <span
                        className="journal-mini-ink-dot"
                        style={{ backgroundColor: inkColor }}
                      />
                    </span>
                    <span className="journal-paper-ink-copy">
                      <span className="journal-paper-ink-title">Paper &amp; Ink</span>
                      <span className="journal-paper-ink-summary">
                        {PAPER_OPTIONS.find((p) => p.id === sheetBgId)?.name || "Ivory"} ·{" "}
                        {FONT_OPTIONS.find((f) => f.id === fontFamilyId)?.name || "EB Garamond"}
                      </span>
                    </span>
                  </span>
                  <span className="journal-paper-ink-chevron" aria-hidden="true">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </span>
                </button>
              )}
                </motion.div>
              ) : (
                <motion.div
                  key="journal-rail-writing-custom"
                  className="journal-rail-group"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.01 }
                      : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
                  }
                >
                  {showPersistentPromptCard && selectedPrompt && (
                    <div className="journal-rail-group">
                      <span className="journal-rail-group-label">Active Inspiration</span>
                      <button
                        type="button"
                        className="journal-active-prompt-card"
                        onClick={handleOpenSavedInspiration}
                        title="Click to review, keep, or replace this writing prompt"
                        aria-label={`Active inspiration prompt: ${selectedPrompt.prompt}. Category: ${selectedPrompt.category}. Click to review or pull another prompt.`}
                      >
                        <span className="journal-active-prompt-top">
                          <span className="journal-active-prompt-cat">{selectedPrompt.category}</span>
                          <span className="journal-active-prompt-badge">
                            #{String(selectedPrompt.id).padStart(2, "0")}
                          </span>
                        </span>
                        <p className="journal-active-prompt-text">“{selectedPrompt.prompt}”</p>
                        <span className="journal-active-prompt-hint">Review or pull another ↻</span>
                      </button>
                    </div>
                  )}

                  <span className="journal-rail-group-label">Writing Style</span>
                  <div className="journal-writing-custom-panel" aria-label="Writing customization">
                    <div className="journal-writing-custom-row">
                      <span className="journal-writing-custom-title">Paper Color</span>
                      <div className="journal-writing-swatch-list" role="group" aria-label="Paper color">
                        {PAPER_OPTIONS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`journal-writing-swatch-btn ${
                              sheetBgId === p.id ? "is-selected" : ""
                            }`}
                            style={{ backgroundColor: p.color }}
                            title={p.name}
                            aria-label={`Paper color: ${p.name}`}
                            aria-pressed={sheetBgId === p.id}
                            onClick={() => {
                              playPaperSound();
                              setSheetBgId(p.id);
                              setSheetBgColor(p.color);
                              atualizarRascunhoCaderno(undefined, undefined, undefined, {
                                tipoPapel: p.id,
                              });
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="journal-writing-custom-row">
                      <span className="journal-writing-custom-title">Text Color</span>
                      <div className="journal-writing-swatch-list" role="group" aria-label="Text color">
                        {INK_OPTIONS.map((ink) => (
                          <button
                            key={ink.id}
                            type="button"
                            className={`journal-writing-swatch-btn ${
                              inkColorId === ink.id ? "is-selected" : ""
                            }`}
                            style={{ backgroundColor: ink.color }}
                            title={ink.name}
                            aria-label={`Text color: ${ink.name}`}
                            aria-pressed={inkColorId === ink.id}
                            onClick={() => {
                              playPaperSound();
                              setInkColorId(ink.id);
                              setInkColor(ink.color);
                              atualizarRascunhoCaderno(undefined, undefined, undefined, {
                                corTinta: ink.id,
                              });
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="journal-writing-custom-row">
                      <label htmlFor="writing-mode-font-select" className="journal-writing-custom-title">
                        Font
                      </label>
                      <select
                        id="writing-mode-font-select"
                        className="journal-writing-font-select"
                        value={fontFamilyId}
                        onChange={(e) => {
                          const nextFont = e.target.value;
                          playPaperSound();
                          setFontFamilyId(nextFont);
                          atualizarRascunhoCaderno(undefined, undefined, undefined, {
                            fonte: nextFont,
                          });
                        }}
                      >
                        {FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Group 3: Writing Actions */}
          <div className="journal-rail-actions">
            <span className="journal-rail-group-label">Writing Actions</span>

            <button
              type="button"
              className="focus-mode-trigger-btn"
              onClick={() => {
                setModoFoco(true);
                playPaperSound();
              }}
              title="Activate Focus Mode (immersive writing canvas)"
              aria-label="Activate Focus Mode"
            >
              <EyeIcon className="focus-mode-eye-icon" />
              <span>FOCUS MODE</span>
            </button>

            <div className="desk-left-save-block">
              <button
                type="button"
                className="sober-save-btn"
                onClick={salvarPagina}
                disabled={salvando}
                title="Save current page in your active journal"
              >
                <SaveIcon className="save-btn-icon" />
                <span>{salvando ? "SAVING..." : "SAVE JOURNAL PAGE"}</span>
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

      {/* Paper & Ink Customization Modal */}
      <PaperInkModal
        isOpen={customMenuOpen}
        onClose={() => setCustomMenuOpen(false)}
        sheetBgId={sheetBgId}
        sheetBgColor={sheetBgColor}
        inkColorId={inkColorId}
        inkColor={inkColor}
        fontFamilyId={fontFamilyId}
        onSelectPaper={(paperId, color) => {
          setSheetBgId(paperId);
          setSheetBgColor(color);
          atualizarRascunhoCaderno(undefined, undefined, undefined, {
            tipoPapel: paperId,
          });
        }}
        onSelectInk={(inkId, color) => {
          setInkColorId(inkId);
          setInkColor(color);
          atualizarRascunhoCaderno(undefined, undefined, undefined, {
            corTinta: inkId,
          });
        }}
        onSelectFont={(fontId) => {
          setFontFamilyId(fontId);
          atualizarRascunhoCaderno(undefined, undefined, undefined, {
            fonte: fontId,
          });
        }}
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

              <form onSubmit={criarNovoCaderno} className="new-notebook-form" noValidate>
                <label className="new-notebook-label" htmlFor="new-notebook-title-input">
                  NEW JOURNAL TITLE
                </label>
                <input
                  id="new-notebook-title-input"
                  ref={newNotebookInputRef}
                  type="text"
                  className={`new-notebook-input${newNotebookNameError ? " is-invalid" : ""}`}
                  placeholder="Name of new volume (e.g., Autumn Reflections, Quiet Days)..."
                  value={newNotebookTitle}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setNewNotebookTitle(nextVal);
                    if (newNotebookNameError && nextVal.trim().length > 0) {
                      setNewNotebookNameError(null);
                    }
                  }}
                  aria-invalid={Boolean(newNotebookNameError)}
                  aria-describedby={
                    newNotebookNameError ? "new-notebook-name-error" : undefined
                  }
                  maxLength={50}
                  autoFocus
                />
                {newNotebookNameError && (
                  <p
                    id="new-notebook-name-error"
                    className="new-notebook-error"
                    role="alert"
                  >
                    {newNotebookNameError}
                  </p>
                )}

                <label
                  className="new-notebook-label"
                  style={{ marginTop: "14px" }}
                >
                  CHOOSE LEATHER COVER
                </label>
                <div className="notebook-color-picker-grid">
                  {NOTEBOOK_COLOR_OPTIONS.map((opt) => {
                    const isSelected = newNotebookCover === opt.id;
  return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`notebook-color-option-card ${
                          isSelected ? "is-selected" : ""
                        }`}
                        onClick={() => {
                          setNewNotebookCover(opt.id);
                          playPaperSound();
                        }}
                      >
                        <div
                          className="notebook-color-swatch-box"
                          style={{
                            background: opt.cardGradient,
                            borderLeft: `4px solid ${opt.shelfSpine2}`,
                          }}
                        >
                          <div
                            className="swatch-ribbon"
                            style={{ backgroundColor: opt.ribbonColor }}
                          />
                          {isSelected && (
                            <span className="notebook-color-check-badge">✓</span>
                          )}
                        </div>
                        <span className="notebook-color-opt-name">{opt.nome}</span>
                        <small className="notebook-color-opt-sub">
                          {opt.etiqueta}
                        </small>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  className="new-notebook-btn"
                  style={{ marginTop: "14px" }}
                  disabled={creatingNotebook}
                  onClick={(e) => {
                    if (isGuestMode) {
                      e.preventDefault();
                      playPaperSound();
                      openGuestPrompt("notebook-manage");
                    }
                  }}
                >
                  {creatingNotebook ? "Creating Journal..." : "+ Create Journal"}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Writing Inspiration Selector Modal (FlipCard + 100 Prompts) */}
      <PullInspirationModal
        isOpen={inspiracaoModal}
        candidatePrompt={candidatePrompt}
        savedPromptId={selectedPromptId}
        onClose={() => setInspiracaoModal(false)}
        onPullAnother={handlePullAnotherPrompt}
        onKeepPrompt={handleKeepPromptAndWrite}
      />

      {/* Like Page Modal (Same interaction and visual style as Pull Inspiration) */}
      <AnimatePresence>
        {likeModalOpen && (
          <div
            className="inspiration-modal-backdrop"
            onClick={() => setLikeModalOpen(false)}
          >
            <motion.div
              className="inspiration-modal-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Like journal page"
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
            >
              <Tape className="modal-tape" />
              <div className="modal-top">
                <span className="modal-kicker">AFFECTIVE PAGE KEEP</span>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={() => setLikeModalOpen(false)}
                  aria-label="Close like dialog"
                >
                  ✕
                </button>
              </div>

              <div className="inspiration-prompt-box">
                <small className="prompt-label">
                  {activeNotebook ? activeNotebook.nome.toUpperCase() : "PERSONAL JOURNAL"} · PAGE{" "}
                  {currentPageIndex + 1} OF {Math.max(cadernoPaginas.length, 1)}
                </small>
                <p className="prompt-text">
                  {cadernoFavoritado
                    ? "This page carries your personal Like seal."
                    : "Mark this page with a personal Like seal to treasure it in your journal."}
                </p>
              </div>

              <div className="inspiration-letter-excerpt">
                <span className="excerpt-label">Volume Keepsakes:</span>
                <blockquote>
                  {(() => {
                    const likedCount = cadernoPaginas.filter((p, idx) =>
                      idx === currentPageIndex ? cadernoFavoritado : Boolean(p.favoritado)
                    ).length;
                    return `${likedCount} ${
                      likedCount === 1 ? "liked page" : "liked pages"
                    } recorded in this volume.`;
                  })()}
                </blockquote>
              </div>

              <div className="inspiration-modal-actions">
                <button
                  type="button"
                  className="btn-shuffle-inspire"
                  onClick={() => setLikeModalOpen(false)}
                >
                  Close
                </button>

                <button
                  type="button"
                  className="primary-cta"
                  onClick={() => {
                    toggleFavoritoCaderno();
                    setLikeModalOpen(false);
                  }}
                >
                  <span>{cadernoFavoritado ? "Remove Like" : "Like this page"}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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

      {/* Guest Photo Upload Restriction Modal */}
      <AnimatePresence>
        {guestPhotoNoticeOpen && (
          <motion.div
            className="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGuestPhotoNoticeOpen(false)}
            style={{ zIndex: 1300 }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="guest-photo-notice-title"
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "430px",
                margin: "auto",
                background: "#1f1812",
                border: "1px solid rgba(207, 169, 111, 0.42)",
                borderRadius: "12px",
                padding: "24px",
                color: "#f5e7d2",
                boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
              }}
            >
              <h3
                id="guest-photo-notice-title"
                style={{
                  margin: "0 0 8px",
                  fontFamily: "var(--font-serif, Georgia, serif)",
                  fontSize: "20px",
                  color: "#f5d7a3",
                }}
              >
                Account Required for Photo Uploads
              </h3>
              <p
                style={{
                  margin: "0 0 16px",
                  fontSize: "13px",
                  lineHeight: 1.55,
                  color: "rgba(245, 231, 210, 0.85)",
                }}
              >
                In guest mode, you can freely write and decorate pages with predefined vintage
                stickers in temporary memory. Sign in or create a free account to upload personal
                photographs and save your scrapbook journal permanently.
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setGuestPhotoNoticeOpen(false)}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "6px",
                    border: "1px solid rgba(207, 169, 111, 0.3)",
                    background: "transparent",
                    color: "#e6d7c3",
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                >
                  Continue as Guest
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGuestPhotoNoticeOpen(false);
                    openGuestPrompt("save");
                  }}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "6px",
                    border: "1px solid rgba(207, 169, 111, 0.6)",
                    background: "linear-gradient(180deg, #c99b5b, #9c7238)",
                    color: "#1b120b",
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                >
                  Sign In / Create Account
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile-First Contextual Overlays (Writing Mode <= 768px only) */}
      {isMobileViewport && !modoFoco && !isEditStudio && (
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
          onSavePage={salvarPagina}
          saving={salvando}
          autosaveStatus={autosaveStatus}
          onNavigate={handleMobileNavigate}
          editorMode={desktopEditorMode}
          onSwitchEditorMode={handleSwitchDesktopMode}
          onViewJournal3D={handleViewJournal3D}
          onPullInspiration={sortearInspiracao}
          onOpenLikeModal={() => {
            playPaperSound();
            setLikeModalOpen(true);
          }}
          isPageLiked={cadernoFavoritado}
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
    </>
  );
}
