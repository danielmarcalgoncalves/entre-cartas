import {
  normalizeJournalContentForStorage,
  normalizeJournalLineEndings,
} from "@/lib/journal-page-layout";

export interface JournalTextRun {
  text: string;
  fontId: string;
}

export const VALID_JOURNAL_FONT_IDS = new Set<string>([
  "caveat",
  "garamond",
  "cormorant",
  "typewriter",
  "literary",
]);

export function normalizeFontId(fontId?: string | null): string {
  if (typeof fontId === "string") {
    const trimmed = fontId.trim();
    if (VALID_JOURNAL_FONT_IDS.has(trimmed)) {
      return trimmed;
    }
  }
  return "caveat";
}

export function mergeAdjacentRuns(runs: JournalTextRun[]): JournalTextRun[] {
  const merged: JournalTextRun[] = [];
  for (const run of runs) {
    if (!run || typeof run.text !== "string" || run.text.length === 0) continue;
    const text = normalizeJournalLineEndings(run.text);
    if (text.length === 0) continue;
    const fontId = normalizeFontId(run.fontId);
    const prev = merged[merged.length - 1];
    if (prev && prev.fontId === fontId) {
      prev.text += text;
    } else {
      merged.push({ text, fontId });
    }
  }
  return merged;
}

export function runsToPlainText(runs: JournalTextRun[]): string {
  if (!Array.isArray(runs) || runs.length === 0) return "";
  return runs.map((r) => normalizeJournalLineEndings(r?.text || "")).join("");
}

export function resolvePageRuns(
  conteudo: string,
  richRuns?: JournalTextRun[] | null,
  fallbackFontId?: string | null
): JournalTextRun[] {
  const normalizedText = normalizeJournalLineEndings(conteudo || "");
  const safeFallback = normalizeFontId(fallbackFontId);
  if (normalizedText.length === 0) {
    return [];
  }

  if (Array.isArray(richRuns) && richRuns.length > 0) {
    const cleaned = mergeAdjacentRuns(
      richRuns
        .filter((r) => r && typeof r.text === "string" && r.text.length > 0)
        .map((r) => ({
          text: normalizeJournalLineEndings(r.text),
          fontId: r.fontId ? normalizeFontId(r.fontId) : safeFallback,
        }))
    );
    if (runsToPlainText(cleaned) === normalizedText) {
      return cleaned;
    }
  }

  return [{ text: normalizedText, fontId: safeFallback }];
}

export function sliceRichRuns(
  runs: JournalTextRun[],
  start: number,
  end?: number
): JournalTextRun[] {
  const safeStart = Math.max(0, start);
  const safeEnd = end === undefined ? Number.POSITIVE_INFINITY : Math.max(safeStart, end);
  if (safeEnd <= safeStart) return [];

  const sliced: JournalTextRun[] = [];
  let offset = 0;

  for (const run of runs) {
    if (!run || typeof run.text !== "string" || run.text.length === 0) continue;
    const runLen = run.text.length;
    const runStart = offset;
    const runEnd = offset + runLen;
    offset = runEnd;

    if (runEnd <= safeStart) continue;
    if (runStart >= safeEnd) break;

    const localStart = Math.max(0, safeStart - runStart);
    const localEnd = Math.min(runLen, safeEnd - runStart);
    if (localEnd > localStart) {
      sliced.push({
        text: run.text.slice(localStart, localEnd),
        fontId: normalizeFontId(run.fontId),
      });
    }
  }

  return mergeAdjacentRuns(sliced);
}

export function splitRichRunsAtIndex(
  runs: JournalTextRun[],
  index: number
): { headRuns: JournalTextRun[]; tailRuns: JournalTextRun[] } {
  const safeIdx = Math.max(0, index);
  return {
    headRuns: sliceRichRuns(runs, 0, safeIdx),
    tailRuns: sliceRichRuns(runs, safeIdx),
  };
}

export function applyTextEditToRuns(
  runs: JournalTextRun[],
  start: number,
  end: number,
  insertedText: string,
  activeFontId: string
): JournalTextRun[] {
  const plain = runsToPlainText(runs);
  const totalLen = plain.length;
  const safeStart = Math.max(0, Math.min(start, totalLen));
  const safeEnd = Math.max(safeStart, Math.min(end, totalLen));
  const normalizedInsert = normalizeJournalLineEndings(insertedText || "");
  const safeFont = normalizeFontId(activeFontId);

  const before = sliceRichRuns(runs, 0, safeStart);
  const after = sliceRichRuns(runs, safeEnd);

  if (normalizedInsert.length === 0) {
    return mergeAdjacentRuns([...before, ...after]);
  }

  return mergeAdjacentRuns([
    ...before,
    { text: normalizedInsert, fontId: safeFont },
    ...after,
  ]);
}

