import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { toApiError } from "../hooks";
import { Button, ErrorNotice, Notice, ProgressBar, ProgressRing, TextField } from "../ui/components";
import { Logo } from "../ui/Logo";
import { IconArrowRight, IconCheck } from "../ui/icons";

/** Seed accounts from backend/skillquest/seed.py. Shown only in development builds. */
const DEMO = import.meta.env.DEV
  ? [["Employee", "ana@skillquest.test"], ["Manager", "manager@skillquest.test"], ["Admin", "admin@skillquest.test"]]
  : [];
const DEMO_PASSWORD = import.meta.env.DEV ? "SkillQuest495!" : "";

/** A still of the Home page, tilted on the grey stage beside the form: it shows what you are logging in to. Decorative. */
function ProductStill() {
  return (
    <div className="stage-still" aria-hidden="true">
      <div className="stage-win">
        <div className="stage-win__bar">
          <span className="stage-win__dots"><i /><i /><i /></span>
          <Logo size={18} />
          <span className="stage-win__nav"><b>Home</b><span>Roadmap</span><span>Catalog</span><span>Skills</span></span>
        </div>
        <div className="stage-win__body">
          <div className="stage-card stage-next">
            <div className="stage-next__text">
              <span className="stage-lab">Up next · course 4 of 10 · Core skills</span>
              <span className="stage-next__title">Statistics for Analysts</span>
              <span className="stage-next__desc">Sampling, distributions and the tests you will run every week.</span>
              <span className="stage-chips"><span>Statistics 2 → 3</span><span>12 h · Coursera</span></span>
              <span className="stage-btns"><span className="is-ink">Start course</span><span>View roadmap</span></span>
            </div>
            <ProgressRing value={30} size={104} label="Roadmap progress" />
          </div>
          <div className="stage-card">
            <span className="stage-card__title">Courses</span>
            <span className="stage-row is-done"><span><IconCheck size={13} /> SQL Fundamentals</span><span>8 h</span></span>
            <span className="stage-row is-done"><span><IconCheck size={13} /> Spreadsheet Modelling</span><span>6 h</span></span>
            <span className="stage-row is-next"><span><IconArrowRight size={13} /> Statistics for Analysts</span><span>12 h</span></span>
          </div>
          <div className="stage-card stage-gaps">
            <span className="stage-card__title">Skill gaps</span>
            {([["Statistics", "2 → 4", 40], ["Python", "1 → 3", 28], ["Visualisation", "3 → 4", 70]] as const).map(([skill, step, v]) => (
              <span key={skill} className="stage-gap">
                <span className="stage-gap__row"><span>{skill}</span><span>{step}</span></span>
                <ProgressBar value={v} label={skill} />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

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
      <section className="login__side">
        <span className="login__brand"><Logo size={30} /></span>
        <form className="login__form" onSubmit={submit} noValidate>
          <div className="login__head">
            <h1 className="login__title">Welcome back</h1>
            <p className="login__lede">Log in to pick up where you left off.</p>
          </div>
          {params.get("expired") ? <Notice kind="warning">Your session expired. Log in again to continue.</Notice> : null}
          {error && !error.field ? <ErrorNotice error={error} /> : null}
          <TextField label="Work email" type="email" autoComplete="username" value={email} required placeholder="you@company.com"
            error={fieldError("email")} onChange={(e) => setEmail(e.target.value)} />
          <TextField label="Password" type={show ? "text" : "password"} autoComplete="current-password" value={password}
            required error={fieldError("password")} onChange={(e) => setPassword(e.target.value)}
            trailing={
              <Button variant="ghost" size="sm" onClick={() => setShow((s) => !s)} aria-pressed={show}
                aria-label={show ? "Hide password" : "Show password"}>
                {show ? "Hide" : "Show"}
              </Button>
            } />
          <Button type="submit" size="lg" block shine busy={busy} disabled={!email || !password}>
            {busy ? "Logging in..." : <>Log in <IconArrowRight /></>}
          </Button>
          <p className="login__note">Five failed attempts lock the account for 15 minutes.</p>
          {DEMO.length ? (
            <div className="login__demo">
              <span className="login__rule">Try a demo account</span>
              <div className="login__demo-row">
                {DEMO.map(([label, addr]) => (
                  <Button key={addr} size="sm" variant="secondary"
                    onClick={() => { setEmail(addr!); setPassword(DEMO_PASSWORD); setError(null); }}>{label}</Button>
                ))}
              </div>
            </div>
          ) : null}
        </form>
        <p className="login__foot">New here? Your administrator sets up your account.</p>
      </section>

      <section className="login__stage" aria-label="About SkillQuest">
        <div className="login__pitch">
          <p className="ui-eyebrow">Skill development for your team</p>
          <p className="login__headline">Your next role. <span>One course at a time.</span></p>
        </div>
        <ProductStill />
      </section>
    </div>
  );
}
