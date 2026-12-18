/**
 * API Communication Service for Between Letters (Entre Cartas)
 * Connects the Next.js Frontend to the Express Backend endpoints
 */

const API_BASE = '/api';
// Legacy key retained only so clearSession() purges any old tokens from prior builds
export const SESSION_TOKEN_STORAGE_KEY = 'entre-cartas:auth:token';

let refreshInFlight: Promise<boolean> | null = null;

function purgeLegacyWebStorageTokens() {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {}
  }
}

export function syncInMemoryTokenFromStorage(): string | null {
  purgeLegacyWebStorageTokens();
  return null;
}

export function getToken(): string | null {
  return null;
}

export function setSession(_token: string | null, _persist = true) {
  // Browser sessions authenticate exclusively via HttpOnly cookies (SEC-03)
  purgeLegacyWebStorageTokens();
}

export function clearSession() {
  purgeLegacyWebStorageTokens();
}

async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

const NO_REFRESH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/auth/verify-code', '/auth/verify-email'];

async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}, _retried = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (
    response.status === 401 &&
    !_retried &&
    !NO_REFRESH_ENDPOINTS.some((prefix) => endpoint.startsWith(prefix))
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiRequest<T>(endpoint, options, true);
    }
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) {
      clearSession();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('entre-cartas:unauthorized'));
      }
    }
    const errorMsg = data.error || data.message || `Request failed (${response.status})`;
    const err: any = new Error(errorMsg);
    err.status = response.status;
    err.code = data.code;
    err.feature = data.feature;
    err.currentUsage = data.currentUsage;
    err.freePlanLimit = data.freePlanLimit;
    err.proPlanLimit = data.proPlanLimit;
    err.upgradeAvailable = data.upgradeAvailable;
    err.upgradeDestination = data.upgradeDestination || '/clube-pro';
    err.details = data.details;
    err.upgrade = data.upgrade;
    err.requireVerification = data.requireVerification;
    err.email = data.email;
    err.isLimitReached = Boolean(data.isLimitReached || data.limite || data.code === 'PLAN_LIMIT_REACHED');
    err.limite = data.limite || data.freePlanLimit;
    err.upgradeToPremium = Boolean(data.upgradeToPremium || data.upgradeAvailable);
    throw err;
  }

  return data as T;
}

