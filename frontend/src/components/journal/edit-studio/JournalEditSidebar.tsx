"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ATTACHMENT_FILTER_OPTIONS,
  FONT_OPTIONS,
  INK_OPTIONS,
  PAPER_OPTIONS,
  getNotebookDates,
  getNotebookTheme,
  playPaperSound,
  type BorderlessContourMode,
  type JournalAttachment,
  type JournalAttachmentFilter,
  type JournalAttachmentStyle,
  type JournalSticker,
  type Notebook,
  type NotebookPage,
} from "@/lib/journal-storage";
import {
  JOURNAL_PAGE_HEIGHT,
  JOURNAL_PAGE_WIDTH,
} from "@/lib/journal-page-layout";
import {
  STICKER_CATALOG,
  STICKER_CATEGORIES,
  getStickerById,
  renderStickerGraphic,
  type StickerDefinition,
} from "@/lib/scrapbook-stickers";
import {
  searchVintageArchive,
  type CuratedArchivePhoto,
} from "@/lib/curated-vintage-archive";
import type { JournalPrompt } from "@/lib/prompts";

export type EditStudioTab = "photos" | "stickers" | "element" | "paper" | "journal";

export interface PhotoPreviewCandidate {
  attachment: JournalAttachment;
  pendingFile?: File | null;
  objectUrlToRevoke?: string | null;
  sourceLabel: string;
}

