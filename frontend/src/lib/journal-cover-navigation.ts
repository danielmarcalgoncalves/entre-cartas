export type JournalEditorReturnMode = "writing" | "edit";

/**
 * Parses the Journal editor mode query parameter passed into the Cover Editor.
 */
export function parseCoverEditorReturnMode(
  raw: string | null | undefined
): JournalEditorReturnMode | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "writing" || normalized === "write") {
    return "writing";
  }
  if (normalized === "edit") {
    return "edit";
  }
  return null;
}

/**
 * Parses the non-negative zero-based page index query parameter for returning to Journal.
 */
export function parseCoverEditorReturnPage(
  raw: string | null | undefined
): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }
  return parsed;
}

/**
 * Builds the Cover Editor destination URL from Journal Writing or Edit Mode
 * while preserving the active journal ID, editor mode, and page index.
 */
export function buildCoverEditorHref(params: {
  notebookId?: string | null;
  mode: JournalEditorReturnMode;
  pageIndex?: number | null;
}): string {
  const searchParams = new URLSearchParams();
  const cleanId = params.notebookId?.trim();
  if (cleanId) {
    searchParams.set("id", cleanId);
  }
  searchParams.set("from", "journal");
  searchParams.set("mode", params.mode);
  if (
    typeof params.pageIndex === "number" &&
    Number.isInteger(params.pageIndex) &&
    params.pageIndex >= 0
  ) {
    searchParams.set("page", String(params.pageIndex));
  }
  return `/cover-editor?${searchParams.toString()}`;
}

/**
 * Resolves the back-navigation href when leaving the Cover Editor, restoring
 * the source route and full Journal editing context when returning to `/journal`.
 */
export function buildJournalReturnHref(params: {
  from?: string | null;
  notebookId?: string | null;
  returnMode?: JournalEditorReturnMode | null;
  returnPage?: number | null;
}): string {
  const { from, notebookId, returnMode, returnPage } = params;

  if (from === "my-shelf" || from === "my-collection") {
    return "/my-shelf";
  }

  if (from === "journal") {
    const searchParams = new URLSearchParams();
    const cleanId = notebookId?.trim();
    if (cleanId) {
      searchParams.set("notebook", cleanId);
    }
    if (returnMode === "writing" || returnMode === "edit") {
      searchParams.set("mode", returnMode);
    }
    if (
      typeof returnPage === "number" &&
      Number.isInteger(returnPage) &&
      returnPage >= 0
    ) {
      searchParams.set("page", String(returnPage));
    }
    const query = searchParams.toString();
    return query ? `/journal?${query}` : "/journal";
  }

  if (from === "my-desk") {
    return "/my-desk";
  }

  return "/my-desk";
}
