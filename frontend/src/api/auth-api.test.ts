import { afterEach, describe, expect, it, vi } from "vitest";
import { authApi } from "./auth-api";
import { installFetchMock, jsonResponse } from "../test/fetch-mock";

afterEach(() => {
  vi.unstubAllGlobals();
});

const user = { id: "u1", email: "a@b.co", name: "A", role: "CUSTOMER" as const };

describe("authApi", () => {
  it("login posts credentials and returns the access token and user", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { accessToken: "at", user } }),
    );
    const response = await authApi.login({ email: "a@b.co", password: "Passw0rd!" });
    expect(response.data.accessToken).toBe("at");
    expect(response.data.user).toEqual(user);
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/login");
    expect(mock.calls[0]?.init?.method).toBe("POST");
    expect(mock.calls[0]?.init?.body).toBe(
      JSON.stringify({ email: "a@b.co", password: "Passw0rd!" }),
    );
  });

  it("register posts email, password and name", async () => {
    const mock = installFetchMock(() => jsonResponse({ success: true, data: { user } }));
    await authApi.register({ email: "a@b.co", password: "Passw0rd!", name: "A" });
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/register");
    expect(mock.calls[0]?.init?.body).toBe(
      JSON.stringify({ email: "a@b.co", password: "Passw0rd!", name: "A" }),
    );
  });

  it("refresh posts without an authorization header", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { accessToken: "at2", user } }),
    );
    await authApi.refresh();
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/refresh");
    expect(mock.calls[0]?.init?.method).toBe("POST");
    const headers = new Headers(mock.calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBeNull();
  });

  it("me sends the bearer token", async () => {
    const mock = installFetchMock(() => jsonResponse({ success: true, data: { user } }));
    await authApi.me("at");
    const headers = new Headers(mock.calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer at");
  });

  it("logout posts with the bearer token", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { message: "Logged out" } }),
    );
    await authApi.logout("at");
    const headers = new Headers(mock.calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer at");
    expect(mock.calls[0]?.init?.method).toBe("POST");
  });
});
