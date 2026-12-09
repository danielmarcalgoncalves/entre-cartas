"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { getFontFamilyById, type JournalTextRun } from "@/lib/journal-storage";
import {
  JOURNAL_MAX_CHARS_PER_PAGE,
  JOURNAL_MAX_LINES_PER_PAGE,
  countNonNewlineChars,
  hasMeaningfulJournalText,
  normalizeJournalLineEndings,
  splitJournalPageOverflow,
} from "@/lib/journal-page-layout";
import {
  applyFontToRange,
  applyTextEditToRuns,
  diffAndApplyTextEditToRuns,
  mergeAdjacentRuns,
  normalizeFontId,
  resolvePageRuns,
  runsToPlainText,
  sliceRichRuns,
} from "@/lib/journal-rich-text";

export interface WritingSelectionRange {
  start: number;
  end: number;
}

export interface RichJournalEditorHandle {
  focus: () => void;
  getElement: () => HTMLDivElement | null;
  getSelectionRange: () => WritingSelectionRange;
  setSelectionRange: (start: number, end: number) => void;
  applyFontToSelection: (
    fontId: string
  ) => {
    appliedToSelection: boolean;
    selection: WritingSelectionRange;
    nextText: string;
    nextRuns: JournalTextRun[];
  };
}

export interface RichJournalEditorProps {
  pageKey: string;
  value: string;
  runs: JournalTextRun[];
  activeFontId: string;
  placeholder?: string;
  ariaLabel?: string;
  onChangeContent: (
    nextText: string,
    nextRuns: JournalTextRun[],
    nextSelection: WritingSelectionRange
  ) => void;
  onOverflow: (
    overflowText: string,
    overflowRuns: JournalTextRun[],
    currentPageText: string,
    currentPageRuns: JournalTextRun[]
  ) => void;
  onSelectionChange?: (selection: WritingSelectionRange) => void;
  onTypingActivity?: () => void;
  onCaretMoveActivity?: (resumeFromPause: boolean) => void;
  onFocusEditor?: () => void;
  onBlurEditor?: () => void;
}

interface HistorySnapshot {
  text: string;
  runs: JournalTextRun[];
  selection: WritingSelectionRange;
}

const MAX_UNDO_HISTORY = 80;

function serializeRuns(runs: JournalTextRun[]): string {
  return runs.map((r) => `${r.fontId}:${r.text}`).join("\u0001");
}

function readDomRunsSignature(root: HTMLElement): string | null {
  const parts: string[] = [];
  for (let i = 0; i < root.childNodes.length; i++) {
    const child = root.childNodes[i];
    if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (el.tagName === "BR" && el.dataset.trailingBreak === "true") {
        continue;
      }
      if (el.tagName === "SPAN" && el.classList.contains("journal-rich-run")) {
        const fontId = el.dataset.fontId || "caveat";
        const text = (el.textContent || "").replace(/\u200B/g, "");
        parts.push(`${fontId}:${text}`);
        continue;
      }
      return null;
    }
    // Unexpected loose text node means DOM was modified externally by browser input/IME
    return null;
  }
  return parts.join("\u0001");
}

function readPlainTextFromDom(root: HTMLElement): string {
  let out = "";

  const walk = (node: Node, isFirstChildInParent: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.nodeValue || "").replace(/\u200B/g, "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag === "BR") {
      if (el.dataset.trailingBreak === "true") return;
      // Ignore placeholder <br> inside an empty block div/p whose newline was already emitted
      const parentTag = el.parentElement?.tagName;
      if (
        (parentTag === "DIV" || parentTag === "P") &&
        el.parentElement !== root &&
        el.parentElement?.childNodes.length === 1
      ) {
        return;
      }
      out += "\n";
      return;
    }

    const isBlock = tag === "DIV" || tag === "P";
    if (isBlock && el !== root && !isFirstChildInParent && !out.endsWith("\n")) {
      out += "\n";
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], i === 0);
    }
  };

  for (let i = 0; i < root.childNodes.length; i++) {
    walk(root.childNodes[i], i === 0);
  }

  return normalizeJournalLineEndings(out);
}

