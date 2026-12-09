"use client";

import React, { useMemo, useRef, useState } from "react";
import type { UserUploadedPhoto } from "@/lib/user-uploaded-photos";
import {
  ATTACHMENT_FILTER_OPTIONS,
  NOTEBOOK_COLOR_OPTIONS,
  playPaperSound,
  type BorderlessContourMode,
  type JournalAttachmentFilter,
  type JournalAttachmentStyle,
  type NotebookCoverColor,
} from "@/lib/journal-storage";
import {
  COVER_FONT_OPTIONS,
  COVER_TEXT_COLOR_PRESETS,
  type CoverElement,
  type CoverImageElement,
  type CoverTextElement,
} from "@/lib/cover-design";
import {
  STICKER_CATALOG,
  STICKER_CATEGORIES,
  getStickerById,
  renderStickerGraphic,
  type StickerDefinition,
} from "@/lib/scrapbook-stickers";

export type CoverSidebarTabId = "photos" | "stickers" | "text" | "element" | "cover";

export interface CoverEditorSidebarProps {
  activeTab: CoverSidebarTabId;
  drawerOpen: boolean;
  isMobileViewport: boolean;
  uploadingPhoto: boolean;
  uploadError: string | null;
  userPhotos: UserUploadedPhoto[];
  backgroundColorId: NotebookCoverColor;
  elements: CoverElement[];
  selectedElement: CoverElement | null;
  onSelectTab: (tab: CoverSidebarTabId) => void;
  onCloseDrawer: () => void;
  onToggleDrawer: () => void;
  onUploadPhotoFile: (file: File) => void;
  onSelectUserPhoto: (photo: UserUploadedPhoto) => void;
  onInsertSticker: (sticker: StickerDefinition) => void;
  onStartStickerDrag?: (
    e: React.PointerEvent<HTMLButtonElement>,
    sticker: StickerDefinition
  ) => void;
  shouldSuppressStickerClick?: () => boolean;
  onAddTextElement: (preset?: Partial<CoverTextElement>) => void;
  onSelectElement: (id: string | null) => void;
  onRequestEditText: (id: string) => void;
  onUpdateElement: (id: string, patch: Partial<CoverElement>, commit?: boolean) => void;
  onCenterElement: (id: string) => void;
  onShiftLayer: (id: string, dir: "forward" | "backward" | "front" | "back") => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  onChangeBackgroundColor: (colorId: NotebookCoverColor) => void;
}

const RAIL_ITEMS: ReadonlyArray<{
  id: CoverSidebarTabId;
  label: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    id: "photos",
    label: "Photos",
    title: "Cover Photographs",
    subtitle: "Upload images from your device and choose which ones to place on your cover.",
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
    title: "Cover Typography",
    subtitle: "Place editable text anywhere on your cover with classic archival fonts.",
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
    subtitle: "Adjust selected cover images, typography, sizing, rotation, and layers.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2" />
        <path d="M12 2v4" />
        <path d="M12 18v4" />
        <path d="M2 12h4" />
        <path d="M18 12h4" />
      </svg>
    ),
  },
  {
    id: "cover",
    label: "Leather",
    title: "Leather Binding",
    subtitle: "Switch the bound leather base color while keeping your cover artwork.",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19v20H6.5a2.5 2.5 0 0 1 0-5H19" />
      </svg>
    ),
  },
];

const COVER_FRAME_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  style: JournalAttachmentStyle;
  borderlessContour?: BorderlessContourMode;
}> = [
  { id: "none", label: "Clean", style: "plain", borderlessContour: "none" },
  { id: "torn", label: "Paper Cut", style: "plain", borderlessContour: "paper" },
  { id: "polaroid", label: "Polaroid", style: "polaroid" },
  { id: "washi", label: "Washi", style: "washi" },
  { id: "vintage", label: "Vintage", style: "vintage" },
];

