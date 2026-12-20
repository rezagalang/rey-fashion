import { apiFetch } from "./client";
import { authApi } from "./auth-api";
import { useAuthStore } from "../store/auth-store";
import { useToastStore } from "../store/toast-store";
import type { AuthSession } from "./types"; import { ApiError } from "./types";
import { TERMINAL_REFRESH_ERROR_CODES } from "./types";

let refreshPromise: Promise<AuthSession> | null = null;

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof TypeError) {
    return new ApiError(0, "NETWORK_ERROR", "Network request failed");
  }
  return new ApiError(0, "UNKNOWN_ERROR", "Unexpected error");
}

export function isTerminalRefreshError(error: unknown): boolean {
  return error instanceof ApiError && TERMINAL_REFRESH_ERROR_CODES.has(error.code);
}

export type RefreshFailureKind = "terminal" | "rate-limited" | "network" | "config" | "unknown";

export function classifyRefreshFailure(error: unknown): RefreshFailureKind {
  if (error instanceof ApiError) {
    if (TERMINAL_REFRESH_ERROR_CODES.has(error.code)) return "terminal";
    if (error.status === 429) return "rate-limited";
    if (error.status === 0) return "network";
    if (error.code === "CORS_ORIGIN_DENIED") return "config";
  }
  return "unknown";
}

/**
 * Single-flight access token refresh.
 *
 * Concurrent callers share one in-flight refresh request: the module-level
 * promise is only created once and reset when it settles. This prevents
 * parallel /auth/refresh calls (and therefore refresh-token reuse, which
 * would revoke the whole token family on the backend).
 */
export function refreshAccessToken(): Promise<AuthSession> {
  if (!refreshPromise) {
    refreshPromise = doRefreshAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function doRefreshAccessToken(): Promise<AuthSession> {
  const response = await authApi.refresh();
  const session: AuthSession = {
    user: response.data.user,
    accessToken: response.data.accessToken,
  };
  useAuthStore.getState().setSession(session.user, session.accessToken);
  return session;
}

/**
 * Request wrapper for protected API endpoints.
 *
 * - Attaches the in-memory access token when available.
 * - If the request is rejected with 401, attempts a single-flight refresh
 *   (shared with any concurrent 401s) and retries the original request at
 *   most once with the new access token.
 * - If the retry also returns 401, the local session is cleared.
 * - Login, register and refresh requests must use `apiFetch`/`authApi`
 *   directly and never go through this interceptor.
 */
export async function authFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const state = useAuthStore.getState();
  const headers = new Headers(init.headers);
  if (state.accessToken !== null) {
    headers.set("Authorization", `Bearer ${state.accessToken}`);
  }
  try {
    return await apiFetch<T>(path, { ...init, headers });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      throw error;
    }
    // The request was unauthorized: recover the session via the refresh
    // cookie (single-flight), then retry the original request once.
    let session: AuthSession;
    try {
      session = await refreshAccessToken();
    } catch (refreshError) {
      if (isTerminalRefreshError(refreshError)) {
        useAuthStore.getState().clearSession();
      }
      throw toApiError(refreshError);
    }
    return await retryWithAuth(path, init, session.accessToken);
  }
}

async function retryWithAuth<T>(path: string, init: RequestInit, accessToken: string): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  try {
    return await apiFetch<T>(path, { ...init, headers });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      // The retried request is unauthorized as well: the session is invalid.
      useAuthStore.getState().clearSession();
    }
    throw error;
  }
}

function reportSessionRestoreError(error: unknown): void {
  if (!(error instanceof ApiError)) return;
  if (error.status === 429) {
    useToastStore.getState().show("Too many refresh attempts. Please try again later.");
  } else if (error.code === "CORS_ORIGIN_DENIED") {
    useToastStore.getState().show(
      "Authentication is unavailable: the API origin is not allowed.",
    );
  } else if (error.status === 0) {
    useToastStore.getState().show("Network error while restoring your session.");
  }
}

/**
 * Restores authentication state on application startup:
 * - if an access token is already in memory, refresh the profile via /auth/me;
 * - otherwise attempt a silent refresh using the HttpOnly cookie.
 * This runs at most once per app load.
 */
export async function initializeSession(): Promise<void> {
  const store = useAuthStore.getState();
  if (store.initialized) return;
  try {
    if (store.accessToken !== null && store.user !== null) {
      try {
        const response = await authApi.me(store.accessToken);
        store.setUser(response.data.user);
      } catch {
        // Keep the in-memory session even if the profile check fails.
      }
    } else {
      try {
        await refreshAccessToken();
      } catch (error) {
        if (classifyRefreshFailure(error) !== "terminal") {
          reportSessionRestoreError(error);
        }
      }
    }
  } finally {
    store.setInitialized(true);
  }
}
