"use client";

import React, { useMemo, useRef, useState } from "react";
import CircularGallery, {
  type CircularGalleryHandle,
  type CircularGalleryItem,
} from "@/components/inspiration/CircularGallery";
import { useTheme } from "@/hooks/useTheme";
import {
  getAllPrompts,
  getCategoryMeta,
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
 * Full Inspirations gallery powered by prompts.json (100 prompts across 10 categories)
 * and the interactive CircularGallery component with category filtering.
 */
export default function InspirationsGalleryPage({
  initialCategory = "all",
  initialQuery = "",
}: InspirationsGalleryPageProps) {
  const { theme } = useTheme();
  const isLight = theme === "light";
  const galleryRef = useRef<CircularGalleryHandle>(null);

  const categories = useMemo(() => getPromptCategories(), []);
  const allPrompts = useMemo(() => getAllPrompts(), []);

  const normalizedInitialCategory = useMemo(() => {
    if (!initialCategory || initialCategory === "all") return "all";
    return getCategoryMeta(initialCategory) ? initialCategory : "all";
  }, [initialCategory]);

  const [selectedSlug, setSelectedSlug] = useState<string>(normalizedInitialCategory);
  const [searchQuery, setSearchQuery] = useState<string>(initialQuery);
  const [activeIndex, setActiveIndex] = useState<number>(0);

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

  const safeActiveIndex =
    filteredPrompts.length > 0 ? activeIndex % filteredPrompts.length : 0;
  const activePrompt =
    filteredPrompts.length > 0 ? filteredPrompts[safeActiveIndex] : null;

  const selectedCategoryMeta =
    selectedSlug === "all" ? null : getCategoryMeta(selectedSlug);

  const handleSelectCategory = (slug: string) => {
    setSelectedSlug(slug);
    setActiveIndex(0);
  };

  return (
    <div className="inspirations-shell">
      <header className="inspirations-header">
        <span className="inspirations-eyebrow">
          <span aria-hidden="true">✦</span>
          <span>100 Journaling Prompts · Reflections &amp; Questions</span>
        </span>
        <h1 className="inspirations-title">Inspirations</h1>
        <p className="inspirations-intro">
          Drag across the circular archive, scroll, or choose a theme below. Click any card to
          open its question in full.
        </p>
      </header>

      <section className="inspirations-filter-region" aria-label="Prompt category filters">
        <div className="inspirations-filter-bar" role="group" aria-label="Filter prompts by style">
          <button
            type="button"
            className={`inspirations-filter-pill ${selectedSlug === "all" ? "is-selected" : ""}`}
            aria-pressed={selectedSlug === "all"}
            onClick={() => handleSelectCategory("all")}
          >
            <span>All Prompts</span>
            <span className="inspirations-filter-count">{allPrompts.length}</span>
          </button>

          {categories.map((cat) => {
            const isSelected = selectedSlug === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                className={`inspirations-filter-pill ${isSelected ? "is-selected" : ""}`}
                aria-pressed={isSelected}
                onClick={() => handleSelectCategory(cat.slug)}
              >
                <span
                  className="inspirations-filter-dot"
                  style={{ backgroundColor: cat.accent }}
                  aria-hidden="true"
                />
                <span>{cat.name}</span>
                <span className="inspirations-filter-count">10</span>
              </button>
            );
          })}
        </div>

        <div className="inspirations-status-row" aria-live="polite">
          <span>
            Showing <strong>{filteredPrompts.length}</strong>{" "}
            {filteredPrompts.length === 1 ? "prompt" : "prompts"}
            {selectedCategoryMeta ? ` in ${selectedCategoryMeta.name}` : " across all 10 styles"}
          </span>

          {searchQuery.trim() !== "" && (
            <button
              type="button"
              className="inspirations-clear-search-btn"
              onClick={() => {
                setSearchQuery("");
                setActiveIndex(0);
              }}
            >
              Clear search “{searchQuery.trim()}” ✕
            </button>
          )}
        </div>
      </section>

      <section
        className="inspirations-gallery-stage"
        aria-label="Interactive circular prompt gallery"
      >
        {galleryItems.length > 0 ? (
          <CircularGallery
            ref={galleryRef}
            items={galleryItems}
            bend={3}
            textColor={isLight ? "#2c241b" : "#ece1c9"}
            borderRadius={0.05}
            scrollEase={0.05}
            onActiveChange={setActiveIndex}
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
          />
        ) : (
          <div className="inspirations-empty-state">
            <p>No prompts matched that search in this category.</p>
            <button
              type="button"
              className="inspirations-spotlight-btn"
              onClick={() => {
                setSelectedSlug("all");
                setSearchQuery("");
                setActiveIndex(0);
              }}
            >
              Show All 100 Prompts
            </button>
          </div>
        )}
      </section>

      {activePrompt && (
        <section
          className="inspirations-spotlight-card"
          aria-label="Currently centered prompt"
        >
          <div className="inspirations-spotlight-top">
            <span className="inspirations-spotlight-meta">
              {activePrompt.category} · Prompt #{String(activePrompt.id).padStart(2, "0")}
            </span>
            <span className="inspirations-spotlight-pos">
              {safeActiveIndex + 1} / {filteredPrompts.length}
            </span>
          </div>

          <p className="inspirations-spotlight-question">“{activePrompt.prompt}”</p>

          <div className="inspirations-spotlight-actions">
            <span className="inspirations-spotlight-hint">
              Drag, scroll, or use Arrow keys to explore cards
            </span>
            <div className="inspirations-spotlight-btns">
              <button
                type="button"
                className="inspirations-spotlight-btn"
                onClick={() =>
                  galleryRef.current?.focus(
                    (safeActiveIndex - 1 + filteredPrompts.length) % filteredPrompts.length
                  )
                }
                aria-label="Previous prompt"
              >
                ← Prev
              </button>
              <button
                type="button"
                className="inspirations-spotlight-btn"
                onClick={() =>
                  galleryRef.current?.focus(
                    (safeActiveIndex + 1) % filteredPrompts.length
                  )
                }
                aria-label="Next prompt"
              >
                Next →
              </button>
              <button
                type="button"
                className="inspirations-spotlight-btn"
                onClick={() => galleryRef.current?.open(safeActiveIndex)}
              >
                Open Card
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
