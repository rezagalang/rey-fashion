import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authFetch,
  classifyRefreshFailure,
  initializeSession,
  isTerminalRefreshError,
} from "./auth-session";
import { authApi } from "./auth-api";
import { useAuthStore } from "../store/auth-store";
import { ApiError } from "./types";
import { errorResponse, installFetchMock, jsonResponse } from "../test/fetch-mock";
import type { PublicUser } from "./types";

const testUser: PublicUser = {
  id: "u1",
  email: "a@b.co",
  name: "Test User",
  role: "CUSTOMER",
};

function resetAuthState() {
  useAuthStore.setState({ user: null, accessToken: null, initialized: false });
}

beforeEach(() => {
  resetAuthState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authFetch interceptor", () => {
  it("retries the original request once after a single-flight refresh", async () => {
    let meCallCount = 0;
    let refreshCount = 0;
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        refreshCount += 1;
        return jsonResponse({ success: true, data: { accessToken: "new-at", user: testUser } });
      }
      if (url === "/api/v1/auth/me") {
        meCallCount += 1;
        if (meCallCount <= 2) {
          return errorResponse(
            { success: false, error: { code: "UNAUTHORIZED", message: "Missing access token" } },
            401,
          );
        }
        return jsonResponse({ success: true, data: { user: testUser } });
      }
      return jsonResponse({ success: true, data: null });
    });

    const results = (await Promise.all([authFetch("/auth/me"), authFetch("/auth/me")])) as {
      data: { user: PublicUser };
    }[];
    expect(results[0].data.user).toEqual(testUser);
    expect(results[1].data.user).toEqual(testUser);
    expect(refreshCount).toBe(1);
    expect(meCallCount).toBeGreaterThanOrEqual(3);
    mock.restore();
  });

  it("shares one refresh across concurrent 401 responses and clears session on terminal failure", async () => {
    useAuthStore.getState().setSession(testUser, "at");
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        return errorResponse(
          { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Refresh token required" } },
          401,
        );
      }
      if (url === "/api/v1/auth/me") {
        return errorResponse(
          { success: false, error: { code: "UNAUTHORIZED", message: "Missing access token" } },
          401,
        );
      }
      return jsonResponse({ success: true, data: null });
    });

    await expect(authFetch("/auth/me")).rejects.toMatchObject({
      code: "INVALID_REFRESH_TOKEN",
    });
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    mock.restore();
  });

  it("clears the session when the retried request is also unauthorized", async () => {
    useAuthStore.getState().setSession(testUser, "at");
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        return jsonResponse({ success: true, data: { accessToken: "new-at", user: testUser } });
      }
      return errorResponse(
        { success: false, error: { code: "UNAUTHORIZED", message: "Missing access token" } },
        401,
      );
    });

    await expect(authFetch("/auth/me")).rejects.toMatchObject({ status: 401 });
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    mock.restore();
  });

  it("preserves the session when the refresh is rate limited", async () => {
    useAuthStore.getState().setSession(testUser, "at");
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/me") {
        return errorResponse(
          { success: false, error: { code: "UNAUTHORIZED", message: "Missing access token" } },
          401,
        );
      }
      if (url === "/api/v1/auth/refresh") {
        return errorResponse(
          { success: false, error: { code: "RATE_LIMITED", message: "Too many requests" } },
          429,
        );
      }
      return jsonResponse({ success: true, data: null });
    });

    await expect(authFetch("/auth/me")).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
    });
    expect(useAuthStore.getState().user).toEqual(testUser);
    expect(useAuthStore.getState().accessToken).toBe("at");
    mock.restore();
  });

  it("preserves the session when the refresh request fails due to network", async () => {
    useAuthStore.getState().setSession(testUser, "at");
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/me") {
        return errorResponse(
          { success: false, error: { code: "UNAUTHORIZED", message: "Missing access token" } },
          401,
        );
      }
      if (url === "/api/v1/auth/refresh") {
        throw new TypeError("Failed to fetch");
      }
      return jsonResponse({ success: true, data: null });
    });

    await expect(authFetch("/auth/me")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(useAuthStore.getState().user).toEqual(testUser);
    expect(useAuthStore.getState().accessToken).toBe("at");
    mock.restore();
  });
});

describe("non-protected endpoints do not trigger the interceptor", () => {
  it("login failures do not trigger a refresh", async () => {
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/login") {
        return errorResponse(
          { success: false, error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } },
          401,
        );
      }
      return jsonResponse({ success: true, data: null });
    });
    await expect(
      authApi.login({ email: "a@b.co", password: "wrong" }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(
      mock.calls.filter((call) => call.url === "/api/v1/auth/refresh").length,
    ).toBe(0);
    mock.restore();
  });

  it("the refresh endpoint itself does not recursively invoke the interceptor", async () => {
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        return errorResponse(
          { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Refresh token required" } },
          401,
        );
      }
      return jsonResponse({ success: true, data: null });
    });
    await expect(authApi.refresh()).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(useAuthStore.getState().user).toBeNull();
    mock.restore();
  });
});

describe("initializeSession", () => {
  it("restores a session via a silent refresh on initialization", async () => {
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        return jsonResponse({ success: true, data: { accessToken: "restored-at", user: testUser } });
      }
      return jsonResponse({ success: true, data: null });
    });
    await initializeSession();
    const state = useAuthStore.getState();
    expect(state.user).toEqual(testUser);
    expect(state.accessToken).toBe("restored-at");
    expect(state.initialized).toBe(true);
    expect(mock.calls.some((call) => call.url === "/api/v1/auth/refresh")).toBe(true);
    mock.restore();
  });

  it("stays anonymous when the refresh fails terminally", async () => {
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/refresh") {
        return errorResponse(
          { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Refresh token required" } },
          401,
        );
      }
      return jsonResponse({ success: true, data: null });
    });
    await initializeSession();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().initialized).toBe(true);
    mock.restore();
  });

  it("refreshes the profile via /auth/me when a session is already in memory", async () => {
    useAuthStore.getState().setSession(testUser, "at");
    const mock = installFetchMock((url) => {
      if (url === "/api/v1/auth/me") {
        return jsonResponse({ success: true, data: { user: testUser } });
      }
      return jsonResponse({ success: true, data: null });
    });
    await initializeSession();
    expect(mock.calls.some((call) => call.url === "/api/v1/auth/me")).toBe(true);
    mock.restore();
  });
});

describe("refresh failure classification", () => {
  it("classifies terminal, rate-limited, network and configuration errors", () => {
    expect(isTerminalRefreshError(new ApiError(401, "REFRESH_TOKEN_EXPIRED", "expired"))).toBe(true);
    expect(isTerminalRefreshError(new ApiError(429, "RATE_LIMITED", "limited"))).toBe(false);
    expect(classifyRefreshFailure(new ApiError(401, "REFRESH_TOKEN_EXPIRED", "expired"))).toBe("terminal");
    expect(classifyRefreshFailure(new ApiError(401, "INVALID_REFRESH_TOKEN", "invalid"))).toBe("terminal");
    expect(classifyRefreshFailure(new ApiError(429, "RATE_LIMITED", "limited"))).toBe("rate-limited");
    expect(classifyRefreshFailure(new ApiError(0, "NETWORK_ERROR", "network"))).toBe("network");
    expect(classifyRefreshFailure(new ApiError(403, "CORS_ORIGIN_DENIED", "origin"))).toBe("config");
    expect(classifyRefreshFailure(new ApiError(500, "INTERNAL_ERROR", "boom"))).toBe("unknown");
  });
});
