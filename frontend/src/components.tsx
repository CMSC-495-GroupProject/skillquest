import type { ReactNode } from "react";
import { NavLink, Navigate, Outlet } from "react-router-dom";
import type { ApiError } from "./api/client";
import type { Role } from "./api/types";
import { useAuth } from "./auth/AuthContext";

export function ErrorMessage({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div className="alert alert-error" role="alert">
      {error.message}
      {error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : ""}
      {error.requestId ? <span className="muted"> (request {error.requestId})</span> : null}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "success" | "warning"; children: ReactNode }) {
  return (
    <div className={`alert alert-${kind}`} role="status">
      {children}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <p className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" /> {label}...
    </p>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}
      aria-label={label}>
      <div className="progress-fill" style={{ width: `${value}%` }} />
      <span className="progress-text">{value}%</span>
    </div>
  );
}

const LEVEL_NAMES = ["Not rated", "Beginner", "Basic", "Intermediate", "Advanced", "Expert"];

export function LevelPicker({ name, value, onChange, allowZero = true }: {
  name: string;
  value: number;
  onChange: (level: number) => void;
  allowZero?: boolean;
}) {
  const levels = allowZero ? [0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5];
  return (
    <fieldset className="levels">
      <legend className="sr-only">{name} level</legend>
      {levels.map((n) => (
        <label key={n} className={value === n ? "level selected" : "level"} title={LEVEL_NAMES[n]}>
          <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
          <span>{n === 0 ? "None" : n}</span>
        </label>
      ))}
    </fieldset>
  );
}

const NAV: Record<Role, [string, string][]> = {
  employee: [["/roadmap", "Roadmap"], ["/recommendations", "Find courses"], ["/profile", "My skills"],
    ["/badges", "Badges"]],
  manager: [["/reviews", "Review queue"]],
  admin: [["/admin", "Admin"], ["/reviews", "Review queue"]],
};

export function Layout() {
  const { me, logout } = useAuth();
  return (
    <>
      <header className="topbar">
        <NavLink to="/" className="brand">SkillQuest</NavLink>
        {me && (
          <nav aria-label="Main">
            {NAV[me.role].map(([to, label]) => (
              <NavLink key={to} to={to}>{label}</NavLink>
            ))}
          </nav>
        )}
        {me && (
          <div className="user">
            <span>{me.name}</span>
            <button className="link" onClick={logout}>Log out</button>
          </div>
        )}
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" replace />;
  if (!roles.includes(me.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
