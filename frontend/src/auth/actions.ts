import { authFetch } from "../api/auth-session";
import { useAuthStore } from "../store/auth-store";
import { useToastStore } from "../store/toast-store";

function reportServerFailure(): void {
  useToastStore.getState().show(
    "Signed out on this device. Server-side revocation was not completed.",
  );
}

/**
 * Logs the current user out.
 *
 * Uses the backend logout endpoint (via the authenticated request path, so
 * an expired access token triggers a single refresh + retry). Local
 * authentication state is cleared even if the server is unavailable.
 */
export async function logout(): Promise<void> {
  const state = useAuthStore.getState();
  if (state.accessToken === null) return;
  let failed = false;
  try {
    await authFetch("/auth/logout", { method: "POST" });
  } catch {
    failed = true;
  }
  state.clearSession();
  if (failed) {
    reportServerFailure();
  }
}

/**
 * Revokes every session of the current user via the backend
 * logout-all endpoint, then clears local authentication state.
 */
export async function logoutAll(): Promise<void> {
  const state = useAuthStore.getState();
  if (state.accessToken === null) return;
  let failed = false;
  try {
    await authFetch("/auth/logout-all", { method: "POST" });
  } catch {
    failed = true;
  }
  state.clearSession();
  if (failed) {
    reportServerFailure();
  }
}
