"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  api,
  setSession,
  clearSession,
  SESSION_TOKEN_STORAGE_KEY,
  syncInMemoryTokenFromStorage,
} from "@/services/api";
import {
  clearAllPrivateBrowserData,
  hydrateUserDataFromBackend,
} from "@/lib/journal-storage";
import { isAuthorizedAdminUser } from "@/lib/admin-config";
import {
  normalizeSaveAnimationState,
  type MyCollectionSaveAnimationState,
  type UserUiPreferences,
} from "@/lib/save-destination-animation";
import {
  APP_ENTRY_LOADING_FAIL_EVENT,
  APP_ENTRY_LOADING_START_EVENT,
  type LoadingEntryKind,
} from "@/lib/loading-screen-controller";

function emitAppEntryStart(kind: LoadingEntryKind) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(APP_ENTRY_LOADING_START_EVENT, { detail: { kind } })
  );
}

function emitAppEntryFail(reason: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(APP_ENTRY_LOADING_FAIL_EVENT, { detail: { reason } })
  );
}

export interface User {
  id: number;
  nome: string;
  email: string;
  papel: string;
  role?: string;
  auth_provider?: string;
  foto_url?: string | null;
  bio?: string | null;
  onboarding_concluido?: boolean | number;
  ui_preferences?: UserUiPreferences;
  subscriptionStatus?: string | null;
  isPastDue?: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  restoringSession: boolean;
  isPro: boolean;
  isAdmin: boolean;
  login: (email: string, senha: string, rememberMe?: boolean) => Promise<any>;
  register: (nome: string, email: string, senha: string) => Promise<any>;
  applyTokenSession: (token: string, persist?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  patchUserUiPreferences: (patch: Partial<MyCollectionSaveAnimationState>) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  restoringSession: false,
  isPro: false,
  isAdmin: false,
  login: async () => {},
  register: async () => {},
  applyTokenSession: async () => {},
  logout: async () => {},
  refreshUser: async () => null,
  patchUserUiPreferences: () => {},
});