function getPointCharacterOffset(
  root: HTMLElement,
  targetNode: Node,
  targetOffset: number
): number {
  let count = 0;
  let found = false;

  const walk = (node: Node, isFirstChildInParent: boolean) => {
    if (found) return;

    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        const cleanVal = (node.nodeValue || "").replace(/\u200B/g, "");
        count += Math.max(0, Math.min(targetOffset, cleanVal.length));
        found = true;
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const limit = Math.max(0, Math.min(targetOffset, el.childNodes.length));
        for (let i = 0; i < limit; i++) {
          walk(el.childNodes[i], i === 0);
          if (found) return;
        }
        found = true;
        return;
      }
    }

    if (node.nodeType === Node.TEXT_NODE) {
      count += (node.nodeValue || "").replace(/\u200B/g, "").length;
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === "BR") {
      if (el.dataset.trailingBreak === "true") return;
      const parentTag = el.parentElement?.tagName;
      if (
        (parentTag === "DIV" || parentTag === "P") &&
        el.parentElement !== root &&
        el.parentElement?.childNodes.length === 1
      ) {
        return;
      }
      count += 1;
      return;
    }

    const isBlock = tag === "DIV" || tag === "P";
    if (isBlock && el !== root && !isFirstChildInParent) {
      count += 1;
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      walk(el.childNodes[i], i === 0);
      if (found) return;
    }
  };

  if (targetNode === root) {
    const limit = Math.max(0, Math.min(targetOffset, root.childNodes.length));
    for (let i = 0; i < limit; i++) {
      walk(root.childNodes[i], i === 0);
    }
    return count;
  }

  for (let i = 0; i < root.childNodes.length; i++) {
    walk(root.childNodes[i], i === 0);
    if (found) break;
  }

  return count;
}

function getDomSelectionOffsets(root: HTMLElement): WritingSelectionRange | null {
  if (typeof window === "undefined") return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }
  const a = getPointCharacterOffset(root, range.startContainer, range.startOffset);
  const b = range.collapsed
    ? a
    : getPointCharacterOffset(root, range.endContainer, range.endOffset);
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

function findDomPointForOffset(
  root: HTMLElement,
  targetOffset: number,
  plainText: string
): { node: Node; offset: number } {
  const clamped = Math.max(0, Math.min(targetOffset, plainText.length));
  if (plainText.length === 0) {
    return { node: root, offset: 0 };
  }

  if (clamped === plainText.length && plainText.endsWith("\n")) {
    for (let i = 0; i < root.childNodes.length; i++) {
      const child = root.childNodes[i];
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        (child as HTMLElement).tagName === "BR" &&
        (child as HTMLElement).dataset.trailingBreak === "true"
      ) {
        return { node: root, offset: i };
      }
    }
  }

  let acc = 0;
  let lastTextNode: Text | null = null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode() as Text | null;
  while (current) {
    const len = current.nodeValue?.length ?? 0;
    lastTextNode = current;
    if (clamped <= acc + len) {
      return { node: current, offset: clamped - acc };
    }
    acc += len;
    current = walker.nextNode() as Text | null;
  }

  if (lastTextNode) {
    return { node: lastTextNode, offset: lastTextNode.nodeValue?.length ?? 0 };
  }
  return { node: root, offset: 0 };
}

function setDomSelectionOffsets(root: HTMLElement, start: number, end: number) {
  if (typeof window === "undefined") return;
  const sel = window.getSelection();
  if (!sel) return;
  const plain = readPlainTextFromDom(root);
  const safeStart = Math.max(0, Math.min(start, plain.length));
  const safeEnd = Math.max(safeStart, Math.min(end, plain.length));
  const startPt = findDomPointForOffset(root, safeStart, plain);
  const endPt =
    safeStart === safeEnd ? startPt : findDomPointForOffset(root, safeEnd, plain);
  const range = document.createRange();
  range.setStart(startPt.node, startPt.offset);
  range.setEnd(endPt.node, endPt.offset);
  sel.removeAllRanges();
  sel.addRange(range);
}

