import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { toApiError } from "../hooks";
import { Button, ErrorNotice, Notice, TextField } from "../ui/components";

const PREVIEW = [
  { title: "SQL Fundamentals", state: "done" },
  { title: "Data Visualization Basics", state: "active" },
  { title: "Intermediate SQL and Joins", state: "next" },
] as const;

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
      <aside className="login__aside" aria-hidden="true">
        <p className="shell-brand">SkillQuest</p>
        <div className="login__pitch">
          <p className="login__headline">Know the next step toward the role you want.</p>
          <p className="ui-lede">Rate your skills once. Get a short, ordered list of courses that closes the gap, and
            track it to done.</p>
          <div className="login__preview">
            <div className="ui-spread">
              <span className="ui-label-strong">Data Analyst roadmap</span>
              <span className="ui-card__meta ui-num">40%</span>
            </div>
            <div className="ui-progress"><span style={{ width: "40%" }} /></div>
            <ul className="ui-list">
              {PREVIEW.map((p) => (
                <li key={p.title} className="login__preview-row">
                  <span className={p.state === "done" ? "ui-status is-done" : p.state === "active" ? "ui-status is-active" : "ui-status"}>
                    {p.state === "done" ? "✓" : null}
                  </span>
                  <span>{p.title}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="ui-hint">Course data is provided by your organization.</p>
      </aside>

      <section className="login__main">
        <form className="login__form" onSubmit={submit} noValidate>
          <p className="shell-brand login__brand-sm">SkillQuest</p>
          <h1 className="ui-title" style={{ fontSize: 32, letterSpacing: -0.8 }}>Log in to SkillQuest</h1>
          <p className="ui-muted">Use your work email.</p>
          {params.get("expired") ? <Notice kind="warning">Your session expired. Log in again to continue.</Notice> : null}
          {error && !error.field ? <ErrorNotice error={error} /> : null}
          <TextField label="Email" type="email" autoComplete="username" value={email} required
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
          <p className="ui-hint">Five failed attempts lock the account for 15 minutes.</p>
        </form>
      </section>
    </div>
  );
}
