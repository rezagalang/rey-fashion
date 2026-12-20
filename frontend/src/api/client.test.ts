import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./client";
import { ApiError } from "./types";
import { useAuthStore } from "../store/auth-store";
import { errorResponse, installFetchMock, jsonResponse } from "../test/fetch-mock";

beforeEach(() => {
  useAuthStore.setState({ user: null, accessToken: null, initialized: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("returns parsed data on success", async () => {
    const mock = installFetchMock(() => jsonResponse({ success: true, data: { hello: "world" } }));
    const data = await apiFetch("/test");
    expect(data).toEqual({ success: true, data: { hello: "world" } });
    expect(mock.calls[0]?.url).toBe("/api/v1/test");
    mock.restore();
  });

  it("sends requests same-origin only and sets JSON content type for body requests", async () => {
    const mock = installFetchMock(() => jsonResponse({ success: true, data: null }));
    await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "a@b.co", password: "x" }),
    });
    const init = mock.calls[0]?.init;
    expect(init?.credentials).toBe("same-origin");
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    mock.restore();
  });

  it("does not set Content-Type for body-less requests", async () => {
    const mock = installFetchMock(() => jsonResponse({ success: true, data: null }));
    await apiFetch("/auth/me");
    const init = mock.calls[0]?.init;
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBeNull();
    mock.restore();
  });

  it("maps the backend error envelope to ApiError", async () => {
    const mock = installFetchMock(() =>
      errorResponse(
        { success: false, error: { code: "EMAIL_TAKEN", message: "Email already registered" } },
        409,
      ),
    );
    let caught: unknown;
    try {
      await apiFetch("/auth/register", { method: "POST", body: "{}" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(409);
    expect((caught as ApiError).code).toBe("EMAIL_TAKEN");
    expect((caught as ApiError).message).toBe("Email already registered");
    mock.restore();
  });

  it("maps network failures to ApiError with status 0", async () => {
    const mock = installFetchMock(() => {
      throw new TypeError("Failed to fetch");
    });
    let caught: unknown;
    try {
      await apiFetch("/auth/login", { method: "POST", body: "{}" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(0);
    expect((caught as ApiError).code).toBe("NETWORK_ERROR");
    mock.restore();
  });
});
