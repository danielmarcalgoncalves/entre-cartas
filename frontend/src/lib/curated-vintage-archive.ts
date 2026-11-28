"use client";

export interface CuratedArchivePhoto {
  readonly id: string;
  readonly title: string;
  readonly category: "Nature" | "Stationery" | "Desk" | "Keepsakes";
  readonly tags: readonly string[];
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

export const CURATED_VINTAGE_ARCHIVE: readonly CuratedArchivePhoto[] = [
  {
    id: "archive-chamomile-meadow",
    title: "Chamomile Meadow",
    category: "Nature",
    tags: ["flowers", "meadow", "botanical", "summer", "fields"],
    url: "/images/nova-ui/chamomile-meadow-bg.jpg",
    width: 196,
    height: 146,
  },
  {
    id: "archive-sunset-pines",
    title: "Dusk Among Pines",
    category: "Nature",
    tags: ["sunset", "forest", "trees", "evening", "light"],
    url: "/images/nova-ui/sunset-trees-bg.jpg",
    width: 196,
    height: 146,
  },
  {
    id: "archive-botanical-herbarium",
    title: "Botanical Study",
    category: "Nature",
    tags: ["leaves", "pressed", "herbarium", "green", "garden"],
    url: "/images/botanical-wide.jpg",
    width: 196,
    height: 138,
  },
  {
    id: "archive-handwritten-folio",
    title: "Faded Manuscript",
    category: "Stationery",
    tags: ["letter", "handwriting", "script", "ink", "paper"],
    url: "/images/manuscrito-pixabay.jpg",
    width: 196,
    height: 144,
  },
  {
    id: "archive-pressed-parchment",
    title: "Linen Parchment",
    category: "Stationery",
    tags: ["paper", "texture", "cream", "note", "background"],
    url: "/images/nova-ui/auth-paper-texture.jpg",
    width: 184,
    height: 142,
  },
  {
    id: "archive-writers-desk",
    title: "Quiet Writing Table",
    category: "Desk",
    tags: ["desk", "wood", "vintage", "journal", "study"],
    url: "/images/nova-ui/vintage-desk-surface.jpg",
    width: 196,
    height: 142,
  },
  {
    id: "archive-walnut-grain",
    title: "Warm Walnut Study",
    category: "Desk",
    tags: ["wood", "grain", "desk", "table", "warm"],
    url: "/images/nova-ui/desk-wood-bg-hd.jpg",
    width: 196,
    height: 140,
  },
  {
    id: "archive-instant-camera",
    title: "Keepsake Camera",
    category: "Keepsakes",
    tags: ["camera", "polaroid", "snapshot", "memories", "film"],
    url: "/images/nova-ui/desk-camera-polaroid.png",
    width: 176,
    height: 152,
  },
  {
    id: "archive-bound-volume",
    title: "Clothbound Diary",
    category: "Keepsakes",
    tags: ["book", "diary", "volume", "notebook", "cover"],
    url: "/images/nova-ui/vintage-journal-isolated.png",
    width: 168,
    height: 168,
  },
  {
    id: "archive-polaroid-mount",
    title: "Instant Mount Frame",
    category: "Keepsakes",
    tags: ["frame", "polaroid", "mount", "border", "memory"],
    url: "/images/nova-ui/desk-polaroid-frame.png",
    width: 170,
    height: 168,
  },
] as const;

/**
 * Filters curated local vintage imagery by title, category, or tags.
 */
export function searchVintageArchive(query: string): readonly CuratedArchivePhoto[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return CURATED_VINTAGE_ARCHIVE;
  return CURATED_VINTAGE_ARCHIVE.filter(
    (item) =>
      item.title.toLowerCase().includes(normalized) ||
      item.category.toLowerCase().includes(normalized) ||
      item.tags.some((tag) => tag.toLowerCase().includes(normalized))
  );
}
