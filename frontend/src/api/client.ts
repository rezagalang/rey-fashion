import { ApiError, API_BASE_PATH, type ApiErrorBody } from "./types";

function toApiError(status: number, body: unknown): ApiError {
  if (body !== null && typeof body === "object" && "error" in body) {
    const candidate = (body as { error?: unknown }).error;
    if (candidate !== null && typeof candidate === "object") {
      const error = candidate as ApiErrorBody;
      if (typeof error.code === "string" && typeof error.message === "string") {
        return new ApiError(status, error.code, error.message, error.details);
      }
    }
  }
  return new ApiError(status, "UNKNOWN_ERROR", "Request failed");
}

function hasRequestBody(init: RequestInit): boolean {
  return typeof init.body === "string" || init.body instanceof FormData || init.body instanceof URLSearchParams;
}

/**
 * Low-level fetch wrapper for the backend API.
 *
 * - Requests are same-origin only: `credentials: "same-origin"` prevents
 *   accidental cross-origin credential (cookie) forwarding.
 * - Error responses are mapped to `ApiError` using the backend envelope
 *   `{ success: false, error: { code, message, details? } }`.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (hasRequestBody(init)) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_PATH}${path}`, {
      ...init,
      credentials: "same-origin",
      headers,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, "NETWORK_ERROR", "Network request failed");
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    throw toApiError(response.status, body);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return body as T;
}
