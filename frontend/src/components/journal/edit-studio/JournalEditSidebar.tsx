"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ATTACHMENT_FILTER_OPTIONS,
  FONT_OPTIONS,
  INK_OPTIONS,
  PAPER_OPTIONS,
  playPaperSound,
  type BorderlessContourMode,
  type JournalAttachment,
  type JournalAttachmentFilter,
  type JournalAttachmentStyle,
  type JournalSticker,
  type JournalTextBlock,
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
import type { UserUploadedPhoto } from "@/lib/user-uploaded-photos";

export type EditStudioTab = "photos" | "stickers" | "text" | "element" | "paper";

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
  activeNotebookId: string;
  userPhotos: UserUploadedPhoto[];
  uploadingPhoto: boolean;
  photoUploadError: string | null;
  selectedAttachment: JournalAttachment | null;
  selectedSticker: JournalSticker | null;
  selectedTextBlock: JournalTextBlock | null;
  isPendingPhotoPreview: boolean;
  committingPhotoPreview: boolean;
  pendingPhotoError: string | null;
  nextZIndex: number;
  sheetBgId: string;
  onSelectTab: (tab: EditStudioTab) => void;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  onGuestUploadLocked: () => void;
  onUploadDevicePhoto: (file: File) => void;
  onSelectUserPhoto: (photo: UserUploadedPhoto) => void;
  onCommitPhotoPreview: () => void;
  onCancelPhotoPreview: () => void;
  onInsertSticker: (sticker: StickerDefinition) => void;
  onStartStickerDrag?: (
    e: React.PointerEvent<HTMLButtonElement>,
    sticker: StickerDefinition
  ) => void;
  shouldSuppressStickerClick?: () => boolean;
  onAddTextBlock: (preset?: Partial<JournalTextBlock>) => void;
  onRequestEditTextBlock: (id: string) => void;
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
  onUpdateTextBlock: (
    patch: Partial<
      Pick<
        JournalTextBlock,
        "text" | "fontFamilyId" | "fontSize" | "color" | "align" | "fontWeight" | "italic" | "width" | "height" | "rotation"
      >
    >
  ) => void;
  onShiftZIndex: (direction: "forward" | "backward") => void;
  onDuplicateElement: () => void;
  onDeleteElement: () => void;
  onSelectPaper: (paperId: string, color: string) => void;
  onEditCover?: () => void;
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

function derivePhotoName(attachment: JournalAttachment): string {
  const source = attachment.objectKey || attachment.url || "";
  const rawSegment = source.split("/").pop() || "";
  const cleaned = rawSegment.replace(/^\d+-[0-9a-f-]{8,}-/i, "");
  if (cleaned && cleaned.length <= 32) return cleaned;
  if (cleaned) return `${cleaned.slice(0, 24)}…`;
  return "Attached Photograph";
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
    subtitle: "Upload images from your device and choose which ones to place on your page.",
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
    title: "Stickers",
    subtitle: "Transparent ephemera, wax seals, and alphabet cutouts.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 14.4 8.2 20 9l-4 4 .9 5.6L12 16l-4.9 2.6.9-5.6-4-4 5.6-.8L12 3z" />
      </svg>
    ),
  },
  {
    id: "text",
    label: "Text",
    title: "Text Blocks",
    subtitle: "Add independent, movable text blocks to compose annotations or titles on your page.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 7V4h16v3" />
        <path d="M9 20h6" />
        <path d="M12 4v16" />
      </svg>
    ),
  },
  {
    id: "element",
    label: "Element",
    title: "Element Studio",
    subtitle: "Adjust frame, filter, typography, size, angle, and layering for the selected item.",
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
    label: "Paper",
    title: "Paper Appearance",
    subtitle: "Adjust the page stationery paper tone for your composition.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 3v4a1 1 0 0 0 1 1h4" />
        <path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z" />
        <path d="M9 13h6" />
        <path d="M9 17h4" />
      </svg>
    ),
  },
];

