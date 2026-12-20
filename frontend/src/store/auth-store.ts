import { create } from "zustand";
import type { PublicUser } from "../api/types";

interface AuthState {
  user: PublicUser | null;
  accessToken: string | null;
  initialized: boolean;
  setSession: (user: PublicUser, accessToken: string) => void;
  setUser: (user: PublicUser) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
}

/**
 * Authentication state.
 *
 * The access token lives in memory only (the store is not persisted).
 * The refresh token never reaches JavaScript: it is stored in the
 * HttpOnly cookie set by the backend.
 */
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  initialized: false,
  setSession: (user, accessToken) => set({ user, accessToken }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ user: null, accessToken: null }),
  setInitialized: (initialized) => set({ initialized }),
}));
