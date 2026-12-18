import { isJournalPageMeaningful } from "./journal-page-layout";
import type { NotebookPage } from "./journal-storage";

export interface NextUnwrittenPageResolution {
  pages: NotebookPage[];
  targetPageIndex: number;
  createdNewPage: boolean;
}

/**
 * Resolves the first chronological blank page after the last page containing
 * user-created content, reusing an existing trailing blank page when present
 * or appending a single new blank page only when the last page is occupied.
 */
export function resolveNextUnwrittenPage(
  rawPages: readonly NotebookPage[] | null | undefined,
  createBlankPage: () => NotebookPage
): NextUnwrittenPageResolution {
  const pages = Array.isArray(rawPages) ? [...rawPages] : [];

  if (pages.length === 0) {
    return {
      pages: [createBlankPage()],
      targetPageIndex: 0,
      createdNewPage: true,
    };
  }

  let lastMeaningfulIndex = -1;
  for (let i = pages.length - 1; i >= 0; i--) {
    if (isJournalPageMeaningful(pages[i])) {
      lastMeaningfulIndex = i;
      break;
    }
  }

  // Case C: Journal exists with only blank pages -> open its first page
  if (lastMeaningfulIndex === -1) {
    return {
      pages,
      targetPageIndex: 0,
      createdNewPage: false,
    };
  }

  // Case A / D: A trailing blank page already exists after the last written page
  if (lastMeaningfulIndex < pages.length - 1) {
    return {
      pages,
      targetPageIndex: lastMeaningfulIndex + 1,
      createdNewPage: false,
    };
  }

  // Case B / D: Last page has meaningful content -> append a new blank page
  const nextBlank = createBlankPage();
  return {
    pages: [...pages, nextBlank],
    targetPageIndex: pages.length,
    createdNewPage: true,
  };
}

/**
 * Computes the 1-based canonical sequential display page number for a physical page
 * inside the active journal's ordered pages list.
 */
export function getCanonicalPageNumber(
  pages: readonly unknown[] | null | undefined,
  currentPageIndex: number
): number {
  const count = Array.isArray(pages) ? pages.length : 0;
  if (count <= 0 || !Number.isFinite(currentPageIndex) || currentPageIndex < 0) {
    return 1;
  }
  const safeIndex = Math.min(Math.floor(currentPageIndex), count - 1);
  return safeIndex + 1;
}
