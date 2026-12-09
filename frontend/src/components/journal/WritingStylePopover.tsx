"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  FONT_OPTIONS,
  INK_OPTIONS,
  PAPER_OPTIONS,
  playPaperSound,
} from "@/lib/journal-storage";

interface WritingStylePopoverProps {
  sheetBgId: string;
  inkColorId: string;
  fontFamilyId: string;
  isMixedFont?: boolean;
  onSelectPaper: (paperId: string, color: string) => void;
  onSelectInk: (inkId: string, color: string) => void;
  onSelectFont: (fontId: string) => void;
  variant?: "wing" | "focus-topbar" | "compact";
}

const LEGACY_PAPER_ID_MAP: Record<string, string> = {
  marfim: "ivory",
  pergaminho: "cream",
  kraft: "warm-beige",
  branco: "antique-white",
};

const CANONICAL_PAPERS = PAPER_OPTIONS.slice(0, 7);
const CANONICAL_FONTS = FONT_OPTIONS.slice(0, 4);

/**
 * Compact pen-icon trigger that toggles Paper Appearance and Ink & Typography options
 * inside a lightweight non-remounting popover for Writing Mode and Focus Mode.
 */
export function WritingStylePopover({
  sheetBgId,
  inkColorId,
  fontFamilyId,
  isMixedFont = false,
  onSelectPaper,
  onSelectInk,
  onSelectFont,
  variant = "wing",
}: WritingStylePopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();

  const normalizedPaperId = LEGACY_PAPER_ID_MAP[sheetBgId] ?? sheetBgId;
  const normalizedFontId = fontFamilyId === "literary" ? "garamond" : fontFamilyId;

  const activePaper = useMemo(
    () =>
      CANONICAL_PAPERS.find((p) => p.id === normalizedPaperId) ??
      PAPER_OPTIONS.find((p) => p.id === sheetBgId) ??
      CANONICAL_PAPERS[0],
    [normalizedPaperId, sheetBgId]
  );

  const activeInk = useMemo(
    () => INK_OPTIONS.find((ink) => ink.id === inkColorId) ?? INK_OPTIONS[0],
    [inkColorId]
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`writing-style-popover-wrap variant--${variant}`}
      data-open={open ? "true" : "false"}
    >
      <button
        type="button"
        className={`writing-style-pen-btn ${open ? "is-open" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={popoverId}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          playPaperSound();
          setOpen((prev) => !prev);
        }}
        title="Customize paper tone, ink color, and typography"
      >
        <span className="writing-style-pen-icon-wrap" aria-hidden="true">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 19l7-7 3 3-7 7-3-3z" />
            <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
            <path d="M2 2l7.586 7.586" />
            <circle cx="11" cy="11" r="2" />
          </svg>
        </span>
        <span className="writing-style-pen-label">Writing Style</span>
        <span className="writing-style-swatch-pair" aria-hidden="true">
          <span
            className="writing-style-mini-swatch"
            style={{ backgroundColor: activePaper.color }}
          />
          <span
            className="writing-style-mini-swatch"
            style={{ backgroundColor: activeInk.color }}
          />
        </span>
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Writing Style options"
          className="writing-style-popover"
          onMouseDown={(e) => e.preventDefault()}
        >
          <section className="writing-style-section" aria-label="Paper Appearance">
            <div className="writing-style-section-head">
              <span className="writing-style-section-title">Paper Appearance</span>
              <span className="writing-style-section-value">{activePaper.name}</span>
            </div>
            <div className="writing-style-swatches">
              {CANONICAL_PAPERS.map((paper) => {
                const isSelected = paper.id === normalizedPaperId;
                return (
                  <button
                    key={paper.id}
                    type="button"
                    className={`writing-style-color-btn ${isSelected ? "is-active" : ""}`}
                    style={{ backgroundColor: paper.color }}
                    aria-label={`Paper: ${paper.name}`}
                    aria-pressed={isSelected}
                    title={paper.name}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      playPaperSound();
                      onSelectPaper(paper.id, paper.color);
                    }}
                  />
                );
              })}
            </div>
          </section>

          <section className="writing-style-section" aria-label="Ink & Typography">
            <div className="writing-style-section-head">
              <span className="writing-style-section-title">Ink &amp; Typography</span>
              {isMixedFont ? (
                <span className="writing-style-mixed-badge" title="Selected text contains multiple fonts">
                  Mixed
                </span>
              ) : (
                <span className="writing-style-section-value">{activeInk.name}</span>
              )}
            </div>

            <div className="writing-style-swatches">
              {INK_OPTIONS.map((ink) => {
                const isSelected = ink.id === inkColorId;
                return (
                  <button
                    key={ink.id}
                    type="button"
                    className={`writing-style-color-btn is-ink ${isSelected ? "is-active" : ""}`}
                    style={{ backgroundColor: ink.color }}
                    aria-label={`Ink: ${ink.name}`}
                    aria-pressed={isSelected}
                    title={ink.name}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      playPaperSound();
                      onSelectInk(ink.id, ink.color);
                    }}
                  />
                );
              })}
            </div>

            <div className="writing-style-font-grid">
              {CANONICAL_FONTS.map((font) => {
                const isSelected = !isMixedFont && font.id === normalizedFontId;
                return (
                  <button
                    key={font.id}
                    type="button"
                    className={`writing-style-font-btn ${isSelected ? "is-active" : ""}`}
                    style={{ fontFamily: font.styleFamily }}
                    aria-pressed={isSelected}
                    title={font.previewText}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      playPaperSound();
                      onSelectFont(font.id);
                    }}
                  >
                    {font.name}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
