"use client";

import React, { useRef } from "react";
import { type NotebookColorOption, getNotebookTheme } from "@/lib/journal-storage";
import {
  normalizeCoverDesign,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import JournalCoverSurface from "@/components/cover/JournalCoverSurface";

export interface ClosedNotebookProps {
  isClosed: boolean;
  isAnimating: boolean;
  onOpen: () => void;
  onHoverTilt?: (rotX: number, rotY: number, isHovering: boolean) => void;
  notebookTitle?: string;
  notebookColor?: string;
  coverDesign?: NotebookCoverDesign | null;
  theme?: NotebookColorOption;
  createdDate?: string;
  totalPages?: number;
}

/**
 * Pure CSS 3D Leather Cover adapting dynamically to user-selected color and
 * rendering the exact user-customized cover via the shared JournalCoverSurface renderer.
 */
export function ClosedNotebook({
  isClosed,
  isAnimating,
  onOpen,
  onHoverTilt,
  notebookTitle = "Between Letters",
  notebookColor,
  coverDesign,
  theme: explicitTheme,
}: ClosedNotebookProps) {
  const rafRef = useRef<number | null>(null);
  const theme = explicitTheme || getNotebookTheme(notebookColor);
  const resolvedCover = normalizeCoverDesign(coverDesign, theme.id);

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!isClosed || isAnimating || !onHoverTilt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      onHoverTilt(ny * -5, nx * 6, true);
    });
  };

  const handleMouseLeave = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (onHoverTilt && isClosed && !isAnimating) {
      onHoverTilt(0, 0, false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!isClosed || isAnimating) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen();
    }
  };

  const displayTitle = notebookTitle?.trim() || "Between Letters";

  return (
    <button
      type="button"
      className={`nb-leather-cover nb-leather-cover--${resolvedCover.backgroundColorId} ${
        isClosed ? "nb-leather-cover--interactive" : "nb-leather-cover--opened"
      }`}
      onClick={() => {
        if (isClosed && !isAnimating) {
          onOpen();
        }
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onKeyDown={handleKeyDown}
      disabled={!isClosed || isAnimating}
      aria-label={`Closed leather journal "${displayTitle}" — Click to open and read`}
      title={isClosed ? `Click to open "${displayTitle}"` : undefined}
    >
      {/* Shared Pure-CSS Cover Surface clipped cleanly to front cover boundary */}
      <span
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "inherit",
          overflow: "hidden",
          display: "block",
          pointerEvents: "none",
        }}
      >
        <JournalCoverSurface
          coverDesign={resolvedCover}
          fallbackColorId={theme.id}
          readonly
        />
      </span>

      {/* Silk bookmark ribbon in matching theme color peeking from bottom edge */}
      <span
        className={`nb-silk-ribbon nb-silk-ribbon--${resolvedCover.backgroundColorId}`}
        style={{ backgroundColor: getNotebookTheme(resolvedCover.backgroundColorId).ribbonColor }}
        aria-hidden="true"
      />
    </button>
  );
}

export default ClosedNotebook;