export default function JournalEditSidebar({
  activeTab,
  drawerOpen,
  isGuestMode,
  isMobileViewport,
  activeNotebookId,
  userPhotos,
  uploadingPhoto,
  photoUploadError,
  selectedAttachment,
  selectedSticker,
  selectedTextBlock,
  isPendingPhotoPreview,
  committingPhotoPreview,
  pendingPhotoError,
  nextZIndex: _nextZIndex,
  sheetBgId,
  onSelectTab,
  onToggleDrawer,
  onCloseDrawer,
  onGuestUploadLocked,
  onUploadDevicePhoto,
  onSelectUserPhoto,
  onCommitPhotoPreview,
  onCancelPhotoPreview,
  onInsertSticker,
  onStartStickerDrag,
  shouldSuppressStickerClick,
  onAddTextBlock,
  onRequestEditTextBlock,
  onUpdateAttachment,
  onUpdateSticker,
  onUpdateTextBlock,
  onShiftZIndex,
  onDuplicateElement,
  onDeleteElement,
  onSelectPaper,
  onEditCover,
}: JournalEditSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Photos drawer state
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});

  // Stickers drawer filter state ("all" + canonical categories)
  const [stickerFilter, setStickerFilter] = useState<string>("all");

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

    onUploadDevicePhoto(file);
  };

  const combinedUploadError = uploadError || photoUploadError;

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
    <div className="edit-drawer-section edit-drawer-section--photos">
      <div className="edit-photos-upload-col">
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
            disabled={uploadingPhoto}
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
              {uploadingPhoto
                ? "Uploading photo..."
                : isGuestMode
                ? "Sign in to upload personal photos"
                : "Upload from device"}
            </span>
            <span className="edit-upload-hint">
              Drag &amp; drop JPEG, PNG, or WebP up to 5 MB
            </span>
          </button>
        </div>

        {combinedUploadError && (
          <div className="edit-drawer-error" role="alert">
            {combinedUploadError}
          </div>
        )}
      </div>

      {/* User's Own Uploaded Photos */}
      <div className="edit-drawer-block edit-photos-library-col">
        <div className="edit-drawer-block-head">
          <span className="edit-drawer-block-label">Your Uploaded Photos</span>
          <span className="edit-drawer-count">{userPhotos.length}</span>
        </div>

        {userPhotos.length > 0 ? (
          <div className="edit-photo-grid">
            {userPhotos.map((photo) => {
              const broken = Boolean(brokenPhotoIds[photo.id]);
              return (
                <button
                  key={photo.id}
                  type="button"
                  className="edit-photo-thumb-card"
                  onClick={() => {
                    playPaperSound();
                    onSelectUserPhoto(photo);
                  }}
                  title={`Preview "${photo.label}" on journal page`}
                >
                  <span className="edit-photo-thumb-media">
                    {broken ? (
                      <span className="edit-photo-thumb-fallback">Image unavailable</span>
                    ) : (
                      <img
                        src={photo.url}
                        alt={photo.label}
                        loading="lazy"
                        onError={() =>
                          setBrokenPhotoIds((prev) => ({ ...prev, [photo.id]: true }))
                        }
                      />
                    )}
                  </span>
                  <span className="edit-photo-thumb-title">{photo.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="edit-photos-empty">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2.2" />
              <circle cx="8.5" cy="9.5" r="1.5" />
              <path d="m21 15-4.5-4.5L7 20" />
            </svg>
            <strong className="edit-photos-empty-title">No uploaded photos yet</strong>
            <p className="edit-drawer-muted">
              Upload your own JPEG, PNG, or WebP images from your device, then select any photo here to preview and add it to your journal page.
            </p>
          </div>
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
            onPointerDown={(e) => onStartStickerDrag?.(e, stk)}
            onDragStart={(e) => e.preventDefault()}
            onClick={() => {
              if (shouldSuppressStickerClick?.()) return;
              onInsertSticker(stk);
            }}
            title={`Click or drag to place ${stk.name}`}
          >
            <span className="edit-sticker-svg">{renderStickerGraphic(stk.id)}</span>
            <span className="edit-sticker-name">{stk.name}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderTextSection = () => {
    const isNocturne = normalizedPaperId === "nocturne";
    const defaultColor = isNocturne ? "#EFE4CE" : "#262626";
    const accentColor = isNocturne ? "#ead0a1" : "#4A3E31";

    return (
      <div className="edit-drawer-section">
        <div className="edit-drawer-block">
          <div className="edit-drawer-block-head">
            <span className="edit-drawer-block-label">Independent Text</span>
            <button
              type="button"
              className="edit-primary-btn"
              onClick={() => {
                playPaperSound();
                onAddTextBlock({ color: defaultColor });
                if (isMobileViewport) onCloseDrawer();
              }}
            >
              + Add Text
            </button>
          </div>
          <p className="edit-drawer-muted">
            Add standalone text boxes to position headings, captions, or marginal notes anywhere on this page.
          </p>

          <div className="edit-text-presets-grid">
            <button
              type="button"
              className="edit-text-preset-btn"
              onClick={() => {
                playPaperSound();
                onAddTextBlock({
                  text: "Chapter Heading",
                  fontFamilyId: "cormorant",
                  fontSize: 30,
                  fontWeight: 600,
                  color: defaultColor,
                  align: "center",
                  width: 280,
                  height: 68,
                });
                if (isMobileViewport) onCloseDrawer();
              }}
            >
              <strong style={{ fontFamily: FONT_OPTIONS[2].styleFamily, fontSize: "19px" }}>
                Display Serif Heading
              </strong>
              <small>Cormorant · 30px</small>
            </button>

            <button
              type="button"
              className="edit-text-preset-btn"
              onClick={() => {
                playPaperSound();
                onAddTextBlock({
                  text: "A quiet reflection",
                  fontFamilyId: "literary",
                  fontSize: 20,
                  fontWeight: 400,
                  italic: true,
                  color: accentColor,
                  align: "center",
                  width: 248,
                  height: 54,
                });
                if (isMobileViewport) onCloseDrawer();
              }}
            >
              <strong style={{ fontFamily: FONT_OPTIONS[4].styleFamily, fontSize: "16px", fontStyle: "italic" }}>
                Literary Epigraph
              </strong>
              <small>EB Garamond Italic · 20px</small>
            </button>

            <button
              type="button"
              className="edit-text-preset-btn"
              onClick={() => {
                playPaperSound();
                onAddTextBlock({
                  text: "Handwritten note",
                  fontFamilyId: "caveat",
                  fontSize: 26,
                  fontWeight: 400,
                  color: defaultColor,
                  align: "center",
                  rotation: -2,
                  width: 224,
                  height: 60,
                });
                if (isMobileViewport) onCloseDrawer();
              }}
            >
              <strong style={{ fontFamily: FONT_OPTIONS[0].styleFamily, fontSize: "19px" }}>
                Handwritten Margin Note
              </strong>
              <small>Caveat · 26px</small>
            </button>

            <button
              type="button"
              className="edit-text-preset-btn"
              onClick={() => {
                playPaperSound();
                onAddTextBlock({
                  text: "ARCHIVE NOTE · NO. 01",
                  fontFamilyId: "typewriter",
                  fontSize: 15,
                  fontWeight: 400,
                  color: accentColor,
                  align: "center",
                  width: 244,
                  height: 48,
                });
                if (isMobileViewport) onCloseDrawer();
              }}
            >
              <strong style={{ fontFamily: FONT_OPTIONS[3].styleFamily, fontSize: "13px" }}>
                Typewriter Stamp Label
              </strong>
              <small>Special Elite · 15px</small>
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderElementSection = () => {
    if (!selectedAttachment && !selectedSticker && !selectedTextBlock) {
      return (
        <div className="edit-element-empty">
          <svg width="34" height="34" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="20" height="18" rx="2" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
            <circle cx="10.5" cy="11.5" r="2" stroke="currentColor" strokeWidth="1.2" />
            <path d="M6.5 19.5L11.5 14.5L15 18L18 15.5L21.5 19.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p>Select a photo, sticker, or text block on your page to edit its properties.</p>
        </div>
      );
    }

    if (selectedAttachment) {
      const activeFilterId = selectedAttachment.filter || "none";
      return (
        <div className="edit-drawer-section edit-drawer-section--columns">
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

    if (selectedTextBlock) {
      const txt = selectedTextBlock;
      const colorSwatches = [
        ...INK_OPTIONS.map((ink) => ({ id: ink.id, label: ink.name, hex: ink.color })),
        { id: "copper", label: "Terracotta", hex: "#ad5b30" },
        { id: "forest", label: "Botanical Moss", hex: "#2d4f38" },
        { id: "burgundy", label: "Noble Burgundy", hex: "#6f1d2b" },
      ];
      const maxBlockWidth = Math.max(120, JOURNAL_PAGE_WIDTH - Math.max(0, txt.x) - 8);

      return (
        <div className="edit-drawer-section edit-drawer-section--columns">
          <div className="edit-drawer-block">
            <div className="edit-drawer-block-head">
              <span className="edit-drawer-block-label">Text Content</span>
              <button
                type="button"
                className="edit-reset-mini-btn"
                onClick={() => onRequestEditTextBlock(txt.id)}
              >
                Edit on Page
              </button>
            </div>
            <textarea
              className="edit-text-textarea"
              value={txt.text}
              maxLength={1200}
              placeholder="Enter text block content..."
              aria-label="Text block content"
              onChange={(e) => onUpdateTextBlock({ text: e.target.value })}
            />
          </div>

          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Font &amp; Formatting</span>
            <select
              className="edit-drawer-input"
              value={txt.fontFamilyId}
              aria-label="Text block font family"
              onChange={(e) => onUpdateTextBlock({ fontFamilyId: e.target.value })}
            >
              {FONT_OPTIONS.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.name} — {font.previewText}
                </option>
              ))}
            </select>

            <label className="edit-slider-field">
              <div className="edit-slider-head">
                <span>Font Size</span>
                <span className="edit-slider-val">{Math.round(txt.fontSize)}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={72}
                step={1}
                value={Math.min(72, Math.max(12, Math.round(txt.fontSize)))}
                aria-label="Text block font size"
                onChange={(e) => onUpdateTextBlock({ fontSize: Number(e.target.value) })}
              />
            </label>

            <div className="edit-text-align-group" role="group" aria-label="Text alignment and style">
              {(["left", "center", "right"] as const).map((al) => (
                <button
                  key={al}
                  type="button"
                  className={`edit-text-align-btn ${txt.align === al ? "is-active" : ""}`}
                  onClick={() => onUpdateTextBlock({ align: al })}
                >
                  {al === "left" ? "Left" : al === "center" ? "Center" : "Right"}
                </button>
              ))}
              <button
                type="button"
                className={`edit-text-align-btn ${(txt.fontWeight ?? 400) >= 600 ? "is-active" : ""}`}
                onClick={() =>
                  onUpdateTextBlock({ fontWeight: (txt.fontWeight ?? 400) >= 600 ? 400 : 700 })
                }
                title="Toggle bold"
              >
                B
              </button>
              <button
                type="button"
                className={`edit-text-align-btn ${txt.italic ? "is-active" : ""}`}
                onClick={() => onUpdateTextBlock({ italic: !txt.italic })}
                title="Toggle italic"
              >
                <em>I</em>
              </button>
            </div>
          </div>

          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Text Color</span>
            <div className="edit-text-color-row">
              {colorSwatches.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`edit-text-color-swatch ${
                    txt.color.toLowerCase() === preset.hex.toLowerCase() ? "is-active" : ""
                  }`}
                  style={{ backgroundColor: preset.hex }}
                  title={preset.label}
                  aria-label={`Set text color to ${preset.label}`}
                  onClick={() => onUpdateTextBlock({ color: preset.hex })}
                />
              ))}
              <input
                type="color"
                className="edit-text-custom-color"
                value={/^#[0-9a-fA-F]{6}$/.test(txt.color) ? txt.color : "#262626"}
                aria-label="Pick custom text color"
                title="Custom color"
                onChange={(e) => onUpdateTextBlock({ color: e.target.value })}
              />
            </div>
          </div>

          <div className="edit-drawer-block">
            <span className="edit-drawer-block-label">Box &amp; Rotation</span>
            <label className="edit-slider-field">
              <div className="edit-slider-head">
                <span>Box Width</span>
                <span className="edit-slider-val">{Math.round(txt.width)}px</span>
              </div>
              <input
                type="range"
                min={64}
                max={maxBlockWidth}
                step={2}
                value={Math.min(maxBlockWidth, Math.max(64, Math.round(txt.width)))}
                aria-label="Text block width"
                onChange={(e) => onUpdateTextBlock({ width: Number(e.target.value) })}
              />
            </label>

            <div className="edit-slider-field">
              <div className="edit-slider-head">
                <span>Rotation</span>
                <div className="edit-slider-right">
                  <span className="edit-slider-val">{Math.round(txt.rotation || 0)}°</span>
                  {(txt.rotation || 0) !== 0 && (
                    <button
                      type="button"
                      className="edit-reset-mini-btn"
                      onClick={() => onUpdateTextBlock({ rotation: 0 })}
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
                value={Math.round(txt.rotation || 0)}
                aria-label="Text block rotation"
                onChange={(e) => onUpdateTextBlock({ rotation: Number(e.target.value) })}
              />
            </div>
          </div>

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
    }

    return (
      <div className="edit-drawer-section edit-drawer-section--columns">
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
    <div className="edit-drawer-section edit-drawer-section--columns">
      {/* Paper Appearance only — Writing Mode typography/ink stays exclusive to Writing Mode */}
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
    </div>
  );

  return (
    <>
      {/* Top Editing Tool Selector Bar */}
      <nav className="edit-icon-rail" aria-label="Editing categories">
        <div className="edit-icon-rail-list">
          {RAIL_ITEMS.map((item) => {
            const isActive = drawerOpen && activeTab === item.id;
            const hasSelectionBadge =
              item.id === "element" && Boolean(selectedAttachment || selectedSticker || selectedTextBlock);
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
          {onEditCover && (
            <button
              type="button"
              className="edit-rail-btn edit-rail-btn--edit-cover"
              onClick={onEditCover}
              title="Edit Cover"
              aria-label="Edit Cover"
            >
              <span className="edit-rail-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v20H6.5a2.5 2.5 0 0 1 0-5H19" />
                  <path d="M12 8h4" />
                  <path d="M10 12h6" />
                </svg>
              </span>
              <span className="edit-rail-label">Edit Cover</span>
            </button>
          )}
        </div>

        <button
          type="button"
          className="edit-rail-collapse-btn"
          onClick={onToggleDrawer}
          aria-expanded={drawerOpen}
          title={drawerOpen ? "Collapse Panel" : "Expand Panel"}
          aria-label={drawerOpen ? "Collapse Panel" : "Expand Panel"}
        >
          <svg
            width="16"
            height="16"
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
            {drawerOpen ? "Hide Panel" : "Show Panel"}
          </span>
        </button>
      </nav>

      {/* Mobile backdrop for left slide-over panel */}
      {isMobileViewport && drawerOpen && !isPendingPhotoPreview && (
        <div
          className="edit-drawer-backdrop"
          onClick={onCloseDrawer}
          aria-hidden="true"
        />
      )}

      {/* Left-Side Content Viewer Panel */}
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
              aria-label="Close panel"
              title="Close panel"
            >
              ✕
            </button>
          </header>

          <div className="edit-drawer-scroll">
            {activeTab === "photos" && renderPhotosSection()}
            {activeTab === "stickers" && renderStickersSection()}
            {activeTab === "text" && renderTextSection()}
            {activeTab === "element" && renderElementSection()}
            {activeTab === "paper" && renderPaperSection()}
          </div>
        </div>
      </aside>
    </>
  );
}
