import { useState, type FormEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { homeFor, useAuth } from "../auth/AuthContext";
import { toApiError } from "../hooks";
import { Button, ErrorNotice, Notice, TextField } from "../ui/components";
import { IconAward, IconCompass, IconInfo, IconMap } from "../ui/icons";

/** Seed accounts from backend/skillquest/seed.py. Shown only in development builds. */
const DEMO = import.meta.env.DEV
  ? [["Employee", "ana@skillquest.test"], ["Manager", "manager@skillquest.test"], ["Admin", "admin@skillquest.test"]]
  : [];
const DEMO_PASSWORD = import.meta.env.DEV ? "SkillQuest495!" : "";

/** The quest: a path climbing through five levels to a flag, with the app's own pieces floating beside it. */
function QuestArt() {
  const steps: [number, number][] = [[48, 262], [138, 214], [214, 168], [278, 112], [352, 70]];
  return (
    <svg className="login-art" viewBox="0 0 420 320" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sq-path" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#6d8dff" />
          <stop offset="1" stopColor="#c08bff" />
        </linearGradient>
        <radialGradient id="sq-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#8fa8ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#8fa8ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="352" cy="70" r="70" fill="url(#sq-glow)" />
      <path d="M48 262 C 96 262, 96 214, 138 214 S 186 170, 214 168 S 260 120, 278 112 S 330 74, 352 70"
        fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="14" strokeLinecap="round" />
      <path d="M48 262 C 96 262, 96 214, 138 214 S 186 170, 214 168 S 260 120, 278 112 S 330 74, 352 70"
        fill="none" stroke="url(#sq-path)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 9" className="login-art__trail" />
      {steps.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={i < 3 ? 13 : 12} fill={i < 3 ? "#ffffff" : "rgba(255,255,255,0.08)"}
            stroke={i < 3 ? "none" : "rgba(255,255,255,0.35)"} strokeWidth="1.5" />
          <text x={x} y={y + 4.5} textAnchor="middle" fontSize="12" fontWeight="700" fill={i < 3 ? "#151830" : "rgba(255,255,255,0.75)"}>{i + 1}</text>
        </g>
      ))}
      <g transform="translate(352 70)">
        <path d="M0 -14 V -46" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        <path d="M0 -46 L 22 -39 L 0 -32 Z" fill="#c08bff" />
      </g>
      {/* a skill card */}
      <g transform="translate(18 92)"><g className="login-art__float">
        <rect width="150" height="64" rx="14" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.16)" />
        <text x="14" y="24" fontSize="12" fontWeight="600" fill="#ffffff">SQL</text>
        <text x="136" y="24" fontSize="11" textAnchor="end" fill="rgba(255,255,255,0.6)">Level 3 of 5</text>
        {[0, 1, 2, 3, 4].map((n) => (
          <rect key={n} x={14 + n * 25} y="38" width="21" height="7" rx="3.5" fill={n < 3 ? "#8fa8ff" : "rgba(255,255,255,0.18)"} />
        ))}
      </g></g>
      {/* roadmap progress */}
      <g transform="translate(250 196)"><g className="login-art__float login-art__float--slow">
        <rect width="150" height="78" rx="14" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.16)" />
        <circle cx="38" cy="39" r="20" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="6" />
        <circle cx="38" cy="39" r="20" fill="none" stroke="#c08bff" strokeWidth="6" strokeLinecap="round"
          strokeDasharray="125.7" strokeDashoffset="42.7" transform="rotate(-90 38 39)" />
        <text x="38" y="43" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">66%</text>
        <text x="70" y="34" fontSize="12" fontWeight="600" fill="#ffffff">Roadmap</text>
        <text x="70" y="51" fontSize="11" fill="rgba(255,255,255,0.6)">4 of 6 done</text>
      </g></g>
      {/* a badge */}
      <g transform="translate(160 6)"><g className="login-art__float">
        <rect width="118" height="40" rx="20" fill="rgba(255,255,255,0.09)" stroke="rgba(255,255,255,0.16)" />
        <circle cx="20" cy="20" r="12" fill="#ffffff" />
        <path d="M14.5 20.5 l3.5 3.5 7 -8" fill="none" stroke="#151830" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="40" y="24.5" fontSize="11.5" fontWeight="600" fill="#ffffff">Badge earned</text>
      </g></g>
    </svg>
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
      <section className="login__scene" aria-label="About SkillQuest">
        <div className="login__brand">
          <span className="login__mark" aria-hidden="true">SQ</span>
          <span className="login__name">SkillQuest</span>
        </div>
        <div className="login__pitch">
          <p className="login__headline">Your next role,<br />one course at a time.</p>
          <p className="login__sub">See the gap between your skills and the role you want, get a ranked roadmap, and earn badges as you close it.</p>
        </div>
        <QuestArt />
        <ul className="login__points">
          <li><IconCompass size={16} />Skill gaps for any role</li>
          <li><IconMap size={16} />A roadmap ranked for you</li>
          <li><IconAward size={16} />Badges as you progress</li>
        </ul>
      </section>

      <div className="login__panel">
        <form className="login__card" onSubmit={submit} noValidate>
          <div className="login__card-head">
            <span className="login__mark login__mark--small" aria-hidden="true">SQ</span>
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
            {busy ? "Logging in..." : "Log in"}
          </Button>
          <p className="login__foot"><IconInfo size={12} /> Trouble logging in? Contact your administrator. Five failed attempts lock the account for 15 minutes.</p>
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
