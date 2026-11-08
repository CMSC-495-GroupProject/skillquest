import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Profile, Skill } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ErrorMessage, LevelPicker, Loading, Notice } from "../components";
import { toApiError, useDraft, useLoad } from "../hooks";

type Levels = Record<number, number>;

function SkillForm({ skills, levels, setLevels }: { skills: Skill[]; levels: Levels; setLevels: (l: Levels) => void }) {
  const groups = new Map<string, Skill[]>();
  for (const s of skills) groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  return (
    <>
      {[...groups.entries()].map(([category, list]) => (
        <section key={category} className="skill-group">
          <h2>{category}</h2>
          {list.map((s) => (
            <div key={s.id} className="skill-row">
              <span className="skill-name">{s.name}</span>
              <LevelPicker name={s.name} value={levels[s.id] ?? 0}
                onChange={(n) => setLevels({ ...levels, [s.id]: n })} />
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function toAnswers(levels: Levels) {
  return Object.entries(levels)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ skill_id: Number(id), proficiency: n }));
}

/** First-time self-assessment: becomes the starting profile. */
export function Assessment() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const skills = useLoad(() => api.get<{ skills: Skill[] }>("/skills"), []);
  const [levels, setLevels, clearDraft] = useDraft<Levels>("assessment", {});
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post(`/employees/${me!.employee_id}/assessment`, { answers: toAnswers(levels) });
      clearDraft();
      await refresh();
      navigate("/recommendations");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (skills.loading) return <Loading />;
  return (
    <form onSubmit={submit} className="card">
      <h1>Skills self-assessment</h1>
      <p className="muted">
        Rate each skill you have from 1 (beginner) to 5 (expert). Leave the rest as None. This becomes your
        starting profile; you can change it any time.
      </p>
      <ErrorMessage error={skills.error ?? error} />
      {skills.data && <SkillForm skills={skills.data.skills} levels={levels} setLevels={setLevels} />}
      <button type="submit" className="primary" disabled={busy || toAnswers(levels).length === 0}>
        {busy ? "Saving..." : "Save my assessment"}
      </button>
    </form>
  );
}

/** Edit current skills later. */
export function ProfilePage() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [skills, profile] = await Promise.all([
      api.get<{ skills: Skill[] }>("/skills"),
      api.get<Profile>(`/employees/${id}/profile`),
    ]);
    return { skills: skills.skills, profile };
  }, [id]);
  const [levels, setLevels, clearDraft] = useDraft<Levels | null>("profile-skills", null);
  const [error, setError] = useState<ApiError | null>(null);
  const [saved, setSaved] = useState(false);

  if (data.loading) return <Loading />;
  if (!data.data) return <ErrorMessage error={data.error} />;
  const current: Levels = levels ?? Object.fromEntries(data.data.profile.skills.map((s) => [s.skill_id, s.proficiency]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api.put<Profile>(`/employees/${id}/skills`, { skills: toAnswers(current) });
      clearDraft();
      setSaved(true);
    } catch (err) {
      setError(toApiError(err));
    }
  }

  return (
    <form onSubmit={submit} className="card">
      <h1>My skills</h1>
      <p className="muted">Completing a course on your roadmap raises these automatically.</p>
      {saved && <Notice kind="success">Skills saved. Get new recommendations to update your roadmap.</Notice>}
      <ErrorMessage error={error} />
      <SkillForm skills={data.data.skills} levels={current} setLevels={(l) => { setSaved(false); setLevels(l); }} />
      <button type="submit" className="primary" disabled={toAnswers(current).length === 0}>Save skills</button>
    </form>
  );
}