export const api = {
  time: {
    getUtcTime: (): Promise<{ utcTimestamp: string; utcDate: string }> =>
      apiRequest('/time', { cache: 'no-store' }),
  },

  journal: {
    checkFocusModeAccess: (): Promise<{
      allowed: boolean;
      feature: string;
      plan?: string;
      isPro?: boolean;
    }> => apiRequest('/journal/focus-mode/access'),
    listNotebooks: () => apiRequest('/journal/notebooks'),
    listShelfNotebooks: () => apiRequest('/journal/notebooks?view=shelf'),
    listLikedPages: (): Promise<{ likedPages: any[] }> =>
      apiRequest('/journal/liked-pages'),
    setPageLike: (clientId: string, pageId: string, liked: boolean) =>
      apiRequest(
        `/journal/notebooks/${encodeURIComponent(clientId)}/pages/${encodeURIComponent(pageId)}/like`,
        {
          method: 'PUT',
          body: JSON.stringify({ liked }),
        }
      ),
    saveCollectionLayouts: (layouts: Record<string, any>) =>
      apiRequest('/journal/collection-layout', {
        method: 'PUT',
        body: JSON.stringify({ layouts }),
      }),
    upsertNotebook: (clientId: string, dados: { nome: string; corCapa: string; paginas: any[]; capa?: any }) =>
      apiRequest(`/journal/notebooks/${encodeURIComponent(clientId)}`, {
        method: 'PUT',
        body: JSON.stringify(dados),
      }),
    updateNotebookCover: (clientId: string, capa: any) =>
      apiRequest(`/journal/notebooks/${encodeURIComponent(clientId)}/cover`, {
        method: 'PUT',
        body: JSON.stringify({ capa }),
      }),
    renameNotebookTitle: (clientId: string, nome: string) =>
      apiRequest(`/journal/notebooks/${encodeURIComponent(clientId)}/title`, {
        method: 'PUT',
        body: JSON.stringify({ nome }),
      }),
    deleteNotebook: (clientId: string) =>
      apiRequest(`/journal/notebooks/${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
      }),
    listMedia: (): Promise<{
      items: Array<{
        objectKey: string;
        url: string;
        fileName?: string;
        size?: number;
        lastModified?: string;
      }>;
    }> => apiRequest('/journal/media'),
    uploadMedia: async (
      clientId: string,
      file: File
    ): Promise<{ objectKey: string; url: string; mimeType: string; size: number }> => {
      const formData = new FormData();
      formData.append('photo', file);
      let res = await fetch(
        `${API_BASE}/journal/notebooks/${encodeURIComponent(clientId)}/media`,
        {
          method: 'POST',
          credentials: 'include',
          body: formData,
        }
      );
      if (res.status === 401 && (await tryRefreshSession())) {
        res = await fetch(
          `${API_BASE}/journal/notebooks/${encodeURIComponent(clientId)}/media`,
          {
            method: 'POST',
            credentials: 'include',
            body: formData,
          }
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          clearSession();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('entre-cartas:unauthorized'));
          }
        }
        throw new Error(data.error || `Upload failed (${res.status})`);
      }
      return data;
    },
  },

  auth: {
    me: () => apiRequest('/auth/me'),
    login: (email: string, senha: string, rememberMe = true) =>
      apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha, rememberMe }),
      }),
    register: (nome: string, email: string, senha: string) =>
      apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ nome, email, senha }),
      }),
    verifyEmail: (email: string, codigo: string) =>
      apiRequest('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, codigo }),
      }),
    resendOtp: (email: string) =>
      apiRequest('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    forgotPassword: (email: string) =>
      apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    validateResetToken: (token: string) =>
      apiRequest(`/auth/reset-password/validate?token=${encodeURIComponent(token)}`),
    resetPassword: (token: string, novaSenha: string) =>
      apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, novaSenha }),
      }),
    googleStatus: () => apiRequest<{ configured: boolean }>('/auth/google/status'),
    logout: () =>
      apiRequest('/auth/logout', {
        method: 'POST',
      }),
  },

  stripe: {
    createCheckout: () =>
      apiRequest('/stripe/checkout', {
        method: 'POST',
      }),
    getStatus: () => apiRequest('/stripe/status'),
    createPortalSession: () =>
      apiRequest('/stripe/portal', {
        method: 'POST',
      }),
  },

  profile: {
    get: () => apiRequest('/profile'),
    update: (dados: {
      nome?: string;
      bio?: string | null;
      onboarding_concluido?: boolean;
      myCollectionSaveAnimation?: Partial<{
        journalPageEditMode: boolean;
        journalWritingMode: boolean;
        journalCoverEditMode: boolean;
      }>;
    }) =>
      apiRequest('/profile', {
        method: 'PUT',
        body: JSON.stringify(dados),
      }),
    uploadAvatar: async (formData: FormData) => {
      let res = await fetch('/api/profile/avatar', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (res.status === 401 && (await tryRefreshSession())) {
        res = await fetch('/api/profile/avatar', {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to upload photograph');
      return data;
    },
    listDefaultAvatars: (): Promise<{ avatars: Array<{ id: string; label: string; url: string }> }> =>
      apiRequest('/profile/default-avatars'),
    selectDefaultAvatar: (avatarId: string): Promise<{ message: string; foto_url: string; avatarId: string; usuario: any }> =>
      apiRequest('/profile/avatar/default', {
        method: 'PUT',
        body: JSON.stringify({ avatarId }),
      }),
  },

  quickNotes: {
    get: (): Promise<{ content: string; createdAt: string | null; updatedAt: string | null }> =>
      apiRequest('/quick-notes'),
    save: (content: string): Promise<{ content: string; createdAt: string | null; updatedAt: string | null }> =>
      apiRequest('/quick-notes', {
        method: 'PUT',
        body: JSON.stringify({ content }),
      }),
    clear: (): Promise<{ content: string; createdAt: string | null; updatedAt: string | null }> =>
      apiRequest('/quick-notes', {
        method: 'DELETE',
      }),
  },

  admin: {
    getMetrics: () => apiRequest('/admin/metrics'),
    getUsers: (params?: {
      page?: number;
      limit?: number;
      q?: string;
      plan?: string;
      subscriptionStatus?: string;
    }) => {
      const sp = new URLSearchParams();
      if (params?.page) sp.append('page', String(params.page));
      if (params?.limit) sp.append('limit', String(params.limit));
      if (params?.q) sp.append('q', params.q);
      if (params?.plan && params.plan !== 'all') sp.append('plan', params.plan);
      if (params?.subscriptionStatus && params.subscriptionStatus !== 'all') {
        sp.append('subscriptionStatus', params.subscriptionStatus);
      }
      const qs = sp.toString();
      return apiRequest(`/admin/users${qs ? `?${qs}` : ''}`);
    },
    getUserDetail: (id: number | string) => apiRequest(`/admin/users/${encodeURIComponent(String(id))}`),
    getLogs: (params?: {
      page?: number;
      limit?: number;
      userId?: string | number;
      eventType?: string;
      action?: string;
      from?: string;
      to?: string;
      q?: string;
    }) => {
      const sp = new URLSearchParams();
      if (params?.page) sp.append('page', String(params.page));
      if (params?.limit) sp.append('limit', String(params.limit));
      if (params?.userId) sp.append('userId', String(params.userId));
      if (params?.eventType && params.eventType !== 'all') sp.append('eventType', params.eventType);
      if (params?.action) sp.append('action', params.action);
      if (params?.from) sp.append('from', params.from);
      if (params?.to) sp.append('to', params.to);
      if (params?.q) sp.append('q', params.q);
      const qs = sp.toString();
      return apiRequest(`/admin/logs${qs ? `?${qs}` : ''}`);
    },
  },
};
