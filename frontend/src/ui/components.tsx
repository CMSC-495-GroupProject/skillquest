import {
  useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { Link } from "react-router-dom";
import type { ApiError } from "../api/client";
import { IconAlert, IconCheck, IconInfo, IconLock, IconX } from "./icons";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/* ---------- layout ---------- */

export function Page({ children, label }: { children: ReactNode; label?: string }) {
  return <div className="ui-container ui-page" aria-label={label}>{children}</div>;
}

/** Every page opens the same way: a small label, a large title (optionally with a quieter second half), a lede. */
export function PageHeader({ eyebrow, title, dim, lede, actions }: {
  eyebrow?: ReactNode; title: ReactNode; dim?: ReactNode; lede?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="ui-page-head">
      <div>
        {eyebrow ? <p className="ui-eyebrow">{eyebrow}</p> : null}
        <h1 className="ui-title">{title}{dim ? <> <span className="ui-dim">{dim}</span></> : null}</h1>
        {lede ? <p className="ui-lede">{lede}</p> : null}
      </div>
      {actions ? <div className="ui-row">{actions}</div> : null}
    </header>
  );
}

export function Card({ children, soft, flush, className, as: Tag = "section", label }: {
  children: ReactNode; soft?: boolean; flush?: boolean; className?: string; as?: "section" | "div" | "article";
  label?: string;
}) {
  return (
    <Tag className={cx("ui-card", soft && "ui-card--soft", flush && "ui-card--flush", className)} aria-label={label}>
      {children}
    </Tag>
  );
}

/** A heading over a group of cards, with an optional icon and a note on the right. */
export function SectionHead({ title, icon, meta, id }: { title: ReactNode; icon?: ReactNode; meta?: ReactNode; id?: string }) {
  return (
    <div className="ui-section-head">
      {icon ? <span className="ui-section-head__icon" aria-hidden="true">{icon}</span> : null}
      <h2 className="ui-section-head__title" id={id}>{title}</h2>
      {meta ? <span className="ui-section-head__meta">{meta}</span> : null}
    </div>
  );
}

/** A row of headline numbers in one strip. */
export function Stats({ items, label }: { items: { label: string; value: ReactNode }[]; label: string }) {
  return (
    <dl className="ui-stats" aria-label={label}>
      {items.map((it) => (
        <div key={it.label}><dt>{it.label}</dt><dd className="ui-num">{it.value}</dd></div>
      ))}
    </dl>
  );
}

export function CardHeader({ title, meta, level = 2, id }: {
  title: ReactNode; meta?: ReactNode; level?: 2 | 3; id?: string;
}) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <div className="ui-card__head">
      <H className="ui-card__title" id={id}>{title}</H>
      {meta ? <span className="ui-card__meta">{meta}</span> : null}
    </div>
  );
}

/* ---------- buttons ---------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

function btnClass(variant: Variant, size: Size, block?: boolean, extra?: string) {
  return cx("ui-btn", `ui-btn--${variant}`, size !== "md" && `ui-btn--${size}`, block && "ui-btn--block", extra);
}

export function Button({ variant = "primary", size = "md", block, busy, shine, children, className, disabled, type = "button",
  ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; block?: boolean; busy?: boolean; shine?: boolean }) {
  return (
    <button type={type} className={btnClass(variant, size, block, cx(shine && "ui-btn--shine", className))} disabled={disabled || busy}
      aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="ui-spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({ to, variant = "primary", size = "md", block, children }: {
  to: string; variant?: Variant; size?: Size; block?: boolean; children: ReactNode;
}) {
  return <Link to={to} className={btnClass(variant, size, block)}>{children}</Link>;
}

/* ---------- form fields ---------- */

interface FieldBits { label: ReactNode; hint?: ReactNode; error?: string | null; hideLabel?: boolean }

function useField(error?: string | null, hint?: ReactNode) {
  const id = useId();
  const describedBy = cx(Boolean(hint) && `${id}-hint`, Boolean(error) && `${id}-error`) || undefined;
  return { id, describedBy, invalid: error ? true : undefined };
}

function FieldShell({ id, label, hint, error, hideLabel, children }: FieldBits & { id: string; children: ReactNode }) {
  return (
    <div className="ui-field">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "ui-label"}>{label}</label>
      {children}
      {hint ? <span id={`${id}-hint`} className="ui-hint">{hint}</span> : null}
      {error ? <span id={`${id}-error`} className="ui-error">{error}</span> : null}
    </div>
  );
}

