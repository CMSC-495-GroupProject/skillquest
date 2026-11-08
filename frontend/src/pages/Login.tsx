import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { toApiError } from "../hooks";
import { Button, ErrorNotice, Notice, TextField } from "../ui/components";
import { Logo } from "../ui/Logo";
import { IconArrowRight, IconAward, IconCompass, IconMap } from "../ui/icons";
import artLight from "../assets/login-art.webp";
import artDark from "../assets/login-art-dark.webp";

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
      <section className="login__show" aria-label="About SkillQuest">
        <span className="login__brand"><Logo size={32} /></span>
        <div className="login__art">
          <img className="login__art-light" src={artLight} alt="" width={1200} height={800} />
          <img className="login__art-dark" src={artDark} alt="" width={1200} height={800} />
        </div>
        <div className="login__pitch">
          <p className="ui-eyebrow">Skill gaps · Roadmaps · Badges</p>
          <p className="login__headline">Your next role. <span>One course at a time.</span></p>
          <p className="login__sub">SkillQuest compares your skills with the role you want, ranks the courses that close the gap, and tracks you to the finish.</p>
          <ul className="login__points">
            <li><IconCompass size={15} />Gaps for any role</li>
            <li><IconMap size={15} />A ranked roadmap</li>
            <li><IconAward size={15} />Badges as you go</li>
          </ul>
        </div>
      </section>

      <div className="login__panel">
        <form className="login__card" onSubmit={submit} noValidate>
          <div className="login__card-head">
            <p className="ui-eyebrow" style={{ margin: 0 }}>Welcome back</p>
            <h1 className="login__title">Log in to SkillQuest</h1>
            <p className="ui-card__meta">Pick up where you left off.</p>
          </div>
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
            {busy ? "Logging in..." : <>Log in <IconArrowRight /></>}
          </Button>
          <p className="login__foot">Trouble logging in? Contact your administrator. Five failed attempts lock the account for 15 minutes.</p>
        </form>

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
    </div>
  );
}
