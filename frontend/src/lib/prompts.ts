import rawPrompts from "../data/prompts.json";

export type PromptCategorySlug =
  | "daily-check-in"
  | "deep-self-discovery"
  | "gratitude-small-joys"
  | "goals-next-chapters"
  | "relationships-connection"
  | "work-craft"
  | "shadow-work-hard-truths"
  | "memories-nostalgia"
  | "curiosity-big-ideas"
  | "lighthearted-fun";

export interface JournalPrompt {
  readonly id: number;
  readonly category: string;
  readonly slug: PromptCategorySlug;
  readonly prompt: string;
}

export interface PromptCategoryMeta {
  readonly slug: PromptCategorySlug;
  readonly name: string;
  readonly artwork: string;
  readonly accent: string;
  readonly subtitle: string;
}

export const PROMPT_CATEGORIES: readonly PromptCategoryMeta[] = [
  {
    slug: "daily-check-in",
    name: "Daily Check-In",
    artwork: "/assets/inspirations/daily-check-in.svg",
    accent: "#7f9972",
    subtitle: "Gentle evening reckonings and small daily observations",
  },
  {
    slug: "deep-self-discovery",
    name: "Deep Self-Discovery",
    artwork: "/assets/inspirations/deep-self-discovery.svg",
    accent: "#9b8ec4",
    subtitle: "Honest inquiry beneath the habits of ordinary days",
  },
  {
    slug: "gratitude-small-joys",
    name: "Gratitude & Small Joys",
    artwork: "/assets/inspirations/gratitude-small-joys.svg",
    accent: "#c48a2c",
    subtitle: "Sensory comforts, quiet mercies, and things worth keeping",
  },
  {
    slug: "goals-next-chapters",
    name: "Goals & Next Chapters",
    artwork: "/assets/inspirations/goals-next-chapters.svg",
    accent: "#c77858",
    subtitle: "Direction, deliberate choices, and uncharted pages ahead",
  },
  {
    slug: "relationships-connection",
    name: "Relationships & Connection",
    artwork: "/assets/inspirations/relationships-connection.svg",
    accent: "#b56576",
    subtitle: "Letters unspoken, kindred ties, and honest presence",
  },
  {
    slug: "work-craft",
    name: "Work & Craft",
    artwork: "/assets/inspirations/work-craft.svg",
    accent: "#6e7340",
    subtitle: "Patience, mastery, ambition, and meaningful labor",
  },
  {
    slug: "shadow-work-hard-truths",
    name: "Shadow Work & Hard Truths",
    artwork: "/assets/inspirations/shadow-work-hard-truths.svg",
    accent: "#9d758c",
    subtitle: "Unvarnished questions about fear, loops, and truth",
  },
  {
    slug: "memories-nostalgia",
    name: "Memories & Nostalgia",
    artwork: "/assets/inspirations/memories-nostalgia.svg",
    accent: "#a86f72",
    subtitle: "Rooms, seasons, and versions of yourself still echoing",
  },
  {
    slug: "curiosity-big-ideas",
    name: "Curiosity & Big Ideas",
    artwork: "/assets/inspirations/curiosity-big-ideas.svg",
    accent: "#c47a4b",
    subtitle: "Wonder, wide horizons, and thoughts without a ceiling",
  },
  {
    slug: "lighthearted-fun",
    name: "Lighthearted & Fun",
    artwork: "/assets/inspirations/lighthearted-fun.svg",
    accent: "#d96b52",
    subtitle: "Playful detours, odd delights, and warm daydreams",
  },
] as const;

const PROMPTS_DATA: readonly JournalPrompt[] = rawPrompts as readonly JournalPrompt[];

const PROMPTS_BY_ID = new Map<number, JournalPrompt>(
  PROMPTS_DATA.map((item) => [item.id, item])
);

const CATEGORY_BY_SLUG = new Map<string, PromptCategoryMeta>(
  PROMPT_CATEGORIES.map((meta) => [meta.slug, meta])
);

const PROMPTS_BY_SLUG = new Map<string, readonly JournalPrompt[]>(
  PROMPT_CATEGORIES.map((meta) => [
    meta.slug,
    PROMPTS_DATA.filter((item) => item.slug === meta.slug),
  ])
);

/**
 * Returns all 100 static journaling prompts from prompts.json.
 */
export function getAllPrompts(): readonly JournalPrompt[] {
  return PROMPTS_DATA;
}

/**
 * Resolves a single prompt by numeric ID, returning null if missing or invalid.
 */
export function getPromptById(
  id: number | string | null | undefined
): JournalPrompt | null {
  if (id === null || id === undefined || id === "") return null;
  const numId = typeof id === "number" ? id : Number(id);
  if (!Number.isInteger(numId)) return null;
  return PROMPTS_BY_ID.get(numId) ?? null;
}

/**
 * Returns all 10 canonical prompt category definitions in display order.
 */
export function getPromptCategories(): readonly PromptCategoryMeta[] {
  return PROMPT_CATEGORIES;
}

/**
 * Looks up metadata (including local artwork path) for a category slug.
 */
export function getCategoryMeta(slug: string): PromptCategoryMeta | null {
  return CATEGORY_BY_SLUG.get(slug) ?? null;
}

/**
 * Returns prompts filtered by category slug, or all 100 prompts when slug === "all".
 */
export function getPromptsByCategory(slug: string): readonly JournalPrompt[] {
  if (slug === "all") return PROMPTS_DATA;
  return PROMPTS_BY_SLUG.get(slug) ?? [];
}

/**
 * Selects a random prompt from prompts.json while excluding the currently shown
 * and recently shown IDs whenever possible. Place the currently displayed ID
 * first when passing multiple exclusions so fallback never repeats it.
 */
export function getRandomPrompt(
  excludedIds: readonly (number | null | undefined)[] = [],
  rng: () => number = Math.random
): JournalPrompt {
  const validExcluded = excludedIds.filter(
    (id): id is number => typeof id === "number" && Number.isInteger(id)
  );
  const excludedSet = new Set<number>(validExcluded);
  let pool = PROMPTS_DATA.filter((item) => !excludedSet.has(item.id));

  if (pool.length === 0) {
    const primaryCurrentId = validExcluded[0];
    pool =
      primaryCurrentId !== undefined
        ? PROMPTS_DATA.filter((item) => item.id !== primaryCurrentId)
        : [...PROMPTS_DATA];
    if (pool.length === 0) {
      pool = [...PROMPTS_DATA];
    }
  }

  const raw = rng();
  const unit = Number.isFinite(raw) ? Math.min(0.999999999999, Math.max(0, raw)) : 0;
  const index = Math.floor(unit * pool.length);
  return pool[index];
}

/**
 * Formats a Date in the user's local calendar as YYYY-MM-DD.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns a deterministic prompt for the given local calendar date,
 * rotating sequentially across all 100 prompts without consecutive repeats.
 */
export function getDailyPrompt(date: Date = new Date()): JournalPrompt {
  const utcDayMs = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNumber = Math.floor(utcDayMs / 86_400_000);
  const total = PROMPTS_DATA.length;
  const index = ((dayNumber % total) + total) % total;
  return PROMPTS_DATA[index];
}

/**
 * Builds a canonical Journal route that opens Writing Mode with the given
 * inspiration prompt active (validated against prompts.json).
 */
export function buildJournalWritePromptHref(
  promptId: number | string | null | undefined
): string {
  const valid = getPromptById(promptId);
  if (valid) {
    return `/journal?prompt=${valid.id}&mode=write`;
  }
  return "/journal?mode=write";
}
