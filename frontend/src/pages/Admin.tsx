import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api/client";
import type { AuditRow, ImportResult, PromptVersion } from "../api/types";
import { ErrorMessage, Loading, Notice } from "../components";
import { toApiError, useLoad } from "../hooks";

function ImportForm() {
  const [kind, setKind] = useState<"skills" | "requirements">("skills");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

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
      setResult(await api.post<ImportResult>("/admin/import", form));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card">
      <h2>Import from the HR system (CSV)</h2>
      <p className="muted">
        Skills need columns <code>employee_id, skill_id, proficiency</code>. Requirements need
        <code> role_id, skill_id, min_proficiency</code>. UTF-8, 1 MB maximum.
      </p>
      <label htmlFor="kind">Data type</label>
      <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as "skills" | "requirements")}>
        <option value="skills">Employee skills</option>
        <option value="requirements">Role requirements</option>
      </select>
      <label htmlFor="file">CSV file</label>
      <input id="file" type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button type="submit" className="primary" disabled={!file || busy}>{busy ? "Importing..." : "Import"}</button>
      <ErrorMessage error={error} />
      {result && (
        <>
          <Notice kind={result.rows_rejected ? "warning" : "success"}>
            Imported {result.rows_imported} rows. Rejected {result.rows_rejected}.
          </Notice>
          {result.errors.length > 0 && (
            <table>
              <thead><tr><th scope="col">Row</th><th scope="col">Problem</th></tr></thead>
              <tbody>{result.errors.map((e) => <tr key={e.row}><td>{e.row}</td><td>{e.message}</td></tr>)}</tbody>
            </table>
          )}
        </>
      )}
    </form>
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

  return (
    <>
      <h1>Administration</h1>
      <ImportForm />
      <section className="card">
        <h2>AI prompt versions</h2>
        <p className="muted">
          New versions are created and evaluated offline with <code>flask prompt-create</code> and
          <code> flask prompt-evaluate</code>. A version goes live only with 80% top-3 accuracy and a passing fairness check.
        </p>
        {data.loading ? <Loading /> : (
          <table>
            <thead>
              <tr><th scope="col">Version</th><th scope="col">Top-3 accuracy</th><th scope="col">Fairness</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {data.data?.prompts.map((p) => (
                <tr key={p.version}>
                  <td>{p.version}</td>
                  <td>{p.top3_accuracy == null ? "Not evaluated" : `${(p.top3_accuracy * 100).toFixed(1)}%`}</td>
                  <td>{p.fairness_passed == null ? "-" : p.fairness_passed ? "Passed" : "Failed"}</td>
                  <td>{p.active ? "Active" : p.approved ? "Approved" : "Draft"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card">
        <h2>Recommendation audit (no personal data)</h2>
        <ErrorMessage error={data.error} />
        {data.data && data.data.audit.length === 0 && <p>No recommendations yet.</p>}
        {data.data && data.data.audit.length > 0 && (
          <table>
            <thead>
              <tr><th scope="col">Role</th><th scope="col">Source</th><th scope="col">Requests</th><th scope="col">Avg gaps</th><th scope="col">Avg confidence</th></tr>
            </thead>
            <tbody>
              {data.data.audit.map((a) => (
                <tr key={`${a.role}-${a.source}`}>
                  <td>{a.role}</td><td>{a.source}</td><td>{a.requests}</td><td>{a.avg_gaps}</td>
                  <td>{a.avg_confidence ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
