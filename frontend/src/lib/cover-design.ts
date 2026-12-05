import type {
  BorderlessContourMode,
  JournalAttachmentFilter,
  JournalAttachmentStyle,
  NotebookCoverColor,
} from "@/lib/journal-storage";

export const COVER_CANVAS_WIDTH = 420;
export const COVER_CANVAS_HEIGHT = 594;
export const COVER_SPINE_SAFE_LEFT = 32;
export const COVER_MAX_ELEMENTS = 40;
export const COVER_MAX_TEXT_LENGTH = 1000;

export const ALLOWED_COVER_COLOR_IDS: readonly NotebookCoverColor[] = [
  "marrom",
  "verde",
  "vinho",
  "preto",
] as const;

export const COVER_FONT_OPTIONS: ReadonlyArray<{
  id: string;
  name: string;
  previewText: string;
  styleFamily: string;
}> = [
  {
    id: "cormorant",
    name: "Cormorant",
    previewText: "Poetic display serif",
    styleFamily: "var(--serif-title, 'Cormorant Garamond', Georgia, serif)",
  },
  {
    id: "garamond",
    name: "EB Garamond",
    previewText: "Classic literary serif",
    styleFamily: "var(--serif, 'EB Garamond', Georgia, serif)",
  },
  {
    id: "caveat",
    name: "Caveat",
    previewText: "Fountain pen script",
    styleFamily: "'Caveat', cursive",
  },
  {
    id: "typewriter",
    name: "Special Elite",
    previewText: "Vintage typewriter",
    styleFamily: "'Special Elite', monospace",
  },
  {
    id: "literary",
    name: "EB Garamond Italic",
    previewText: "Literary italic",
    styleFamily: "var(--literary-italic, 'EB Garamond', Georgia, serif)",
  },
];

export const COVER_TEXT_COLOR_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  hex: string;
}> = [
  { id: "warm-gold", label: "Embossed Gold", hex: "#ead0a1" },
  { id: "ivory-parchment", label: "Ivory Chalk", hex: "#f7efe0" },
  { id: "antique-brass", label: "Antique Brass", hex: "#d4af72" },
  { id: "copper-foil", label: "Aged Copper", hex: "#cf8f63" },
  { id: "rose-cream", label: "Blush Cream", hex: "#ebd0cc" },
  { id: "sage-mist", label: "Botanical Sage", hex: "#cde0c8" },
  { id: "slate-linen", label: "Silver Linen", hex: "#d6dade" },
  { id: "deep-sepia", label: "Deep Sepia", hex: "#2f2217" },
];

export interface CoverImageElement {
  id: string;
  kind: "image";
  objectKey: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  style?: JournalAttachmentStyle;
  borderlessContour?: BorderlessContourMode;
  filter?: JournalAttachmentFilter;
  caption?: string;
}

export interface CoverTextElement {
  id: string;
  kind: "text";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  fontFamilyId: string;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  fontWeight?: 400 | 600 | 700;
  italic?: boolean;
}

export type CoverElement = CoverImageElement | CoverTextElement;

export interface NotebookCoverDesign {
  version: 1;
  backgroundColorId: NotebookCoverColor;
  elements: CoverElement[];
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function resolveCoverColorId(raw?: string | null): NotebookCoverColor {
  const normalized = (raw || "").toLowerCase().trim();
  if (
    normalized === "verde" ||
    normalized === "green" ||
    normalized === "#163321" ||
    normalized === "#223826" ||
    normalized === "#1e3323" ||
    normalized === "#1c3224"
  ) {
    return "verde";
  }
  if (
    normalized === "vinho" ||
    normalized === "wine" ||
    normalized === "burgundy" ||
    normalized === "#3a0f18" ||
    normalized === "#441a24" ||
    normalized === "#3b161e" ||
    normalized === "#451a24"
  ) {
    return "vinho";
  }
  if (
    normalized === "preto" ||
    normalized === "black" ||
    normalized === "obsidian" ||
    normalized === "#181818" ||
    normalized === "#1a1a1a" ||
    normalized === "#1c1c1c" ||
    normalized === "#222222" ||
    normalized === "#111111"
  ) {
    return "preto";
  }
  return "marrom";
}

export function getCoverFontFamily(fontFamilyId?: string): string {
  const found = COVER_FONT_OPTIONS.find((f) => f.id === fontFamilyId);
  return found ? found.styleFamily : COVER_FONT_OPTIONS[0].styleFamily;
}

export function isDisallowedCoverImageUri(value?: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("javascript:") ||
    trimmed.startsWith("vbscript:")
  );
}

