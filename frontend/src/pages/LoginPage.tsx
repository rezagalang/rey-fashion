import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authApi } from "../api/auth-api";
import { ApiError } from "../api/types";
import { useAuthStore } from "../store/auth-store";
import { useToastStore } from "../store/toast-store";
import { validateLoginForm } from "../utils/auth-validation";

interface LocationState {
  from?: { pathname?: string };
}

function getRedirectTarget(state: unknown): string {
  if (state !== null && typeof state === "object") {
    const candidate = (state as LocationState).from;
    if (candidate && typeof candidate === "object" && typeof candidate.pathname === "string") {
      return candidate.pathname;
    }
  }
  return "/";
}

function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((state) => state.setSession);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const validationError = validateLoginForm(email, password);
    if (validationError !== null) {
      setError(validationError);
      return;
    }
    setLoading(true);
    try {
      const response = await authApi.login({ email, password });
      setSession(response.data.user, response.data.accessToken);
      useToastStore.getState().show(`Welcome back, ${response.data.user.name}.`);
      navigate(getRedirectTarget(location.state), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page auth-page">
      <header className="page-head">
        <span>SIGN IN</span>
        <h1>Welcome back</h1>
        <p>Sign in to continue to your bag and checkout.</p>
      </header>
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="form-label" htmlFor="login-email">
          EMAIL
        </label>
        <input
          id="login-email"
          className="form-input"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
        <label className="form-label" htmlFor="login-password">
          PASSWORD
        </label>
        <input
          id="login-password"
          className="form-input"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Your password"
          autoComplete="current-password"
        />
        {error !== null && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary-btn auth-submit" disabled={loading}>
          {loading ? "Signing in..." : "SIGN IN"}
        </button>
      </form>
      <p className="auth-switch">
        New to REY? <Link to="/register">Create an account</Link>
      </p>
    </section>
  );
}

export default LoginPage;
