"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  CollectionJournalItem,
  FocusedJournalTransform,
} from "@/lib/collection-layout";

export interface CollectionSelectedActionsProps {
  journal: CollectionJournalItem;
  transform: FocusedJournalTransform;
  viewportHeight: number;
  onWrite: (journal: CollectionJournalItem) => void;
  onView3D: (journal: CollectionJournalItem) => void;
  onEditCover: (journal: CollectionJournalItem) => void;
  onRename: (journal: CollectionJournalItem) => void;
  onDelete: (journal: CollectionJournalItem) => void;
  onClose: () => void;
}

export default function CollectionSelectedActions({
  journal,
  transform,
  viewportHeight,
  onWrite,
  onView3D,
  onEditCover,
  onRename,
  onDelete,
  onClose,
}: CollectionSelectedActionsProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMoreOpen(false);
  }, [journal.id]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!moreWrapRef.current?.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMoreOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [moreOpen]);

  const rawTop = Math.round(
    transform.targetCenterY + transform.displayHeight / 2 + 16
  );
  const dockTop = Math.min(rawTop, Math.max(120, viewportHeight - 114));

  return (
    <div
      className="mc-selected-actions"
      style={{
        left: `${transform.targetCenterX}px`,
        top: `${dockTop}px`,
      }}
      role="region"
      aria-label={`Actions for ${journal.title}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mc-selected-primary-row">
        <button
          type="button"
          className="mc-action-btn mc-action-btn--primary"
          onClick={(e) => {
            e.stopPropagation();
            onWrite(journal);
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
          </svg>
          <span>Write</span>
        </button>

        <button
          type="button"
          className="mc-action-btn"
          onClick={(e) => {
            e.stopPropagation();
            onView3D(journal);
          }}
        >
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
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
          <span>View</span>
        </button>

        <button
          type="button"
          className="mc-action-btn"
          onClick={(e) => {
            e.stopPropagation();
            onEditCover(journal);
          }}
        >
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
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M8 3v18" />
            <path d="M12 9h4" />
            <path d="M12 13h3" />
          </svg>
          <span>Edit Cover</span>
        </button>
      </div>

      <div className="mc-selected-meta-row">
        <span className="mc-selected-title" title={journal.title}>
          {journal.title}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {journal.pageCount} {journal.pageCount === 1 ? "page" : "pages"}
        </span>

        <div ref={moreWrapRef} className="mc-more-wrap">
          <button
            type="button"
            className="mc-more-pill"
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label={`More options for ${journal.title}`}
            onClick={(e) => {
              e.stopPropagation();
              setMoreOpen((prev) => !prev);
            }}
          >
            ⋯
          </button>

          {moreOpen && (
            <div className="mc-more-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="mc-more-item"
                onClick={(e) => {
                  e.stopPropagation();
                  setMoreOpen(false);
                  onRename(journal);
                }}
              >
                Rename Journal
              </button>
              <button
                type="button"
                role="menuitem"
                className="mc-more-item mc-more-item--danger"
                onClick={(e) => {
                  e.stopPropagation();
                  setMoreOpen(false);
                  onDelete(journal);
                }}
              >
                Delete Journal
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="mc-close-pill"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Return journal to table"
        >
          Close (Esc)
        </button>
      </div>
    </div>
  );
}
