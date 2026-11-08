import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { api, ApiError } from "../api/client";
import type { AuditRow, ImportResult, PromptVersion } from "../api/types";
import { toApiError, useLoad } from "../hooks";
import {
  Button, Card, CardHeader, Chip, EmptyState, ErrorNotice, Notice, Page, PageHeader, SelectField, Skeleton,
} from "../ui/components";
import { IconChart, IconCheck, IconFile, IconUpload, IconX } from "../ui/icons";
import { useToast } from "../ui/toast";
import { shortDate } from "./shared";

const MAX_BYTES = 1024 * 1024;
type Kind = "skills" | "requirements";
const COLUMNS: Record<Kind, string> = {
  skills: "employee_id, skill_id, proficiency",
  requirements: "role_id, skill_id, min_proficiency",
};
const TEMPLATES: Record<Kind, string> = {
  skills: `employee_id,skill_id,proficiency
1,5,3
`,
  requirements: `role_id,skill_id,min_proficiency
2,5,3
`,
};

function downloadTemplate(kind: Kind) {
  const url = URL.createObjectURL(new Blob([TEMPLATES[kind]], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = kind === "skills" ? "employee-skills-template.csv" : "role-requirements-template.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function ImportCard() {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("skills");
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  function pick(f: File | null | undefined) {
    setResult(null);
    setError(null);
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) { setProblem("Choose a .csv file."); setFile(null); return; }
    if (f.size > MAX_BYTES) { setProblem("The file is larger than 1 MB."); setFile(null); return; }
    setProblem(null);
    setFile(f);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDrag(false);
    pick(e.dataTransfer.files?.[0]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append("type", kind);
    form.append("file", file);
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.post<ImportResult>("/admin/import", form);
      setResult(r);
      toast(`Imported ${r.rows_imported} rows`);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="ui-span-7">
      <form onSubmit={submit} className="ui-stack" style={{ gap: 14 }}>
        <CardHeader title="Import from the HR system" meta="CSV, UTF-8, up to 1 MB" />
        <SelectField label="Data type" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="skills">Employee skills</option>
          <option value="requirements">Role requirements</option>
        </SelectField>
        <div className={drag ? "dropzone is-over" : "dropzone"} onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)} onDrop={onDrop}>
          <input ref={input} id="csv-file" type="file" accept=".csv,text/csv" className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])} />
          {file ? (
            <div className="ui-row" style={{ gap: 12, flexWrap: "nowrap", width: "100%" }}>
              <span className="ui-empty__icon" style={{ width: 40, height: 40, margin: 0 }}><IconFile /></span>
              <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <p style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }}>{file.name}</p>
                <p className="ui-card__meta">{(file.size / 1024).toFixed(1)} KB</p>
              </div>
              <Button size="sm" variant="ghost" className="ui-btn--icon" aria-label="Remove file"
                onClick={() => { setFile(null); if (input.current) input.current.value = ""; }}><IconX /></Button>
            </div>
          ) : (
            <>
              <IconUpload size={22} />
              <p><label htmlFor="csv-file" className="ui-link-btn" style={{ cursor: "pointer" }}>Choose a CSV file</label> or drag it here</p>
              <p className="ui-card__meta">Columns: <code>{COLUMNS[kind]}</code></p>
            </>
          )}
        </div>
        {problem ? <p className="ui-error" role="alert">{problem}</p> : null}
        <div className="ui-row">
          <Button type="submit" busy={busy} disabled={!file}>{busy ? "Importing..." : "Import"}</Button>
          <Button variant="ghost" onClick={() => downloadTemplate(kind)}>Download {kind === "skills" ? "skills" : "requirements"} template</Button>
        </div>
        <ErrorNotice error={error} />
        {result ? (
          <>
            <Notice kind={result.rows_rejected ? "warning" : "success"}>
              Imported {result.rows_imported} rows. Rejected {result.rows_rejected}.
            </Notice>
            {result.errors.length ? (
              <div className="ui-table-wrap">
                <table className="ui-table">
                  <thead><tr><th scope="col">Row</th><th scope="col">Problem</th></tr></thead>
                  <tbody>{result.errors.map((e) => <tr key={e.row}><td className="ui-num">{e.row}</td><td>{e.message}</td></tr>)}</tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : null}
      </form>
    </Card>
  );
}

function PromptCard({ p }: { p: PromptVersion }) {
  const pct = p.top3_accuracy == null ? null : p.top3_accuracy * 100;
  return (
    <li className="prompt-row">
      <div className="ui-spread">
        <span className="ui-row"><strong>{p.version}</strong>{p.active ? <Chip tone="success">Active</Chip> : p.approved ? <Chip>Approved</Chip> : <Chip>Draft</Chip>}</span>
        <span className="ui-card__meta">{shortDate(p.created_at)}</span>
      </div>
      <div className="ui-spread">
        <span className="ui-card__meta">Top-3 accuracy</span>
        <span className="ui-num" style={{ fontWeight: 500 }}>{pct == null ? "Not evaluated" : `${pct.toFixed(1)}%`}</span>
      </div>
      {pct != null ? (
        <div className="ui-gapbar" role="img" aria-label={`${pct.toFixed(1)}% against an 80% bar`}>
          <span className="ui-gapbar__have" style={{ width: `${pct}%` }} />
          <span className="ui-gapbar__need" style={{ left: "calc(80% - 1px)" }} />
        </div>
      ) : null}
      <span className="ui-card__meta ui-row" style={{ gap: 4 }}>
        {p.fairness_passed == null ? "Fairness not checked" : p.fairness_passed ? <><IconCheck size={13} />Fairness check passed</> : <><IconX size={13} />Fairness check failed</>}
      </span>
    </li>
  );
}

function AuditChart({ rows }: { rows: AuditRow[] }) {
  const roles = [...new Set(rows.map((r) => r.role))];
  const byRole = roles.map((role) => {
    const list = rows.filter((r) => r.role === role);
    const model = list.filter((r) => r.source === "model").reduce((t, r) => t + r.requests, 0);
    const total = list.reduce((t, r) => t + r.requests, 0);
    return { role, model, other: total - model, total };
  }).sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...byRole.map((r) => r.total));
  return (
    <>
      <ul className="ui-list audit-bars" aria-hidden="true">
        {byRole.map((r) => (
          <li key={r.role}>
            <span className="audit-bars__label">{r.role}</span>
            <span className="audit-bars__track">
              <span style={{ width: `${(r.model / max) * 100}%`, background: "var(--sq-ink)" }} />
              <span style={{ width: `${(r.other / max) * 100}%`, background: "var(--sq-need)" }} />
            </span>
            <span className="ui-num ui-card__meta" style={{ width: 28, textAlign: "right" }}>{r.total}</span>
          </li>
        ))}
      </ul>
      <div className="ui-legend" aria-hidden="true"><span><i />AI ranked</span><span><i className="is-need" />Rule-based or reviewer</span></div>
      <details className="audit-details">
        <summary className="ui-card__meta">Show as a table</summary>
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead><tr><th scope="col">Role</th><th scope="col">Source</th><th scope="col">Requests</th><th scope="col">Avg gaps</th><th scope="col">Avg confidence</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={`${a.role}-${a.source}`}>
                  <td>{a.role}</td><td>{a.source.replace("_", "-")}</td><td className="ui-num">{a.requests}</td>
                  <td className="ui-num">{a.avg_gaps}</td><td className="ui-num">{a.avg_confidence ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default function Admin() {
  const data = useLoad(async () => {
    const [prompts, audit] = await Promise.all([
      api.get<{ versions: PromptVersion[] }>("/admin/prompts"),
      api.get<{ summary: AuditRow[] }>("/admin/audit"),
    ]);
    return { prompts: prompts.versions, audit: audit.summary };
  }, []);
  const audit = data.data?.audit ?? [];
  const requests = audit.reduce((t, r) => t + r.requests, 0);
  const aiShare = requests ? Math.round((audit.filter((r) => r.source === "model").reduce((t, r) => t + r.requests, 0) / requests) * 100) : 0;
  const active = data.data?.prompts.find((p) => p.active);

  return (
    <Page>
      <PageHeader title="Admin" lede="Keep skills and role data current, and check how recommendations are performing." />
      <ErrorNotice error={data.error} />
      <div className="ui-grid">
        <Card soft className="ui-span-4"><span className="ui-card__meta">Recommendations made</span><span className="stat ui-num">{data.data ? requests : "-"}</span></Card>
        <Card soft className="ui-span-4"><span className="ui-card__meta">Ranked by AI</span><span className="stat ui-num">{data.data ? `${aiShare}%` : "-"}</span></Card>
        <Card soft className="ui-span-4"><span className="ui-card__meta">Active prompt</span><span className="stat">{active?.version ?? "None"}</span></Card>

        <ImportCard />

        <Card className="ui-span-5">
          <CardHeader title="AI prompt versions" />
          <p className="ui-card__meta">A version goes live only with 80% top-3 accuracy and a passing fairness check. Create and evaluate
            versions with <code>flask prompt-create</code> and <code>flask prompt-evaluate</code>.</p>
          {data.loading && !data.data ? <Skeleton height={120} radius={14} /> : (
            <ul className="ui-list">{data.data?.prompts.map((p) => <PromptCard key={p.version} p={p} />)}</ul>
          )}
        </Card>

        <Card className="ui-span-12">
          <CardHeader title="Recommendation audit" meta="Totals by role. No personal data." />
          {data.loading && !data.data ? <Skeleton height={160} radius={14} /> : audit.length ? <AuditChart rows={audit} /> : (
            <EmptyState icon={<IconChart size={22} />} title="No recommendations yet">They appear here once employees request them.</EmptyState>
          )}
        </Card>
      </div>
    </Page>
  );
}
