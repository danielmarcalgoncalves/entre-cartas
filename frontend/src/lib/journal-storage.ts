"use client";

import { api } from "@/services/api";
import {
  JOURNAL_PAGE_HEIGHT,
  JOURNAL_PAGE_WIDTH,
  hasMeaningfulJournalText,
  isJournalPageMeaningful,
  normalizeJournalContentForStorage,
} from "@/lib/journal-page-layout";
import {
  normalizeFontId,
  normalizeRichRunsForStorage,
  resolvePageRuns,
  type JournalTextRun,
} from "@/lib/journal-rich-text";
import {
  normalizeCoverDesign,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import {
  removeJournalFromStoredCollectionLayout,
  type JournalCollectionLayout,
} from "@/lib/collection-layout";
import { getAllPrompts, getPromptById } from "@/lib/prompts";

export const JOURNAL_UPDATED_EVENT = "entre-cartas:journal-updated";
export const JOURNAL_EDIT_MODE_EVENT = "entre-cartas:journal-edit-mode";
export const SESSION_CLEARED_EVENT = "entre-cartas:session-cleared";
export const NOTEBOOKS_STORAGE_KEY = "entre-cartas:notebooks:v2";
export const ACTIVE_NOTEBOOK_ID_KEY = "entre-cartas:active-notebook-id";
export const ACTIVE_NOTEBOOK_PAGE_KEY = "entre-cartas:active-notebook-page";
export const PINNED_THEME_STORAGE_KEY = "entre-cartas:pinned-theme";
export const SELECTED_PROMPTS_STORAGE_KEY = "entre-cartas:journal:selected-prompts:v1";

export type JournalAttachmentStyle = "polaroid" | "washi" | "vintage" | "plain";

export type BorderlessContourMode = "none" | "paper";

export type JournalAttachmentFilter = "none" | "sepia" | "grayscale" | "warm" | "faded";

export const ATTACHMENT_FILTER_OPTIONS: ReadonlyArray<{
  id: JournalAttachmentFilter;
  label: string;
  cssFilter: string;
}> = [
  { id: "none", label: "Natural", cssFilter: "" },
  { id: "sepia", label: "Vintage", cssFilter: "sepia(0.42) contrast(0.96)" },
  { id: "grayscale", label: "B&W", cssFilter: "grayscale(1) contrast(1.06)" },
  { id: "warm", label: "Warm Film", cssFilter: "sepia(0.18) saturate(1.18) brightness(1.03)" },
  { id: "faded", label: "Faded", cssFilter: "contrast(0.86) brightness(1.06) saturate(0.82)" },
];

export function resolveAttachmentFilterCss(
  style: JournalAttachmentStyle,
  filter?: JournalAttachmentFilter
): string {
  const explicit = ATTACHMENT_FILTER_OPTIONS.find((opt) => opt.id === filter)?.cssFilter || "";
  if (explicit) return explicit;
  if (style === "vintage") return "sepia(0.24) contrast(0.96)";
  return "";
}

export interface JournalAttachment {
  id: string;
  objectKey: string;
  url: string;
  width: number;
  height: number;
  x: number;
  y: number;
  rotation: number;
  zIndex: number;
  style: JournalAttachmentStyle;
  borderlessContour?: BorderlessContourMode;
  filter?: JournalAttachmentFilter;
  caption?: string;
}

export interface JournalSticker {
  id: string;
  stickerId: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
}

export type { JournalTextRun };

export interface JournalTextBlock {
  id: string;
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

export interface NotebookPage {
  id: string;
  titulo: string;
  conteudo: string;
  richRuns?: JournalTextRun[];
  dataFormatada: string;
  favoritado: boolean;
  likedAt?: string;
  criadoEm: string;
  atualizadoEm?: string;
  tipoPapel?: string;
  corTinta?: string;
  fonte?: string;
  attachments?: JournalAttachment[];
  stickers?: JournalSticker[];
  textBlocks?: JournalTextBlock[];
  inspirationPromptId?: number;
}

export interface Notebook {
  id: string;
  nome: string;
  corCapa: string;
  paginas: NotebookPage[];
  pageCount?: number;
  capa?: NotebookCoverDesign | null;
  collectionLayout?: JournalCollectionLayout | null;
  criadoEm?: string;
  atualizadoEm?: string;
  ownerId?: number | string;
}

export type NotebookCoverColor = "marrom" | "verde" | "vinho" | "preto";

export interface NotebookColorOption {
  id: NotebookCoverColor;
  nome: string;
  etiqueta: string;
  corHex: string;
  shelfBg: string;
  shelfSpine1: string;
  shelfSpine2: string;
  cardGradient: string;
  ribbonColor: string;
}

export const NOTEBOOK_COLOR_OPTIONS: NotebookColorOption[] = [
  {
    id: "marrom",
    nome: "Brown",
    etiqueta: "Rustic Leather",
    corHex: "#42220b",
    shelfBg: "#221612",
    shelfSpine1: "#170e0b",
    shelfSpine2: "#0f0907",
    cardGradient: "linear-gradient(135deg, #42220b 0%, #261306 58%, #150a03 100%)",
    ribbonColor: "#b88a32",
  },
  {
    id: "verde",
    nome: "Green",
    etiqueta: "Botanical Moss",
    corHex: "#163321",
    shelfBg: "#14241a",
    shelfSpine1: "#0e1a12",
    shelfSpine2: "#08100b",
    cardGradient: "linear-gradient(135deg, #163321 0%, #102418 58%, #09150e 100%)",
    ribbonColor: "#8b9a6b",
  },
  {
    id: "vinho",
    nome: "Wine",
    etiqueta: "Noble Burgundy",
    corHex: "#3a0f18",
    shelfBg: "#291117",
    shelfSpine1: "#1d0b10",
    shelfSpine2: "#120609",
    cardGradient: "linear-gradient(135deg, #3a0f18 0%, #260a10 58%, #150508 100%)",
    ribbonColor: "#8c2232",
  },
  {
    id: "preto",
    nome: "Black",
    etiqueta: "Obsidian Leather",
    corHex: "#181818",
    shelfBg: "#121212",
    shelfSpine1: "#0d0d0d",
    shelfSpine2: "#080808",
    cardGradient: "linear-gradient(135deg, #222222 0%, #151515 58%, #0a0a0a 100%)",
    ribbonColor: "#3a3a3a",
  },
];

export const getNotebookTheme = (corCapa?: string): NotebookColorOption => {
  const normalized = (corCapa || "").toLowerCase().trim();
  if (
    normalized === "verde" ||
    normalized === "green" ||
    normalized === "#163321" ||
    normalized === "#223826" ||
    normalized === "#1e3323" ||
    normalized === "#1c3224"
  ) {
    return NOTEBOOK_COLOR_OPTIONS[1];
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
    return NOTEBOOK_COLOR_OPTIONS[2];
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
    return NOTEBOOK_COLOR_OPTIONS[3];
  }
  return NOTEBOOK_COLOR_OPTIONS[0];
};

export function getNotebookById(
  notebookId?: string | null,
  userId?: string | number | null
): Notebook | null {
  if (!notebookId || !userId || typeof window === "undefined") return null;
  const userNotebooks = loadUserNotebooks(userId);
  return userNotebooks.find((n) => n.id === notebookId) || null;
}

export const PAPER_OPTIONS = [
  { id: "ivory", name: "Ivory", color: "#FCFBF7" },
  { id: "cream", name: "Cream", color: "#F6EEDB" },
  { id: "antique-white", name: "Antique White", color: "#FAF6EE" },
  { id: "warm-beige", name: "Warm Beige", color: "#EFE5D3" },
  { id: "dusty-rose", name: "Dusty Rose", color: "#F3E5E3" },
  { id: "muted-sage", name: "Muted Sage", color: "#E6EDE6" },
  { id: "nocturne", name: "Nocturne", color: "#26211D" },
  // Backwards compatibility aliases
  { id: "marfim", name: "Ivory", color: "#FCFBF7" },
  { id: "pergaminho", name: "Cream", color: "#F6EEDB" },
  { id: "kraft", name: "Warm Beige", color: "#EFE5D3" },
  { id: "branco", name: "Antique White", color: "#FAF6EE" },
];

export const INK_OPTIONS = [
  { id: "nanquim", name: "Soft India Ink", color: "#262626" },
  { id: "azul-noite", name: "Deep Midnight Blue", color: "#1C2A39" },
  { id: "sepia", name: "Archival Sepia", color: "#4A3E31" },
  { id: "grafite", name: "Sober Graphite", color: "#3A3A3A" },
  { id: "parchment-ink", name: "Warm Parchment Ink", color: "#EFE4CE" },
];

export const FONT_OPTIONS = [
  { id: "caveat", name: "Caveat", previewText: "Fountain pen script", styleFamily: "'Caveat', cursive" },
  { id: "garamond", name: "EB Garamond", previewText: "Classic literary serif", styleFamily: "var(--serif, 'EB Garamond', serif)" },
  { id: "cormorant", name: "Cormorant", previewText: "Poetic display serif", styleFamily: "var(--serif-title, 'Cormorant Garamond', Georgia, serif)" },
  { id: "typewriter", name: "Special Elite", previewText: "Vintage typewriter", styleFamily: "'Special Elite', monospace" },
  // Backward compatibility alias
  { id: "literary", name: "EB Garamond Italic", previewText: "Literary italic", styleFamily: "var(--literary-italic, 'EB Garamond', Georgia, serif)" },
];

export const PROMPTS: readonly string[] = getAllPrompts().map((item) => item.prompt);

function buildSelectedPromptContextKey(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined
): string {
  const userPart = userId !== undefined && userId !== null && String(userId) !== "" ? String(userId) : "anon";
  const nbPart = notebookId && notebookId.trim() ? notebookId.trim() : "draft";
  return `${userPart}:${nbPart}`;
}

export function loadSelectedPromptIdForContext(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined
): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SELECTED_PROMPTS_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, unknown>;
    if (!map || typeof map !== "object") return null;
    const key = buildSelectedPromptContextKey(userId, notebookId);
    const candidate = map[key];
    const resolved = getPromptById(candidate as number | string | null | undefined);
    return resolved ? resolved.id : null;
  } catch {
    return null;
  }
}