const LAST_USER_MARKER_KEY = "entre-cartas:last-uid";
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function hasStoredSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(
      window.localStorage.getItem(LAST_USER_MARKER_KEY) ||
        window.sessionStorage.getItem(LAST_USER_MARKER_KEY)
    );
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasSessionHint, setHasSessionHint] = useState(false);
  const logoutInFlightRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    setHasSessionHint(hasStoredSessionHint());
  }, []);

  const syncUserAccountScope = async (authenticatedUser: User) => {
    if (typeof window !== "undefined") {
      try {
        const previousUid =
          window.localStorage.getItem(LAST_USER_MARKER_KEY) ||
          window.sessionStorage.getItem(LAST_USER_MARKER_KEY);
        if (previousUid && previousUid !== String(authenticatedUser.id)) {
          // Different account authenticated on this browser — wipe prior user's local data completely
          await clearAllPrivateBrowserData();
        }
        window.localStorage.setItem(LAST_USER_MARKER_KEY, String(authenticatedUser.id));
        window.sessionStorage.setItem(LAST_USER_MARKER_KEY, String(authenticatedUser.id));
      } catch {}
    }
    await hydrateUserDataFromBackend(authenticatedUser.id);
  };

  const refreshUser = async (): Promise<User | null> => {
    try {
      const data = await api.auth.me();
      if (data && data.usuario) {
        await syncUserAccountScope(data.usuario);
        setHasSessionHint(true);
        setUser(data.usuario);
        return data.usuario as User;
      } else {
        clearSession();
        setHasSessionHint(false);
        setUser(null);
        return null;
      }
    } catch (err: any) {
      if (err?.status === 401) {
        clearSession();
        await clearAllPrivateBrowserData();
        setHasSessionHint(false);
        setUser(null);
      } else {
        setHasSessionHint(false);
        setUser(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();

    if (typeof window === "undefined") return;

    const handleUnauthorized = async () => {
      clearSession();
      await clearAllPrivateBrowserData();
      setHasSessionHint(false);
      setUser(null);
    };

    const handleStorage = async (e: StorageEvent) => {
      if (e.key === SESSION_TOKEN_STORAGE_KEY) {
        syncInMemoryTokenFromStorage();
        if (!e.newValue) {
          await clearAllPrivateBrowserData();
          setUser(null);
        } else if (e.newValue !== e.oldValue) {
          await clearAllPrivateBrowserData();
          await refreshUser();
        }
      } else if (e.key === LAST_USER_MARKER_KEY) {
        if (!e.newValue) {
          clearSession();
          await clearAllPrivateBrowserData();
          setUser(null);
        } else if (e.newValue !== e.oldValue) {
          await clearAllPrivateBrowserData();
          await refreshUser();
        }
      }
    };

    window.addEventListener("entre-cartas:unauthorized", handleUnauthorized);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("entre-cartas:unauthorized", handleUnauthorized);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const login = async (email: string, senha: string, rememberMe = true) => {
    setLoading(true);
    let entryStarted = false;
    try {
      // Ensure clean slate before hydrating newly signed-in account
      await clearAllPrivateBrowserData();
      clearSession();
      const res = await api.auth.login(email, senha, rememberMe);
      emitAppEntryStart("login");
      entryStarted = true;
      if (res.usuario) {
        await syncUserAccountScope(res.usuario);
        setUser(res.usuario);
      } else {
        const resolved = await refreshUser();
        if (!resolved) {
          throw new Error("Could not restore your session after sign-in.");
        }
      }
      return res;
    } catch (err) {
      if (entryStarted) {
        emitAppEntryFail("login-hydration-failed");
      }
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const register = async (nome: string, email: string, senha: string) => {
    const res = await api.auth.register(nome, email, senha);
    if (!res.requireVerification && res.usuario) {
      setLoading(true);
      emitAppEntryStart("register");
      try {
        await clearAllPrivateBrowserData();
        clearSession();
        await syncUserAccountScope(res.usuario);
        setUser(res.usuario);
      } catch (err) {
        emitAppEntryFail("register-hydration-failed");
        throw err;
      } finally {
        setLoading(false);
      }
    }
    return res;
  };

  const applyTokenSession = async (_token: string, _persist = true) => {
    setLoading(true);
    emitAppEntryStart("login");
    try {
      await clearAllPrivateBrowserData();
      clearSession();
      const resolved = await refreshUser();
      if (!resolved) {
        emitAppEntryFail("token-session-failed");
      }
    } catch (err) {
      emitAppEntryFail("token-session-failed");
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    if (logoutInFlightRef.current) return;
    logoutInFlightRef.current = true;
    let serverLogoutError: Error | null = null;

    try {
      await api.auth.logout();
    } catch (err: any) {
      serverLogoutError = err instanceof Error ? err : new Error("Server logout failed.");
    } finally {
      // Fail closed: always purge local auth tokens, private caches, and user state
      clearSession();
      await clearAllPrivateBrowserData();
      setHasSessionHint(false);
      setUser(null);
      logoutInFlightRef.current = false;
      router.replace("/");
    }

    if (serverLogoutError) {
      throw serverLogoutError;
    }
  };

  const restoringSession = loading && hasSessionHint;
  const isPro = user?.papel === "premium" || user?.papel === "admin";
  const isAdmin = isAuthorizedAdminUser(user);

  const patchUserUiPreferences = (patch: Partial<MyCollectionSaveAnimationState>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const current = normalizeSaveAnimationState(
        prev.ui_preferences?.myCollectionSaveAnimation
      );
      return {
        ...prev,
        ui_preferences: {
          myCollectionSaveAnimation: {
            ...current,
            ...patch,
          },
        },
      };
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        restoringSession,
        isPro,
        isAdmin,
        login,
        register,
        applyTokenSession,
        logout,
        refreshUser,
        patchUserUiPreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
