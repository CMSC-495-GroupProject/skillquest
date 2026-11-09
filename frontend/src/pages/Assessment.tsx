import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Confidence, Profile, RoleRequirements, RoleSummary, Skill } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  Button, Card, ErrorNotice, ErrorState, LevelMeter, Notice, Page, PageHeader, PageSkeleton, Skeleton,
} from "../ui/components";
import { IconArrowLeft, IconArrowRight, IconCheck } from "../ui/icons";
import { CanDoPicker, ConfidencePicker } from "../ui/rating";
import { RolePicker } from "../ui/RolePicker";
import { useToast } from "../ui/toast";

type Step = "goal" | "skills" | "review";
interface Draft {
  step: Step;
  roleId: number | null;
  at: number;
  levels: Record<number, number>;
  sure: Record<number, Confidence>;
}

const STEPS: { id: Step; label: string }[] = [
  { id: "goal", label: "Goal" }, { id: "skills", label: "Your skills" }, { id: "review", label: "Your path" },
];

function Stepper({ step, goal }: { step: Step; goal?: string }) {
  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="onboard-steps" aria-label="Getting started">
      {STEPS.map((s, i) => (
        <li key={s.id} className={i < at ? "is-done" : i === at ? "is-on" : undefined} aria-current={i === at ? "step" : undefined}>
          <span aria-hidden="true">{i < at ? <IconCheck size={12} strokeWidth={3} /> : i + 1}</span>
          {i === 0 && goal && i < at ? `Goal: ${goal}` : s.label}
        </li>
      ))}
    </ol>
  );
}

/**
 * First-time setup, goal first: choose the role you want, rate only the skills it needs (one at a time, each level
 * described as something you can do), then see how you compare and go on to your path.
 */