export function TextField({ label, hint, error, hideLabel, trailing, ...rest }:
  FieldBits & InputHTMLAttributes<HTMLInputElement> & { trailing?: ReactNode }) {
  const f = useField(error, hint);
  const input = <input id={f.id} className="ui-input" aria-invalid={f.invalid} aria-describedby={f.describedBy} {...rest} />;
  return (
    <FieldShell id={f.id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      {trailing ? <div className="ui-input-wrap">{input}{trailing}</div> : input}
    </FieldShell>
  );
}

export function SelectField({ label, hint, error, hideLabel, children, ...rest }:
  FieldBits & SelectHTMLAttributes<HTMLSelectElement>) {
  const f = useField(error, hint);
  return (
    <FieldShell id={f.id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <select id={f.id} className="ui-select" aria-invalid={f.invalid} aria-describedby={f.describedBy} {...rest}>
        {children}
      </select>
    </FieldShell>
  );
}

export function TextArea({ label, hint, error, hideLabel, ...rest }:
  FieldBits & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const f = useField(error, hint);
  return (
    <FieldShell id={f.id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <textarea id={f.id} className="ui-textarea" aria-invalid={f.invalid} aria-describedby={f.describedBy} {...rest} />
    </FieldShell>
  );
}

export const LEVEL_NAMES = ["Not rated", "Beginner", "Basic", "Intermediate", "Advanced", "Expert"];

/** None/1-5 segmented radio group. */
export function LevelPicker({ name, label, value, onChange, allowZero = true }: {
  name: string; label: string; value: number; onChange: (level: number) => void; allowZero?: boolean;
}) {
  const levels = allowZero ? [0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5];
  return (
    <fieldset className="ui-seg">
      <legend className="sr-only">{label} level</legend>
      {levels.map((n) => (
        <label key={n} title={LEVEL_NAMES[n]}>
          <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)}
            aria-label={`${n === 0 ? "None" : n}: ${LEVEL_NAMES[n]}`} />
          <span aria-hidden="true">{n === 0 ? "None" : n}</span>
        </label>
      ))}
    </fieldset>
  );
}

/* ---------- chips, notices ---------- */

export type Tone = "neutral" | "strong" | "danger" | "warning" | "success" | "info";

export function Chip({ tone = "neutral", onFill, children }: { tone?: Tone; onFill?: boolean; children: ReactNode }) {
  return <span className={cx("ui-chip", tone !== "neutral" && `ui-chip--${tone}`, onFill && "ui-chip--on-fill")}>{children}</span>;
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warning" | "success" | "danger"; children: ReactNode }) {
  const Icon = kind === "success" ? IconCheck : kind === "info" ? IconInfo : IconAlert;
  return (
    <div className={`ui-notice ui-notice--${kind}`} role={kind === "danger" ? "alert" : "status"}>
      <Icon />
      <div>{children}</div>
    </div>
  );
}

export function ErrorNotice({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <Notice kind="danger">
      {error.message}
      {error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : ""}
      {error.requestId ? <span className="ui-muted"> Reference {error.requestId}.</span> : null}
    </Notice>
  );
}

/* ---------- data viz ---------- */

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="ui-progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

export function ProgressRing({ value, size = 72, label }: { value: number; size?: number; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}
      style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sq-track)" strokeWidth={stroke} />
        <circle className="ui-ring__value" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sq-ink)" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ ["--ring" as string]: `${c}` }} />
      </svg>
      <span className="ui-num" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center",
        justifyContent: "center", fontSize: size > 70 ? 20 : 14, fontWeight: 600, letterSpacing: -0.4 }}>{v}%</span>
    </div>
  );
}