function renderRunsIntoDom(root: HTMLElement, runs: JournalTextRun[]) {
  const frag = document.createDocumentFragment();
  let plain = "";
  for (const run of runs) {
    if (!run || !run.text) continue;
    const span = document.createElement("span");
    span.className = "journal-rich-run";
    span.dataset.fontId = run.fontId;
    span.style.fontFamily = getFontFamilyById(run.fontId);
    span.style.fontStyle = run.fontId === "literary" ? "italic" : "normal";
    span.textContent = run.text;
    frag.appendChild(span);
    plain += run.text;
  }

  if (plain.length === 0 || plain.endsWith("\n")) {
    const trailingBr = document.createElement("br");
    trailingBr.dataset.trailingBreak = "true";
    frag.appendChild(trailingBr);
  }

  root.replaceChildren(frag);
}

function splitOverflowRuns(
  fullText: string,
  fullRuns: JournalTextRun[],
  currentPageText: string,
  overflowText: string,
  fallbackFontId: string
): { headRuns: JournalTextRun[]; tailRuns: JournalTextRun[] } {
  const normalizedFull = normalizeJournalLineEndings(fullText);
  const headRuns = normalizedFull.startsWith(currentPageText)
    ? sliceRichRuns(fullRuns, 0, currentPageText.length)
    : resolvePageRuns(currentPageText, undefined, fallbackFontId);
  const tailRuns =
    overflowText && normalizedFull.endsWith(overflowText)
      ? sliceRichRuns(fullRuns, normalizedFull.length - overflowText.length)
      : resolvePageRuns(overflowText, undefined, fallbackFontId);
  return { headRuns, tailRuns };
}

export const RichJournalEditor = forwardRef<
  RichJournalEditorHandle,
  RichJournalEditorProps
