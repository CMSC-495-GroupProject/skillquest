import { useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Badge, ProgressResult, Roadmap as RoadmapData, Status } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage, Loading, Notice, ProgressBar } from "../components";
import { toApiError, useLoad } from "../hooks";

const MILESTONES = ["Foundations", "Intermediate", "Advanced"];
const STATUS_TEXT: Record<Status, string> = { not_started: "Not started", in_progress: "In progress", completed: "Completed" };

export default function Roadmap() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const roadmap = useLoad(() => api.get<RoadmapData>(`/employees/${id}/roadmap`), [id]);
  const [earned, setEarned] = useState<string[]>([]);
  const [error, setError] = useState<ApiError | null>(null);

  async function update(trainingId: number, status: Exclude<Status, "not_started">) {
    setError(null);
    try {
      const result = await api.post<ProgressResult>(`/employees/${id}/progress`, { training_id: trainingId, status });
      setEarned(result.badges_earned);
      roadmap.reload();
    } catch (err) {
      setError(toApiError(err));
    }
  }

  if (roadmap.loading && !roadmap.data) return <Loading />;
  const data = roadmap.data;
  if (!data) return <ErrorMessage error={roadmap.error} />;
  if (!data.items.length)
    return (
      <section className="card">
        <h1>Your roadmap</h1>
        <p>You do not have a roadmap yet.</p>
        <Link to="/recommendations" className="button">Find courses for a target role</Link>
      </section>
    );

  return (
    <section className="card">
      <h1>Your roadmap</h1>
      <ProgressBar value={data.progress_pct} label="Roadmap progress" />
      {data.updated_by_reviewer && <Notice>Your reviewer updated this roadmap.</Notice>}
      {data.source === "rule_based" && <Notice kind="warning">This roadmap uses rule-based ordering.</Notice>}
      {earned.length > 0 && (
        <Notice kind="success">
          Badge earned: <strong>{earned.join(", ")}</strong>. <Link to="/badges">See your badges</Link>
        </Notice>
      )}
      <ErrorMessage error={error} />
      {MILESTONES.map((m) => {
        const items = data.items.filter((i) => i.milestone === m);
        if (!items.length) return null;
        return (
          <section key={m} className="milestone">
            <h2>{m}</h2>
            <ul className="roadmap-items">
              {items.map((i) => (
                <li key={i.training_id} className={`status-${i.status}`}>
                  <div>
                    <span className="priority">#{i.priority}</span> <strong>{i.title}</strong>
                    <span className="badge-status">{STATUS_TEXT[i.status]}</span>
                    <p className="muted">{i.reason}</p>
                  </div>
                  <div className="actions">
                    {i.status === "not_started" && (
                      <button className="small" onClick={() => void update(i.training_id, "in_progress")}>Start</button>
                    )}
                    {i.status !== "completed" && (
                      <button className="small primary" onClick={() => void update(i.training_id, "completed")}>
                        Mark complete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

export function Badges() {
  const { me } = useAuth();
  const badges = useLoad(() => api.get<{ badges: Badge[] }>(`/employees/${me!.employee_id}/badges`), [me]);
  if (badges.loading) return <Loading />;
  const list = badges.data?.badges ?? [];
  return (
    <section className="card">
      <h1>Your badges</h1>
      <ErrorMessage error={badges.error} />
      {list.length === 0 ? (
        <p>No badges yet. Complete your first course to earn one.</p>
      ) : (
        <ul className="badge-grid">
          {list.map((b) => (
            <li key={b.badge_id} className="badge-card">
              <span className="badge-icon" aria-hidden="true">★</span>
              <strong>{b.name}</strong>
              <span>{b.description}</span>
              <span className="muted">Earned {b.earned_on}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
