import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../../store/auth-store";

interface RequireAuthProps {
  children: ReactNode;
}

/**
 * Guards routes that require an authenticated session.
 * While the app is still restoring the session, nothing is rendered.
 * Once initialization finished, unauthenticated visitors are redirected
 * to /login (with the current location preserved).
 */
export default function RequireAuth({ children }: RequireAuthProps) {
  const initialized = useAuthStore((state) => state.initialized);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (!initialized) return null;
  if (user === null) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
}