export function isSafeCoverImageUrl(value?: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || isDisallowedCoverImageUri(trimmed)) return false;
  if (trimmed.startsWith("/api/journal/media/")) return true;
  if (trimmed.startsWith("/api/stickers/")) return true;
  if (trimmed.startsWith("/images/")) return true;
  if (trimmed.startsWith("blob:")) return true;
  if (trimmed.startsWith("https://")) return true;
  return false;
}

const VALID_STYLES = new Set<JournalAttachmentStyle>([
  "polaroid",
  "washi",
  "vintage",
  "plain",
]);
const VALID_FILTERS = new Set<JournalAttachmentFilter>([
  "none",
  "sepia",
  "grayscale",
  "warm",
  "faded",
]);
const VALID_ALIGNS = new Set<"left" | "center" | "right">([
  "left",
  "center",
  "right",
]);

function normalizeColorHex(raw: unknown): string {
  if (typeof raw !== "string") return "#ead0a1";
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return "#ead0a1";
}

/**
 * Returns an intentionally blank cover in the notebook's selected leather color.
 * No titles, dates, frames, illustrations, or text are inserted automatically.
 */
export function createBlankCoverDesign(
  corCapa?: string | null
): NotebookCoverDesign {
  return {
    version: 1,
    backgroundColorId: resolveCoverColorId(corCapa),
    elements: [],
  };
}

/**
 * Normalizes persisted/untrusted cover data safely for rendering and editing.
 * Missing or legacy covers safely default to a blank cover in `fallbackCorCapa`.
 */
export function normalizeCoverDesign(
  raw: unknown,
  fallbackCorCapa?: string | null
): NotebookCoverDesign {
  const fallbackColor = resolveCoverColorId(fallbackCorCapa);
  if (!raw || typeof raw !== "object") {
    return createBlankCoverDesign(fallbackColor);
  }

  const candidate = raw as Record<string, unknown>;
  const backgroundColorId = candidate.backgroundColorId
    ? resolveCoverColorId(String(candidate.backgroundColorId))
    : fallbackColor;

  const rawElements = Array.isArray(candidate.elements)
    ? candidate.elements.slice(0, COVER_MAX_ELEMENTS)
    : [];

  const normalizedElements: CoverElement[] = [];

  rawElements.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `cover-el-${idx + 1}`;
    const zIndex = Number.isFinite(Number(obj.zIndex))
      ? Math.round(clamp(Number(obj.zIndex), 1, 999))
      : idx + 1;
    const rotation = Math.round(clamp(Number(obj.rotation) || 0, -360, 360));

    if (obj.kind === "image") {
      const url = typeof obj.url === "string" ? obj.url.trim() : "";
      const objectKey =
        typeof obj.objectKey === "string" ? obj.objectKey.trim() : "";
      if (
        !url ||
        isDisallowedCoverImageUri(url) ||
        isDisallowedCoverImageUri(objectKey) ||
        !isSafeCoverImageUrl(url)
      ) {
        return;
      }

      const width = Math.round(clamp(Number(obj.width) || 160, 28, 720));
      const height = Math.round(clamp(Number(obj.height) || 140, 28, 860));
      const x = Math.round(clamp(Number(obj.x) || 60, -240, COVER_CANVAS_WIDTH + 120));
      const y = Math.round(clamp(Number(obj.y) || 80, -240, COVER_CANVAS_HEIGHT + 120));

      const style = VALID_STYLES.has(obj.style as JournalAttachmentStyle)
        ? (obj.style as JournalAttachmentStyle)
        : "plain";
      const filter = VALID_FILTERS.has(obj.filter as JournalAttachmentFilter)
        ? (obj.filter as JournalAttachmentFilter)
        : "none";
      const borderlessContour: BorderlessContourMode =
        obj.borderlessContour === "paper" ? "paper" : "none";
      const caption =
        typeof obj.caption === "string" ? obj.caption.slice(0, 120) : "";

      normalizedElements.push({
        id,
        kind: "image",
        objectKey: objectKey.slice(0, 260),
        url: url.slice(0, 500),
        x,
        y,
        width,
        height,
        rotation,
        zIndex,
        style,
        borderlessContour,
        filter,
        caption,
      });
      return;
    }

    if (obj.kind === "text") {
      const width = Math.round(clamp(Number(obj.width) || 240, 48, 700));
      const height = Math.round(clamp(Number(obj.height) || 68, 28, 600));
      const x = Math.round(clamp(Number(obj.x) || 72, -200, COVER_CANVAS_WIDTH + 100));
      const y = Math.round(clamp(Number(obj.y) || 140, -200, COVER_CANVAS_HEIGHT + 100));
      const fontFamilyId =
        typeof obj.fontFamilyId === "string" &&
        COVER_FONT_OPTIONS.some((f) => f.id === obj.fontFamilyId)
          ? obj.fontFamilyId
          : "cormorant";
      const fontSize = Math.round(clamp(Number(obj.fontSize) || 28, 10, 120));
      const align = VALID_ALIGNS.has(obj.align as "left" | "center" | "right")
        ? (obj.align as "left" | "center" | "right")
        : "center";
      const weightNum = Number(obj.fontWeight);
      const fontWeight: 400 | 600 | 700 =
        weightNum === 700 ? 700 : weightNum === 600 ? 600 : 400;
      const text =
        typeof obj.text === "string"
          ? obj.text.slice(0, COVER_MAX_TEXT_LENGTH)
          : "";

      normalizedElements.push({
        id,
        kind: "text",
        text,
        x,
        y,
        width,
        height,
        rotation,
        zIndex,
        fontFamilyId,
        fontSize,
        color: normalizeColorHex(obj.color),
        align,
        fontWeight,
        italic: Boolean(obj.italic),
      });
    }
  });

  // Preserve relative layer ordering with dense 1..N z-index integers
  const sorted = [...normalizedElements]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((el, i) => ({
      ...el,
      zIndex: i + 1,
    }));

  return {
    version: 1,
    backgroundColorId,
    elements: sorted,
  };
}

