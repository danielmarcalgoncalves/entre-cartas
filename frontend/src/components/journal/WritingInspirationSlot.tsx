"use client";

import React, { useEffect, useRef, useState } from "react";
import PromptCategoryEmblem from "@/components/inspiration/PromptCategoryEmblem";
import {
  getPromptCategoryCssVars,
  getPromptCategoryVisual,
} from "@/lib/prompt-category-visuals";
import {
  CUSTOM_PROMPT_MAX_LENGTH,
  CUSTOM_PROMPT_WARN_THRESHOLD,
  validateCustomPromptText,
  type ActiveInspirationPrompt,
} from "@/lib/journal-inspiration-session";

interface WritingInspirationSlotProps {
  activePrompt: ActiveInspirationPrompt | null;
  showActiveCard: boolean;
  isHidden: boolean;
  contextKey?: string;
  onToggleHidden: (hidden: boolean) => void;
  onConfirmCustomPrompt: (text: string) => void;
  onPullRandomPrompt: () => void;
  onChangeRandomPrompt: () => void;
  onClearPrompt: () => void;
  isFocusMode?: boolean;
  compact?: boolean;
}

function HideArrowIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m18 15-6-6-6 6" />
    </svg>
  );
}

function RestoreArrowIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg
      width="14"
      height="14"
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
  );
}

function RefreshIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 0 1 15.3-6.4L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.3 6.4L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

/**
 * Left-wing editorial slot in Writing Mode supporting:
 * - Initial two-action chooser (Write Your Own / Pull a Random Prompt)
 * - Compact inline custom prompt editor capped to the card's visual space
 * - Unified active prompt presentation (both random from prompts.json and custom)
 * - Independent "No Prompt" reset vs. upper-right arrow hide/restore toggle
 */
