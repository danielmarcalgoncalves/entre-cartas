export const QUICK_NOTE_MAX_CHARS = 50000;
export const QUICK_NOTE_AUTOSAVE_DEBOUNCE_MS = 650;

export type QuickNoteSaveStatus = "idle" | "saving" | "saved" | "error";

export interface QuickNoteStatusSnapshot {
  status: QuickNoteSaveStatus;
  errorMessage: string | null;
  hasPendingChanges: boolean;
}

export interface QuickNotesSyncOptions {
  saveFn: (content: string) => Promise<unknown>;
  clearFn: () => Promise<unknown>;
  debounceMs?: number;
  onStatusChange?: (snapshot: QuickNoteStatusSnapshot) => void;
}

export function normalizeQuickNoteText(value: string): string {
  return String(value ?? "").replace(/\r\n?/g, "\n");
}

export interface QuickNotesSyncController {
  reset: (initialContent?: string) => void;
  setContent: (nextContent: string) => void;
  flush: () => Promise<boolean>;
  retry: () => Promise<boolean>;
  clearNow: () => Promise<boolean>;
  hasPendingChanges: () => boolean;
  getLastSavedContent: () => string;
  dispose: () => void;
}

/**
 * Serialized, monotonic Quick Notes persistence coordinator.
 * - Debounces typing autosaves (~650ms) to avoid per-keystroke requests.
 * - Guarantees at most one PUT is in flight at a time and automatically
 *   follows up if newer edits arrive while a save is in progress, so an
 *   older network request can never overwrite newer text.
 * - Preserves unsaved text on failure and supports explicit flush/retry/clear.
 */
export function createQuickNotesSyncController({
  saveFn,
  clearFn,
  debounceMs = QUICK_NOTE_AUTOSAVE_DEBOUNCE_MS,
  onStatusChange,
}: QuickNotesSyncOptions): QuickNotesSyncController {
  let latestContent = "";
  let lastSavedContent = "";
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let activeOperation: Promise<boolean> | null = null;
  let clearPending = false;
  let epoch = 0;
  let disposed = false;

  const notify = (status: QuickNoteSaveStatus, errorMessage: string | null = null) => {
    if (disposed || !onStatusChange) return;
    onStatusChange({
      status,
      errorMessage,
      hasPendingChanges: latestContent !== lastSavedContent,
    });
  };

  const clearDebounce = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const runSaveLoop = (): Promise<boolean> => {
    if (activeOperation) {
      return activeOperation;
    }

    const opEpoch = epoch;
    let promise: Promise<boolean> | null = null;
    promise = (async (): Promise<boolean> => {
      try {
        while (!disposed && opEpoch === epoch && !clearPending && latestContent !== lastSavedContent) {
          const targetContent = latestContent;
          notify("saving", null);
          try {
            await saveFn(targetContent);
          } catch (err: any) {
            if (!disposed && opEpoch === epoch) {
              notify(
                "error",
                err?.message || "Could not save your quick notes. Your text is still here."
              );
            }
            return false;
          }

          if (disposed || opEpoch !== epoch) {
            return false;
          }

          lastSavedContent = targetContent;
        }

        if (!disposed && opEpoch === epoch && !clearPending) {
          if (latestContent === lastSavedContent) {
            notify("saved", null);
          }
        }
        return latestContent === lastSavedContent;
      } finally {
        if (activeOperation === promise) {
          activeOperation = null;
        }
      }
    })();

    activeOperation = promise;
    return promise;
  };

  const reset = (initialContent = "") => {
    clearDebounce();
    epoch += 1;
    clearPending = false;
    activeOperation = null;
    const normalized = normalizeQuickNoteText(initialContent);
    latestContent = normalized;
    lastSavedContent = normalized;
    notify("idle", null);
  };

  const setContent = (nextContent: string) => {
    if (disposed) return;
    const normalized = normalizeQuickNoteText(nextContent);
    latestContent = normalized;
    clearDebounce();

    if (normalized === lastSavedContent) {
      notify("saved", null);
      return;
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!disposed && latestContent !== lastSavedContent) {
        void runSaveLoop();
      }
    }, debounceMs);
  };

  const flush = async (): Promise<boolean> => {
    if (disposed) return false;
    clearDebounce();

    if (activeOperation) {
      const firstResult = await activeOperation;
      if (disposed) return false;
      if (latestContent === lastSavedContent) {
        return firstResult;
      }
    }

    if (latestContent === lastSavedContent) {
      return true;
    }

    return runSaveLoop();
  };

  const retry = async (): Promise<boolean> => {
    return flush();
  };

  const clearNow = async (): Promise<boolean> => {
    if (disposed) return false;
    clearDebounce();
    clearPending = true;
    const opEpoch = epoch;

    if (activeOperation) {
      try {
        await activeOperation;
      } catch {
        // Proceed to clear regardless of prior save outcome
      }
    }

    if (disposed || opEpoch !== epoch) {
      clearPending = false;
      return false;
    }

    notify("saving", null);
    try {
      await clearFn();
      if (disposed || opEpoch !== epoch) {
        clearPending = false;
        return false;
      }
      latestContent = "";
      lastSavedContent = "";
      clearPending = false;
      notify("idle", null);
      return true;
    } catch (err: any) {
      clearPending = false;
      if (!disposed && opEpoch === epoch) {
        notify("error", err?.message || "Failed to clear quick notes.");
      }
      return false;
    }
  };

  const hasPendingChanges = () => latestContent !== lastSavedContent;
  const getLastSavedContent = () => lastSavedContent;

  const dispose = () => {
    disposed = true;
    clearDebounce();
    epoch += 1;
    clearPending = false;
    activeOperation = null;
  };

  return {
    reset,
    setContent,
    flush,
    retry,
    clearNow,
    hasPendingChanges,
    getLastSavedContent,
    dispose,
  };
}
