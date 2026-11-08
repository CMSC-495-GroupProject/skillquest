import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EscalationReason, RecommendationSet, RoleSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage, Loading, Notice } from "../components";
import { toApiError, useDraft, useLoad } from "../hooks";

export function SourceNote({ source }: { source: RecommendationSet["source"] }) {
  if (source === "rule_based")
    return (
      <Notice kind="warning">
        AI ranking was unavailable, so these courses are in rule-based order: the biggest, most important gaps first.
      </Notice>
    );
  if (source === "reviewer") return <Notice>Your reviewer chose these courses.</Notice>;
  return null;
}

export function GapTable({ rec }: { rec: RecommendationSet }) {
  if (!rec.gaps.length) return null;
  return (
    <table className="gaps">
      <caption>Your skill gaps for this role</caption>
      <thead>
        <tr><th scope="col">Skill</th><th scope="col">You</th><th scope="col">Needed</th><th scope="col">Course available</th></tr>
      </thead>
      <tbody>
        {rec.gaps.map((g) => (
          <tr key={g.skill_id}>
            <td>{g.name}</td><td>{g.current}</td><td>{g.required}</td>
            <td>{g.matched ? "Yes" : <strong>No: needs a reviewer</strong>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Feedback({ recId, trainingId }: { recId: string; trainingId: number }) {
  const [sent, setSent] = useState<string | null>(null);
  async function send(event: "helpful" | "not_helpful") {
    await api.post(`/recommendations/${recId}/feedback`, { training_id: trainingId, event });
    setSent(event);
  }
  if (sent) return <span className="muted">Thanks for the feedback.</span>;
  return (
    <span className="feedback">
      <button type="button" className="small" onClick={() => void send("helpful")}>Helpful</button>
      <button type="button" className="small" onClick={() => void send("not_helpful")}>Not helpful</button>
    </span>
  );
}

function AskForReview({ rec }: { rec: RecommendationSet }) {
  const [comment, setComment, clear] = useDraft(`escalate-${rec.recommendation_id}`, "");
  const [open, setOpen] = useState(rec.escalation_suggested);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const reason: EscalationReason = rec.gaps.some((g) => !g.matched)
    ? "no_matching_training"
    : rec.escalation_suggested ? "low_confidence" : "employee_request";

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post(`/recommendations/${rec.recommendation_id}/escalate`, { reason, comment: comment || null });
      clear();
      setDone(true);
    } catch (err) {
      setError(toApiError(err));
    }
  }

  if (done) return <Notice kind="success">Sent to your manager for review. Your roadmap updates when they respond.</Notice>;
  if (!open)
    return <button type="button" className="link" onClick={() => setOpen(true)}>Not right for you? Ask HR to review</button>;
  return (
    <form onSubmit={submit} className="review-request">
      {rec.escalation_suggested && (
        <p><strong>These suggestions may not fully cover your gaps.</strong> A manager or HR reviewer can adjust them.</p>
      )}
      <label htmlFor="comment">Anything the reviewer should know? (optional)</label>
      <textarea id="comment" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      <ErrorMessage error={error} />
      <button type="submit" className="primary">Ask HR to review</button>
    </form>
  );
}

export default function Recommendations() {
  const { me } = useAuth();
  const roles = useLoad(() => api.get<{ roles: RoleSummary[] }>("/roles"), []);
  const [roleId, setRoleId] = useState<number | null>(me?.career_goal_role_id ?? null);
  const [rec, setRec] = useState<RecommendationSet | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!roleId) return;
    setBusy(true);
    setError(null);
    try {
      setRec(await api.post<RecommendationSet>("/recommendations", { employee_id: me!.employee_id, target_role_id: roleId }));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const families = new Map<string, RoleSummary[]>();
  for (const r of roles.data?.roles ?? []) families.set(r.family, [...(families.get(r.family) ?? []), r]);

  return (
    <section className="card">
      <h1>Find your learning path</h1>
      <form onSubmit={submit} className="inline-form">
        <label htmlFor="role">Target role</label>
        <select id="role" value={roleId ?? ""} onChange={(e) => setRoleId(Number(e.target.value) || null)}>
          <option value="">Choose a role</option>
          {[...families.entries()].map(([family, list]) => (
            <optgroup key={family} label={family}>
              {list.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </optgroup>
          ))}
        </select>
        <button type="submit" className="primary" disabled={!roleId || busy}>Get recommendations</button>
      </form>
      {busy && <Loading label="Ranking courses for your gaps (this can take up to 10 seconds)" />}
      <ErrorMessage error={roles.error ?? error} />
      {error?.code === "CONFLICT" && <p><Link to="/assessment">Complete your self-assessment</Link> first.</p>}

      {rec && !busy && (
        <div className="results">
          <SourceNote source={rec.source} />
          {rec.message && <Notice kind={rec.gaps.length ? "warning" : "success"}>{rec.message}</Notice>}
          <GapTable rec={rec} />
          {rec.recommendations.length > 0 && (
            <ol className="courses">
              {rec.recommendations.map((r) => (
                <li key={r.training_id}>
                  <div className="course-title">{r.title}</div>
                  <p>{r.reason}</p>
                  <Feedback recId={rec.recommendation_id} trainingId={r.training_id} />
                </li>
              ))}
            </ol>
          )}
          {rec.gaps.length > 0 && <AskForReview rec={rec} />}
          {rec.recommendations.length > 0 && <p><Link to="/roadmap" className="button">Go to my roadmap</Link></p>}
        </div>
      )}
    </section>
  );
}