export interface JournalEditSidebarProps {
  activeTab: EditStudioTab;
  drawerOpen: boolean;
  isGuestMode: boolean;
  isMobileViewport: boolean;
  activeNotebook: Notebook | null;
  activeNotebookId: string;
  pages: NotebookPage[];
  currentPageIndex: number;
  canAdvancePage: boolean;
  selectedAttachment: JournalAttachment | null;
  selectedSticker: JournalSticker | null;
  isPendingPhotoPreview: boolean;
  committingPhotoPreview: boolean;
  pendingPhotoError: string | null;
  nextZIndex: number;
  sheetBgId: string;
  inkColorId: string;
  fontFamilyId: string;
  activePrompt: JournalPrompt | null;
  isLikedPage: boolean;
  onSelectTab: (tab: EditStudioTab) => void;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  onGuestUploadLocked: () => void;
  onStartPhotoPreview: (candidate: PhotoPreviewCandidate) => void;
  onCommitPhotoPreview: () => void;
  onCancelPhotoPreview: () => void;
  onInsertSticker: (sticker: StickerDefinition) => void;
  onUpdateAttachment: (
    patch: Partial<
      Pick<
        JournalAttachment,
        "style" | "borderlessContour" | "filter" | "caption" | "width" | "height" | "rotation"
      >
    >
  ) => void;
  onUpdateSticker: (
    patch: Partial<Pick<JournalSticker, "scale" | "rotation">>
  ) => void;
  onShiftZIndex: (direction: "forward" | "backward") => void;
  onDuplicateElement: () => void;
  onDeleteElement: () => void;
  onSelectPaper: (paperId: string, color: string) => void;
  onSelectInk: (inkId: string, color: string) => void;
  onSelectFont: (fontId: string) => void;
  onOpenNotebookDrawer: () => void;
  onSelectPage: (index: number) => void;
  onNextPage: () => void;
  onViewJournal3D: () => void;
  onOpenLikeModal: () => void;
  onPullInspiration: () => void;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_UPLOAD_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

const LEGACY_PAPER_MAP: Record<string, string> = {
  marfim: "ivory",
  pergaminho: "cream",
  kraft: "warm-beige",
  branco: "antique-white",
};

const DISPLAY_PAPER_NAMES: Record<string, string> = {
  cream: "Antique Cream",
  "warm-beige": "Kraft",
  "dusty-rose": "Dusty Rose",
  nocturne: "Nocturne",
};

const PHOTO_FRAME_PRESETS: Array<{
  id: string;
  label: string;
  style: JournalAttachmentStyle;
  borderlessContour?: BorderlessContourMode;
}> = [
  { id: "none", label: "No Frame", style: "plain", borderlessContour: "none" },
  { id: "polaroid", label: "Polaroid", style: "polaroid" },
  { id: "washi", label: "Adhesive Tape", style: "washi" },
  { id: "torn", label: "Torn Paper", style: "plain", borderlessContour: "paper" },
  { id: "vintage", label: "Vintage", style: "vintage" },
];

const TYPOGRAPHY_GROUPS: Array<{
  groupLabel: string;
  fontIds: readonly string[];
}> = [
  { groupLabel: "Handwritten", fontIds: ["caveat"] },
  { groupLabel: "Literary", fontIds: ["garamond", "cormorant", "literary"] },
  { groupLabel: "Typewriter", fontIds: ["typewriter"] },
];

function derivePhotoName(attachment: JournalAttachment): string {
  const source = attachment.objectKey || attachment.url || "";
  const rawSegment = source.split("/").pop() || "";
  const cleaned = rawSegment.replace(/^\d+-[0-9a-f-]{8,}-/i, "");
  if (cleaned && cleaned.length <= 32) return cleaned;
  if (cleaned) return `${cleaned.slice(0, 24)}…`;
  return "Attached Photograph";
}

function getPageSnippet(page: NotebookPage): string {
  const title = page.titulo?.trim();
  if (title) return title;
  const content = page.conteudo?.trim().replace(/\s+/g, " ");
  if (content) return content.length > 42 ? `${content.slice(0, 42)}…` : content;
  return "Untitled blank sheet";
}

const RAIL_ITEMS: Array<{
  id: EditStudioTab;
  label: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    id: "photos",
    label: "Photos",
    title: "Photos & Memories",
    subtitle: "Upload from device or browse the curated vintage archive.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2.2" />
        <circle cx="8.5" cy="9.5" r="1.5" />
        <path d="m21 15-4.5-4.5L7 20" />
      </svg>
    ),
  },
  {
    id: "stickers",
    label: "Stickers",
    title: "Stickers & Seals",
    subtitle: "Archival stamps, ribbons, botanicals, and ephemera.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 14.4 8.2 20 9l-4 4 .9 5.6L12 16l-4.9 2.6.9-5.6-4-4 5.6-.8L12 3z" />
      </svg>
    ),
  },
  {
    id: "element",
    label: "Element",
    title: "Element Studio",
    subtitle: "Frame, filter, size, angle, and layering controls for the selected item.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v3" />
        <path d="M18.4 5.6 16.2 7.8" />
        <path d="M21 12h-3" />
        <path d="M4 12h3" />
        <path d="M5.6 5.6 7.8 7.8" />
        <rect x="7" y="10" width="10" height="10" rx="1.8" />
      </svg>
    ),
  },
  {
    id: "paper",
    label: "Paper & Ink",
    title: "Paper & Ink",
    subtitle: "Adjust page stationery paper, fountain pen ink, and script.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 3v4a1 1 0 0 0 1 1h4" />
        <path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z" />
        <path d="M9 13h6" />
        <path d="M9 17h4" />
      </svg>
    ),
  },
  {
    id: "journal",
    label: "Journal",
    title: "Journal & Pages",
    subtitle: "Active volume, page index, and writing inspiration.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v20H6.5a2.5 2.5 0 0 1 0-5H19" />
        <path d="M8 7h6" />
        <path d="M8 11h4" />
      </svg>
    ),
  },
];