export function saveSelectedPromptIdForContext(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined,
  promptId: number | null
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SELECTED_PROMPTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const map: Record<string, number> = {};
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        const resolved = getPromptById(v as number | string | null | undefined);
        if (resolved) map[k] = resolved.id;
      }
    }
    const key = buildSelectedPromptContextKey(userId, notebookId);
    if (promptId === null) {
      delete map[key];
    } else {
      const valid = getPromptById(promptId);
      if (valid) {
        map[key] = valid.id;
      } else {
        delete map[key];
      }
    }
    window.localStorage.setItem(SELECTED_PROMPTS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function playPaperSound() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(35, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {}
}

export function formatShortDate(isoOrText?: string, fallback = "Recently"): string {
  if (!isoOrText) return fallback;
  const parsed = Date.parse(isoOrText);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return isoOrText;
}

export function getPaperColorById(paperId?: string): string {
  const found = PAPER_OPTIONS.find((p) => p.id === paperId);
  return found ? found.color : "#FCFBF7";
}

export function getInkColorById(inkId?: string): string {
  const found = INK_OPTIONS.find((i) => i.id === inkId);
  return found ? found.color : "#262626";
}

export function getFontFamilyById(fontId?: string): string {
  const found = FONT_OPTIONS.find((f) => f.id === fontId);
  return found ? found.styleFamily : "'Caveat', cursive";
}

export function dispatchJournalUpdated(source?: string) {
  if (typeof window === "undefined") return;
  if (source) {
    window.dispatchEvent(new CustomEvent(JOURNAL_UPDATED_EVENT, { detail: { source } }));
  } else {
    window.dispatchEvent(new Event(JOURNAL_UPDATED_EVENT));
  }
}

export function createJournalTextBlock(
  zIndex: number,
  overrides?: Partial<JournalTextBlock>
): JournalTextBlock {
  const width = overrides?.width ?? 248;
  const height = overrides?.height ?? 68;
  return {
    id: `jtxt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: overrides?.text ?? "Your text",
    x:
      overrides?.x ??
      Math.round((JOURNAL_PAGE_WIDTH - width) / 2),
    y:
      overrides?.y ??
      Math.round(JOURNAL_PAGE_HEIGHT * 0.32 - height / 2),
    width,
    height,
    rotation: overrides?.rotation ?? 0,
    zIndex,
    fontFamilyId: normalizeFontId(overrides?.fontFamilyId ?? "cormorant"),
    fontSize: overrides?.fontSize ?? 24,
    color: overrides?.color ?? "#262626",
    align: overrides?.align ?? "center",
    fontWeight: overrides?.fontWeight ?? 400,
    italic: overrides?.italic ?? false,
  };
}

function clampPageCoord(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function normalizeNotebookPageForStorage(page: NotebookPage): NotebookPage {
  const safeAttachments = Array.isArray(page.attachments)
    ? page.attachments.filter(
        (a) =>
          a &&
          typeof a.objectKey === "string" &&
          a.objectKey.length > 0 &&
          !a.objectKey.startsWith("data:") &&
          (!a.url || !a.url.startsWith("data:"))
      )
    : undefined;
  const safeStickers = Array.isArray(page.stickers)
    ? page.stickers.filter((s) => s && typeof s.stickerId === "string" && s.stickerId.length > 0)
    : undefined;

  const safeTextBlocks = Array.isArray(page.textBlocks)
    ? page.textBlocks
        .filter(
          (tb): tb is JournalTextBlock =>
            Boolean(tb) &&
            typeof tb.id === "string" &&
            tb.id.length > 0 &&
            typeof tb.text === "string" &&
            hasMeaningfulJournalText(tb.text)
        )
        .map((tb, idx) => {
          const width = Math.round(clampPageCoord(Number(tb.width) || 248, 48, JOURNAL_PAGE_WIDTH));
          const height = Math.round(clampPageCoord(Number(tb.height) || 64, 28, JOURNAL_PAGE_HEIGHT));
          const align: "left" | "center" | "right" =
            tb.align === "left" || tb.align === "right" ? tb.align : "center";
          const weightNum = Number(tb.fontWeight);
          const fontWeight: 400 | 600 | 700 =
            weightNum === 700 ? 700 : weightNum === 600 ? 600 : 400;
          const color =
            typeof tb.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(tb.color.trim())
              ? tb.color.trim()
              : "#262626";
          return {
            id: tb.id.slice(0, 80),
            text: tb.text.slice(0, 1200),
            x: Math.round(clampPageCoord(Number(tb.x) || 0, -160, JOURNAL_PAGE_WIDTH + 80)),
            y: Math.round(clampPageCoord(Number(tb.y) || 0, -160, JOURNAL_PAGE_HEIGHT + 80)),
            width,
            height,
            rotation: Math.round(clampPageCoord(Number(tb.rotation) || 0, -360, 360)),
            zIndex: Math.round(clampPageCoord(Number(tb.zIndex) || idx + 1, 1, 999)),
            fontFamilyId: normalizeFontId(tb.fontFamilyId),
            fontSize: Math.round(clampPageCoord(Number(tb.fontSize) || 24, 10, 96)),
            color,
            align,
            fontWeight,
            italic: Boolean(tb.italic),
          };
        })
    : undefined;

  const validPrompt = getPromptById(page.inspirationPromptId);
  const fallbackFont = normalizeFontId(page.fonte);
  const hasRichRuns = Array.isArray(page.richRuns) && page.richRuns.length > 0;
  let normalizedContent = normalizeJournalContentForStorage(page.conteudo || "");
  let normalizedRichRuns: JournalTextRun[] | undefined = undefined;

  if (hasRichRuns) {
    const resolved = resolvePageRuns(page.conteudo || "", page.richRuns, fallbackFont);
    const normalizedPair = normalizeRichRunsForStorage(resolved, fallbackFont);
    normalizedContent = normalizedPair.conteudo;
    normalizedRichRuns = normalizedPair.richRuns;
  }

  return {
    ...page,
    titulo: (page.titulo || "").trim(),
    conteudo: normalizedContent,
    favoritado: Boolean(page.favoritado),
    ...(page.favoritado && typeof page.likedAt === "string" && page.likedAt
      ? { likedAt: page.likedAt }
      : { likedAt: undefined }),
    ...(normalizedRichRuns && normalizedRichRuns.length > 0
      ? { richRuns: normalizedRichRuns }
      : { richRuns: undefined }),
    ...(safeAttachments && safeAttachments.length > 0 ? { attachments: safeAttachments } : { attachments: undefined }),
    ...(safeStickers && safeStickers.length > 0 ? { stickers: safeStickers } : { stickers: undefined }),
    ...(safeTextBlocks && safeTextBlocks.length > 0 ? { textBlocks: safeTextBlocks } : { textBlocks: undefined }),
    ...(validPrompt ? { inspirationPromptId: validPrompt.id } : { inspirationPromptId: undefined }),
  };
}

export function filterWrittenPages(pages?: NotebookPage[]): NotebookPage[] {
  if (!Array.isArray(pages)) return [];
  return pages.filter((p) => isJournalPageMeaningful(p));
}

export function getNotebookDates(nb: Notebook): { created: string; updated: string } {
  const written = filterWrittenPages(nb.paginas);
  const createdRaw =
    nb.criadoEm ||
    written[0]?.criadoEm ||
    written[0]?.dataFormatada ||
    (nb.id.startsWith("caderno-") ? new Date(Number(nb.id.replace("caderno-", "")) || Date.now()).toISOString() : undefined);

  const lastPage = written.length > 0 ? written[written.length - 1] : undefined;
  const updatedRaw =
    nb.atualizadoEm ||
    lastPage?.atualizadoEm ||
    lastPage?.criadoEm ||
    lastPage?.dataFormatada ||
    createdRaw;

  return {
    created: formatShortDate(createdRaw, "Archive record"),
    updated: formatShortDate(updatedRaw, "Archive record"),
  };
}

export function loadAllRawNotebooks(): Notebook[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(NOTEBOOKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n: Notebook) => n && n.id !== "default-caderno" && n.id !== "caderno-noturno"
    );
  } catch {
    return [];
  }
}

export function loadUserNotebooks(userId?: number | string | null): Notebook[] {
  if (!userId) return [];
  const all = loadAllRawNotebooks();
  return all.filter((nb) => nb.ownerId !== undefined && nb.ownerId !== null && String(nb.ownerId) === String(userId));
}

export function saveAllNotebooks(notebooks: Notebook[], source?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NOTEBOOKS_STORAGE_KEY, JSON.stringify(notebooks));
  } catch {}
  dispatchJournalUpdated(source);
}

export async function createNotebookVolume(params: {
  name: string;
  coverColor: NotebookCoverColor;
  userId: string | number;
  isPro: boolean;
  initialPages?: NotebookPage[];
  coverDesign?: NotebookCoverDesign | null;
  clientId?: string;
  source?: string;
}): Promise<Notebook> {
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    throw new Error("Notebook name is required.");
  }

  const targetId = params.clientId || "caderno-" + Date.now();
  const limit = params.isPro ? 10 : 3;
  const userNotebooks = loadUserNotebooks(params.userId);
  const alreadyExistsLocally = userNotebooks.some((nb) => nb.id === targetId);
  if (!alreadyExistsLocally && userNotebooks.length >= limit) {
    const quotaErr: any = new Error(
      params.isPro
        ? `You have reached the Premium Plan limit of ${limit} journals (${userNotebooks.length}/${limit}).`
        : `You have reached the Free Plan limit of ${limit} journals (${userNotebooks.length}/${limit}). Upgrade to the Pro Sender Club to create up to 10 journals.`
    );
    quotaErr.isLimitReached = true;
    throw quotaErr;
  }

  const nowIso = new Date().toISOString();
  const initialPages = Array.isArray(params.initialPages) ? params.initialPages : [];
  const normalizedCover = params.coverDesign
    ? normalizeCoverDesign(params.coverDesign, params.coverColor)
    : null;
  const effectiveCoverColor = normalizedCover
    ? normalizedCover.backgroundColorId
    : params.coverColor;

  const novoCaderno: Notebook = {
    id: targetId,
    nome: trimmedName,
    corCapa: effectiveCoverColor,
    paginas: initialPages,
    ...(normalizedCover ? { capa: normalizedCover } : {}),
    criadoEm: nowIso,
    atualizadoEm: nowIso,
    ownerId: params.userId,
  };

  await api.journal.upsertNotebook(novoCaderno.id, {
    nome: novoCaderno.nome,
    corCapa: novoCaderno.corCapa,
    paginas: initialPages,
    ...(normalizedCover ? { capa: normalizedCover } : {}),
  });

  const allStored = loadAllRawNotebooks().filter((nb) => nb.id !== novoCaderno.id);
  saveAllNotebooks([...allStored, novoCaderno], params.source);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVE_NOTEBOOK_ID_KEY, novoCaderno.id);
    } catch {}
  }

  return novoCaderno;
}

export function renameUserNotebook(
  notebookId: string,
  newName: string,
  userId?: number | string | null
): Notebook[] {
  const trimmed = newName.trim();
  const all = loadAllRawNotebooks();
  if (!trimmed) return all;
  const nowIso = new Date().toISOString();
  const matchesOwner = (nb: Notebook) =>
    userId == null || nb.ownerId == null || String(nb.ownerId) === String(userId);
  const target = all.find((nb) => nb.id === notebookId && matchesOwner(nb));
  if (!target) return all;
  const updated = all.map((nb) =>
    nb.id === notebookId && matchesOwner(nb)
      ? { ...nb, nome: trimmed, atualizadoEm: nowIso }
      : nb
  );
  saveAllNotebooks(updated);
  api.journal
    .upsertNotebook(notebookId, {
      nome: trimmed,
      corCapa: target.corCapa || "marrom",
      paginas: filterWrittenPages(target.paginas),
    })
    .catch(() => {});
  return updated;
}

export function deleteUserNotebook(
  notebookId: string,
  userId?: number | string | null
): Notebook[] {
  const all = loadAllRawNotebooks();
  const matchesOwner = (nb: Notebook) =>
    userId == null || nb.ownerId == null || String(nb.ownerId) === String(userId);
  const removedTarget = all.find((nb) => nb.id === notebookId && matchesOwner(nb));
  const remaining = all.filter((nb) => !(nb.id === notebookId && matchesOwner(nb)));
  try {
    const activeId = window.localStorage.getItem(ACTIVE_NOTEBOOK_ID_KEY);
    if (activeId === notebookId) {
      window.localStorage.removeItem(ACTIVE_NOTEBOOK_ID_KEY);
      window.localStorage.removeItem(ACTIVE_NOTEBOOK_PAGE_KEY);
    }
  } catch {}
  const effectiveUserId = userId ?? removedTarget?.ownerId;
  if (effectiveUserId != null) {
    removeJournalFromStoredCollectionLayout(effectiveUserId, notebookId);
  }
  saveAllNotebooks(remaining);
  api.journal.deleteNotebook(notebookId).catch(() => {});
  return remaining;
}

export async function renameUserNotebookAsync(
  notebookId: string,
  newName: string,
  userId?: number | string | null
): Promise<Notebook[]> {
  const trimmed = newName.trim().slice(0, 120);
  if (!trimmed) {
    throw new Error("Notebook name is required.");
  }

  const res: any = await api.journal.renameNotebookTitle(notebookId, trimmed);
  const resolvedName = String(res?.nome || trimmed);
  const nowIso = res?.atualizadoEm || new Date().toISOString();

  const all = loadAllRawNotebooks();
  const matchesOwner = (nb: Notebook) =>
    userId == null || nb.ownerId == null || String(nb.ownerId) === String(userId);
  const updated = all.map((nb) =>
    nb.id === notebookId && matchesOwner(nb)
      ? { ...nb, nome: resolvedName, atualizadoEm: nowIso }
      : nb
  );
  saveAllNotebooks(updated, "shelf-rename");
  return updated;
}

export async function deleteUserNotebookAsync(
  notebookId: string,
  userId?: number | string | null
): Promise<Notebook[]> {
  await api.journal.deleteNotebook(notebookId);
  const all = loadAllRawNotebooks();
  const matchesOwner = (nb: Notebook) =>
    userId == null || nb.ownerId == null || String(nb.ownerId) === String(userId);
  const removedTarget = all.find((nb) => nb.id === notebookId && matchesOwner(nb));
  const remaining = all.filter((nb) => !(nb.id === notebookId && matchesOwner(nb)));
  try {
    const activeId = window.localStorage.getItem(ACTIVE_NOTEBOOK_ID_KEY);
    if (activeId === notebookId) {
      window.localStorage.removeItem(ACTIVE_NOTEBOOK_ID_KEY);
      window.localStorage.removeItem(ACTIVE_NOTEBOOK_PAGE_KEY);
    }
  } catch {}
  const effectiveUserId = userId ?? removedTarget?.ownerId;
  if (effectiveUserId != null) {
    removeJournalFromStoredCollectionLayout(effectiveUserId, notebookId);
  }
  saveAllNotebooks(remaining, "shelf-delete");
  return remaining;
}

export function mergeShelfSummariesIntoLocalNotebooks(
  summaries: any[],
  userId: number | string
): Notebook[] {
  if (typeof window === "undefined" || !userId || !Array.isArray(summaries)) {
    return loadUserNotebooks(userId);
  }
  const all = loadAllRawNotebooks();
  const existingUserMap = new Map<string, Notebook>();
  const otherUsers: Notebook[] = [];

  for (const nb of all) {
    if (nb.ownerId != null && String(nb.ownerId) === String(userId)) {
      existingUserMap.set(nb.id, nb);
    } else {
      otherUsers.push(nb);
    }
  }

  const mergedUserNotebooks: Notebook[] = summaries.map((sum: any) => {
    const prev = existingUserMap.get(sum.id);
    return {
      id: sum.id,
      nome: sum.nome,
      corCapa: sum.corCapa || prev?.corCapa || "marrom",
      paginas: Array.isArray(prev?.paginas) ? prev.paginas : [],
      pageCount:
        typeof sum.pageCount === "number"
          ? sum.pageCount
          : Array.isArray(prev?.paginas)
          ? prev.paginas.length
          : 0,
      capa: sum.capa ? normalizeCoverDesign(sum.capa, sum.corCapa) : null,
      collectionLayout: sum.collectionLayout ?? prev?.collectionLayout ?? null,
      criadoEm: sum.criadoEm || prev?.criadoEm,
      atualizadoEm: sum.atualizadoEm || prev?.atualizadoEm,
      ownerId: userId,
    };
  });

  saveAllNotebooks([...otherUsers, ...mergedUserNotebooks], "shelf-sync");
  return mergedUserNotebooks;
}

export function saveNotebookCoverLocally(
  notebookId: string,
  coverDesign: NotebookCoverDesign,
  userId?: number | string | null,
  source = "cover-editor"
): Notebook | null {
  if (typeof window === "undefined" || !notebookId) return null;
  const all = loadAllRawNotebooks();
  const nowIso = new Date().toISOString();
  let updatedTarget: Notebook | null = null;

  const nextAll = all.map((nb) => {
    const ownerMatches =
      userId == null || nb.ownerId == null || String(nb.ownerId) === String(userId);
    if (nb.id === notebookId && ownerMatches) {
      const normalizedCover = normalizeCoverDesign(coverDesign, coverDesign.backgroundColorId);
      updatedTarget = {
        ...nb,
        corCapa: normalizedCover.backgroundColorId,
        capa: normalizedCover,
        atualizadoEm: nowIso,
        ownerId: nb.ownerId || userId || undefined,
      };
      return updatedTarget;
    }
    return nb;
  });

  if (updatedTarget) {
    saveAllNotebooks(nextAll, source);
  }
  return updatedTarget;
}

/**
 * COMPLETE CLIENT DATA CLEANUP FOR LOGOUT & SESSION ISOLATION
 * Removes ALL application-owned private storage across localStorage, sessionStorage,
 * IndexedDB, and Cache API, and broadcasts session-cleared so in-memory contexts reset.
 * Leaves non-sensitive theme choice ('entre-cartas:theme') untouched if present.
 */
export async function clearAllPrivateBrowserData(): Promise<void> {
  if (typeof window === "undefined") return;

  const PRESERVED_KEYS = new Set(["entre-cartas:theme"]);

  // 1. Clear all application-owned private localStorage keys
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || PRESERVED_KEYS.has(k)) continue;
      if (k.startsWith("entre-cartas:") || k.startsWith("entre_cartas")) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {}

  // 2. Clear all application-owned sessionStorage keys
  try {
    const sKeysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k) continue;
      if (k.startsWith("entre-cartas:") || k.startsWith("entre_cartas")) {
        sKeysToRemove.push(k);
      }
    }
    for (const k of sKeysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {}

  // 3. Clear any app-owned IndexedDB databases (fail-safe)
  try {
    if (typeof window.indexedDB !== "undefined" && typeof window.indexedDB.databases === "function") {
      const dbs = await window.indexedDB.databases();
      for (const db of dbs) {
        if (
          db?.name &&
          (db.name.startsWith("entre-cartas") || db.name.startsWith("entre_cartas"))
        ) {
          window.indexedDB.deleteDatabase(db.name);
        }
      }
    }
  } catch {}

  // 4. Clear any app-owned Cache Storage entries
  try {
    if (typeof window.caches !== "undefined") {
      const names = await window.caches.keys();
      for (const name of names) {
        if (name.includes("entre-cartas") || name.includes("entre_cartas")) {
          await window.caches.delete(name);
        }
      }
    }
  } catch {}

  // 5. Notify all React contexts & editors immediately
  try {
    window.dispatchEvent(new Event(SESSION_CLEARED_EVENT));
    window.dispatchEvent(new Event(JOURNAL_UPDATED_EVENT));
  } catch {}
}

/**
 * Hydrates an authenticated user's persistent notebooks from MariaDB directly into
 * clean user-scoped storage. Never touches other users' records.
 */
export async function hydrateUserDataFromBackend(userId: number | string): Promise<void> {
  if (typeof window === "undefined" || !userId) return;

  try {
    const nbRes = await api.journal.listNotebooks().catch(() => null);

    if (nbRes && Array.isArray(nbRes.notebooks)) {
      const remoteNbs: Notebook[] = nbRes.notebooks.map((nb: any) => ({
        ...nb,
        capa: nb.capa ? normalizeCoverDesign(nb.capa, nb.corCapa) : null,
        collectionLayout: nb.collectionLayout ?? null,
        ownerId: userId,
      }));
      saveAllNotebooks(remoteNbs, "backend-sync");
    }
  } catch {
    // Silent fallback if transient network issue
  }
}
