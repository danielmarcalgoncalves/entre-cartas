"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { getNotebookTheme, playPaperSound, type Notebook } from "@/lib/journal-storage";

interface WritingVolumeSwitcherProps {
  notebooks: Notebook[];
  activeNotebookId: string;
  isGuestMode: boolean;
  onSelectNotebook: (notebookId: string) => void;
  onCreateNewInShelf: () => void;
}

/**
 * Compact Current Volume switcher for Writing Mode.
 * Strictly switches among existing notebooks and delegates notebook creation to My Shelf via "+".
 */
export function WritingVolumeSwitcher({
  notebooks,
  activeNotebookId,
  isGuestMode,
  onSelectNotebook,
  onCreateNewInShelf,
}: WritingVolumeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const uniqueNotebooks = useMemo(() => {
    const seen = new Set<string>();
    const list: Notebook[] = [];
    for (const nb of notebooks) {
      if (!nb?.id || seen.has(nb.id)) continue;
      seen.add(nb.id);
      list.push(nb);
    }
    return list;
  }, [notebooks]);

  const activeNotebook = useMemo(
    () =>
      uniqueNotebooks.find((nb) => nb.id === activeNotebookId) ??
      uniqueNotebooks[0] ??
      null,
    [uniqueNotebooks, activeNotebookId]
  );

  const activeTheme = getNotebookTheme(activeNotebook?.corCapa);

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
      className="writing-volume-switcher"
      data-open={open ? "true" : "false"}
    >
      <div className="writing-volume-header-row">
        <span className="writing-wing-label">Current Volume</span>
        <button
          type="button"
          className="writing-volume-add-btn"
          onClick={() => {
            setOpen(false);
            playPaperSound();
            onCreateNewInShelf();
          }}
          aria-label="Create new notebook in My Shelf"
          title="Create a new notebook in My Shelf"
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>

      <div className="writing-volume-select-wrap">
        <button
          type="button"
          className="writing-volume-trigger"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          onClick={() => {
            if (uniqueNotebooks.length === 0) return;
            playPaperSound();
            setOpen((prev) => !prev);
          }}
          disabled={uniqueNotebooks.length === 0}
          title={
            activeNotebook
              ? `Active volume: ${activeNotebook.nome}`
              : isGuestMode
              ? "Guest journal session"
              : "Switch active journal volume"
          }
        >
          <span
            className="writing-volume-color-dot"
            style={{ backgroundColor: activeTheme.corHex }}
            aria-hidden="true"
          />
          <span className="writing-volume-trigger-name">
            {activeNotebook?.nome || (isGuestMode ? "Guest Journal" : "Select Volume")}
          </span>
          <svg
            className={`writing-volume-chevron ${open ? "is-open" : ""}`}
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
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {open && uniqueNotebooks.length > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            className="writing-volume-menu"
            aria-label="Available journals"
          >
            {uniqueNotebooks.map((nb) => {
              const theme = getNotebookTheme(nb.corCapa);
              const isSelected = nb.id === activeNotebook?.id;
              const pageCount = nb.paginas?.length ?? 1;

              return (
                <li key={nb.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    className={`writing-volume-option ${isSelected ? "is-active" : ""}`}
                    onClick={() => {
                      setOpen(false);
                      if (nb.id !== activeNotebookId) {
                        playPaperSound();
                        onSelectNotebook(nb.id);
                      }
                    }}
                  >
                    <span
                      className="writing-volume-color-dot"
                      style={{ backgroundColor: theme.corHex }}
                      aria-hidden="true"
                    />
                    <span className="writing-volume-option-text">
                      <span className="writing-volume-option-name">{nb.nome}</span>
                      <span className="writing-volume-option-meta">
                        {theme.nome} · {pageCount} {pageCount === 1 ? "page" : "pages"}
                      </span>
                    </span>
                    {isSelected && (
                      <span className="writing-volume-check" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