export default function JournalEditSidebar({
  activeTab,
  drawerOpen,
  isGuestMode,
  isMobileViewport,
  activeNotebook,
  activeNotebookId,
  pages,
  currentPageIndex,
  canAdvancePage,
  selectedAttachment,
  selectedSticker,
  isPendingPhotoPreview,
  committingPhotoPreview,
  pendingPhotoError,
  nextZIndex,
  sheetBgId,
  inkColorId,
  fontFamilyId,
  activePrompt,
  isLikedPage,
  onSelectTab,
  onToggleDrawer,
  onCloseDrawer,
  onGuestUploadLocked,
  onStartPhotoPreview,
  onCommitPhotoPreview,
  onCancelPhotoPreview,
  onInsertSticker,
  onUpdateAttachment,
  onUpdateSticker,
  onShiftZIndex,
  onDuplicateElement,
  onDeleteElement,
  onSelectPaper,
  onSelectInk,
  onSelectFont,
  onOpenNotebookDrawer,
  onSelectPage,
  onNextPage,
  onViewJournal3D,
  onOpenLikeModal,
  onPullInspiration,
}: JournalEditSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Photos drawer state
  const [archiveQuery, setArchiveQuery] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [brokenArchiveIds, setBrokenArchiveIds] = useState<Record<string, boolean>>({});

  // Stickers drawer filter state ("all" + canonical categories)
  const [stickerFilter, setStickerFilter] = useState<string>("all");

  const filteredArchivePhotos = useMemo(
    () => searchVintageArchive(archiveQuery),
    [archiveQuery]
  );

  const filteredStickers = useMemo(() => {
    if (stickerFilter === "all") return STICKER_CATALOG;
    return STICKER_CATALOG.filter((stk) => stk.category === stickerFilter);
  }, [stickerFilter]);

  const uniquePapers = useMemo(() => {
    const seen = new Set<string>();
    return PAPER_OPTIONS.filter((paper) => {
      const displayName = DISPLAY_PAPER_NAMES[paper.id] || paper.name;
      if (seen.has(displayName)) return false;
      seen.add(displayName);
      return true;
    });
  }, []);

  const normalizedPaperId = LEGACY_PAPER_MAP[sheetBgId] || sheetBgId;
  const activeTabMeta =
    RAIL_ITEMS.find((item) => item.id === activeTab) || RAIL_ITEMS[0];

  const handleSelectDeviceFile = (file: File | undefined) => {
    if (!file) return;
    if (isGuestMode) {
      onGuestUploadLocked();
      return;
    }
    setUploadError(null);

    if (!ALLOWED_UPLOAD_MIMES.has(file.type)) {
      setUploadError("Please choose a JPEG, PNG, or WebP photograph.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("Photograph exceeds the 5 MB size limit.");
      return;
    }
    if (!activeNotebookId) {
      setUploadError("Create or select a journal volume before uploading photos.");
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const ratio = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
      const w = Math.min(196, Math.max(110, img.naturalWidth));
      const h = Math.min(250, Math.max(90, Math.round(w / ratio)));
      playPaperSound();
      const attachment: JournalAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        objectKey: `pending-upload:${file.name}`,
        url: objUrl,
        width: w,
        height: h + 24,
        x: Math.round((JOURNAL_PAGE_WIDTH - w) / 2),
        y: 120,
        rotation: -2,
        zIndex: nextZIndex,
        style: "polaroid",
        filter: "none",
        caption: "",
      };
      onStartPhotoPreview({
        attachment,
        pendingFile: file,
        objectUrlToRevoke: objUrl,
        sourceLabel: file.name,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setUploadError("Could not read this image file.");
    };
    img.src = objUrl;
  };

  const handleSelectArchivePhoto = (photo: CuratedArchivePhoto) => {
    playPaperSound();
    const attachment: JournalAttachment = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      objectKey: `curated:${photo.id}`,
      url: photo.url,
      width: photo.width,
      height: photo.height + 24,
      x: Math.max(24, Math.round((JOURNAL_PAGE_WIDTH - photo.width) / 2)),
      y: 130,
      rotation: -2,
      zIndex: nextZIndex,
      style: "polaroid",
      filter: "none",
      caption: photo.title,
    };
    onStartPhotoPreview({
      attachment,
      sourceLabel: photo.title,
    });
  };

  const activeFramePresetId = selectedAttachment
    ? selectedAttachment.style === "polaroid"
      ? "polaroid"
      : selectedAttachment.style === "washi"
      ? "washi"
      : selectedAttachment.style === "vintage"
      ? "vintage"
      : selectedAttachment.borderlessContour === "paper"
      ? "torn"
      : "none"
    : "polaroid";

  const maxPhotoWidth = selectedAttachment
    ? Math.max(80, JOURNAL_PAGE_WIDTH - (selectedAttachment.x || 0) - 8)
    : 360;

  const handlePhotoWidthChange = (nextWidth: number) => {
    if (!selectedAttachment) return;
    const aspect =
      selectedAttachment.width > 0 && selectedAttachment.height > 0
        ? selectedAttachment.width / selectedAttachment.height
        : 1;
    const clampedW = Math.min(maxPhotoWidth, Math.max(64, Math.round(nextWidth)));
    const maxH = Math.max(56, JOURNAL_PAGE_HEIGHT - (selectedAttachment.y || 0) - 8);
    const clampedH = Math.min(maxH, Math.max(56, Math.round(clampedW / aspect)));
    onUpdateAttachment({ width: clampedW, height: clampedH });
  };

  const stickerDef = selectedSticker
    ? getStickerById(selectedSticker.stickerId)
    : undefined;

  const renderPhotosSection = () => (
    <div className="edit-drawer-section">
      {/* Device Upload Dropzone */}
      <div
        className={`edit-upload-dropzone ${dragActive ? "is-dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleSelectDeviceFile(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            handleSelectDeviceFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="edit-upload-trigger"
          onClick={() => {
            if (isGuestMode) {
              onGuestUploadLocked();
              return;
            }
            fileInputRef.current?.click();
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span className="edit-upload-title">
            {isGuestMode ? "Sign in to upload personal photos" : "Upload from device"}
          </span>
          <span className="edit-upload-hint">
            Drag &amp; drop JPEG, PNG, or WebP (previews live on page)
          </span>
        </button>
      </div>

      {uploadError && (
        <div className="edit-drawer-error" role="alert">
          {uploadError}
        </div>
      )}

      {/* Search Vintage Archive */}
      <div className="edit-drawer-block">
        <div className="edit-drawer-block-head">
          <span className="edit-drawer-block-label">Curated Vintage Archive</span>
          <span className="edit-drawer-count">{filteredArchivePhotos.length}</span>
        </div>
        <div className="edit-search-box">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={archiveQuery}
            onChange={(e) => setArchiveQuery(e.target.value)}
            placeholder="Search vintage archive..."
            aria-label="Search curated vintage archive"
          />
        </div>

        {filteredArchivePhotos.length > 0 ? (
          <div className="edit-photo-grid">
            {filteredArchivePhotos.map((photo) => {
              const broken = Boolean(brokenArchiveIds[photo.id]);
              return (
                <button
                  key={photo.id}
                  type="button"
                  className="edit-photo-thumb-card"
                  onClick={() => handleSelectArchivePhoto(photo)}
                  title={`Preview "${photo.title}" on journal page`}
                >
                  <span className="edit-photo-thumb-media">
                    {broken ? (
                      <span className="edit-photo-thumb-fallback">Image unavailable</span>
                    ) : (
                      <img
                        src={photo.url}
                        alt={photo.title}
                        loading="lazy"
                        onError={() =>
                          setBrokenArchiveIds((prev) => ({ ...prev, [photo.id]: true }))
                        }
                      />
                    )}
                  </span>
                  <span className="edit-photo-thumb-title">{photo.title}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="edit-drawer-muted">No archive photographs matched &ldquo;{archiveQuery}&rdquo;.</p>
        )}
      </div>
    </div>
  );

  const renderStickersSection = () => (
    <div className="edit-drawer-section">
      <div className="edit-filter-pills" role="tablist" aria-label="Sticker categories">
        <button
          type="button"
          role="tab"
          aria-selected={stickerFilter === "all"}
          className={`edit-chip-btn ${stickerFilter === "all" ? "is-active" : ""}`}
          onClick={() => setStickerFilter("all")}
        >
          All
        </button>
        {STICKER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={stickerFilter === cat.id}
            className={`edit-chip-btn ${stickerFilter === cat.id ? "is-active" : ""}`}
            onClick={() => setStickerFilter(cat.id)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="edit-sticker-grid">
        {filteredStickers.map((stk) => (
          <button
            key={stk.id}
            type="button"
            className="edit-sticker-card"
            onClick={() => {
              onInsertSticker(stk);
              if (isMobileViewport) onCloseDrawer();
            }}
            title={`Insert ${stk.name}`}
          >
            <span className="edit-sticker-svg">{renderStickerGraphic(stk.id)}</span>
            <span className="edit-sticker-name">{stk.name}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderElementSection = () => {
    if (!selectedAttachment && !selectedSticker) {
      return (
        <div className="edit-element-empty">
          <svg width="34" height="34" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="20" height="18" rx="2" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
            <circle cx="10.5" cy="11.5" r="2" stroke="currentColor" strokeWidth="1.2" />
            <path d="M6.5 19.5L11.5 14.5L15 18L18 15.5L21.5 19.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p>Select a photo or sticker on your page to edit its properties.</p>
        </div>
      );
    }

    if (selectedAttachment) {
      const activeFilterId = selectedAttachment.filter || "none";
      return (
        <div className="edit-drawer-section">
          {isPendingPhotoPreview && (
            <div className="edit-preview-confirm-bar" role="region" aria-label="Temporary photo preview actions">
              <div className="edit-preview-confirm-head">
                <span className="edit-preview-badge">Temporary Preview</span>
                <span className="edit-preview-note">Not yet saved on this page</span>
              </div>
              {pendingPhotoError && (
                <div className="edit-drawer-error" role="alert">
                  {pendingPhotoError}
                </div>
              )}
              <div className="edit-preview-confirm-actions">
                <button
                  type="button"
                  className="edit-primary-btn"
                  onClick={onCommitPhotoPreview}
                  disabled={committingPhotoPreview}
                >
                  {committingPhotoPreview ? "Adding..." : "Add to Page"}
                </button>
                <button
                  type="button"
                  className="edit-secondary-btn"
                  onClick={onCancelPhotoPreview}
                  disabled={committingPhotoPreview}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="edit-element-summary">
            <div className="edit-element-thumb">
              <img
                src={selectedAttachment.url}
                alt={selectedAttachment.caption || derivePhotoName(selectedAttachment)}
              />
            </div>
            <div className="edit-element-info">
              <span className="edit-element-name" title={derivePhotoName(selectedAttachment)}>
                {derivePhotoName(selectedAttachment)}
              </span>
              <span className="edit-element-dims">
                {isPendingPhotoPreview ? "Preview · " : ""}
                {Math.round(selectedAttachment.width)} × {Math.round(selectedAttachment.height)} px
              </span>
            </div>
          </div>

          {/* Block A — Frame */}
          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Frame</span>
            <div className="edit-frame-grid" role="radiogroup" aria-label="Photo frame style">
              {PHOTO_FRAME_PRESETS.map((preset) => {
                const isActive = activeFramePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={`edit-frame-option ${isActive ? "is-active" : ""}`}
                    onClick={() => {
                      playPaperSound();
                      onUpdateAttachment({
                        style: preset.style,
                        borderlessContour:
                          preset.style === "plain"
                            ? preset.borderlessContour || "none"
                            : undefined,
                      });
                    }}
                  >
                    <span className={`edit-frame-preview is-${preset.id}`} aria-hidden="true" />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="edit-field-stack">
              <span className="edit-field-caption">Caption</span>
              <input
                type="text"
                className="edit-drawer-input"
                value={selectedAttachment.caption || ""}
                maxLength={80}
                placeholder="Write a memory note..."
                aria-label="Selected photo caption"
                onChange={(e) => onUpdateAttachment({ caption: e.target.value })}
              />
            </label>
          </div>

          {/* Block A2 — Image Filters */}
          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Filter</span>
            <div className="edit-filter-pills" role="radiogroup" aria-label="Photo color filter">
              {ATTACHMENT_FILTER_OPTIONS.map((filterOpt) => {
                const isSelected = activeFilterId === filterOpt.id;
                return (
                  <button
                    key={filterOpt.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`edit-chip-btn ${isSelected ? "is-active" : ""}`}
                    onClick={() => {
                      playPaperSound();
                      onUpdateAttachment({ filter: filterOpt.id as JournalAttachmentFilter });
                    }}
                  >
                    {filterOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Block B — Adjustments */}
          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Adjustments</span>
            <label className="edit-slider-field">
              <div className="edit-slider-head">
                <span>Size</span>
                <span className="edit-slider-val">{Math.round(selectedAttachment.width)}px</span>
              </div>
              <input
                type="range"
                min={64}
                max={maxPhotoWidth}
                step={2}
                value={Math.min(maxPhotoWidth, Math.max(64, Math.round(selectedAttachment.width)))}
                aria-label="Photo size"
                onChange={(e) => handlePhotoWidthChange(Number(e.target.value))}
              />
            </label>

            <div className="edit-slider-field">
              <div className="edit-slider-head">
                <span>Rotation</span>
                <div className="edit-slider-right">
                  <span className="edit-slider-val">
                    {Math.round(selectedAttachment.rotation || 0)}°
                  </span>
                  {(selectedAttachment.rotation || 0) !== 0 && (
                    <button
                      type="button"
                      className="edit-reset-mini-btn"
                      onClick={() => onUpdateAttachment({ rotation: 0 })}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={Math.round(selectedAttachment.rotation || 0)}
                aria-label="Photo rotation"
                onChange={(e) => onUpdateAttachment({ rotation: Number(e.target.value) })}
              />
            </div>
          </div>

          {/* Block C — Layers and Actions (committed page items only) */}
          {!isPendingPhotoPreview && (
            <div className="edit-drawer-block">
              <span className="edit-drawer-block-label">Layers &amp; Actions</span>
              <div className="edit-action-grid">
                <button type="button" className="edit-secondary-btn" onClick={() => onShiftZIndex("forward")}>
                  Bring to Front
                </button>
                <button type="button" className="edit-secondary-btn" onClick={() => onShiftZIndex("backward")}>
                  Send to Back
                </button>
                <button type="button" className="edit-secondary-btn" onClick={onDuplicateElement}>
                  Duplicate
                </button>
                <button type="button" className="edit-danger-btn" onClick={onDeleteElement}>
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="edit-drawer-section">
        <div className="edit-element-summary">
          <div className="edit-element-thumb is-sticker">
            {renderStickerGraphic(selectedSticker!.stickerId)}
          </div>
          <div className="edit-element-info">
            <span className="edit-element-name">{stickerDef?.name ?? "Vintage Sticker"}</span>
            <span className="edit-element-dims">
              Sticker · {Math.round(selectedSticker!.scale * 100)}%
            </span>
          </div>
        </div>

        {/* Block B — Adjustments */}
        <div className="edit-drawer-block">
          <span className="edit-drawer-block-label">Adjustments</span>
          <label className="edit-slider-field">
            <div className="edit-slider-head">
              <span>Size</span>
              <span className="edit-slider-val">{(selectedSticker!.scale || 1).toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.45}
              max={2.4}
              step={0.05}
              value={selectedSticker!.scale || 1}
              aria-label="Sticker size"
              onChange={(e) => onUpdateSticker({ scale: Number(e.target.value) })}
            />
          </label>

          <div className="edit-slider-field">
            <div className="edit-slider-head">
              <span>Rotation</span>
              <div className="edit-slider-right">
                <span className="edit-slider-val">
                  {Math.round(selectedSticker!.rotation || 0)}°
                </span>
                {(selectedSticker!.rotation || 0) !== 0 && (
                  <button
                    type="button"
                    className="edit-reset-mini-btn"
                    onClick={() => onUpdateSticker({ rotation: 0 })}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={Math.round(selectedSticker!.rotation || 0)}
              aria-label="Sticker rotation"
              onChange={(e) => onUpdateSticker({ rotation: Number(e.target.value) })}
            />
          </div>
        </div>

        {/* Block C — Layers and Actions */}
        <div className="edit-drawer-block">
          <span className="edit-drawer-block-label">Layers &amp; Actions</span>
          <div className="edit-action-grid">
            <button type="button" className="edit-secondary-btn" onClick={() => onShiftZIndex("forward")}>
              Bring to Front
            </button>
            <button type="button" className="edit-secondary-btn" onClick={() => onShiftZIndex("backward")}>
              Send to Back
            </button>
            <button type="button" className="edit-secondary-btn" onClick={onDuplicateElement}>
              Duplicate
            </button>
            <button type="button" className="edit-danger-btn" onClick={onDeleteElement}>
              Delete
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderPaperSection = () => (
    <div className="edit-drawer-section">
      {/* Block A — Paper */}
      <div className="edit-drawer-block">
        <span className="edit-drawer-block-label">Paper</span>
        <div className="edit-paper-swatch-grid" role="radiogroup" aria-label="Sheet paper appearance">
          {uniquePapers.map((paper) => {
            const isSelected = normalizedPaperId === paper.id || sheetBgId === paper.id;
            const displayName = DISPLAY_PAPER_NAMES[paper.id] || paper.name;
            return (
              <button
                key={paper.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`edit-paper-swatch-card ${isSelected ? "is-selected" : ""}`}
                onClick={() => {
                  playPaperSound();
                  onSelectPaper(paper.id, paper.color);
                }}
              >
                <span
                  className="edit-paper-swatch-preview"
                  style={{ backgroundColor: paper.color }}
                >
                  {isSelected && (
                    <span className="edit-swatch-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </span>
                <span className="edit-paper-swatch-name">{displayName}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Block B — Ink & Typography */}
      <div className="edit-drawer-block">
        <span className="edit-drawer-block-label">Pen Ink</span>
        <div className="edit-ink-row" role="radiogroup" aria-label="Pen ink color">
          {INK_OPTIONS.map((ink) => {
            const isSelected = inkColorId === ink.id;
            return (
              <button
                key={ink.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`edit-ink-pill ${isSelected ? "is-selected" : ""}`}
                onClick={() => {
                  playPaperSound();
                  onSelectInk(ink.id, ink.color);
                }}
                title={ink.name}
              >
                <span className="edit-ink-dot" style={{ backgroundColor: ink.color }} />
                <span>{ink.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="edit-drawer-block">
        <span className="edit-drawer-block-label">Typography</span>
        <div className="edit-font-groups" role="radiogroup" aria-label="Typography style">
          {TYPOGRAPHY_GROUPS.map((group) => (
            <div key={group.groupLabel} className="edit-font-group">
              <span className="edit-font-group-title">{group.groupLabel}</span>
              {group.fontIds.map((fontId) => {
                const font = FONT_OPTIONS.find((f) => f.id === fontId);
                if (!font) return null;
                const isSelected = fontFamilyId === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`edit-font-option ${isSelected ? "is-selected" : ""}`}
                    onClick={() => {
                      playPaperSound();
                      onSelectFont(font.id);
                    }}
                  >
                    <span
                      className="edit-font-option-name"
                      style={{
                        fontFamily: font.styleFamily,
                        fontStyle: font.id === "literary" ? "italic" : "normal",
                      }}
                    >
                      {font.name}
                    </span>
                    <span className="edit-font-option-sub">{font.previewText}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderJournalSection = () => {
    const theme = activeNotebook ? getNotebookTheme(activeNotebook.corCapa) : null;
    const dates = activeNotebook ? getNotebookDates(activeNotebook) : null;

    return (
      <div className="edit-drawer-section">
        {/* Block A — Active Notebook */}
        <div className="edit-drawer-block">
          <span className="edit-drawer-block-label">Active Notebook</span>
          {activeNotebook && theme && dates ? (
            <div className="edit-notebook-card">
              <div className="edit-notebook-cover" style={{ background: theme.cardGradient }}>
                <span
                  className="edit-notebook-ribbon"
                  style={{ backgroundColor: theme.ribbonColor }}
                  aria-hidden="true"
                />
              </div>
              <div className="edit-notebook-copy">
                <strong className="edit-notebook-title">{activeNotebook.nome}</strong>
                <span className="edit-notebook-meta">Updated {dates.updated}</span>
              </div>
              <div className="edit-notebook-actions">
                <button
                  type="button"
                  className="edit-secondary-btn"
                  onClick={onOpenNotebookDrawer}
                >
                  Change Notebook
                </button>
                <button
                  type="button"
                  className="edit-secondary-btn"
                  onClick={onViewJournal3D}
                >
                  View 3D
                </button>
              </div>
              <a
                href="/cover-editor"
                className="edit-secondary-btn"
                style={{ textDecoration: "none", display: "block" }}
              >
                Edit Cover
              </a>
            </div>
          ) : (
            <div className="edit-notebook-empty">
              <p>No journal volume selected yet.</p>
              <button
                type="button"
                className="edit-primary-btn"
                onClick={onOpenNotebookDrawer}
              >
                + Select or Create Journal
              </button>
            </div>
          )}
        </div>

        {/* Block B — Pages */}
        <div className="edit-drawer-block">
          <div className="edit-drawer-block-head">
            <span className="edit-drawer-block-label">Pages</span>
            <span className="edit-drawer-count">{pages.length}</span>
          </div>

          {pages.length > 0 ? (
            <div className="edit-pages-list">
              {pages.map((pg, idx) => {
                const isCurrent = idx === currentPageIndex;
                const itemCount =
                  (pg.attachments?.length || 0) + (pg.stickers?.length || 0);
                return (
                  <button
                    key={pg.id || idx}
                    type="button"
                    className={`edit-page-row ${isCurrent ? "is-active" : ""}`}
                    onClick={() => onSelectPage(idx)}
                    aria-current={isCurrent ? "page" : undefined}
                  >
                    <span className="edit-page-num">Page {idx + 1}</span>
                    <span className="edit-page-snippet">{getPageSnippet(pg)}</span>
                    {itemCount > 0 && (
                      <span className="edit-page-badge">{itemCount}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="edit-drawer-muted">This notebook has no pages yet.</p>
          )}

          <div className="edit-action-grid">
            <button
              type="button"
              className="edit-secondary-btn"
              onClick={onNextPage}
              disabled={!canAdvancePage}
              title={
                canAdvancePage
                  ? "Open next page"
                  : "Write text or title before adding more blank sheets (max 3 ahead)"
              }
            >
              + Next Page
            </button>
            <button
              type="button"
              className={`edit-secondary-btn ${isLikedPage ? "is-liked" : ""}`}
              onClick={onOpenLikeModal}
            >
              {isLikedPage ? "♥ Liked" : "♡ Like Page"}
            </button>
          </div>
        </div>

        {/* Block C — Pull Inspiration */}
        <div className="edit-drawer-block">
          <span className="edit-drawer-block-label">Pull Inspiration</span>
          {activePrompt && (
            <div className="edit-active-prompt-summary">
              <span className="edit-active-prompt-meta">
                {activePrompt.category} · #{String(activePrompt.id).padStart(2, "0")}
              </span>
              <p className="edit-active-prompt-text">“{activePrompt.prompt}”</p>
            </div>
          )}
          <button
            type="button"
            className="edit-primary-btn"
            onClick={onPullInspiration}
          >
            ✦ Pull Inspiration
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`edit-dual-sidebar ${drawerOpen ? "is-drawer-open" : "is-drawer-collapsed"}`}
      aria-label="Edit Mode tools"
    >
      {/* Mobile backdrop when bottom sheet drawer is expanded (omitted when live previewing so canvas remains interactive) */}
      {isMobileViewport && drawerOpen && !isPendingPhotoPreview && (
        <div
          className="edit-drawer-backdrop"
          onClick={onCloseDrawer}
          aria-hidden="true"
        />
      )}

      {/* Column 1: Fixed Icon Rail (68px desktop, bottom bar mobile) */}
      <nav className="edit-icon-rail" aria-label="Editing categories">
        <div className="edit-icon-rail-list">
          {RAIL_ITEMS.map((item) => {
            const isActive = drawerOpen && activeTab === item.id;
            const hasSelectionBadge =
              item.id === "element" && Boolean(selectedAttachment || selectedSticker);
            return (
              <button
                key={item.id}
                type="button"
                className={`edit-rail-btn ${isActive ? "is-active" : ""}`}
                aria-pressed={isActive}
                onClick={() => onSelectTab(item.id)}
                title={item.label}
              >
                <span className="edit-rail-icon">
                  {item.icon}
                  {hasSelectionBadge && (
                    <span className="edit-rail-selection-dot" aria-hidden="true" />
                  )}
                </span>
                <span className="edit-rail-label">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="edit-rail-collapse-btn"
          onClick={onToggleDrawer}
          aria-expanded={drawerOpen}
          title={drawerOpen ? "Collapse Drawer" : "Expand Drawer"}
          aria-label={drawerOpen ? "Collapse Drawer" : "Expand Drawer"}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{
              transform: drawerOpen ? "rotate(0deg)" : "rotate(180deg)",
              transition: "transform 0.2s ease",
            }}
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span className="edit-rail-label">
            {drawerOpen ? "Collapse" : "Expand"}
          </span>
        </button>
      </nav>

      {/* Column 2: Expandable Content Drawer (300px desktop) */}
      <aside
        className={`edit-content-drawer ${drawerOpen ? "is-open" : "is-collapsed"} ${
          isMobileViewport && isPendingPhotoPreview ? "is-preview-compact" : ""
        }`}
        aria-label={`${activeTabMeta.title} panel`}
        aria-hidden={!drawerOpen}
      >
        <div className="edit-content-drawer-inner">
          <header className="edit-drawer-header">
            <div>
              <h2 className="edit-drawer-title">{activeTabMeta.title}</h2>
              <p className="edit-drawer-subtitle">{activeTabMeta.subtitle}</p>
            </div>
            <button
              type="button"
              className="edit-drawer-close-btn"
              onClick={onCloseDrawer}
              aria-label="Close drawer"
              title="Collapse drawer"
            >
              ✕
            </button>
          </header>

          <div className="edit-drawer-scroll">
            {activeTab === "photos" && renderPhotosSection()}
            {activeTab === "stickers" && renderStickersSection()}
            {activeTab === "element" && renderElementSection()}
            {activeTab === "paper" && renderPaperSection()}
            {activeTab === "journal" && renderJournalSection()}
          </div>
        </div>
      </aside>
    </div>
  );
}