export default function CoverEditorSidebar({
  activeTab,
  drawerOpen,
  isMobileViewport,
  uploadingPhoto,
  uploadError,
  userPhotos,
  backgroundColorId,
  elements,
  selectedElement,
  onSelectTab,
  onCloseDrawer,
  onToggleDrawer,
  onUploadPhotoFile,
  onSelectUserPhoto,
  onInsertSticker,
  onStartStickerDrag,
  shouldSuppressStickerClick,
  onAddTextElement,
  onSelectElement,
  onRequestEditText,
  onUpdateElement,
  onCenterElement,
  onShiftLayer,
  onDuplicateElement,
  onDeleteElement,
  onChangeBackgroundColor,
}: CoverEditorSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});
  const [stickerFilter, setStickerFilter] = useState<string>("all");

  const filteredStickers = useMemo(() => {
    if (stickerFilter === "all") return STICKER_CATALOG;
    return STICKER_CATALOG.filter((stk) => stk.category === stickerFilter);
  }, [stickerFilter]);

  const activeTabMeta = RAIL_ITEMS.find((t) => t.id === activeTab) || RAIL_ITEMS[0];
  const sortedLayers = useMemo(
    () => [...elements].sort((a, b) => b.zIndex - a.zIndex),
    [elements]
  );

  const renderPhotosDrawer = () => (
    <div className="edit-drawer-section edit-drawer-section--photos">
      <div className="edit-photos-upload-col">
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
            const file = e.dataTransfer.files?.[0];
            if (file) onUploadPhotoFile(file);
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPhotoFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="edit-upload-trigger"
            disabled={uploadingPhoto}
            onClick={() => fileInputRef.current?.click()}
          >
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
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span className="edit-upload-title">
              {uploadingPhoto ? "Uploading photo..." : "Upload from device"}
            </span>
            <span className="edit-upload-hint">
              Drag &amp; drop JPEG, PNG, or WebP up to 5 MB
            </span>
          </button>
        </div>

        {uploadError && (
          <div className="edit-drawer-error" role="alert">
            {uploadError}
          </div>
        )}
      </div>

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
                  title={`Place "${photo.label}" on cover`}
                >
                  <span className="edit-photo-thumb-media">
                    {broken ? (
                      <span className="edit-photo-thumb-fallback">Image unavailable</span>
                    ) : (
                      <img
                        src={photo.url}
                        alt={photo.label}
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setBrokenPhotoIds((prev) => ({
                            ...prev,
                            [photo.id]: true,
                          }))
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
              Upload your own JPEG, PNG, or WebP images from your device, then select any photo here to add it to your journal cover.
            </p>
          </div>
        )}
      </div>
    </div>
  );

  const renderStickersDrawer = () => (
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
            title={`Click or drag to place ${stk.name} on cover`}
          >
            <span className="edit-sticker-svg">{renderStickerGraphic(stk.id)}</span>
            <span className="edit-sticker-name">{stk.name}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const renderTextDrawer = () => (
    <div className="edit-drawer-section">
      <div className="edit-drawer-block">
        <div className="edit-drawer-block-head">
          <span className="edit-drawer-block-label">Typography Starters</span>
          <button
            type="button"
            className="edit-primary-btn"
            onClick={() => {
              playPaperSound();
              onAddTextElement();
            }}
          >
            + Add Text
          </button>
        </div>
        <div className="ce-text-presets-grid">
          <button
            type="button"
            className="ce-text-preset-btn"
            onClick={() => {
              playPaperSound();
              onAddTextElement({
                text: "Title",
                fontFamilyId: "cormorant",
                fontSize: 36,
                fontWeight: 600,
                color: "#ead0a1",
                align: "center",
                width: 268,
                height: 74,
              });
            }}
          >
            <strong style={{ fontFamily: COVER_FONT_OPTIONS[0].styleFamily, fontSize: "20px" }}>
              Display Serif Title
            </strong>
            <small>Cormorant · 36px · Gold</small>
          </button>

          <button
            type="button"
            className="ce-text-preset-btn"
            onClick={() => {
              playPaperSound();
              onAddTextElement({
                text: "Volume I · Quiet Notes",
                fontFamilyId: "literary",
                fontSize: 19,
                fontWeight: 400,
                italic: true,
                color: "#f7efe0",
                align: "center",
                width: 256,
                height: 54,
              });
            }}
          >
            <strong style={{ fontFamily: COVER_FONT_OPTIONS[4].styleFamily, fontSize: "16px", fontStyle: "italic" }}>
              Literary Subtitle
            </strong>
            <small>EB Garamond Italic · 19px</small>
          </button>

          <button
            type="button"
            className="ce-text-preset-btn"
            onClick={() => {
              playPaperSound();
              onAddTextElement({
                text: "Kept memories",
                fontFamilyId: "caveat",
                fontSize: 28,
                fontWeight: 400,
                color: "#f7efe0",
                align: "center",
                rotation: -3,
                width: 224,
                height: 62,
              });
            }}
          >
            <strong style={{ fontFamily: COVER_FONT_OPTIONS[2].styleFamily, fontSize: "19px" }}>
              Handwritten Script
            </strong>
            <small>Caveat · 28px · Warm Ivory</small>
          </button>

          <button
            type="button"
            className="ce-text-preset-btn"
            onClick={() => {
              playPaperSound();
              onAddTextElement({
                text: "FIELD ARCHIVE NO. 01",
                fontFamilyId: "typewriter",
                fontSize: 15,
                fontWeight: 400,
                color: "#cf8f63",
                align: "center",
                width: 244,
                height: 48,
              });
            }}
          >
            <strong style={{ fontFamily: COVER_FONT_OPTIONS[3].styleFamily, fontSize: "13px" }}>
              Vintage Typewriter Label
            </strong>
            <small>Special Elite · 15px · Copper</small>
          </button>
        </div>
      </div>
    </div>
  );

  const renderElementDrawer = () => (
    <div className={`edit-drawer-section ${selectedElement ? "edit-drawer-section--columns" : ""}`}>
      {!selectedElement ? (
        <div className="edit-element-empty">
          <svg width="34" height="34" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="20" height="18" rx="2" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 2" />
            <circle cx="10.5" cy="11.5" r="2" stroke="currentColor" strokeWidth="1.2" />
            <path d="M6.5 19.5L11.5 14.5L15 18L18 15.5L21.5 19.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p>
            Select any photograph or text box on the cover canvas to resize, rotate, restyle, or reorder layers.
          </p>
        </div>
      ) : selectedElement.kind === "image" ? (
        (() => {
          const img = selectedElement as CoverImageElement;
          const isSticker =
            typeof img.objectKey === "string" && img.objectKey.startsWith("sticker:");
          const stickerMeta = isSticker
            ? getStickerById(img.objectKey.slice("sticker:".length))
            : undefined;
          const activeFrameId =
            img.style === "polaroid"
              ? "polaroid"
              : img.style === "washi"
              ? "washi"
              : img.style === "vintage"
              ? "vintage"
              : img.borderlessContour === "paper"
              ? "torn"
              : "none";
          const activeFilterId = img.filter || "none";

          return (
            <>
              <div className="edit-element-summary">
                <div className={`edit-element-thumb ${isSticker ? "is-sticker" : ""}`}>
                  <img
                    src={img.url}
                    alt={stickerMeta?.name || img.caption || "Cover image"}
                  />
                </div>
                <div className="edit-element-info">
                  <span className="edit-element-name">
                    {stickerMeta?.name || img.caption || (isSticker ? "Sticker" : "Cover Photograph")}
                  </span>
                  <span className="edit-element-dims">
                    {isSticker ? "Sticker · " : ""}
                    {Math.round(img.width)} × {Math.round(img.height)} px
                  </span>
                </div>
              </div>

              {!isSticker && (
                <>
                  <div className="edit-drawer-block">
                    <span className="edit-drawer-block-label">Frame</span>
                    <div className="edit-frame-grid" role="radiogroup" aria-label="Cover image frame">
                      {COVER_FRAME_PRESETS.map((preset) => {
                        const isActive = activeFrameId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            role="radio"
                            aria-checked={isActive}
                            className={`edit-frame-option ${isActive ? "is-active" : ""}`}
                            onClick={() => {
                              playPaperSound();
                              onUpdateElement(
                                img.id,
                                {
                                  style: preset.style,
                                  borderlessContour:
                                    preset.style === "plain"
                                      ? preset.borderlessContour || "none"
                                      : undefined,
                                },
                                true
                              );
                            }}
                          >
                            <span className={`edit-frame-preview is-${preset.id}`} aria-hidden="true" />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <label className="edit-field-stack">
                      <span className="edit-field-caption">Caption (Polaroid)</span>
                      <input
                        type="text"
                        className="edit-drawer-input"
                        value={img.caption || ""}
                        maxLength={80}
                        placeholder="Optional short caption..."
                        onChange={(e) => onUpdateElement(img.id, { caption: e.target.value }, true)}
                      />
                    </label>
                  </div>

                  <div className="edit-drawer-block">
                    <span className="edit-drawer-block-label">Filter</span>
                    <div className="edit-filter-pills" role="radiogroup" aria-label="Cover photo filter">
                      {ATTACHMENT_FILTER_OPTIONS.map((f) => {
                        const isSel = activeFilterId === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            role="radio"
                            aria-checked={isSel}
                            className={`edit-chip-btn ${isSel ? "is-active" : ""}`}
                            onClick={() => {
                              playPaperSound();
                              onUpdateElement(
                                img.id,
                                { filter: f.id as JournalAttachmentFilter },
                                true
                              );
                            }}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <div className="edit-drawer-block">
                <span className="edit-drawer-block-label">Adjustments</span>
                <label className="edit-slider-field">
                  <div className="edit-slider-head">
                    <span>Width</span>
                    <span className="edit-slider-val">{Math.round(img.width)}px</span>
                  </div>
                  <input
                    type="range"
                    min={44}
                    max={396}
                    step={2}
                    value={Math.min(396, Math.max(44, Math.round(img.width)))}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      const aspect = img.height > 0 ? img.width / img.height : 1;
                      const nextH = Math.max(44, Math.round(nextW / aspect));
                      onUpdateElement(img.id, { width: nextW, height: nextH }, true);
                    }}
                  />
                </label>

                <div className="edit-slider-field">
                  <div className="edit-slider-head">
                    <span>Rotation</span>
                    <div className="edit-slider-right">
                      <span className="edit-slider-val">{Math.round(img.rotation || 0)}°</span>
                      {(img.rotation || 0) !== 0 && (
                        <button
                          type="button"
                          className="edit-reset-mini-btn"
                          onClick={() => onUpdateElement(img.id, { rotation: 0 }, true)}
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
                    value={Math.round(img.rotation || 0)}
                    onChange={(e) =>
                      onUpdateElement(img.id, { rotation: Number(e.target.value) }, true)
                    }
                  />
                </div>
              </div>

              <div className="edit-drawer-block">
                <span className="edit-drawer-block-label">Position &amp; Layers</span>
                <div className="edit-action-grid">
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onCenterElement(img.id)}
                  >
                    Center
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onDuplicateElement(img.id)}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(img.id, "forward")}
                  >
                    Bring Forward
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(img.id, "backward")}
                  >
                    Send Backward
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(img.id, "front")}
                  >
                    To Front
                  </button>
                  <button
                    type="button"
                    className="edit-danger-btn"
                    onClick={() => onDeleteElement(img.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </>
          );
        })()
      ) : (
        (() => {
          const txt = selectedElement as CoverTextElement;
          return (
            <>
              <div className="edit-drawer-block">
                <div className="edit-drawer-block-head">
                  <span className="edit-drawer-block-label">Text Content</span>
                  <button
                    type="button"
                    className="edit-reset-mini-btn"
                    onClick={() => onRequestEditText(txt.id)}
                  >
                    Edit on Cover
                  </button>
                </div>
                <textarea
                  className="ce-textarea-input"
                  value={txt.text}
                  maxLength={1000}
                  placeholder="Enter cover text..."
                  aria-label="Cover text content"
                  onChange={(e) => onUpdateElement(txt.id, { text: e.target.value }, true)}
                />
              </div>

              <div className="edit-drawer-block">
                <span className="edit-drawer-block-label">Font &amp; Formatting</span>
                <select
                  className="edit-drawer-input"
                  value={txt.fontFamilyId}
                  aria-label="Cover text font family"
                  onChange={(e) =>
                    onUpdateElement(txt.id, { fontFamilyId: e.target.value }, true)
                  }
                >
                  {COVER_FONT_OPTIONS.map((font) => (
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
                    max={88}
                    step={1}
                    value={Math.round(txt.fontSize)}
                    aria-label="Cover font size"
                    onChange={(e) =>
                      onUpdateElement(txt.id, { fontSize: Number(e.target.value) }, true)
                    }
                  />
                </label>

                <div className="ce-align-group" role="group" aria-label="Text alignment and style">
                  {(["left", "center", "right"] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      className={`ce-align-btn ${txt.align === al ? "is-active" : ""}`}
                      onClick={() => onUpdateElement(txt.id, { align: al }, true)}
                    >
                      {al === "left" ? "Left" : al === "center" ? "Center" : "Right"}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`ce-align-btn ${(txt.fontWeight ?? 400) >= 600 ? "is-active" : ""}`}
                    onClick={() =>
                      onUpdateElement(
                        txt.id,
                        { fontWeight: (txt.fontWeight ?? 400) >= 600 ? 400 : 700 },
                        true
                      )
                    }
                    title="Toggle bold"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className={`ce-align-btn ${txt.italic ? "is-active" : ""}`}
                    onClick={() =>
                      onUpdateElement(txt.id, { italic: !txt.italic }, true)
                    }
                    title="Toggle italic"
                  >
                    <em>I</em>
                  </button>
                </div>
              </div>

              <div className="edit-drawer-block">
                <span className="edit-drawer-block-label">Text Color</span>
                <div className="ce-color-swatch-row">
                  {COVER_TEXT_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`ce-color-swatch ${
                        txt.color.toLowerCase() === preset.hex.toLowerCase() ? "is-active" : ""
                      }`}
                      style={{ backgroundColor: preset.hex }}
                      title={preset.label}
                      aria-label={`Set text color to ${preset.label}`}
                      onClick={() => onUpdateElement(txt.id, { color: preset.hex }, true)}
                    />
                  ))}
                  <input
                    type="color"
                    className="ce-custom-color-picker"
                    value={/^#[0-9a-fA-F]{6}$/.test(txt.color) ? txt.color : "#ead0a1"}
                    aria-label="Pick custom text color"
                    title="Custom color"
                    onChange={(e) => onUpdateElement(txt.id, { color: e.target.value }, true)}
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
                    min={80}
                    max={380}
                    step={2}
                    value={Math.min(380, Math.max(80, Math.round(txt.width)))}
                    onChange={(e) =>
                      onUpdateElement(txt.id, { width: Number(e.target.value) }, true)
                    }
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
                          onClick={() => onUpdateElement(txt.id, { rotation: 0 }, true)}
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
                    onChange={(e) =>
                      onUpdateElement(txt.id, { rotation: Number(e.target.value) }, true)
                    }
                  />
                </div>
              </div>

              <div className="edit-drawer-block">
                <span className="edit-drawer-block-label">Position &amp; Layers</span>
                <div className="edit-action-grid">
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onCenterElement(txt.id)}
                  >
                    Center
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onDuplicateElement(txt.id)}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(txt.id, "forward")}
                  >
                    Bring Forward
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(txt.id, "backward")}
                  >
                    Send Backward
                  </button>
                  <button
                    type="button"
                    className="edit-secondary-btn"
                    onClick={() => onShiftLayer(txt.id, "front")}
                  >
                    To Front
                  </button>
                  <button
                    type="button"
                    className="edit-danger-btn"
                    onClick={() => onDeleteElement(txt.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </>
          );
        })()
      )}

      {sortedLayers.length > 0 && (
        <div className="edit-drawer-block">
          <div className="edit-drawer-block-head">
            <span className="edit-drawer-block-label">Cover Layers</span>
            <span className="edit-drawer-count">{sortedLayers.length}</span>
          </div>
          <div className="ce-layers-list">
            {sortedLayers.map((el) => {
              const active = selectedElement?.id === el.id;
              const summary =
                el.kind === "image"
                  ? el.caption?.trim() || "Cover Photograph"
                  : el.text.trim().slice(0, 26) || "Empty Text Box";
              return (
                <button
                  key={el.id}
                  type="button"
                  className={`ce-layer-row ${active ? "is-active" : ""}`}
                  onClick={() => onSelectElement(el.id)}
                >
                  <span>
                    {el.kind === "image" ? "Photo · " : "Text · "}
                    {summary}
                  </span>
                  <span style={{ opacity: 0.65, fontSize: "10px" }}>#{el.zIndex}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const renderCoverColorDrawer = () => (
    <div className="edit-drawer-section">
      <div className="edit-drawer-block">
        <span className="edit-drawer-block-label">Leather Binding Theme</span>
        <div className="ce-cover-color-grid">
          {NOTEBOOK_COLOR_OPTIONS.map((opt) => {
            const selected = backgroundColorId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`ce-cover-color-card ${selected ? "is-selected" : ""}`}
                onClick={() => {
                  playPaperSound();
                  onChangeBackgroundColor(opt.id);
                }}
              >
                <div
                  className="ce-cover-color-swatch"
                  style={{ background: opt.cardGradient }}
                >
                  <span
                    className="ce-cover-color-spine"
                    style={{ backgroundColor: opt.shelfSpine2 }}
                    aria-hidden="true"
                  />
                  <span
                    className="ce-cover-color-ribbon"
                    style={{ backgroundColor: opt.ribbonColor }}
                    aria-hidden="true"
                  />
                </div>
                <strong style={{ fontSize: "12px" }}>{opt.nome}</strong>
                <small style={{ opacity: 0.72, fontSize: "10.5px" }}>{opt.etiqueta}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <nav className="edit-icon-rail" aria-label="Cover tool categories">
        <div className="edit-icon-rail-list">
          {RAIL_ITEMS.map((item) => {
            const isActive = drawerOpen && activeTab === item.id;
            const hasSelectionBadge =
              item.id === "element" && Boolean(selectedElement);
            return (
              <button
                key={item.id}
                type="button"
                className={`edit-rail-btn ${isActive ? "is-active" : ""}`}
                onClick={() => {
                  playPaperSound();
                  onSelectTab(item.id);
                }}
                aria-pressed={isActive}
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
          title={drawerOpen ? "Hide Panel" : "Show Panel"}
          aria-label={drawerOpen ? "Hide Panel" : "Show Panel"}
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

      {isMobileViewport && drawerOpen && (
        <div
          className="edit-drawer-backdrop"
          onClick={onCloseDrawer}
          aria-hidden="true"
        />
      )}

      <aside
        className={`edit-content-drawer ${drawerOpen ? "is-open" : "is-collapsed"}`}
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
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </header>

          <div className="edit-drawer-scroll">
            {activeTab === "photos" && renderPhotosDrawer()}
            {activeTab === "stickers" && renderStickersDrawer()}
            {activeTab === "text" && renderTextDrawer()}
            {activeTab === "element" && renderElementDrawer()}
            {activeTab === "cover" && renderCoverColorDrawer()}
          </div>
        </div>
      </aside>
    </>
  );
}
