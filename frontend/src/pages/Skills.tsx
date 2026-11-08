import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Profile, Skill, SkillSource } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  Button, Card, CardHeader, Chip, EmptyState, ErrorNotice, ErrorState, LEVEL_NAMES, LevelMeter, LevelPicker, Notice,
  Page, PageHeader, PageSkeleton, ProgressBar,
} from "../ui/components";
import { IconArrowLeft, IconArrowRight, IconEdit, IconLayers } from "../ui/icons";
import { useToast } from "../ui/toast";
import { shortDate } from "./shared";

type Levels = Record<number, number>;

function byCategory(skills: Skill[]): [string, Skill[]][] {
  const groups = new Map<string, Skill[]>();
  for (const s of skills) groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  return [...groups.entries()];
}

function toAnswers(levels: Levels) {
  return Object.entries(levels)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ skill_id: Number(id), proficiency: n }));
}

function RateRows({ skills, levels, setLevels }: { skills: Skill[]; levels: Levels; setLevels: (l: Levels) => void }) {
  return (
    <ul className="ui-list">
      {skills.map((s) => (
        <li key={s.id} className="skill-rate">
          <div>
            <span className="skill-rate__name">{s.name}</span>
            <span className="ui-card__meta"> {LEVEL_NAMES[levels[s.id] ?? 0]}</span>
          </div>
          <LevelPicker name={`skill-${s.id}`} label={s.name} value={levels[s.id] ?? 0}
            onChange={(n) => setLevels({ ...levels, [s.id]: n })} />
        </li>
      ))}
    </ul>
  );
}