/** Five segments: filled up to `have`, lighter up to `need`. */
export function LevelMeter({ have, need = 0, label, large }: { have: number; need?: number; label: string; large?: boolean }) {
  return (
    <div className={cx("ui-meter", large && "ui-meter--lg")} role="img"
      aria-label={need > have ? `${label}: level ${have} of 5, needs ${need}` : `${label}: level ${have} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= have ? "is-have" : n <= need ? "is-need" : undefined} />)}
    </div>
  );
}

export function MeterLegend() {
  return (
    <div className="ui-legend" aria-hidden="true">
      <span><i />You have</span>
      <span><i className="is-need" />Still needed</span>
    </div>
  );
}

/* ---------- tabs ---------- */

export function Tabs<T extends string>({ value, onChange, items, label }: {
  value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; label: string;
}) {
  return (
    <div className="ui-tabs" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.value} type="button" role="tab" className="ui-tab" aria-selected={value === it.value}
          onClick={() => onChange(it.value)}>
          {it.label}{it.count !== undefined ? <span className="ui-count">{it.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ---------- status, badges ---------- */

export function StatusDot({ status }: { status: "not_started" | "in_progress" | "completed" }) {
  return (
    <span className={cx("ui-status", status === "in_progress" && "is-active", status === "completed" && "is-done")}
      aria-hidden="true">
      {status === "completed" ? <IconCheck size={11} strokeWidth={3} /> : null}
    </span>
  );
}

export function BadgeEmblem({ earned, large }: { earned: boolean; large?: boolean }) {
  return (
    <span className={cx("ui-badge", earned && "is-earned", large && "ui-badge--lg")} aria-hidden="true">
      {earned ? <IconCheck size={large ? 24 : 16} strokeWidth={2.4} /> : <IconLock size={large ? 20 : 14} />}
    </span>
  );
}

/* ---------- loading, empty, errors ---------- */

export function Skeleton({ width = "100%", height = 14, radius }: { width?: number | string; height?: number; radius?: number }) {
  return <span className="ui-skeleton" style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

/** Page-level placeholder shaped like a header plus cards. */
export function PageSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div className="ui-container ui-page" role="status" aria-live="polite">
      <span className="sr-only">{label}...</span>
      <Skeleton width={120} height={13} />
      <Skeleton width="min(420px, 80%)" height={36} radius={10} />
      <Skeleton width="min(560px, 90%)" height={16} />
      <div className="ui-grid" style={{ marginTop: 16 }}>
        <div className="ui-span-8"><Skeleton height={200} radius={20} /></div>
        <div className="ui-span-4"><Skeleton height={200} radius={20} /></div>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: {
  icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="ui-empty">
      {icon ? <span className="ui-empty__icon" aria-hidden="true">{icon}</span> : null}
      <p className="ui-empty__title">{title}</p>
      {children ? <p className="ui-empty__text">{children}</p> : null}
      {action ? <div className="ui-row" style={{ justifyContent: "center", marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError | null; onRetry?: () => void }) {
  return (
    <Card>
      <EmptyState icon={<IconAlert size={22} />} title="We could not load this"
        action={onRetry ? <Button variant="secondary" onClick={onRetry}>Try again</Button> : undefined}>
        {error?.message ?? "Something went wrong."}
        {error?.requestId ? ` Reference ${error.requestId}.` : ""}
      </EmptyState>
    </Card>
  );
}

/* ---------- dialog ---------- */

/** Modal side sheet: opens over the page from the right, closes on Escape, the backdrop or the X. */
export function Sheet({ open, title, eyebrow, onClose, children }: {
  open: boolean; title: ReactNode; eyebrow?: ReactNode; onClose: () => void; children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    } else if (!open && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }
  }, [open]);
  return (
    <dialog ref={ref} className="ui-sheet" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open ? (
        <div className="ui-sheet__body">
          <div className="ui-spread" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
            <div className="ui-stack" style={{ gap: 4 }}>
              {eyebrow ? <p className="ui-eyebrow">{eyebrow}</p> : null}
              <h2 id={titleId} className="ui-dialog__title">{title}</h2>
            </div>
            <Button variant="ghost" size="sm" className="ui-btn--icon" onClick={onClose} aria-label="Close" title="Close">
              <IconX />
            </Button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = "Cancel", danger, busy, onConfirm, onCancel }: {
  open: boolean; title: string; children?: ReactNode; confirmLabel: string; cancelLabel?: string; danger?: boolean;
  busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    } else if (!open && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }
  }, [open]);
  return (
    <dialog ref={ref} className="ui-dialog" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      {open ? (
        <>
          <div className="ui-dialog__body">
            <h2 id={titleId} className="ui-dialog__title">{title}</h2>
            {children ? <div className="ui-muted">{children}</div> : null}
          </div>
          <div className="ui-dialog__actions">
            <Button variant="secondary" onClick={onCancel}>{cancelLabel}</Button>
            <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
