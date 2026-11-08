import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Badge, BadgeInfo, Profile, Roadmap, RoleRequirements, RoleSummary, Skill, SkillSource } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, Chip, EmptyState, ErrorNotice, ErrorState, LEVEL_NAMES, LevelMeter,
  LevelPicker, MeterLegend, Page, PageHeader, PageSkeleton, ProgressBar,
} from "../ui/components";
import { IconArrowLeft, IconArrowRight, IconEdit, IconLayers } from "../ui/icons";
import { useToast } from "../ui/toast";
import { MILESTONES, shortDate } from "./shared";

type Levels = Record<number, number>;

const LEVEL_GUIDE = [
  [1, "Beginner", "Know the basics; need guidance"],
  [2, "Basic", "Do simple tasks with some help"],
  [3, "Intermediate", "Work on your own"],
  [4, "Advanced", "Handle complex work and help others"],
  [5, "Expert", "The go-to person others ask"],
] as const;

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
      <ul className="level-guide" aria-label="What the levels mean">
        {LEVEL_GUIDE.map(([n, name, text]) => (
          <li key={n}><strong>{n} {name}</strong><span>{text}</span></li>
        ))}
      </ul>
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

type BadgeProgress = { value: number; max: number; text: string };

/** How close a locked badge is, from the current roadmap. */
function badgeProgress(code: BadgeInfo["code"], roadmap: Roadmap | null): BadgeProgress | null {
  const items = roadmap?.items ?? [];
  if (!items.length) return null;
  const done = items.filter((i) => i.status === "completed").length;
  if (code === "first_course") return { value: Math.min(done, 1), max: 1, text: "Complete any course" };
  if (code === "five_courses") return { value: Math.min(done, 5), max: 5, text: `${Math.min(done, 5)} of 5 courses` };
  if (code === "roadmap_complete") return { value: done, max: items.length, text: `${done} of ${items.length} roadmap courses` };
  const best = MILESTONES.map((m) => {
    const list = items.filter((i) => i.milestone === m);
    return { m, total: list.length, done: list.filter((i) => i.status === "completed").length };
  }).filter((x) => x.total).sort((a, b) => b.done / b.total - a.done / a.total)[0];
  return best ? { value: best.done, max: best.total, text: `${best.m}: ${best.done} of ${best.total}` } : null;
}

