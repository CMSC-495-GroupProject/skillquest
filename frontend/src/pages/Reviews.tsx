import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EscalationDetail, EscalationPage, TrainingSummary } from "../api/types";
import { ErrorMessage, Loading, Notice } from "../components";
import { toApiError, useDraft, useLoad } from "../hooks";
import { GapTable, SourceNote } from "./Recommendations";

const REASONS = {
  low_confidence: "Low confidence",
  no_matching_training: "No matching course",
  employee_request: "Employee request",
} as const;

export function ReviewQueue() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [page, setPage] = useState(1);
  const queue = useLoad(() => api.get<EscalationPage>(`/escalations?status=${status}&page=${page}&page_size=20`),
    [status, page]);
  const pages = queue.data ? Math.max(1, Math.ceil(queue.data.total / queue.data.page_size)) : 1;
  return (
    <section className="card">
      <h1>Review queue</h1>
      <div className="tabs" role="tablist">
        {(["open", "resolved"] as const).map((s) => (
          <button key={s} role="tab" aria-selected={status === s} className={status === s ? "tab active" : "tab"}
            onClick={() => { setStatus(s); setPage(1); }}>
            {s === "open" ? "Open" : "Resolved"}
          </button>
        ))}
      </div>
      <ErrorMessage error={queue.error} />
      {queue.loading ? <Loading /> : queue.data && queue.data.items.length === 0 ? (
        <p>No {status} reviews.</p>
      ) : (
        <table>
          <thead><tr><th scope="col">Employee</th><th scope="col">Reason</th><th scope="col">Requested</th><th scope="col" /></tr></thead>
          <tbody>
            {queue.data?.items.map((e) => (
              <tr key={e.escalation_id}>
                <td>{e.employee_name}</td>
                <td>{REASONS[e.reason]}</td>
                <td>{e.created_at.slice(0, 10)}</td>
                <td><Link to={`/reviews/${e.escalation_id}`}>{status === "open" ? "Review" : "View"}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <div className="pager">
          <button className="small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}

export function ReviewDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useLoad(async () => {
    const [detail, catalog] = await Promise.all([
      api.get<EscalationDetail>(`/escalations/${id}`),
      api.get<{ training: TrainingSummary[] }>("/training"),
    ]);
    return { detail, catalog: catalog.training };
  }, [id]);
  const [chosen, setChosen, clearChosen] = useDraft<number[]>(`review-${id}-courses`, []);
  const [note, setNote, clearNote] = useDraft(`review-${id}-note`, "");
  const [error, setError] = useState<ApiError | null>(null);

  if (data.loading) return <Loading />;
  if (!data.data) return <ErrorMessage error={data.error} />;
  const { detail, catalog } = data.data;
  const rec = detail.recommendation;

  async function resolve(decision: "approve" | "replace", e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    try {
      await api.put(`/escalations/${id}`, decision === "approve"
        ? { decision, note: note || null }
        : { decision, training_ids: chosen, note: note || null });
      clearChosen();
      clearNote();
      navigate("/reviews");
    } catch (err) {
      setError(toApiError(err));
    }
  }

  function toggle(trainingId: number) {
    setChosen(chosen.includes(trainingId) ? chosen.filter((t) => t !== trainingId)
      : chosen.length < 10 ? [...chosen, trainingId] : chosen);
  }

  return (
    <section className="card">
      <p><Link to="/reviews">Back to queue</Link></p>
      <h1>Review for {detail.employee_name}</h1>
      <p><strong>Reason:</strong> {REASONS[detail.reason]}</p>
      {detail.comment && <blockquote>{detail.comment}</blockquote>}
      <SourceNote source={rec.source} />
      <div className="two-col">
        <GapTable rec={rec} />
        <div>
          <h2>Suggested courses</h2>
          <ol>{rec.recommendations.map((r) => <li key={r.training_id}><strong>{r.title}</strong>: {r.reason}</li>)}</ol>
        </div>
      </div>
      <ErrorMessage error={error} />
      {detail.status === "resolved" ? (
        <Notice kind="success">Resolved ({detail.decision}) on {detail.resolved_at?.slice(0, 10)}.</Notice>
      ) : (
        <form onSubmit={(e) => void resolve("replace", e)}>
          <label htmlFor="note">Note to the employee (optional, shown as the reason)</label>
          <textarea id="note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="actions">
            <button type="button" className="primary" onClick={() => void resolve("approve")}>Approve suggestions</button>
          </div>
          <fieldset className="catalog-picker">
            <legend>Or replace with these courses, in the order you select them (up to 10)</legend>
            {catalog.map((t) => (
              <label key={t.training_id} className="check">
                <input type="checkbox" checked={chosen.includes(t.training_id)} onChange={() => toggle(t.training_id)} />
                {chosen.includes(t.training_id) && <span className="order">{chosen.indexOf(t.training_id) + 1}</span>}
                {t.title} <span className="muted">level {t.level}, {t.hours} h</span>
              </label>
            ))}
          </fieldset>
          <button type="submit" disabled={chosen.length === 0}>Replace with {chosen.length} selected</button>
        </form>
      )}
    </section>
  );
}
