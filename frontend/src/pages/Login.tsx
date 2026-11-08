import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { toApiError } from "../hooks";
import { Button, ErrorNotice, Notice, TextField } from "../ui/components";

/** Seed accounts from backend/skillquest/seed.py. Shown only in development builds. */
const DEMO = import.meta.env.DEV
  ? [["Employee", "ana@skillquest.test"], ["Manager", "manager@skillquest.test"], ["Admin", "admin@skillquest.test"]]
  : [];
const DEMO_PASSWORD = import.meta.env.DEV ? "SkillQuest495!" : "";

export default function Login() {
  const { me, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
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
      navigate(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(profile), { replace: true });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login__brand">
        <span className="login__mark" aria-hidden="true">SQ</span>
        <p className="shell-brand">SkillQuest</p>
        <p className="ui-card__meta">Learning roadmaps for the role you want next.</p>
      </div>

      <form className="login__card" onSubmit={submit} noValidate>
        <h1 className="login__title">Log in to SkillQuest</h1>
        {params.get("expired") ? <Notice kind="warning">Your session expired. Log in again to continue.</Notice> : null}
        {error && !error.field ? <ErrorNotice error={error} /> : null}
        <TextField label="Email" type="email" autoComplete="username" value={email} required placeholder="you@company.com"
          error={fieldError("email")} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Password" type={show ? "text" : "password"} autoComplete="current-password" value={password}
          required error={fieldError("password")} onChange={(e) => setPassword(e.target.value)}
          trailing={
            <Button variant="ghost" size="sm" onClick={() => setShow((s) => !s)} aria-pressed={show}
              aria-label={show ? "Hide password" : "Show password"}>
              {show ? "Hide" : "Show"}
            </Button>
          } />
        <Button type="submit" size="lg" block busy={busy} disabled={!email || !password}>
          {busy ? "Logging in..." : "Log in"}
        </Button>
      </form>

      <p className="login__foot">Trouble logging in? Contact your administrator. Five failed attempts lock the account for 15 minutes.</p>

      {DEMO.length ? (
        <div className="login__demo">
          <span className="ui-label-strong">Demo accounts (development only)</span>
          <div className="ui-row">
            {DEMO.map(([label, addr]) => (
              <Button key={addr} size="sm" variant="secondary"
                onClick={() => { setEmail(addr!); setPassword(DEMO_PASSWORD); setError(null); }}>{label}</Button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