/** First-time self-assessment, one skill area per step. Becomes the starting profile. */
export function Assessment() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const skills = useLoad(() => api.get<{ skills: Skill[] }>("/skills"), []);
  const [levels, setLevels, clearDraft] = useDraft<Levels>("assessment", {});
  const [step, setStep, clearStep] = useDraft<number>("assessment-step", 0);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (skills.loading && !skills.data) return <PageSkeleton />;
  if (!skills.data) return <Page><PageHeader title="Skills self-assessment" /><ErrorState error={skills.error} onRetry={skills.reload} /></Page>;

  const groups = byCategory(skills.data.skills);
  const total = groups.length + 1; // last step reviews the answers
  const at = Math.min(step, groups.length);
  const answers = toAnswers(levels);
  const go = (n: number) => { setStep(n); window.scrollTo?.({ top: 0 }); };

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/employees/${me!.employee_id}/assessment`, { answers });
      clearDraft();
      clearStep();
      await refresh();
      toast("Assessment saved");
      navigate("/recommendations");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const reviewing = at === groups.length;
  const group = groups[at];
  return (
    <Page>
      <PageHeader eyebrow={`Step ${at + 1} of ${total}`} title="Skills self-assessment"
        lede="Rate each skill you have from 1 (beginner) to 5 (expert). Leave the rest as None. You can change this any time." />
      <ProgressBar value={((at + 1) / total) * 100} label="Assessment progress" />
      <nav className="assess-steps" aria-label="Assessment steps">
        {groups.map(([cat], i) => (
          <button key={cat} type="button" className={i === at ? "assess-step is-current" : "assess-step"}
            aria-current={i === at ? "step" : undefined} onClick={() => go(i)}>
            {cat}
          </button>
        ))}
        <button type="button" className={reviewing ? "assess-step is-current" : "assess-step"}
          aria-current={reviewing ? "step" : undefined} onClick={() => go(groups.length)}>Review</button>
      </nav>

      <ErrorNotice error={error} />

      {group && !reviewing ? (
        <Card>
          <CardHeader title={group[0]} meta={`${group[1].filter((s) => (levels[s.id] ?? 0) > 0).length} of ${group[1].length} rated`} />
          <RateRows skills={group[1]} levels={levels} setLevels={setLevels} />
        </Card>
      ) : (
        <Card>
          <CardHeader title="Review your answers" meta={`${answers.length} skills rated`} />
          {answers.length ? (
            <ul className="ui-list">
              {skills.data.skills.filter((s) => (levels[s.id] ?? 0) > 0).map((s) => (
                <li key={s.id} className="skill-view">
                  <span>{s.name}</span>
                  <LevelMeter have={levels[s.id]!} label={s.name} />
                  <span className="ui-card__meta">{LEVEL_NAMES[levels[s.id]!]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing rated yet">Go back and rate at least one skill you have.</EmptyState>
          )}
        </Card>
      )}

      <div className="ui-spread">
        <Button variant="secondary" disabled={at === 0} onClick={() => go(at - 1)}><IconArrowLeft />Back</Button>
        {reviewing ? (
          <Button busy={busy} disabled={!answers.length} onClick={() => void submit()}>
            {busy ? "Saving..." : "Save my assessment"}
          </Button>
        ) : (
          <Button onClick={() => go(at + 1)}>{at === groups.length - 1 ? "Review answers" : "Next"}<IconArrowRight /></Button>
        )}
      </div>
    </Page>
  );
}

const SOURCE_TEXT: Record<SkillSource, string> = {
  self: "Self-rated", assessment: "Assessment", import: "Imported", training: "From a course",
};

/** Current skills by area, with where each level came from. Edit mode changes them. */
export function ProfilePage() {
  const { me } = useAuth();
  const toast = useToast();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [skills, profile] = await Promise.all([
      api.get<{ skills: Skill[] }>("/skills"),
      api.get<Profile>(`/employees/${id}/profile`),
    ]);
    return { skills: skills.skills, profile };
  }, [id]);
  const [draft, setDraft, clearDraft] = useDraft<Levels | null>("profile-skills", null);
  const [editing, setEditing] = useState(draft !== null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your skills" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { skills, profile } = data.data;
  const mine = new Map(profile.skills.map((s) => [s.skill_id, s]));
  const stored: Levels = Object.fromEntries(profile.skills.map((s) => [s.skill_id, s.proficiency]));
  const current = draft ?? stored;
  const avg = profile.skills.length
    ? (profile.skills.reduce((t, s) => t + s.proficiency, 0) / profile.skills.length).toFixed(1) : "0";
  const fromCourses = profile.skills.filter((s) => s.source === "training").length;

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await api.put<Profile>(`/employees/${id}/skills`, { skills: toAnswers(current) });
      clearDraft();
      setDraft(null);
      setEditing(false);
      setSaved(true);
      toast("Skills saved");
      data.reload();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    clearDraft();
    setDraft(null);
    setEditing(false);
  }

  return (
    <Page>
      <PageHeader title="Your skills"
        lede="Completing a course on your roadmap raises these automatically."
        actions={editing ? (
          <>
            <Button variant="secondary" onClick={cancel}>Cancel</Button>
            <Button busy={busy} disabled={!toAnswers(current).length} onClick={() => void save()}>Save skills</Button>
          </>
        ) : <Button variant="secondary" onClick={() => { setSaved(false); setEditing(true); }}><IconEdit />Edit skills</Button>} />

      <div className="ui-grid">
        <Card className="ui-span-4" soft><span className="ui-card__meta">Skills rated</span><span className="stat ui-num">{profile.skills.length}</span></Card>
        <Card className="ui-span-4" soft><span className="ui-card__meta">Average level</span><span className="stat ui-num">{avg}</span></Card>
        <Card className="ui-span-4" soft>
          <span className="ui-card__meta">Last assessed</span>
          <span className="stat">{profile.assessed_at ? shortDate(profile.assessed_at) : "Never"}</span>
          {fromCourses ? <span className="ui-card__meta">{fromCourses} raised by courses</span> : null}
        </Card>
      </div>

      {saved ? <Notice kind="success">Skills saved. Get new recommendations to update your roadmap.</Notice> : null}
      <ErrorNotice error={error} />

      {!profile.skills.length && !editing ? (
        <Card>
          <EmptyState icon={<IconLayers size={22} />} title="No skills on your profile"
            action={<Button onClick={() => setEditing(true)}>Rate your skills</Button>}>
            Add the skills you have so we can find your gaps.
          </EmptyState>
        </Card>
      ) : (
        <div className="ui-grid">
          {byCategory(skills).map(([cat, list]) => {
            const shown = editing ? list : list.filter((s) => mine.has(s.id));
            if (!shown.length) return null;
            return (
              <Card key={cat} className="ui-span-6">
                <CardHeader title={cat} meta={`${list.filter((s) => mine.has(s.id)).length} of ${list.length}`} />
                {editing ? (
                  <RateRows skills={shown} levels={current} setLevels={(l) => setDraft(l)} />
                ) : (
                  <ul className="ui-list">
                    {shown.map((s) => {
                      const p = mine.get(s.id)!;
                      return (
                        <li key={s.id} className="skill-view">
                          <span>{s.name}</span>
                          <LevelMeter have={p.proficiency} label={s.name} />
                          <Chip tone={p.source === "training" ? "success" : "neutral"}>{SOURCE_TEXT[p.source]}</Chip>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </Page>
  );
}
