"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import JournalCoverSurface from "@/components/cover/JournalCoverSurface";
import PromptCategoryEmblem from "@/components/inspiration/PromptCategoryEmblem";
import { useAuth } from "@/hooks/useAuth";
import { COVER_CANVAS_WIDTH, normalizeCoverDesign } from "@/lib/cover-design";
import {
  JOURNAL_UPDATED_EVENT,
  filterWrittenPages,
  getNotebookTheme,
  hydrateUserDataFromBackend,
  loadUserNotebooks,
  type Notebook,
} from "@/lib/journal-storage";
import { getPromptCategoryVisual } from "@/lib/prompt-category-visuals";
import type { JournalPrompt } from "@/lib/prompts";
import "./journal-selection-modal.css";

const COVER_THUMB_WIDTH = 72;
const COVER_THUMB_SCALE = COVER_THUMB_WIDTH / COVER_CANVAS_WIDTH;

export interface JournalSelectionModalProps {
  isOpen: boolean;
  prompt: JournalPrompt | null;
  onClose: () => void;
  onSelectJournal: (notebook: Notebook) => void;
}

/**
 * Lets an authenticated user explicitly pick which of their Journals to open
 * before writing about a selected prompt. Never auto-selects a journal or
 * displays journals owned by another account.
 */
export default function JournalSelectionModal({
  isOpen,
  prompt,
  onClose,
  onSelectJournal,
}: JournalSelectionModalProps) {
  const router = useRouter();
  const { user } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || !user?.id) {
      setNotebooks([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const syncList = () => {
      if (cancelled) return;
      setNotebooks(loadUserNotebooks(user.id));
    };

    const initialLocal = loadUserNotebooks(user.id);
    setNotebooks(initialLocal);

    const needsHydration =
      initialLocal.length === 0 ||
      initialLocal.some(
        (nb) =>
          typeof nb.pageCount === "number" &&
          nb.pageCount > (nb.paginas?.length ?? 0)
      );

    if (needsHydration) {
      setLoading(initialLocal.length === 0);
      hydrateUserDataFromBackend(user.id)
        .catch(() => {})
        .finally(() => {
          if (!cancelled) {
            setNotebooks(loadUserNotebooks(user.id));
            setLoading(false);
          }
        });
    }

    window.addEventListener(JOURNAL_UPDATED_EVENT, syncList);
    return () => {
      cancelled = true;
      window.removeEventListener(JOURNAL_UPDATED_EVENT, syncList);
    };
  }, [isOpen, user?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!mounted || typeof document === "undefined" || !user?.id) {
    return null;
  }

  const visual = getPromptCategoryVisual(prompt?.slug);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="journal-select-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="journal-select-title"
        >
          <motion.div
            className="journal-select-sheet"
            onClick={(e) => e.stopPropagation()}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="journal-select-header">
              <div>
                <h2 id="journal-select-title" className="journal-select-title">
                  Choose a Journal
                </h2>
                <p className="journal-select-subtitle">
                  Select the journal where you want to write about this theme.
                </p>
              </div>
              <button
                type="button"
                className="journal-select-close"
                onClick={onClose}
                aria-label="Close journal selection"
              >
                <svg
                  width="15"
                  height="15"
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

            <div className="journal-select-body">
              {prompt && (
                <div
                  className="journal-select-prompt-banner"
                  style={
                    {
                      "--prompt-accent": visual.accentColor,
                    } as React.CSSProperties
                  }
                >
                  <span className="journal-select-prompt-cat">
                    <PromptCategoryEmblem slug={prompt.slug} size={13} />
                    <span>{prompt.category}</span>
                  </span>
                  <p className="journal-select-prompt-quote">
                    &ldquo;{prompt.prompt}&rdquo;
                  </p>
                </div>
              )}

              {loading ? (
                <div className="journal-select-loading">
                  <p className="journal-select-empty-copy">
                    Loading your journals&hellip;
                  </p>
                </div>
              ) : notebooks.length === 0 ? (
                <div className="journal-select-empty">
                  <h3 className="journal-select-empty-title">
                    You don&apos;t have any journals yet.
                  </h3>
                  <p className="journal-select-empty-copy">
                    Create your first journal volume to start writing about this theme.
                  </p>
                  <button
                    type="button"
                    className="journal-select-create-btn"
                    onClick={() => {
                      onClose();
                      router.push("/cover-editor?create=1&from=journal");
                    }}
                  >
                    Create a Journal
                  </button>
                </div>
              ) : (
                <div className="journal-select-grid" role="list" aria-label="Your journals">
                  {notebooks.map((nb) => {
                    const theme = getNotebookTheme(nb.corCapa);
                    const coverDesign = normalizeCoverDesign(nb.capa, theme.id);
                    const writtenCount =
                      Array.isArray(nb.paginas) && nb.paginas.length > 0
                        ? filterWrittenPages(nb.paginas).length
                        : typeof nb.pageCount === "number"
                        ? nb.pageCount
                        : 0;

                    return (
                      <button
                        key={nb.id}
                        type="button"
                        role="listitem"
                        className="journal-select-card"
                        onClick={() => onSelectJournal(nb)}
                      >
                        <div className="journal-select-cover-thumb" aria-hidden="true">
                          <JournalCoverSurface
                            coverDesign={coverDesign}
                            fallbackColorId={theme.id}
                            readonly
                            explicitScale={COVER_THUMB_SCALE}
                          />
                        </div>

                        <div className="journal-select-card-info">
                          <span className="journal-select-card-name">
                            {nb.nome || "Untitled Journal"}
                          </span>
                          <span className="journal-select-card-meta">
                            {theme.nome} &middot; {writtenCount}{" "}
                            {writtenCount === 1 ? "written page" : "written pages"}
                          </span>
                          <span className="journal-select-card-cta">
                            Open next unwritten page &rarr;
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
