import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { ErrorMessage, Notice } from "../components";
import { toApiError } from "../hooks";

export default function Login() {
  const { me, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to={homeFor(me)} replace />;

  const fieldError = (field: string) => (error?.field === field ? error.message : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const profile = await login(email.trim(), password);
      const next = params.get("next");
      navigate(next && next.startsWith("/") ? next : homeFor(profile), { replace: true });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <h1>Log in to SkillQuest</h1>
      <p className="muted">Build a learning roadmap toward the role you want next.</p>
      {params.get("expired") && <Notice kind="warning">Your session expired. Log in again to continue.</Notice>}
      {error && !error.field && <ErrorMessage error={error} />}
      <form onSubmit={submit} noValidate>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" value={email} required
          aria-invalid={Boolean(fieldError("email"))} aria-describedby="email-error"
          onChange={(e) => setEmail(e.target.value)} />
        {fieldError("email") && <p id="email-error" className="field-error">{fieldError("email")}</p>}

        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} required
          aria-invalid={Boolean(fieldError("password"))} aria-describedby="password-error"
          onChange={(e) => setPassword(e.target.value)} />
        {fieldError("password") && <p id="password-error" className="field-error">{fieldError("password")}</p>}

        <button type="submit" className="primary" disabled={busy || !email || !password}>
          {busy ? "Logging in..." : "Log in"}
        </button>
      </form>
    </section>
  );
}
