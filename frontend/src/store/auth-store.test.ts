import { beforeEach, describe, expect, it } from "vitest";
import { useAuthStore } from "./auth-store";
import type { PublicUser } from "../api/types";

const user: PublicUser = {
  id: "u1",
  email: "a@b.co",
  name: "Test User",
  role: "CUSTOMER",
};

describe("auth store", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, accessToken: null, initialized: false });
  });

  it("stores the access token in memory only", () => {
    useAuthStore.getState().setSession(user, "access-token");
    const state = useAuthStore.getState();
    expect(state.user).toEqual(user);
    expect(state.accessToken).toBe("access-token");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("clearSession resets user and access token", () => {
    useAuthStore.getState().setSession(user, "access-token");
    useAuthStore.getState().clearSession();
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
  });

  it("setInitialized toggles the initialized flag", () => {
    expect(useAuthStore.getState().initialized).toBe(false);
    useAuthStore.getState().setInitialized(true);
    expect(useAuthStore.getState().initialized).toBe(true);
  });
});