>(function RichJournalEditor(
  {
    pageKey,
    value,
    runs,
    activeFontId,
    placeholder = "Write your journal entry here...",
    ariaLabel = "Journal page content",
    onChangeContent,
    onOverflow,
    onSelectionChange,
    onTypingActivity,
    onCaretMoveActivity,
    onFocusEditor,
    onBlurEditor,
  },
  ref
) {
  const editorRef = useRef<HTMLDivElement>(null);
  const isComposingRef = useRef(false);
  const lastSelectionRef = useRef<WritingSelectionRange>({ start: 0, end: 0 });
  const pendingSelectionRestoreRef = useRef<WritingSelectionRange | null>(null);
  const isApplyingHistoryRef = useRef(false);
  const undoStackRef = useRef<HistorySnapshot[]>([]);
  const redoStackRef = useRef<HistorySnapshot[]>([]);
  const lastSnapshotRef = useRef<HistorySnapshot>({
    text: normalizeJournalLineEndings(value),
    runs: resolvePageRuns(value, runs, activeFontId),
    selection: { start: 0, end: 0 },
  });
  const lastPageKeyRef = useRef<string>(pageKey);

  const normalizedRuns = resolvePageRuns(value, runs, activeFontId);
  const normalizedText = runsToPlainText(normalizedRuns);

  const latestPropsRef = useRef({
    normalizedText,
    normalizedRuns,
    activeFontId: normalizeFontId(activeFontId),
    onChangeContent,
    onOverflow,
    onSelectionChange,
    onTypingActivity,
    onCaretMoveActivity,
  });
  latestPropsRef.current = {
    normalizedText,
    normalizedRuns,
    activeFontId: normalizeFontId(activeFontId),
    onChangeContent,
    onOverflow,
    onSelectionChange,
    onTypingActivity,
    onCaretMoveActivity,
  };

  // Reset undo/redo history when switching pages or journals
  if (lastPageKeyRef.current !== pageKey) {
    lastPageKeyRef.current = pageKey;
    undoStackRef.current = [];
    redoStackRef.current = [];
    lastSnapshotRef.current = {
      text: normalizedText,
      runs: normalizedRuns,
      selection: { start: 0, end: 0 },
    };
    lastSelectionRef.current = { start: 0, end: 0 };
  }

  // Track external state changes (e.g., font change applied to selected text) in undo history
  useEffect(() => {
    const prev = lastSnapshotRef.current;
    const nextSig = serializeRuns(normalizedRuns);
    const prevSig = serializeRuns(prev.runs);
    if (prevSig !== nextSig) {
      if (!isApplyingHistoryRef.current) {
        undoStackRef.current = [
          ...undoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)),
          prev,
        ];
        redoStackRef.current = [];
      }
      isApplyingHistoryRef.current = false;
      lastSnapshotRef.current = {
        text: normalizedText,
        runs: normalizedRuns,
        selection: { ...lastSelectionRef.current },
      };
    }
  }, [normalizedText, normalizedRuns]);

  // Reconcile DOM children with current runs imperatively without losing caret/selection
  useLayoutEffect(() => {
    const root = editorRef.current;
    if (!root || isComposingRef.current) return;

    const targetSig = serializeRuns(normalizedRuns);
    const currentDomSig = readDomRunsSignature(root);
    const isFocused = document.activeElement === root;
    const savedDomSel = isFocused ? getDomSelectionOffsets(root) : null;

    if (currentDomSig !== targetSig) {
      renderRunsIntoDom(root, normalizedRuns);
      const targetSel =
        pendingSelectionRestoreRef.current ?? savedDomSel ?? lastSelectionRef.current;
      pendingSelectionRestoreRef.current = null;

      if (isFocused && targetSel) {
        const clampedStart = Math.max(0, Math.min(targetSel.start, normalizedText.length));
        const clampedEnd = Math.max(
          clampedStart,
          Math.min(targetSel.end, normalizedText.length)
        );
        setDomSelectionOffsets(root, clampedStart, clampedEnd);
        lastSelectionRef.current = { start: clampedStart, end: clampedEnd };
      }
    } else if (pendingSelectionRestoreRef.current && isFocused) {
      const targetSel = pendingSelectionRestoreRef.current;
      pendingSelectionRestoreRef.current = null;
      const clampedStart = Math.max(0, Math.min(targetSel.start, normalizedText.length));
      const clampedEnd = Math.max(
        clampedStart,
        Math.min(targetSel.end, normalizedText.length)
      );
      setDomSelectionOffsets(root, clampedStart, clampedEnd);
      lastSelectionRef.current = { start: clampedStart, end: clampedEnd };
    }
  }, [normalizedRuns, normalizedText]);

  const syncSavedSelection = useCallback(() => {
    const root = editorRef.current;
    if (!root) return;
    const offsets = getDomSelectionOffsets(root);
    if (!offsets) return;
    const prev = lastSelectionRef.current;
    if (prev.start !== offsets.start || prev.end !== offsets.end) {
      lastSelectionRef.current = offsets;
      latestPropsRef.current.onSelectionChange?.(offsets);
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onDocSelectionChange = () => {
      const root = editorRef.current;
      if (!root) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (root.contains(range.startContainer) && root.contains(range.endContainer)) {
        syncSavedSelection();
      }
    };
    document.addEventListener("selectionchange", onDocSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onDocSelectionChange);
    };
  }, [syncSavedSelection]);

  const commitRunsEdit = useCallback(
    (
      nextText: string,
      nextRuns: JournalTextRun[],
      nextSelection: WritingSelectionRange,
      options?: { checkOverflow?: boolean; isCaretOnly?: boolean }
    ) => {
      const {
        activeFontId: fontId,
        onChangeContent: emitChange,
        onOverflow: emitOverflow,
        onSelectionChange: emitSel,
        onTypingActivity: emitTyping,
      } = latestPropsRef.current;

      const overflow = splitJournalPageOverflow(nextText);
      if (overflow.exceeded) {
        const { headRuns, tailRuns } = splitOverflowRuns(
          nextText,
          nextRuns,
          overflow.currentPageText,
          overflow.overflowText,
          fontId
        );
        emitOverflow(overflow.overflowText, tailRuns, overflow.currentPageText, headRuns);
        return;
      }

      const finalRuns =
        overflow.currentPageText !== nextText
          ? sliceRichRuns(nextRuns, 0, overflow.currentPageText.length)
          : mergeAdjacentRuns(nextRuns);
      const finalText = runsToPlainText(finalRuns);
      const clampedSel: WritingSelectionRange = {
        start: Math.max(0, Math.min(nextSelection.start, finalText.length)),
        end: Math.max(0, Math.min(nextSelection.end, finalText.length)),
      };

      pendingSelectionRestoreRef.current = clampedSel;
      lastSelectionRef.current = clampedSel;
      emitChange(finalText, finalRuns, clampedSel);
      emitSel?.(clampedSel);

      if (!options?.isCaretOnly) {
        emitTyping?.();
      }

      if (options?.checkOverflow !== false) {
        requestAnimationFrame(() => {
          const root = editorRef.current;
          if (!root) return;
          if (root.scrollHeight > root.clientHeight + 2 && hasMeaningfulJournalText(finalText)) {
            const lines = finalText.split("\n");
            const lastLine = lines[lines.length - 1] ?? "";
            if (!hasMeaningfulJournalText(lastLine)) {
              const lastNewlineIdx = finalText.lastIndexOf("\n");
              if (lastNewlineIdx !== -1 && clampedSel.start <= lastNewlineIdx) {
                const reducedRuns = sliceRichRuns(finalRuns, 0, lastNewlineIdx);
                const reducedText = runsToPlainText(reducedRuns);
                const safePos = Math.min(clampedSel.start, reducedText.length);
                pendingSelectionRestoreRef.current = { start: safePos, end: safePos };
                lastSelectionRef.current = { start: safePos, end: safePos };
                emitChange(reducedText, reducedRuns, { start: safePos, end: safePos });
                return;
              }
            }

            const lastBreak = Math.max(finalText.lastIndexOf(" "), finalText.lastIndexOf("\n"));
            if (lastBreak > 0) {
              const pageText = finalText.slice(0, lastBreak);
              const overflowPart = finalText.slice(lastBreak + 1);
              if (hasMeaningfulJournalText(overflowPart)) {
                const headRuns = sliceRichRuns(finalRuns, 0, lastBreak);
                const tailRuns = sliceRichRuns(finalRuns, lastBreak + 1);
                emitOverflow(overflowPart, tailRuns, pageText, headRuns);
              }
            }
          }
        });
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevSnapshot = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);

    const currentSnapshot: HistorySnapshot = {
      text: latestPropsRef.current.normalizedText,
      runs: latestPropsRef.current.normalizedRuns,
      selection: { ...lastSelectionRef.current },
    };
    redoStackRef.current = [
      ...redoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)),
      currentSnapshot,
    ];

    isApplyingHistoryRef.current = true;
    lastSnapshotRef.current = prevSnapshot;
    pendingSelectionRestoreRef.current = prevSnapshot.selection;
    lastSelectionRef.current = prevSnapshot.selection;
    latestPropsRef.current.onChangeContent(
      prevSnapshot.text,
      prevSnapshot.runs,
      prevSnapshot.selection
    );
    latestPropsRef.current.onSelectionChange?.(prevSnapshot.selection);
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextSnapshot = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);

    const currentSnapshot: HistorySnapshot = {
      text: latestPropsRef.current.normalizedText,
      runs: latestPropsRef.current.normalizedRuns,
      selection: { ...lastSelectionRef.current },
    };
    undoStackRef.current = [
      ...undoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)),
      currentSnapshot,
    ];

    isApplyingHistoryRef.current = true;
    lastSnapshotRef.current = nextSnapshot;
    pendingSelectionRestoreRef.current = nextSnapshot.selection;
    lastSelectionRef.current = nextSnapshot.selection;
    latestPropsRef.current.onChangeContent(
      nextSnapshot.text,
      nextSnapshot.runs,
      nextSnapshot.selection
    );
    latestPropsRef.current.onSelectionChange?.(nextSnapshot.selection);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        editorRef.current?.focus();
      },
      getElement: () => editorRef.current,
      getSelectionRange: () => {
        const root = editorRef.current;
        if (root) {
          const domSel = getDomSelectionOffsets(root);
          if (domSel) {
            lastSelectionRef.current = domSel;
            return domSel;
          }
        }
        return lastSelectionRef.current;
      },
      setSelectionRange: (start: number, end: number) => {
        const root = editorRef.current;
        const len = latestPropsRef.current.normalizedText.length;
        const safeStart = Math.max(0, Math.min(start, len));
        const safeEnd = Math.max(safeStart, Math.min(end, len));
        const nextSel = { start: safeStart, end: safeEnd };
        lastSelectionRef.current = nextSel;
        pendingSelectionRestoreRef.current = nextSel;
        if (root && document.activeElement === root) {
          setDomSelectionOffsets(root, safeStart, safeEnd);
        }
        latestPropsRef.current.onSelectionChange?.(nextSel);
      },
      applyFontToSelection: (fontId: string) => {
        const root = editorRef.current;
        const domSel = root ? getDomSelectionOffsets(root) : null;
        const sel = domSel ?? lastSelectionRef.current;
        const { normalizedText: curText, normalizedRuns: curRuns } = latestPropsRef.current;
        if (sel.end <= sel.start) {
          return {
            appliedToSelection: false,
            selection: sel,
            nextText: curText,
            nextRuns: curRuns,
          };
        }
        const nextRuns = applyFontToRange(curRuns, sel.start, sel.end, fontId);
        pendingSelectionRestoreRef.current = sel;
        lastSelectionRef.current = sel;
        return {
          appliedToSelection: true,
          selection: sel,
          nextText: curText,
          nextRuns,
        };
      },
    }),
    []
  );

  const handleBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const native = e.nativeEvent as InputEvent;
    if (isComposingRef.current || native.isComposing) return;

    const root = editorRef.current;
    if (!root) return;
    const inputType = native.inputType || "";
    const curSel = getDomSelectionOffsets(root) ?? lastSelectionRef.current;
    const {
      normalizedText: curText,
      normalizedRuns: curRuns,
      activeFontId: fontId,
      onOverflow: emitOverflow,
    } = latestPropsRef.current;

    if (inputType === "historyUndo") {
      e.preventDefault();
      handleUndo();
      return;
    }
    if (inputType === "historyRedo") {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (inputType === "insertText" || inputType === "insertReplacementText") {
      e.preventDefault();
      const inserted = normalizeJournalLineEndings(native.data ?? "");
      if (inserted.length === 0 && curSel.start === curSel.end) return;

      // Check bottom-of-page overflow before inserting printable characters
      if (curSel.start === curSel.end && inserted.length > 0 && inserted !== "\n") {
        const beforeCursor = curText.slice(0, curSel.start);
        const afterCursor = curText.slice(curSel.start);
        const currentLineStart = beforeCursor.lastIndexOf("\n") + 1;
        const nextNewlineOffset = afterCursor.indexOf("\n");
        const currentLineEnd =
          nextNewlineOffset === -1 ? curText.length : curSel.start + nextNewlineOffset;
        const currentLineText = curText.slice(currentLineStart, currentLineEnd);
        const isCursorOnEmptyLine = !hasMeaningfulJournalText(currentLineText);
        const hasContentAfterCursor = hasMeaningfulJournalText(afterCursor);

        if (
          !isCursorOnEmptyLine &&
          !hasContentAfterCursor &&
          (root.scrollHeight > root.clientHeight + 2 ||
            countNonNewlineChars(curText) >= JOURNAL_MAX_CHARS_PER_PAGE)
        ) {
          emitOverflow(
            inserted,
            [{ text: inserted, fontId }],
            curText,
            curRuns
          );
          return;
        }
      }

      const nextRuns = applyTextEditToRuns(
        curRuns,
        curSel.start,
        curSel.end,
        inserted,
        fontId
      );
      const nextText = runsToPlainText(nextRuns);
      const caret = curSel.start + inserted.length;
      commitRunsEdit(nextText, nextRuns, { start: caret, end: caret });
      return;
    }

    if (inputType === "insertLineBreak" || inputType === "insertParagraph") {
      e.preventDefault();
      const lines = curText.split("\n");
      const beforeCursor = curText.slice(0, curSel.start);
      const afterCursor = curText.slice(curSel.start);
      const currentLineStart = beforeCursor.lastIndexOf("\n") + 1;
      const nextNewlineOffset = afterCursor.indexOf("\n");
      const currentLineEnd =
        nextNewlineOffset === -1 ? curText.length : curSel.start + nextNewlineOffset;
      const currentLineText = curText.slice(currentLineStart, currentLineEnd);
      const isCursorOnEmptyLine = !hasMeaningfulJournalText(currentLineText);
      const hasContentAfterCursor = hasMeaningfulJournalText(afterCursor);

      if (curSel.start === curSel.end) {
        if (!hasMeaningfulJournalText(curText)) {
          if (lines.length >= JOURNAL_MAX_LINES_PER_PAGE) {
            return;
          }
        } else if (
          lines.length >= JOURNAL_MAX_LINES_PER_PAGE ||
          root.scrollHeight > root.clientHeight + 2
        ) {
          if (isCursorOnEmptyLine && !hasContentAfterCursor) {
            return;
          }
          const lastLine = lines[lines.length - 1] ?? "";
          if (
            !hasMeaningfulJournalText(lastLine) &&
            lines.length >= JOURNAL_MAX_LINES_PER_PAGE
          ) {
            const lastNewlineIdx = curText.lastIndexOf("\n");
            if (lastNewlineIdx >= curSel.start) {
              const insertedRuns = applyTextEditToRuns(
                curRuns,
                curSel.start,
                curSel.start,
                "\n",
                fontId
              );
              const withoutLastLine = [
                ...sliceRichRuns(insertedRuns, 0, lastNewlineIdx + 1),
                ...sliceRichRuns(insertedRuns, lastNewlineIdx + 2),
              ];
              const merged = mergeAdjacentRuns(withoutLastLine);
              const nextText = runsToPlainText(merged);
              const pos = curSel.start + 1;
              commitRunsEdit(nextText, merged, { start: pos, end: pos }, { checkOverflow: false });
              return;
            }
          }

          if (
            root.scrollHeight > root.clientHeight + 2 ||
            (lines.length >= JOURNAL_MAX_LINES_PER_PAGE && !hasContentAfterCursor)
          ) {
            emitOverflow("", [], curText, curRuns);
            return;
          }
        }
      }

      const nextRuns = applyTextEditToRuns(curRuns, curSel.start, curSel.end, "\n", fontId);
      const nextText = runsToPlainText(nextRuns);
      const caret = curSel.start + 1;
      commitRunsEdit(nextText, nextRuns, { start: caret, end: caret });
      return;
    }

    if (
      inputType === "deleteContentBackward" ||
      inputType === "deleteContentForward" ||
      inputType === "deleteByCut" ||
      inputType === "deleteWordBackward" ||
      inputType === "deleteWordForward" ||
      inputType === "deleteSoftLineBackward" ||
      inputType === "deleteSoftLineForward"
    ) {
      let delStart = curSel.start;
      let delEnd = curSel.end;

      if (delStart === delEnd) {
        const targetRange = native.getTargetRanges?.()[0];
        if (
          targetRange &&
          root.contains(targetRange.startContainer) &&
          root.contains(targetRange.endContainer)
        ) {
          const s = getPointCharacterOffset(
            root,
            targetRange.startContainer,
            targetRange.startOffset
          );
          const en = getPointCharacterOffset(
            root,
            targetRange.endContainer,
            targetRange.endOffset
          );
          delStart = Math.min(s, en);
          delEnd = Math.max(s, en);
        }

        if (delStart === delEnd) {
          if (inputType === "deleteContentBackward" && curSel.start > 0) {
            const code = curText.charCodeAt(curSel.start - 1);
            const step =
              code >= 0xdc00 && code <= 0xdfff && curSel.start >= 2 ? 2 : 1;
            delStart = curSel.start - step;
            delEnd = curSel.start;
          } else if (
            inputType === "deleteContentForward" &&
            curSel.end < curText.length
          ) {
            const code = curText.charCodeAt(curSel.end);
            const step =
              code >= 0xd800 && code <= 0xdbff && curSel.end + 1 < curText.length
                ? 2
                : 1;
            delStart = curSel.end;
            delEnd = curSel.end + step;
          }
        }
      }

      if (delEnd > delStart) {
        e.preventDefault();
        const nextRuns = applyTextEditToRuns(curRuns, delStart, delEnd, "", fontId);
        const nextText = runsToPlainText(nextRuns);
        commitRunsEdit(
          nextText,
          nextRuns,
          { start: delStart, end: delStart },
          { checkOverflow: false }
        );
      }
    }
  };

  const syncFromDomFallback = useCallback(() => {
    const root = editorRef.current;
    if (!root || isComposingRef.current) return;
    const {
      normalizedText: prevText,
      normalizedRuns: prevRuns,
      activeFontId: fontId,
    } = latestPropsRef.current;

    const nextText = readPlainTextFromDom(root);
    const domSel = getDomSelectionOffsets(root) ?? {
      start: nextText.length,
      end: nextText.length,
    };

    if (nextText === prevText) {
      return;
    }

    const nextRuns = diffAndApplyTextEditToRuns(
      prevRuns,
      prevText,
      nextText,
      fontId,
      domSel.end
    );
    commitRunsEdit(nextText, nextRuns, domSel);
  }, [commitRunsEdit]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const root = editorRef.current;
    if (!root) return;

    // Undo / Redo shortcuts
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const lower = e.key.toLowerCase();
      if (lower === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (lower === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
    }

    // TAB indentation (4 spaces in active font, preserves selection)
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const INDENT = "    ";
      const {
        normalizedText: curText,
        normalizedRuns: curRuns,
        activeFontId: fontId,
      } = latestPropsRef.current;
      const curSel = getDomSelectionOffsets(root) ?? lastSelectionRef.current;

      let nextRuns: JournalTextRun[];
      let nextSelectionStart: number;
      let nextSelectionEnd: number;

      if (curSel.start === curSel.end) {
        nextRuns = applyTextEditToRuns(curRuns, curSel.start, curSel.end, INDENT, fontId);
        nextSelectionStart = curSel.start + INDENT.length;
        nextSelectionEnd = nextSelectionStart;
      } else {
        const lineStart = curText.lastIndexOf("\n", curSel.start - 1) + 1;
        const selectedBlock = curText.slice(lineStart, curSel.end);
        const linesInBlock = selectedBlock.split("\n");

        // Insert 4 spaces at start of each selected line without altering existing run fonts
        const lineOffsets: number[] = [lineStart];
        for (let i = 0; i < selectedBlock.length; i++) {
          if (selectedBlock[i] === "\n") {
            lineOffsets.push(lineStart + i + 1);
          }
        }
        let workingRuns = curRuns;
        for (let i = lineOffsets.length - 1; i >= 0; i--) {
          workingRuns = applyTextEditToRuns(
            workingRuns,
            lineOffsets[i],
            lineOffsets[i],
            INDENT,
            fontId
          );
        }
        nextRuns = workingRuns;
        nextSelectionStart = curSel.start + INDENT.length;
        nextSelectionEnd = curSel.end + INDENT.length * linesInBlock.length;
      }

      const nextText = runsToPlainText(nextRuns);
      const overflow = splitJournalPageOverflow(nextText);
      if (overflow.exceeded) return;

      commitRunsEdit(nextText, nextRuns, {
        start: nextSelectionStart,
        end: nextSelectionEnd,
      });
      return;
    }

    const isDeleteKey = e.key === "Backspace" || e.key === "Delete";
    const isNavKey = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
      "PageUp",
      "PageDown",
    ].includes(e.key);

    if ((isDeleteKey || isNavKey) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      latestPropsRef.current.onCaretMoveActivity?.(true);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pastedText = normalizeJournalLineEndings(e.clipboardData.getData("text") || "");
    if (!pastedText) return;

    const root = editorRef.current;
    const curSel = (root ? getDomSelectionOffsets(root) : null) ?? lastSelectionRef.current;
    const { normalizedRuns: curRuns, activeFontId: fontId } = latestPropsRef.current;

    const nextRuns = applyTextEditToRuns(
      curRuns,
      curSel.start,
      curSel.end,
      pastedText,
      fontId
    );
    const nextText = runsToPlainText(nextRuns);
    const caret = curSel.start + pastedText.length;
    commitRunsEdit(nextText, nextRuns, { start: caret, end: caret });
  };

  const handleKeyUp = () => {
    syncSavedSelection();
    latestPropsRef.current.onCaretMoveActivity?.(false);
  };

  const handleMouseUp = () => {
    syncSavedSelection();
  };

  return (
    <div
      ref={editorRef}
      className="caderno-rich-editor"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={ariaLabel}
      data-empty={normalizedText.length === 0 ? "true" : "false"}
      data-placeholder={placeholder}
      spellCheck
      onBeforeInput={handleBeforeInput}
      onInput={syncFromDomFallback}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
        syncFromDomFallback();
      }}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onMouseUp={handleMouseUp}
      onPaste={handlePaste}
      onFocus={() => {
        syncSavedSelection();
        onFocusEditor?.();
      }}
      onBlur={() => {
        syncSavedSelection();
        onBlurEditor?.();
      }}
    />
  );
});