export function validateCoverDesign(design: NotebookCoverDesign): {
  valid: boolean;
  error?: string;
} {
  if (!design || design.version !== 1) {
    return { valid: false, error: "Unsupported cover version." };
  }
  if (!ALLOWED_COVER_COLOR_IDS.includes(design.backgroundColorId)) {
    return { valid: false, error: "Invalid leather cover color selected." };
  }
  if (!Array.isArray(design.elements)) {
    return { valid: false, error: "Cover elements must be an array." };
  }
  if (design.elements.length > COVER_MAX_ELEMENTS) {
    return {
      valid: false,
      error: `A journal cover supports up to ${COVER_MAX_ELEMENTS} elements.`,
    };
  }
  for (const el of design.elements) {
    if (el.kind === "image") {
      if (
        isDisallowedCoverImageUri(el.url) ||
        isDisallowedCoverImageUri(el.objectKey)
      ) {
        return {
          valid: false,
          error:
            "Cover images must be uploaded via media storage. Inline Base64 images are not allowed.",
        };
      }
      if (!isSafeCoverImageUrl(el.url)) {
        return {
          valid: false,
          error: "One or more cover images use an unsupported or invalid source.",
        };
      }
      if (el.url.startsWith("blob:")) {
        return {
          valid: false,
          error:
            "A cover photograph is still uploading. Please wait before saving.",
        };
      }
    } else if (el.kind === "text") {
      if (typeof el.text !== "string") {
        return { valid: false, error: "Cover text content must be valid text." };
      }
    }
  }
  return { valid: true };
}

export function serializeCoverDesignForComparison(
  design: NotebookCoverDesign
): string {
  const normalized = normalizeCoverDesign(design, design.backgroundColorId);
  return JSON.stringify(normalized);
}

/**
 * Creates a new blank-ready editable text box ONLY when the user explicitly requests to add text.
 */
export function createCoverTextElement(
  zIndex: number,
  overrides?: Partial<CoverTextElement>
): CoverTextElement {
  const width = overrides?.width ?? 252;
  const height = overrides?.height ?? 72;
  const printableCenterX =
    COVER_SPINE_SAFE_LEFT + (COVER_CANVAS_WIDTH - COVER_SPINE_SAFE_LEFT) / 2;

  return {
    id: `cover-txt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "text",
    text: overrides?.text ?? "Your text",
    x:
      overrides?.x ??
      Math.round(printableCenterX - width / 2),
    y:
      overrides?.y ??
      Math.round(COVER_CANVAS_HEIGHT * 0.36 - height / 2),
    width,
    height,
    rotation: overrides?.rotation ?? 0,
    zIndex,
    fontFamilyId: overrides?.fontFamilyId ?? "cormorant",
    fontSize: overrides?.fontSize ?? 32,
    color: overrides?.color ?? "#ead0a1",
    align: overrides?.align ?? "center",
    fontWeight: overrides?.fontWeight ?? 600,
    italic: overrides?.italic ?? false,
  };
}