export function WritingInspirationSlot({
  activePrompt,
  showActiveCard,
  isHidden,
  contextKey = "",
  onToggleHidden,
  onConfirmCustomPrompt,
  onPullRandomPrompt,
  onChangeRandomPrompt,
  onClearPrompt,
  isFocusMode = false,
  compact = false,
}: WritingInspirationSlotProps) {
  const [isComposingCustom, setIsComposingCustom] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Close inline editor cleanly when user/journal context changes
  useEffect(() => {
    setIsComposingCustom(false);
    setDraftText("");
    setValidationError(null);
  }, [contextKey]);

  // If external action clears/changes prompt to random, exit custom editor
  useEffect(() => {
    if (activePrompt?.kind === "random") {
      setIsComposingCustom(false);
      setValidationError(null);
    }
  }, [activePrompt]);

  const openCustomEditor = (initialText = "") => {
    setDraftText(initialText.slice(0, CUSTOM_PROMPT_MAX_LENGTH));
    setValidationError(null);
    setIsComposingCustom(true);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {}
      }
    });
  };

  const handleCancelCustom = () => {
    setIsComposingCustom(false);
    setDraftText("");
    setValidationError(null);
  };

  const handleSubmitCustom = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const check = validateCustomPromptText(draftText);
    if (!check.valid) {
      setValidationError(check.error);
      textareaRef.current?.focus({ preventScroll: true });
      return;
    }
    onConfirmCustomPrompt(check.normalized);
    setIsComposingCustom(false);
    setDraftText("");
    setValidationError(null);
  };

  const handleClearActivePrompt = () => {
    setIsComposingCustom(false);
    setDraftText("");
    setValidationError(null);
    onClearPrompt();
  };

  const hasActivePrompt = Boolean(showActiveCard && activePrompt);

  if (isFocusMode) {
    if (!hasActivePrompt || !activePrompt || isHidden) {
      return null;
    }

    const isCustom = activePrompt.kind === "custom";
    const categorySlug = isCustom ? null : activePrompt.prompt.slug;
    const visual = getPromptCategoryVisual(categorySlug);
    const categoryVars = getPromptCategoryCssVars(categorySlug);
    const categoryLabel = isCustom ? "Personal Prompt" : activePrompt.prompt.category;
    const badgeLabel = isCustom
      ? "Custom"
      : `#${String(activePrompt.prompt.id).padStart(2, "0")}`;
    const promptBody = isCustom ? activePrompt.text : activePrompt.prompt.prompt;

    return (
      <section
        className={`writing-inspiration-card is-focus-surface ${
          compact ? "is-compact" : ""
        }`.trim()}
        style={categoryVars as React.CSSProperties}
        data-prompt-category={visual.slug}
        aria-label={`Active inspiration prompt: ${categoryLabel}`}
      >
        <div className="writing-inspiration-card-head">
          <span className="writing-inspiration-kicker-wrap">
            <PromptCategoryEmblem
              slug={categorySlug}
              size={15}
              className="writing-inspiration-emblem"
            />
            <span className="writing-inspiration-kicker">{categoryLabel}</span>
          </span>
          <span className="writing-inspiration-number">{badgeLabel}</span>
        </div>

        <div className="writing-inspiration-rule" aria-hidden="true">
          <span
            className="writing-inspiration-dot"
            style={{ backgroundColor: visual.accentColor }}
          />
        </div>

        <p className="writing-inspiration-quote">“{promptBody}”</p>
      </section>
    );
  }

  // State: Collapsed / Hidden via upper-right arrow (preserves active & editor state)
  if (isHidden) {
    const hiddenSlug =
      activePrompt?.kind === "random" ? activePrompt.prompt.slug : null;
    const hiddenVisual = activePrompt ? getPromptCategoryVisual(hiddenSlug) : null;

    return (
      <div
        key="hidden"
        className={`writing-inspiration-slot-shell is-collapsed ${
          compact ? "is-compact" : ""
        }`.trim()}
      >
        <button
          type="button"
          className="writing-inspiration-restore-btn"
          onClick={() => onToggleHidden(false)}
          aria-expanded={false}
          aria-label="Show inspiration card"
          title="Show inspiration card"
        >
          <span
            className={`writing-inspiration-restore-dot ${
              activePrompt ? "has-active" : ""
            }`.trim()}
            style={
              hiddenVisual
                ? { backgroundColor: hiddenVisual.accentColor }
                : undefined
            }
            aria-hidden="true"
          />
          <span>{activePrompt ? "Show Prompt" : "Inspiration"}</span>
          <RestoreArrowIcon />
        </button>
      </div>
    );
  }

  // State: Inline Custom Prompt Editor
  if (isComposingCustom) {
    const charCount = draftText.length;
    const isAtLimit = charCount >= CUSTOM_PROMPT_MAX_LENGTH;
    const isNearLimit = !isAtLimit && charCount >= CUSTOM_PROMPT_WARN_THRESHOLD;
    const hasMeaningfulDraft = draftText.trim().length > 0;

    return (
      <div
        key="editor"
        className={`writing-inspiration-slot-shell ${compact ? "is-compact" : ""}`.trim()}
      >
        <section
          className={`writing-inspiration-card is-editor ${
            compact ? "is-compact" : ""
          }`.trim()}
          aria-label="Write your own journaling prompt"
        >
          <div className="writing-inspiration-card-head">
            <h3 className="writing-inspiration-editor-title">Your Own Prompt</h3>
            <button
              type="button"
              className="writing-inspiration-hide-btn"
              onClick={() => onToggleHidden(true)}
              aria-expanded={true}
              aria-label="Hide inspiration card"
              title="Hide inspiration card"
            >
              <HideArrowIcon />
            </button>
          </div>

          <div className="writing-inspiration-rule" aria-hidden="true">
            <span
              className="writing-inspiration-dot"
              style={{ backgroundColor: "#ad5b30" }}
            />
          </div>

          <form className="writing-inspiration-editor-form" onSubmit={handleSubmitCustom}>
            <textarea
              ref={textareaRef}
              className="writing-inspiration-textarea"
              value={draftText}
              onChange={(e) => {
                const next = e.target.value.slice(0, CUSTOM_PROMPT_MAX_LENGTH);
                setDraftText(next);
                if (validationError && next.trim().length > 0) {
                  setValidationError(null);
                }
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleSubmitCustom();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  handleCancelCustom();
                }
              }}
              maxLength={CUSTOM_PROMPT_MAX_LENGTH}
              rows={compact ? 3 : 4}
              placeholder="Write a question or theme to guide this page…"
              aria-label="Custom journaling prompt"
              aria-describedby="writing-custom-prompt-counter"
            />

            <div className="writing-inspiration-editor-meta">
              <span
                id="writing-custom-prompt-counter"
                className={`writing-inspiration-counter ${
                  isAtLimit ? "is-at-limit" : isNearLimit ? "is-near-limit" : ""
                }`.trim()}
                aria-live="polite"
              >
                {charCount} / {CUSTOM_PROMPT_MAX_LENGTH}
              </span>
              {isAtLimit && (
                <span className="writing-inspiration-limit-hint">Max length</span>
              )}
            </div>

            {validationError && (
              <p className="writing-inspiration-editor-error" role="alert">
                {validationError}
              </p>
            )}

            <div className="writing-inspiration-editor-actions">
              <button
                type="button"
                className="writing-inspiration-cancel-btn"
                onClick={handleCancelCustom}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="writing-inspiration-confirm-btn"
                disabled={!hasMeaningfulDraft}
              >
                Use This Prompt
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  // State: Active Prompt (Unified layout for both random from prompts.json and custom)
  if (hasActivePrompt && activePrompt) {
    const isCustom = activePrompt.kind === "custom";
    const categorySlug = isCustom ? null : activePrompt.prompt.slug;
    const visual = getPromptCategoryVisual(categorySlug);
    const categoryVars = getPromptCategoryCssVars(categorySlug);
    const categoryLabel = isCustom ? "Personal Prompt" : activePrompt.prompt.category;
    const badgeLabel = isCustom
      ? "Custom"
      : `#${String(activePrompt.prompt.id).padStart(2, "0")}`;
    const promptBody = isCustom ? activePrompt.text : activePrompt.prompt.prompt;

    return (
      <div
        key="active"
        className={`writing-inspiration-slot-shell ${compact ? "is-compact" : ""}`.trim()}
      >
        <section
          className={`writing-inspiration-card ${compact ? "is-compact" : ""}`.trim()}
          style={categoryVars as React.CSSProperties}
          aria-label={`Active inspiration prompt: ${categoryLabel}`}
          data-prompt-category={visual.slug}
          data-prompt-kind={activePrompt.kind}
          data-prompt-id={isCustom ? undefined : activePrompt.prompt.id}
        >
          <div className="writing-inspiration-card-head">
            <span className="writing-inspiration-kicker-wrap">
              <PromptCategoryEmblem
                slug={categorySlug}
                size={15}
                className="writing-inspiration-emblem"
              />
              <span className="writing-inspiration-kicker">{categoryLabel}</span>
            </span>
            <div className="writing-inspiration-head-right">
              <span className="writing-inspiration-number">{badgeLabel}</span>
              <button
                type="button"
                className="writing-inspiration-hide-btn"
                onClick={() => onToggleHidden(true)}
                aria-expanded={true}
                aria-label="Hide inspiration card"
                title="Hide inspiration card"
              >
                <HideArrowIcon />
              </button>
            </div>
          </div>

          <div className="writing-inspiration-rule" aria-hidden="true">
            <span
              className="writing-inspiration-dot"
              style={{ backgroundColor: visual.accentColor }}
            />
          </div>

          <p className="writing-inspiration-quote">“{promptBody}”</p>

          <div className="writing-inspiration-footer">
            <button
              type="button"
              className="writing-inspiration-clear-btn"
              onClick={handleClearActivePrompt}
              aria-label="No Prompt — clear active prompt"
              title="Remove active prompt and choose another"
            >
              No Prompt
            </button>

            {isCustom ? (
              <button
                type="button"
                className="writing-inspiration-change-btn"
                onClick={() => openCustomEditor(activePrompt.text)}
                aria-label="Edit custom prompt"
                title="Edit your custom prompt"
              >
                <span>Edit</span>
                <PenIcon />
              </button>
            ) : (
              <button
                type="button"
                className="writing-inspiration-change-btn"
                onClick={onChangeRandomPrompt}
                aria-label="Change active inspiration prompt"
                title="Open prompt selector to draw or replace this prompt"
              >
                <span>Change prompt</span>
                <RefreshIcon />
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // State: Initial Two-Action Chooser (Write Your Own / Pull a Random Prompt)
  return (
    <div
      key="chooser"
      className={`writing-inspiration-slot-shell ${compact ? "is-compact" : ""}`.trim()}
    >
      <section
        className={`writing-pull-card ${compact ? "is-compact" : ""}`.trim()}
        aria-label="Writing inspiration options"
      >
        <div className="writing-pull-card-head">
          <h3 className="writing-pull-heading">Inspiration</h3>
          <button
            type="button"
            className="writing-inspiration-hide-btn is-on-chooser"
            onClick={() => onToggleHidden(true)}
            aria-expanded={true}
            aria-label="Hide inspiration card"
            title="Hide inspiration card"
          >
            <HideArrowIcon />
          </button>
        </div>

        <p className="writing-pull-copy">
          Write your own question or draw one from the reflection archive.
        </p>

        <div className="writing-pull-actions">
          <button
            type="button"
            className="writing-pull-btn writing-pull-btn--own"
            onClick={() => openCustomEditor("")}
            title="Write your own custom prompt for this session"
          >
            <PenIcon />
            <span>Write Your Own</span>
          </button>

          <button
            type="button"
            className="writing-pull-btn writing-pull-btn--random"
            onClick={onPullRandomPrompt}
            title="Pull a random prompt from the archive"
          >
            <SparkleIcon />
            <span>Pull a Random Prompt</span>
          </button>
        </div>
      </section>
    </div>
  );
}
