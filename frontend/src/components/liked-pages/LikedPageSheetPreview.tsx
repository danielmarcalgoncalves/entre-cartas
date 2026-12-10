"use client";

import React, { memo } from "react";
import {
  JournalUserPage,
  CANONICAL_PAGE_WIDTH,
  CANONICAL_PAGE_HEIGHT,
} from "@/components/notebook-experience/NotebookPage";
import type { NotebookPage } from "@/lib/journal-storage";
import "@/components/notebook-experience/notebook-experience.css";

export interface LikedPageSheetPreviewProps {
  page: NotebookPage;
  journalTitle: string;
  pageNumber: number;
  width: number;
  height: number;
  className?: string;
}

/**
 * Reuses the canonical read-only JournalUserPage sheet renderer at any target
 * width/height while strictly preserving the 580x820 aspect ratio and all
 * persisted text runs, papers, inks, photos, stickers, and text blocks.
 */
export const LikedPageSheetPreview = memo(function LikedPageSheetPreview({
  page,
  journalTitle,
  pageNumber,
  width,
  height,
  className = "",
}: LikedPageSheetPreviewProps) {
  const safeWidth = Math.max(120, Math.round(width));
  const safeHeight = Math.max(
    160,
    Math.round((safeWidth * CANONICAL_PAGE_HEIGHT) / CANONICAL_PAGE_WIDTH)
  );
  const scale = safeWidth / CANONICAL_PAGE_WIDTH;

  return (
    <div
      className={`bl-liked-sheet-frame ${className}`.trim()}
      style={{
        width: `${safeWidth}px`,
        height: `${Math.min(height, safeHeight)}px`,
      }}
    >
      <div
        className="bl-liked-sheet-scaler"
        style={{
          width: `${CANONICAL_PAGE_WIDTH}px`,
          height: `${CANONICAL_PAGE_HEIGHT}px`,
          transform: `scale(${scale})`,
        }}
      >
        <JournalUserPage
          page={page}
          pageNumber={String(pageNumber).padStart(2, "0")}
          side="right"
          notebookName={journalTitle}
          scale={scale}
        />
      </div>
    </div>
  );
});

export default LikedPageSheetPreview;
