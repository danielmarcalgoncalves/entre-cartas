"use client";

import React from "react";
import { getFontFamilyById, type JournalTextRun } from "@/lib/journal-storage";
import { resolvePageRuns } from "@/lib/journal-rich-text";

export interface RichJournalTextViewProps {
  conteudo: string;
  richRuns?: JournalTextRun[] | null;
  fallbackFontId?: string | null;
  className?: string;
}

/**
 * Pure read-only renderer for Writing Mode text runs.
 * Used in Edit Mode (read-only background) and Journal3D so every run preserves
 * its exact assigned font without modifying line-height or layout spacing.
 */
export function RichJournalTextView({
  conteudo,
  richRuns,
  fallbackFontId = "caveat",
  className = "",
}: RichJournalTextViewProps) {
  const runs = resolvePageRuns(conteudo, richRuns, fallbackFontId);
  if (runs.length === 0) {
    return className ? <div className={className} aria-hidden="true" /> : null;
  }

  return (
    <div className={className || undefined}>
      {runs.map((run, idx) => (
        <span
          key={`${idx}-${run.fontId}`}
          className="journal-rich-run"
          data-font-id={run.fontId}
          style={{
            fontFamily: getFontFamilyById(run.fontId),
            fontStyle: run.fontId === "literary" ? "italic" : "normal",
          }}
        >
          {run.text}
        </span>
      ))}
    </div>
  );
}
