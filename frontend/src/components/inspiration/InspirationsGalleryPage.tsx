"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import CircularGallery, {
  type CircularGalleryItem,
} from "@/components/inspiration/CircularGallery";
import GuestSavePromptModal from "@/components/GuestSavePromptModal";
import JournalSelectionModal from "@/components/journal/JournalSelectionModal";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import {
  buildJournalWritePromptHref,
  getAllPrompts,
  getCategoryMeta,
  getPromptById,
  getPromptCategories,
  getPromptsByCategory,
  type JournalPrompt,
} from "@/lib/prompts";
import "./inspirations-gallery.css";

interface InspirationsGalleryPageProps {
  initialCategory?: string;
  initialQuery?: string;
}

/**
 * Full-screen Inspirations gallery powered by prompts.json (100 prompts across 10 categories),
 * featuring a full-viewport CircularGallery canvas and an upper-right category filter dropdown.
 */
export default function InspirationsGalleryPage({
  initialCategory = "all",
  initialQuery = "",
}: InspirationsGalleryPageProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { theme } = useTheme();
  const isLight = theme === "light";
  const prefersReducedMotion = useReducedMotion();

  const [pendingPrompt, setPendingPrompt] = useState<JournalPrompt | null>(null);
  const [guestPromptOpen, setGuestPromptOpen] = useState(false);

  const categories = useMemo(() => getPromptCategories(), []);
  const allPrompts = useMemo(() => getAllPrompts(), []);

  const normalizedInitialCategory = useMemo(() => {
    if (!initialCategory || initialCategory === "all") return "all";
    return getCategoryMeta(initialCategory) ? initialCategory : "all";
  }, [initialCategory]);

  const [selectedSlug, setSelectedSlug] = useState<string>(normalizedInitialCategory);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [filterOpen, setFilterOpen] = useState(false);

  const filterAnchorRef = useRef<HTMLDivElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);

  const filteredPrompts = useMemo<readonly JournalPrompt[]>(() => {
    const base =
      selectedSlug === "all" ? allPrompts : getPromptsByCategory(selectedSlug);
    const trimmed = searchQuery.trim().toLocaleLowerCase("en-US");
    if (!trimmed) return base;
    return base.filter(
      (item) =>
        item.prompt.toLocaleLowerCase("en-US").includes(trimmed) ||
        item.category.toLocaleLowerCase("en-US").includes(trimmed)
    );
  }, [allPrompts, selectedSlug, searchQuery]);

  const galleryItems = useMemo<CircularGalleryItem[]>(() => {
    return filteredPrompts.map((prompt) => {
      const meta = getCategoryMeta(prompt.slug);
      return {
        id: prompt.id,
        image: meta?.artwork || "/assets/inspirations/daily-check-in.svg",
        text: `${prompt.category} · #${String(prompt.id).padStart(2, "0")}`,
        description: prompt.prompt,
        category: prompt.category,
        slug: prompt.slug,
        alt: `${prompt.category} prompt ${prompt.id}`,
      };
    });
  }, [filteredPrompts]);

  const selectedCategoryMeta =
    selectedSlug === "all" ? null : getCategoryMeta(selectedSlug);

  // Close dropdown on outside pointerdown or Escape key
  useEffect(() => {
    if (!filterOpen) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        filterAnchorRef.current &&
        !filterAnchorRef.current.contains(event.target as Node)
      ) {
        setFilterOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setFilterOpen(false);
        filterTriggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [filterOpen]);

  const handleSelectCategory = (slug: string) => {
    setSelectedSlug(slug);
    setFilterOpen(false);
    filterTriggerRef.current?.focus();
  };

  return (
    <div className="inspirations-fullscreen">
      {/* Subtle floating title in the upper-left corner */}
      <header className="inspirations-floating-title">
        <h1 className="inspirations-title">Inspirations</h1>
        <p className="inspirations-subtitle" aria-live="polite">
          {filteredPrompts.length}{" "}
          {filteredPrompts.length === 1 ? "prompt" : "prompts"}
          {selectedCategoryMeta ? ` · ${selectedCategoryMeta.name}` : " · All styles"}
        </p>

        {searchQuery.trim() !== "" && (
          <button
            type="button"
            className="inspirations-clear-search-btn"
            onClick={() => setSearchQuery("")}
          >
            Clear search “{searchQuery.trim()}” ✕
          </button>
        )}
      </header>

      {/* Discreet floating Category Filter Dropdown in the upper-right corner */}
      <div ref={filterAnchorRef} className="inspirations-filter-anchor">
        <button
          ref={filterTriggerRef}
          type="button"
          className={`inspirations-filter-trigger ${filterOpen ? "is-open" : ""}`}
          aria-haspopup="listbox"
          aria-expanded={filterOpen}
          aria-controls="inspirations-filter-menu"
          aria-label={`Filter Prompts — currently showing ${selectedCategoryMeta ? selectedCategoryMeta.name : "All Prompts"} (${filteredPrompts.length})`}
          onClick={() => setFilterOpen((prev) => !prev)}
        >
          {selectedCategoryMeta ? (
            <span
              className="inspirations-filter-dot"
              style={{ backgroundColor: selectedCategoryMeta.accent }}
              aria-hidden="true"
            />
          ) : (
            <span className="inspirations-filter-glyph" aria-hidden="true">
              ✦
            </span>
          )}
          <span className="inspirations-filter-label">
            {selectedCategoryMeta ? selectedCategoryMeta.name : "Filter Prompts"}
          </span>
          <span className="inspirations-filter-count">{filteredPrompts.length}</span>
          <span
            className={`inspirations-filter-chevron ${filterOpen ? "is-open" : ""}`}
            aria-hidden="true"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </button>

        <AnimatePresence>
          {filterOpen && (
            <motion.div
              id="inspirations-filter-menu"
              role="listbox"
              aria-label="Prompt categories"
              className="inspirations-filter-menu"
              initial={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 0, y: -6, scale: 0.97 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -6, scale: 0.97 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
              }
            >
              <button
                type="button"
                role="option"
                aria-selected={selectedSlug === "all"}
                className={`inspirations-filter-option ${
                  selectedSlug === "all" ? "is-selected" : ""
                }`}
                onClick={() => handleSelectCategory("all")}
              >
                <span className="inspirations-filter-option-main">
                  <span className="inspirations-filter-glyph" aria-hidden="true">
                    ✦
                  </span>
                  <span>All Prompts</span>
                </span>
                <span className="inspirations-filter-option-right">
                  <span className="inspirations-filter-option-count">
                    {allPrompts.length}
                  </span>
                  {selectedSlug === "all" && (
                    <span className="inspirations-filter-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </span>
              </button>

              <div className="inspirations-filter-divider" role="separator" />

              {categories.map((cat) => {
                const isSelected = selectedSlug === cat.slug;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`inspirations-filter-option ${
                      isSelected ? "is-selected" : ""
                    }`}
                    onClick={() => handleSelectCategory(cat.slug)}
                  >
                    <span className="inspirations-filter-option-main">
                      <span
                        className="inspirations-filter-dot"
                        style={{ backgroundColor: cat.accent }}
                        aria-hidden="true"
                      />
                      <span>{cat.name}</span>
                    </span>
                    <span className="inspirations-filter-option-right">
                      <span className="inspirations-filter-option-count">10</span>
                      {isSelected && (
                        <span className="inspirations-filter-check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Full-Screen Interactive Circular Gallery Canvas */}
      <section
        className="inspirations-gallery-stage"
        aria-label="Interactive circular prompt gallery"
      >
        {galleryItems.length > 0 ? (
          <CircularGallery
            items={galleryItems}
            bend={3}
            textColor={isLight ? "#2c241b" : "#ece1c9"}
            borderRadius={0.05}
            scrollEase={0.05}
            itemSize={1}
            itemAspect={0.78}
            gap={0.26}
            wave={1}
            fadeEdges={0.12}
            shadow={0.25}
            scrollSpeed={2}
            autoScroll={0}
            snap
            grayscale={false}
            showTitles
            openOnClick
            intro
            actionLabel="Write About This Theme"
            onActionClick={(item) => {
              const resolved = getPromptById(item.id);
              if (!resolved) return;
              if (!user?.id) {
                setGuestPromptOpen(true);
                return;
              }
              setPendingPrompt(resolved);
            }}
          />
        ) : (
          <div className="inspirations-empty-state">
            <p>No prompts matched that search in this category.</p>
            <button
              type="button"
              className="inspirations-empty-reset-btn"
              onClick={() => {
                setSelectedSlug("all");
                setSearchQuery("");
              }}
            >
              Show All 100 Prompts
            </button>
          </div>
        )}
      </section>

      <JournalSelectionModal
        isOpen={Boolean(pendingPrompt)}
        prompt={pendingPrompt}
        onClose={() => setPendingPrompt(null)}
        onSelectJournal={(notebook) => {
          const targetPrompt = pendingPrompt;
          setPendingPrompt(null);
          if (!targetPrompt) return;
          router.push(
            buildJournalWritePromptHref(targetPrompt.id, {
              notebookId: notebook.id,
              target: "next-blank",
            })
          );
        }}
      />

      <GuestSavePromptModal
        isOpen={guestPromptOpen}
        onClose={() => setGuestPromptOpen(false)}
        variant="notebook-open"
      />
    </div>
  );
}