/** Skills, what the target role needs, and badges in one place. Edit mode changes skill levels. */
export function ProfilePage() {
  const { me } = useAuth();
  const toast = useToast();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [skills, profile, mine, catalog, roadmap, roles] = await Promise.all([
      api.get<{ skills: Skill[] }>("/skills"),
      api.get<Profile>(`/employees/${id}/profile`),
      api.get<{ badges: Badge[] }>(`/employees/${id}/badges`),
      api.get<{ badges: BadgeInfo[] }>("/badges"),
      api.get<Roadmap>(`/employees/${id}/roadmap`).catch(() => null),
      api.get<{ roles: RoleSummary[] }>("/roles").catch(() => ({ roles: [] as RoleSummary[] })),
    ]);
    const target = roadmap?.target_role_id ?? profile.career_goal_role_id;
    const reqs = target ? await api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null) : null;
    return { skills: skills.skills, profile, mine: mine.badges, catalog: catalog.badges, roadmap, reqs,
      role: roles.roles.find((r) => r.id === target) ?? null };
  }, [id]);
  const [draft, setDraft, clearDraft] = useDraft<Levels | null>("profile-skills", null);
  const [editing, setEditing] = useState(draft !== null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data.data && window.location.hash === "#achievements") document.getElementById("achievements")?.scrollIntoView?.();
  }, [data.data]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your profile" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { skills, profile, mine, catalog, roadmap, reqs, role } = data.data;
  const have = new Map(profile.skills.map((s) => [s.skill_id, s]));
  const need = new Map((reqs?.required_skills ?? []).map((r) => [r.skill_id, r.min_proficiency]));
  const stored: Levels = Object.fromEntries(profile.skills.map((s) => [s.skill_id, s.proficiency]));
  const current = draft ?? stored;
  const earned = new Map(mine.map((b) => [b.badge_id, b]));
  const done = (roadmap?.items ?? []).filter((i) => i.status === "completed").length;
  const met = [...need.entries()].filter(([sid, lvl]) => (have.get(sid)?.proficiency ?? 0) >= lvl).length;

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await api.put<Profile>(`/employees/${id}/skills`, { skills: toAnswers(current) });
      clearDraft();
      setDraft(null);
      setEditing(false);
      toast("Skills saved. Get new recommendations to update your roadmap.");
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
      <PageHeader eyebrow={role ? `Working toward ${role.title}` : undefined} title="Your profile"
        lede="Your skills, what your target role needs, and the badges you have earned." />

      <div className="profile-stats">
        <div><span className="stat ui-num">{profile.skills.length}</span><span className="ui-card__meta">skills rated</span></div>
        <div><span className="stat ui-num">{need.size ? `${met}/${need.size}` : "-"}</span><span className="ui-card__meta">role needs met</span></div>
        <div><span className="stat ui-num">{done}</span><span className="ui-card__meta">roadmap courses done</span></div>
        <div><span className="stat ui-num">{earned.size}/{catalog.length}</span><span className="ui-card__meta">badges</span></div>
      </div>

      <ErrorNotice error={error} />

      <div className="ui-grid" style={{ alignItems: "start" }}>
        <Card className="ui-span-8" label="Skills">
          <div className="ui-spread">
            <CardHeader title="Skills" meta={profile.assessed_at ? `Assessed ${shortDate(profile.assessed_at)}` : undefined} />
            {editing ? (
              <span className="ui-row">
                <Button size="sm" variant="secondary" onClick={cancel}>Cancel</Button>
                <Button size="sm" busy={busy} disabled={!toAnswers(current).length} onClick={() => void save()}>Save skills</Button>
              </span>
            ) : <Button size="sm" variant="secondary" onClick={() => setEditing(true)}><IconEdit size={14} />Edit skills</Button>}
          </div>
          {!profile.skills.length && !editing ? (
            <EmptyState icon={<IconLayers size={22} />} title="No skills on your profile"
              action={<Button onClick={() => setEditing(true)}>Rate your skills</Button>}>
              Add the skills you have so we can find your gaps.
            </EmptyState>
          ) : (
            <>
              {byCategory(skills).map(([cat, list]) => {
                const shown = editing ? list : list.filter((s) => have.has(s.id) || need.has(s.id));
                if (!shown.length) return null;
                return (
                  <section key={cat} className="profile-area">
                    <h3 className="ui-label-strong">{cat}</h3>
                    {editing ? (
                      <RateRows skills={shown} levels={current} setLevels={(l) => setDraft(l)} />
                    ) : (
                      <ul className="ui-list">
                        {shown.map((s) => {
                          const p = have.get(s.id);
                          const req = need.get(s.id) ?? 0;
                          return (
                            <li key={s.id} className="skill-view">
                              <span>{s.name}{req ? <span className="ui-card__meta"> · needs {req}</span> : null}</span>
                              <LevelMeter have={p?.proficiency ?? 0} need={req} label={s.name} />
                              <span className="ui-card__meta skill-view__src">
                                {p ? (p.source === "training" ? <Chip tone="success">From a course</Chip> : SOURCE_TEXT[p.source]) : "Not rated"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
              {!editing ? <MeterLegend /> : null}
            </>
          )}
        </Card>

        <Card className="ui-span-4" label="Achievements">
          <div id="achievements">
            <CardHeader title="Achievements" meta={`${earned.size} of ${catalog.length}`} />
          </div>
          <ul className="ui-list">
            {catalog.map((b) => {
              const got = earned.get(b.badge_id);
              const prog = got ? null : badgeProgress(b.code, roadmap);
              return (
                <li key={b.badge_id} className="badge-row">
                  <BadgeEmblem earned={Boolean(got)} />
                  <div className="badge-row__body">
                    <span className="badge-row__name">{b.name}</span>
                    <span className="ui-card__meta">{got ? `Earned ${shortDate(got.earned_on)}` : prog ? prog.text : b.description}</span>
                    {prog ? <ProgressBar value={(prog.value / prog.max) * 100} label={`${b.name} progress`} /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {!roadmap?.items.length ? <ButtonLink to="/recommendations" size="sm" variant="secondary">Start a roadmap to earn badges</ButtonLink> : null}
        </Card>
      </div>
    </Page>
  );
}
