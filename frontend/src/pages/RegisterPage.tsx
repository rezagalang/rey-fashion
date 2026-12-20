import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authApi } from "../api/auth-api";
import { ApiError } from "../api/types";
import { useToastStore } from "../store/toast-store";
import { validateRegisterForm } from "../utils/auth-validation";

function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const validationError = validateRegisterForm(email, password, name);
    if (validationError !== null) {
      setError(validationError);
      return;
    }
    setLoading(true);
    try {
      await authApi.register({ email, password, name });
      // Registration does not authenticate the user: the backend only
      // returns the public user. Redirect to the login page.
      useToastStore.getState().show("Registration successful. Please sign in.");
      navigate("/login", { replace: true });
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
        <span>CREATE ACCOUNT</span>
        <h1>Join REY.</h1>
        <p>Register to check out and track your orders.</p>
      </header>
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="form-label" htmlFor="register-email">
          EMAIL
        </label>
        <input
          id="register-email"
          className="form-input"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
        <label className="form-label" htmlFor="register-name">
          NAME
        </label>
        <input
          id="register-name"
          className="form-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Your name"
          autoComplete="name"
        />
        <label className="form-label" htmlFor="register-password">
          PASSWORD
        </label>
        <input
          id="register-password"
          className="form-input"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Min. 8 characters with upper, lower, digit and symbol"
          autoComplete="new-password"
        />
        {error !== null && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary-btn auth-submit" disabled={loading}>
          {loading ? "Creating account..." : "CREATE ACCOUNT"}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </section>
  );
}

export default RegisterPage;
