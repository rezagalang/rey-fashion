import { beforeEach, describe, expect, it } from "vitest";
import { logout, logoutAll } from "./actions";
import { useAuthStore } from "../store/auth-store";
import { useToastStore } from "../store/toast-store";
import type { PublicUser } from "../api/types";
import { installFetchMock, jsonResponse } from "../test/fetch-mock";

const testUser: PublicUser = {
  id: "u1",
  email: "a@b.co",
  name: "Test User",
  role: "CUSTOMER",
};

beforeEach(() => {
  useAuthStore.setState({ user: null, accessToken: null, initialized: false });
  useToastStore.setState({ message: null });
});

describe("logout", () => {
  it("calls the logout endpoint with the bearer token and clears the session", async () => {
    useAuthStore.getState().setSession(testUser, "at-token");
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { message: "Logged out" } }),
    );
    await logout();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/logout");
    expect(mock.calls[0]?.init?.method).toBe("POST");
    expect(new Headers(mock.calls[0]?.init?.headers).get("Authorization")).toBe(
      "Bearer at-token",
    );
    mock.restore();
  });

  it("clears the session even when the server is unavailable", async () => {
    useAuthStore.getState().setSession(testUser, "at-token");
    const mock = installFetchMock(() => {
      throw new TypeError("Failed to fetch");
    });
    await logout();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useToastStore.getState().message).not.toBeNull();
    mock.restore();
  });
});

describe("logoutAll", () => {
  it("calls the logout-all endpoint and clears the session", async () => {
    useAuthStore.getState().setSession(testUser, "at-token");
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { message: "All sessions revoked" } }),
    );
    await logoutAll();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/logout-all");
    mock.restore();
  });
});
