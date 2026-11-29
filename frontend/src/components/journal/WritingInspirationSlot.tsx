"use client";

import React from "react";
import { getCategoryMeta, type JournalPrompt } from "@/lib/prompts";

interface WritingInspirationSlotProps {
  activePrompt: JournalPrompt | null;
  showActiveCard: boolean;
  onOpenPullModal: () => void;
  onChangePrompt: () => void;
  isFocusMode?: boolean;
  compact?: boolean;
}

/**
 * Left-wing editorial slot in Writing Mode displaying either the active static
 * My-Desk-inspired prompt card or the Pull Inspiration trigger — never both at once.
 */
export function WritingInspirationSlot({
  activePrompt,
  showActiveCard,
  onOpenPullModal,
  onChangePrompt,
  isFocusMode = false,
  compact = false,
}: WritingInspirationSlotProps) {
  const hasActivePrompt = Boolean(showActiveCard && activePrompt);

  if (hasActivePrompt && activePrompt) {
    const categoryMeta = getCategoryMeta(activePrompt.slug);
    const accentColor = categoryMeta?.accent ?? "#cfa96f";
    const promptNumber = `#${String(activePrompt.id).padStart(2, "0")}`;

    return (
      <section
        className={`writing-inspiration-card ${isFocusMode ? "is-focus-surface" : ""} ${
          compact ? "is-compact" : ""
        }`.trim()}
        aria-label={`Active inspiration prompt ${promptNumber}`}
        data-prompt-id={activePrompt.id}
      >
        <div className="writing-inspiration-card-head">
          <span className="writing-inspiration-kicker">{activePrompt.category}</span>
          <span className="writing-inspiration-number">{promptNumber}</span>
        </div>

        <div className="writing-inspiration-rule" aria-hidden="true">
          <span
            className="writing-inspiration-dot"
            style={{ backgroundColor: accentColor }}
          />
        </div>

        <p className="writing-inspiration-quote">“{activePrompt.prompt}”</p>

        {!isFocusMode && (
          <div className="writing-inspiration-footer">
            <button
              type="button"
              className="writing-inspiration-change-btn"
              onClick={onChangePrompt}
              aria-label="Change active inspiration prompt"
              title="Open prompt selector to draw or replace this prompt"
            >
              <span>Change prompt</span>
              <span aria-hidden="true">↻</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  if (isFocusMode) {
    return null;
  }

  return (
    <section
      className={`writing-pull-card ${compact ? "is-compact" : ""}`.trim()}
      aria-label="Pull writing inspiration"
    >
      <div className="writing-pull-card-head">
        <span className="writing-pull-eyebrow">ARCHIVE PROMPT</span>
        <span className="writing-pull-badge" aria-hidden="true">
          100 Cards
        </span>
      </div>

      <p className="writing-pull-copy">
        Draw a quiet question from the reflection archive when you want a gentle place to begin.
      </p>

      <button
        type="button"
        className="writing-pull-btn"
        onClick={onOpenPullModal}
        title="Draw a random reflection prompt to inspire your entry"
      >
        <svg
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
          <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.5l-1.9-5.4L5 10.2l5.1-1.9L12 3z" />
        </svg>
        <span>Pull Inspiration</span>
      </button>
    </section>
  );
}