export default function Assessment() {
  const { me, refresh } = useAuth();
  const id = me!.employee_id;
  const navigate = useNavigate();
  const toast = useToast();
  const base = useLoad(async () => {
    const [roles, skills, profile] = await Promise.all([
      api.get<{ roles: RoleSummary[] }>("/roles"),
      api.get<{ skills: Skill[] }>("/skills"),
      api.get<Profile>(`/employees/${id}/profile`),
    ]);
    return { roles: roles.roles, skills: skills.skills, profile };
  }, [id]);
  const [draft, setDraft, clearDraft] = useDraft<Draft>("onboarding", {
    step: "goal", roleId: me?.career_goal_role_id ?? null, at: 0, levels: {}, sure: {},
  });
  const reqs = useLoad(async () => (draft.roleId && draft.step !== "goal"
    ? api.get<RoleRequirements>(`/roles/${draft.roleId}/requirements`) : null), [draft.roleId, draft.step === "goal"]);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const update = (patch: Partial<Draft>) => { setDraft({ ...draft, ...patch }); window.scrollTo?.({ top: 0 }); };

  if (base.loading && !base.data) return <PageSkeleton />;
  if (!base.data) return <Page><PageHeader title="Get started" /><ErrorState error={base.error} onRetry={base.reload} /></Page>;

  const { roles, skills, profile } = base.data;
  const role = roles.find((r) => r.id === draft.roleId);
  const byId = new Map(skills.map((s) => [s.id, s]));
  const mine = new Map(profile.skills.map((s) => [s.skill_id, s]));
  const required = [...(reqs.data?.required_skills ?? [])]
    .sort((a, b) => b.importance - a.importance || a.name.localeCompare(b.name));
  const levelOf = (sid: number): number | undefined => draft.levels[sid] ?? mine.get(sid)?.proficiency;

  async function chooseGoal() {
    if (!draft.roleId) return;
    setError(null);
    setBusy(true);
    try {
      await api.put(`/employees/${id}/career-goal`, { role_id: draft.roleId });
      update({ step: "skills", at: 0 });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setError(null);
    setBusy(true);
    try {
      const answers = required.map((r) => {
        const level = levelOf(r.skill_id) ?? 0;
        return level ? { skill_id: r.skill_id, proficiency: level, confidence: draft.sure[r.skill_id] ?? "fair" }
          : { skill_id: r.skill_id, proficiency: 0 };
      });
      await api.post(`/employees/${id}/assessment`, { answers });
      clearDraft();
      await refresh();
      toast("Skills saved");
      navigate(`/recommendations?role=${draft.roleId}`);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (draft.step === "goal") {
    return (
      <Page>
        <Stepper step="goal" />
        <PageHeader title="Where do you want to go next?" dim="Pick the role you are working toward."
          lede="We only ask about the skills that role needs, so this takes a couple of minutes. You can change it later." />
        <ErrorNotice error={error} />
        <Card>
          <div className="ui-stack" style={{ gap: 18 }}>
            <RolePicker roles={roles} value={draft.roleId} goalId={me?.career_goal_role_id ?? null} currentId={null}
              onChange={(roleId) => setDraft({ ...draft, roleId, levels: {}, sure: {}, at: 0 })} />
            <div className="ui-spread" style={{ borderTop: "1px solid var(--sq-border-soft)", paddingTop: 16 }}>
              <span className="ui-card__meta">{role ? `Goal: ${role.title}` : "Choose a path, then a level."}</span>
              <Button busy={busy} disabled={!draft.roleId} onClick={() => void chooseGoal()}>
                Rate my skills <IconArrowRight />
              </Button>
            </div>
          </div>
        </Card>
      </Page>
    );
  }

  const header = (
    <>
      <Stepper step={draft.step === "review" ? "review" : "skills"} goal={role?.title} />
      <PageHeader title={draft.step === "review" ? "Here is where you stand." : `Rate the ${required.length || ""} skills your goal needs.`}
        dim={draft.step === "review" ? `Next to what ${role?.title ?? "your goal"} needs.` : "About 2 minutes."}
        lede={draft.step === "review" ? undefined
          : "Pick the sentence that sounds most like you today. Not sure? Pick the lower one; a course or a check can raise it later."} />
      <ErrorNotice error={error ?? reqs.error} />
    </>
  );

  if (reqs.loading && !reqs.data) return <Page>{header}<Skeleton height={320} radius={20} /></Page>;

  if (draft.step === "review") {
    return (
      <Page>
        {header}
        <Card label="Your answers">
          <ul className="ui-list onboard-sum">
            {required.map((r) => {
              const have = levelOf(r.skill_id) ?? 0;
              return (
                <li key={r.skill_id}>
                  <span className="onboard-sum__name">{r.name}</span>
                  <LevelMeter have={have} need={r.min_proficiency} label={r.name} />
                  <span className="ui-card__meta ui-num">You {have} · needs {r.min_proficiency}</span>
                </li>
              );
            })}
          </ul>
        </Card>
        <p className="ui-card__meta">
          Levels you give here are marked self-rated until a course, a quick check or your manager confirms them.
          Have other skills? <Link to="/profile">Add them on your profile</Link>.
        </p>
        <div className="ui-spread">
          <Button variant="secondary" onClick={() => update({ step: "skills", at: Math.max(0, required.length - 1) })}>
            <IconArrowLeft />Change an answer
          </Button>
          <Button busy={busy} onClick={() => void save()}>{busy ? "Saving..." : <>Save and see my path <IconArrowRight /></>}</Button>
        </div>
      </Page>
    );
  }

  const at = Math.min(draft.at, Math.max(0, required.length - 1));
  const req = required[at];
  const skill = req ? byId.get(req.skill_id) : undefined;
  const value = req ? levelOf(req.skill_id) : undefined;
  const imported = req ? mine.get(req.skill_id)?.source === "import" : false;
  const last = at === required.length - 1;

  return (
    <Page>
      {header}
      <div className="onboard">
        <nav aria-label="Skills to rate">
          <ul className="onboard-rail">
            {required.map((r, i) => {
              const lvl = levelOf(r.skill_id);
              return (
                <li key={r.skill_id}>
                  <button type="button" className={i === at ? "is-on" : undefined} aria-current={i === at ? "step" : undefined}
                    onClick={() => update({ at: i })}>
                    <span>{r.name}</span>
                    <span className={lvl === undefined ? "onboard-rail__st" : "onboard-rail__st is-set"}>
                      {lvl === undefined ? (i === at ? "Now" : "") : lvl === 0 ? "Not yet" : `Level ${lvl}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="ui-card__meta onboard-rail__foot">
            Have other skills? <Link to="/profile">Add them</Link> any time from your profile.
          </p>
        </nav>

        {req && skill ? (
          <Card label={skill.name}>
            <div className="ui-stack" style={{ gap: 16 }}>
              <div className="ui-spread" style={{ alignItems: "baseline" }}>
                <div>
                  <p className="ui-eyebrow" style={{ margin: 0 }}>Skill {at + 1} of {required.length} · {skill.category}</p>
                  <h2 className="onboard__skill">{skill.name}</h2>
                </div>
                <span className="ui-card__meta">Which is most like you today?</span>
              </div>
              {imported ? (
                <Notice>Your HR record says level {mine.get(req.skill_id)!.proficiency} for {skill.name}. It is selected below; keep it or pick another.</Notice>
              ) : null}
              <CanDoPicker name={`level-${skill.id}`} skill={skill} value={value}
                onChange={(n) => setDraft({ ...draft, levels: { ...draft.levels, [skill.id]: n } })} />
              {value ? (
                <ConfidencePicker value={draft.sure[skill.id] ?? "fair"}
                  onChange={(c) => setDraft({ ...draft, sure: { ...draft.sure, [skill.id]: c } })} />
              ) : null}
              <div className="ui-spread" style={{ borderTop: "1px solid var(--sq-border-soft)", paddingTop: 14 }}>
                <Button variant="secondary" onClick={() => (at === 0 ? update({ step: "goal" }) : update({ at: at - 1 }))}>
                  <IconArrowLeft />Back
                </Button>
                <Button disabled={value === undefined} onClick={() => (last ? update({ step: "review" }) : update({ at: at + 1 }))}>
                  {last ? "Finish" : "Next skill"}<IconArrowRight />
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card><p className="ui-muted">This role has no skill requirements yet. <Link to="/recommendations">Choose another role</Link>.</p></Card>
        )}
      </div>
      <p className="ui-card__meta">The level the role needs stays hidden until you finish, so it does not sway your answers.</p>
    </Page>
  );
}
