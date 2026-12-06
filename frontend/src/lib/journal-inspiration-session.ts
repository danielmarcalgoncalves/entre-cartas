import { getPromptById, type JournalPrompt } from "@/lib/prompts";

export const CUSTOM_PROMPT_MAX_LENGTH = 140;
export const CUSTOM_PROMPT_WARN_THRESHOLD = 115;
export const INSPIRATION_SESSION_STORAGE_PREFIX =
  "entre-cartas:journal:session-inspiration:v1";

export type ActiveInspirationPrompt =
  | { kind: "random"; prompt: JournalPrompt }
  | { kind: "custom"; text: string };

export interface InspirationSessionState {
  activePrompt: ActiveInspirationPrompt | null;
  isHidden: boolean;
}

interface StoredSessionInspirationPayload {
  kind: "random" | "custom" | null;
  promptId?: number;
  text?: string;
  isHidden?: boolean;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  length?: number;
  key?: (index: number) => string | null;
}

function getDefaultSessionStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function normalizeCustomPromptText(raw: string): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CUSTOM_PROMPT_MAX_LENGTH);
}

export function validateCustomPromptText(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = normalizeCustomPromptText(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      error: "Write a short prompt before continuing.",
    };
  }
  return {
    valid: true,
    normalized,
    error: null,
  };
}

export function buildInspirationSessionStorageKey(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined,
  isGuest: boolean
): string {
  const nbPart =
    notebookId && notebookId.trim() ? notebookId.trim() : "default-journal";
  if (isGuest || userId === undefined || userId === null || String(userId).trim() === "") {
    return `${INSPIRATION_SESSION_STORAGE_PREFIX}:guest:${nbPart}`;
  }
  return `${INSPIRATION_SESSION_STORAGE_PREFIX}:user:${String(userId).trim()}:journal:${nbPart}`;
}

export function loadInspirationSessionState(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined,
  isGuest: boolean,
  storage?: StorageLike | null
): InspirationSessionState {
  const store = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!store) return { activePrompt: null, isHidden: false };

  const key = buildInspirationSessionStorageKey(userId, notebookId, isGuest);
  try {
    const raw = store.getItem(key);
    if (!raw) return { activePrompt: null, isHidden: false };

    const parsed = JSON.parse(raw) as StoredSessionInspirationPayload | null;
    if (!parsed || typeof parsed !== "object") {
      return { activePrompt: null, isHidden: false };
    }

    const isHidden = Boolean(parsed.isHidden);

    if (parsed.kind === "custom" && typeof parsed.text === "string") {
      const check = validateCustomPromptText(parsed.text);
      if (check.valid) {
        return {
          activePrompt: { kind: "custom", text: check.normalized },
          isHidden,
        };
      }
      return { activePrompt: null, isHidden };
    }

    if (parsed.kind === "random") {
      const resolved = getPromptById(parsed.promptId);
      if (resolved) {
        return {
          activePrompt: { kind: "random", prompt: resolved },
          isHidden,
        };
      }
      return { activePrompt: null, isHidden };
    }

    return { activePrompt: null, isHidden };
  } catch {
    return { activePrompt: null, isHidden: false };
  }
}

export function saveInspirationSessionState(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined,
  isGuest: boolean,
  state: InspirationSessionState,
  storage?: StorageLike | null
): void {
  const store = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!store) return;

  const key = buildInspirationSessionStorageKey(userId, notebookId, isGuest);
  try {
    if (!state.activePrompt && !state.isHidden) {
      store.removeItem(key);
      return;
    }

    let payload: StoredSessionInspirationPayload;
    if (state.activePrompt?.kind === "custom") {
      const check = validateCustomPromptText(state.activePrompt.text);
      payload = check.valid
        ? { kind: "custom", text: check.normalized, isHidden: state.isHidden }
        : { kind: null, isHidden: state.isHidden };
    } else if (state.activePrompt?.kind === "random") {
      payload = {
        kind: "random",
        promptId: state.activePrompt.prompt.id,
        isHidden: state.isHidden,
      };
    } else {
      payload = { kind: null, isHidden: state.isHidden };
    }

    if (payload.kind === null && !payload.isHidden) {
      store.removeItem(key);
      return;
    }

    store.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function clearInspirationSessionState(
  userId: string | number | null | undefined,
  notebookId: string | null | undefined,
  isGuest: boolean,
  storage?: StorageLike | null
): void {
  const store = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!store) return;
  try {
    store.removeItem(buildInspirationSessionStorageKey(userId, notebookId, isGuest));
  } catch {}
}

export function clearGuestInspirationSessionStorage(
  storage?: StorageLike | null
): void {
  const store = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!store || typeof store.length !== "number" || typeof store.key !== "function") {
    return;
  }
  const guestPrefix = `${INSPIRATION_SESSION_STORAGE_PREFIX}:guest:`;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(guestPrefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {}
}

export function clearAllInspirationSessionStorage(
  storage?: StorageLike | null
): void {
  const store = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!store || typeof store.length !== "number" || typeof store.key !== "function") {
    return;
  }
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(INSPIRATION_SESSION_STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {}
}
