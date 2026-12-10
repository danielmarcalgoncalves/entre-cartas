"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import FlipCard from "@/components/inspiration/FlipCard";
import PromptCategoryEmblem from "@/components/inspiration/PromptCategoryEmblem";
import {
  getPromptCategoryCssVars,
  getPromptCategoryVisual,
} from "@/lib/prompt-category-visuals";
import { getCategoryMeta, type JournalPrompt } from "@/lib/prompts";
import "./journal-inspiration.css";

interface PullInspirationModalProps {
  isOpen: boolean;
  candidatePrompt: JournalPrompt | null;
  savedPromptId: number | null;
  onClose: () => void;
  onPullAnother: () => void;
  onKeepPrompt: (prompt: JournalPrompt) => void;
}

/**
 * Centered Pull Inspiration experience presenting an interactive FlipCard with
 * a journaling prompt from prompts.json, Pull Another One shuffling, and
 * Keep This Prompt & Write confirmation.
 */
export default function PullInspirationModal({
  isOpen,
  candidatePrompt,
  savedPromptId,
  onClose,
  onPullAnother,
  onKeepPrompt,
}: PullInspirationModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [showCardCover, setShowCardCover] = useState(false);
  const keepBtnRef = useRef<HTMLButtonElement>(null);

  // Reset card to the prompt-visible side whenever opening or pulling a new prompt
  useEffect(() => {
    if (isOpen) {
      setShowCardCover(false);
    }
  }, [isOpen, candidatePrompt?.id]);

  // Move focus into dialog on open & handle Escape to close without overwriting saved prompt
  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      keepBtnRef.current?.focus();
    }, 60);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      if (prevFocused && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
    };
  }, [isOpen, onClose]);

  const categoryMeta = candidatePrompt ? getCategoryMeta(candidatePrompt.slug) : null;
  const visual = getPromptCategoryVisual(candidatePrompt?.slug);
  const categoryVars = getPromptCategoryCssVars(candidatePrompt?.slug);
  const isCurrentSaved = Boolean(candidatePrompt && savedPromptId === candidatePrompt.id);
  const willReplaceExisting = Boolean(
    candidatePrompt && savedPromptId !== null && savedPromptId !== candidatePrompt.id
  );

  const promptFace = candidatePrompt ? (
    <div className="journal-inspire-card-face journal-inspire-card-face--prompt">
      <div className="journal-inspire-card-border">
        <div className="journal-inspire-card-top">
          <span
            className="journal-inspire-cat-pill"
            style={
              {
                "--prompt-accent": visual.accentColor,
              } as React.CSSProperties
            }
          >
            <PromptCategoryEmblem slug={candidatePrompt.slug} size={13} />
            <span>{candidatePrompt.category}</span>
          </span>
          <span className="journal-inspire-card-num">
            #{String(candidatePrompt.id).padStart(2, "0")}
          </span>
        </div>

        <div className="journal-inspire-card-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={candidatePrompt.id}
              className="journal-inspire-card-question"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.18 }}
            >
              “{candidatePrompt.prompt}”
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="journal-inspire-card-footer">
          <span className="journal-inspire-card-status">
            {isCurrentSaved ? "Currently kept for this journal" : "Journal Reflection Prompt"}
          </span>
          <span className="journal-inspire-card-flip-cue">Turn card ↻</span>
        </div>
      </div>
    </div>
  ) : null;

  const coverFace = candidatePrompt ? (
    <div className="journal-inspire-card-face journal-inspire-card-face--cover">
      <div className="journal-inspire-cover-border">
        <span className="journal-inspire-cover-kicker">BETWEEN LETTERS · ARCHIVE</span>
        <div className="journal-inspire-cover-artwork" aria-hidden="true">
          {categoryMeta?.artwork && (
            <img
              src={categoryMeta.artwork}
              alt=""
              className="journal-inspire-cover-img"
              draggable={false}
            />
          )}
        </div>
        <div className="journal-inspire-cover-meta">
          <span className="journal-inspire-cover-cat">{candidatePrompt.category}</span>
          <span className="journal-inspire-cover-hint">Click or drag to reveal question ↻</span>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <AnimatePresence>
      {isOpen && candidatePrompt && (
        <motion.div
          className="journal-inspire-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.18 }}
          onClick={onClose}
        >
          <motion.div
            className="journal-inspire-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="journal-inspire-modal-title"
            aria-describedby="journal-inspire-modal-desc"
            onClick={(e) => e.stopPropagation()}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 16 }}
            transition={prefersReducedMotion ? { duration: 0.01 } : { duration: 0.22 }}
          >
            <div className="journal-inspire-dialog-head">
              <div>
                <span className="journal-inspire-kicker">PULL INSPIRATION · 100 PROMPTS</span>
                <h2 id="journal-inspire-modal-title" className="journal-inspire-title">
                  {isCurrentSaved ? "Your Saved Writing Prompt" : "A Question for Your Page"}
                </h2>
              </div>
              <button
                type="button"
                className="journal-inspire-close"
                onClick={onClose}
                aria-label="Close Pull Inspiration selector"
                title="Close (Esc)"
              >
                ✕
              </button>
            </div>

            <p id="journal-inspire-modal-desc" className="journal-inspire-subtitle">
              {willReplaceExisting
                ? "Pull another prompt or confirm below to replace your currently kept prompt."
                : "Flip or drag the card, draw another question, or keep this prompt beside your page."}
            </p>

            <div className="journal-inspire-card-stage">
              <div
                className="journal-inspire-flip-slot"
                style={categoryVars as React.CSSProperties}
                data-prompt-category={visual.slug}
                data-cover-tone={visual.isDarkCover ? "dark" : "light"}
              >
                <FlipCard
                  front={promptFace}
                  back={coverFace}
                  flipped={showCardCover}
                  onFlipChange={setShowCardCover}
                  axis="y"
                  flipOnClick
                  draggable
                  dragDistance={0}
                  tilt
                  tiltMax={12}
                  hoverScale={1.03}
                  perspective={1100}
                  stiffness={170}
                  damping={20}
                  width="100%"
                  height="100%"
                  radius={22}
                  background={visual.primaryColor}
                  color={visual.coverTextColor}
                  shadow
                  shadowColor="#050200"
                  shadowOpacity={0.55}
                  ariaLabel={`Inspiration prompt in ${candidatePrompt.category}: ${candidatePrompt.prompt}. Press Enter or Space to flip card.`}
                />
              </div>
            </div>

            <div className="journal-inspire-actions">
              <button
                type="button"
                className="journal-inspire-secondary-btn"
                onClick={onPullAnother}
              >
                <span aria-hidden="true">↻</span>
                <span>Pull Another One</span>
              </button>

              <button
                ref={keepBtnRef}
                type="button"
                className="journal-inspire-primary-btn"
                onClick={() => onKeepPrompt(candidatePrompt)}
              >
                <span>
                  {isCurrentSaved
                    ? "Keep Current & Write"
                    : willReplaceExisting
                      ? "Keep This Prompt & Write"
                      : "Keep This Prompt & Write"}
                </span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
