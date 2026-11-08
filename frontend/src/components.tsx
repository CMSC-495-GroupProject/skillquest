import type { ReactNode } from "react";
import type { ApiError } from "./api/client";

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