export function diffAndApplyTextEditToRuns(
  prevRuns: JournalTextRun[],
  prevText: string,
  nextText: string,
  activeFontId: string,
  caretEndHint?: number
): JournalTextRun[] {
  const prev = normalizeJournalLineEndings(prevText || "");
  const next = normalizeJournalLineEndings(nextText || "");
  if (prev === next) return mergeAdjacentRuns(prevRuns);

  // When caret end position is known for pure insertion/replacement, prefer caret-anchored edit
  if (typeof caretEndHint === "number" && caretEndHint >= 0 && caretEndHint <= next.length) {
    const delta = next.length - prev.length;
    if (delta > 0 && caretEndHint >= delta) {
      const insertStart = caretEndHint - delta;
      if (
        prev.slice(0, insertStart) === next.slice(0, insertStart) &&
        prev.slice(insertStart) === next.slice(caretEndHint)
      ) {
        return applyTextEditToRuns(
          prevRuns,
          insertStart,
          insertStart,
          next.slice(insertStart, caretEndHint),
          activeFontId
        );
      }
    } else if (delta < 0) {
      const removedLen = -delta;
      const deleteEnd = caretEndHint + removedLen;
      if (
        deleteEnd <= prev.length &&
        prev.slice(0, caretEndHint) === next.slice(0, caretEndHint) &&
        prev.slice(deleteEnd) === next.slice(caretEndHint)
      ) {
        return applyTextEditToRuns(prevRuns, caretEndHint, deleteEnd, "", activeFontId);
      }
    }
  }

  let prefixLen = 0;
  const minLen = Math.min(prev.length, next.length);
  while (prefixLen < minLen && prev[prefixLen] === next[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    prev[prev.length - 1 - suffixLen] === next[next.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const start = prefixLen;
  const end = prev.length - suffixLen;
  const inserted = next.slice(prefixLen, next.length - suffixLen);

  return applyTextEditToRuns(prevRuns, start, end, inserted, activeFontId);
}

export function applyFontToRange(
  runs: JournalTextRun[],
  start: number,
  end: number,
  fontId: string
): JournalTextRun[] {
  const totalLen = runsToPlainText(runs).length;
  const safeStart = Math.max(0, Math.min(start, totalLen));
  const safeEnd = Math.max(safeStart, Math.min(end, totalLen));
  if (safeEnd <= safeStart) {
    return mergeAdjacentRuns(runs);
  }

  const safeFont = normalizeFontId(fontId);
  const before = sliceRichRuns(runs, 0, safeStart);
  const middle = sliceRichRuns(runs, safeStart, safeEnd).map((r) => ({
    text: r.text,
    fontId: safeFont,
  }));
  const after = sliceRichRuns(runs, safeEnd);

  return mergeAdjacentRuns([...before, ...middle, ...after]);
}

export function normalizeRichRunsForStorage(
  runs: JournalTextRun[],
  fallbackFontId?: string | null
): { conteudo: string; richRuns: JournalTextRun[] | undefined } {
  const rawText = runsToPlainText(runs);
  const conteudo = normalizeJournalContentForStorage(rawText);
  if (!conteudo) {
    return { conteudo: "", richRuns: undefined };
  }

  const trimmed = sliceRichRuns(runs, 0, conteudo.length);
  if (trimmed.length === 0) {
    return {
      conteudo,
      richRuns: [{ text: conteudo, fontId: normalizeFontId(fallbackFontId) }],
    };
  }
  return {
    conteudo,
    richRuns: trimmed,
  };
}

export function getSelectionFontState(
  runs: JournalTextRun[],
  start: number,
  end: number,
  fallbackFontId: string
): { fontId: string | null; isMixed: boolean } {
  const safeFallback = normalizeFontId(fallbackFontId);
  const plain = runsToPlainText(runs);
  if (!plain.length || runs.length === 0) {
    return { fontId: safeFallback, isMixed: false };
  }

  const safeStart = Math.max(0, Math.min(start, plain.length));
  const safeEnd = Math.max(safeStart, Math.min(end, plain.length));

  if (safeEnd === safeStart) {
    const inspectIdx = safeStart > 0 ? safeStart - 1 : 0;
    let offset = 0;
    for (const run of runs) {
      const nextOffset = offset + run.text.length;
      if (inspectIdx < nextOffset) {
        return { fontId: normalizeFontId(run.fontId), isMixed: false };
      }
      offset = nextOffset;
    }
    return { fontId: safeFallback, isMixed: false };
  }

  const selectedRuns = sliceRichRuns(runs, safeStart, safeEnd);
  const distinctFonts = new Set(selectedRuns.map((r) => normalizeFontId(r.fontId)));
  if (distinctFonts.size === 0) {
    return { fontId: safeFallback, isMixed: false };
  }
  if (distinctFonts.size === 1) {
    return { fontId: Array.from(distinctFonts)[0], isMixed: false };
  }
  return { fontId: null, isMixed: true };
}
