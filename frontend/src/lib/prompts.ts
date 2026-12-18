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
 * Immutable global UTC cycle anchor date (Day 1 = 2026-01-01T00:00:00.000Z).
 * Changing this value after launch would shift the global 100-day sequence.
 */
export const GLOBAL_DAILY_PROMPT_CYCLE_START_UTC = "2026-01-01T00:00:00.000Z";
export const GLOBAL_DAILY_PROMPT_CYCLE_START_MS = Date.UTC(2026, 0, 1, 0, 0, 0, 0);
export const UTC_DAY_MS = 86_400_000;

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
 * Formats a Date in canonical UTC as YYYY-MM-DD.
 */
export function getUtcDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the canonical zero-based global UTC day index relative to
 * GLOBAL_DAILY_PROMPT_CYCLE_START_UTC.
 */
export function getGlobalUtcDayIndex(date: Date = new Date()): number {
  const utcDayMidnightMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
  return Math.floor(
    (utcDayMidnightMs - GLOBAL_DAILY_PROMPT_CYCLE_START_MS) / UTC_DAY_MS
  );
}

/**
 * Returns milliseconds remaining from `date` until the next 00:00:00.000 UTC boundary.
 */
export function getMsUntilNextUtcMidnight(date: Date = new Date()): number {
  const nextUtcMidnightMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextUtcMidnightMs - date.getTime());
}

/**
 * Deterministic 100-day global rotation across all 10 categories in canonical order.
 * Days 0..9 pick the 1st prompt from categories 0..9; days 10..19 pick the 2nd prompt
 * from categories 0..9; and so on until all 100 unique prompts have appeared once.
 */
export function getDailyPromptForDayIndex(globalDayIndex: number): JournalPrompt {
  const totalPrompts = PROMPTS_DATA.length;
  const categoryCount = PROMPT_CATEGORIES.length;
  const normalizedDayIndex = Number.isFinite(globalDayIndex)
    ? Math.trunc(globalDayIndex)
    : 0;
  const cycleDay = ((normalizedDayIndex % totalPrompts) + totalPrompts) % totalPrompts;
  const categoryIndex = cycleDay % categoryCount;
  const promptIndex = Math.floor(cycleDay / categoryCount);
  const categoryMeta = PROMPT_CATEGORIES[categoryIndex];
  const categoryPrompts = categoryMeta
    ? (PROMPTS_BY_SLUG.get(categoryMeta.slug) ?? [])
    : [];
  return categoryPrompts[promptIndex] ?? PROMPTS_DATA[0];
}

/**
 * Returns the globally synchronized daily prompt for the given UTC instant,
 * identical for all accounts and browser timezones.
 */
export function getDailyPrompt(date: Date = new Date()): JournalPrompt {
  return getDailyPromptForDayIndex(getGlobalUtcDayIndex(date));
}

export interface JournalWritePromptHrefOptions {
  notebookId?: string | null;
  target?: "next-blank" | null;
  pageIndex?: number | null;
}

/**
 * Builds a canonical Journal route that opens Writing Mode with the given
 * inspiration prompt active (validated against prompts.json).
 */
export function buildJournalWritePromptHref(
  promptId: number | string | null | undefined,
  options?: JournalWritePromptHrefOptions
): string {
  const valid = getPromptById(promptId);
  const params = new URLSearchParams();
  if (valid) {
    params.set("prompt", String(valid.id));
  }
  params.set("mode", "write");

  const cleanNotebookId = options?.notebookId?.trim();
  if (cleanNotebookId) {
    params.set("notebook", cleanNotebookId);
  }
  if (options?.target === "next-blank") {
    params.set("target", "next-blank");
  }
  if (
    typeof options?.pageIndex === "number" &&
    Number.isInteger(options.pageIndex) &&
    options.pageIndex >= 0
  ) {
    params.set("page", String(options.pageIndex));
  }

  return `/journal?${params.toString()}`;
}
