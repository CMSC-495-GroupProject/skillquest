import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EscalationReason, Profile, RecommendationSet, Roadmap, RoleRequirements, RoleSummary, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  Button, ButtonLink, Card, CardHeader, Chip, ConfirmDialog, ErrorNotice, LevelMeter, Notice, Page, PageHeader, ProgressBar,
  Skeleton, TextArea,
} from "../ui/components";
import {
  IconArrowRight, IconBriefcase, IconChart, IconCheck, IconCode, IconLayers, IconLock, IconServer, IconThumbDown, IconThumbUp,
  IconUsers,
} from "../ui/icons";
import { useToast } from "../ui/toast";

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

/** Each gap as a bar: filled to the current level, a tick at the level the role needs. */
export function GapChart({ rec }: { rec: RecommendationSet }) {
  if (!rec.gaps.length) return null;
  return (
    <ul className="ui-list gap-chart" aria-label="Your skill gaps for this role">
      {rec.gaps.map((g) => (
        <li key={g.skill_id}>
          <div className="ui-spread">
            <span>{g.name}</span>
            <span className="ui-card__meta ui-num">You {g.current} · Needed {g.required}</span>
          </div>
          <div className="ui-gapbar" role="img" aria-label={`${g.name}: you have ${g.current}, the role needs ${g.required}`}>
            <span className="ui-gapbar__have" style={{ width: `${(g.current / 5) * 100}%` }} />
            <span className="ui-gapbar__need" style={{ left: `calc(${(g.required / 5) * 100}% - 1px)` }} />
          </div>
          {!g.matched ? <Chip tone="warning">No: needs a reviewer</Chip> : null}
        </li>
      ))}
    </ul>
  );
}

function Feedback({ recId, trainingId }: { recId: string; trainingId: number }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send(event: "helpful" | "not_helpful") {
    setBusy(true);
    try {
      await api.post(`/recommendations/${recId}/feedback`, { training_id: trainingId, event });
      setSent(true);
    } finally {
      setBusy(false);
    }
  }
  if (sent) return <span className="ui-card__meta ui-row"><IconCheck size={13} />Thanks for the feedback</span>;
  return (
    <span className="ui-row" style={{ gap: 4 }}>
      <span className="ui-card__meta" style={{ marginRight: 4 }}>Useful?</span>
      <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={busy} onClick={() => void send("helpful")}
        aria-label="Helpful" title="Helpful"><IconThumbUp /></Button>
      <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={busy} onClick={() => void send("not_helpful")}
        aria-label="Not helpful" title="Not helpful"><IconThumbDown /></Button>
    </span>
  );
}

function AskForReview({ rec }: { rec: RecommendationSet }) {
  const toast = useToast();
  const [comment, setComment, clear] = useDraft(`escalate-${rec.recommendation_id}`, "");
  const [open, setOpen] = useState(rec.escalation_suggested);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const reason: EscalationReason = rec.gaps.some((g) => !g.matched)
    ? "no_matching_training"
    : rec.escalation_suggested ? "low_confidence" : "employee_request";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/recommendations/${rec.recommendation_id}/escalate`, { reason, comment: comment || null });
      clear();
      setDone(true);
      toast("Sent for review");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) return <Notice kind="success">Sent to your manager for review. Your roadmap updates when they respond.</Notice>;
  if (!open)
    return <p className="ui-card__meta">Not right for you? <button type="button" className="ui-link-btn" onClick={() => setOpen(true)}>Ask HR to review</button></p>;
  return (
    <Card soft>
      <form onSubmit={submit} className="ui-stack" style={{ gap: 12 }}>
        <CardHeader title="Ask for a review" />
        {rec.escalation_suggested ? (
          <p className="ui-muted">These suggestions may not fully cover your gaps. A manager or HR reviewer can adjust them.</p>
        ) : null}
        <TextArea label="Anything the reviewer should know? (optional)" maxLength={500} value={comment}
          hint={`${comment.length}/500`} onChange={(e) => setComment(e.target.value)} />
        <ErrorNotice error={error} />
        <div><Button type="submit" busy={busy}>Ask HR to review</Button></div>
      </form>
    </Card>
  );
}

function ResultsSkeleton() {
  return (
    <div className="ui-grid" role="status" aria-live="polite">
      <span className="sr-only">Ranking courses for your gaps. This can take up to 10 seconds.</span>
      <div className="ui-span-5"><Skeleton height={260} radius={20} /></div>
      <div className="ui-span-7 ui-stack">
        <Skeleton height={120} radius={20} /><Skeleton height={120} radius={20} />
      </div>
    </div>
  );
}

const LEVEL_WORD = ["", "Junior", "Mid-level", "Senior", "Lead", "Principal"];

/** A career path's icon, from the words in its name. */
function familyIcon(family: string) {
  const f = family.toLowerCase();
  if (f.includes("data engineer")) return IconLayers;
  if (f.includes("data") || f.includes("financial")) return IconChart;
  if (f.includes("backend") || f.includes("frontend") || f.includes("developer")) return IconCode;
  if (f.includes("devops") || f.includes("network")) return IconServer;
  if (f.includes("security")) return IconLock;
  if (f.includes("manager")) return IconUsers;
  return IconBriefcase;
}

/**
 * Pick a target role visually: a career path, then a level on its ladder. The roles a person is already
 * working toward are marked, and the ladder's steps are joined so the progression reads left to right.
 */
function RolePicker({ roles, value, goalId, currentId, onChange }: {
  roles: RoleSummary[]; value: number | null; goalId: number | null; currentId: number | null;
  onChange: (id: number) => void;
}) {
  const families = new Map<string, RoleSummary[]>();
  for (const r of roles) families.set(r.family, [...(families.get(r.family) ?? []), r]);
  const selected = roles.find((r) => r.id === value);
  const [family, setFamily] = useState<string | null>(selected?.family ?? null);
  const shownFamily = family ?? selected?.family ?? null;
  const ladder = [...(families.get(shownFamily ?? "") ?? [])].sort((a, b) => a.level - b.level);
  const tagFor = (id: number) => (id === currentId ? "Your roadmap" : id === goalId ? "Your goal" : null);

  return (
    <div className="role-pick">
      <div className="role-pick__step">
        <p className="ui-eyebrow" style={{ margin: 0 }}>1 · Choose a path</p>
        <div className="role-paths" role="radiogroup" aria-label="Career path">
          {[...families.entries()].map(([name, list]) => {
            const Icon = familyIcon(name);
            const on = name === shownFamily;
            const marked = list.some((r) => tagFor(r.id));
            return (
              <button key={name} type="button" role="radio" aria-checked={on} className="role-path"
                aria-label={`${name}, ${list.length} ${list.length === 1 ? "level" : "levels"}${marked ? ", yours" : ""}`}
                onClick={() => setFamily(name)}>
                <span className="role-path__icon" aria-hidden="true"><Icon size={16} /></span>
                <span className="role-path__name">{name}</span>
                <span className="role-path__meta">{list.length} {list.length === 1 ? "level" : "levels"}{marked ? " · yours" : ""}</span>
              </button>
            );
          })}
        </div>
      </div>
      {shownFamily ? (
        <div className="role-pick__step">
          <p className="ui-eyebrow" style={{ margin: 0 }}>2 · Choose a level</p>
          <div className="role-ladder" role="radiogroup" aria-label={`${shownFamily} levels`}>
            {ladder.map((r) => {
              const tag = tagFor(r.id);
              return (
                <button key={r.id} type="button" role="radio" aria-checked={r.id === value} className="role-rung"
                  aria-label={`${r.title}, ${LEVEL_WORD[r.level] ?? `level ${r.level}`}${tag ? `, ${tag}` : ""}`}
                  onClick={() => onChange(r.id)}>
                  <span className="role-rung__dot" aria-hidden="true">{r.level}</span>
                  <span className="role-rung__level">{LEVEL_WORD[r.level] ?? `Level ${r.level}`}</span>
                  <span className="role-rung__title">{r.title}</span>
                  {tag ? <span className="role-rung__tag">{tag}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** How the chosen role compares with your profile: what you already meet, and the skills it needs. */
function RoleFit({ reqs, mine }: { reqs: RoleRequirements | null; mine: Map<number, number> }) {
  if (!reqs) return <Skeleton height={120} radius={14} />;
  const list = [...(reqs.required_skills ?? [])].sort((a, b) => b.importance - a.importance);
  const met = list.filter((r) => (mine.get(r.skill_id) ?? 0) >= r.min_proficiency).length;
  return (
    <div className="role-fit">
      <div className="ui-spread">
        <span className="role-fit__title">{reqs.title}</span>
        <span className="ui-card__meta ui-num">You meet {met} of {list.length} skills</span>
      </div>
      <ProgressBar value={list.length ? (met / list.length) * 100 : 0} label={`Skills met for ${reqs.title}`} />
      <ul className="role-fit__skills">
        {list.slice(0, 6).map((r) => {
          const have = mine.get(r.skill_id) ?? 0;
          return (
            <li key={r.skill_id}>
              <span>{r.name}</span>
              <LevelMeter have={have} need={r.min_proficiency} label={r.name} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function Recommendations() {
  const { me } = useAuth();
  const catalog = useLoad(async () => {
    const [roles, training, roadmap, profile] = await Promise.all([
      api.get<{ roles: RoleSummary[] }>("/roles"),
      api.get<{ training: TrainingSummary[] }>("/training").catch(() => ({ training: [] as TrainingSummary[] })),
      api.get<Roadmap>(`/employees/${me!.employee_id}/roadmap`).catch(() => null),
      api.get<Profile>(`/employees/${me!.employee_id}/profile`).catch(() => null),
    ]);
    return { roles: roles.roles, training: training.training, roadmap, profile };
  }, []);
  const [confirming, setConfirming] = useState(false);
  const [roleId, setRoleId] = useState<number | null>(me?.career_goal_role_id ?? null);
  const fit = useLoad(async () => (roleId ? api.get<RoleRequirements>(`/roles/${roleId}/requirements`).catch(() => null) : null), [roleId]);
  const [rec, setRec] = useState<RecommendationSet | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const current = catalog.data?.roadmap;
  const currentItems = current?.items ?? [];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!roleId) return;
    // Asking for a different role replaces the roadmap, so confirm first. Re-ranking the same role refreshes it.
    if (currentItems.length && roleId !== current?.target_role_id) setConfirming(true);
    else void run();
  }

  async function run() {
    setConfirming(false);
    if (!roleId) return;
    setBusy(true);
    setError(null);
    try {
      setRec(await api.post<RecommendationSet>("/recommendations", { employee_id: me!.employee_id, target_role_id: roleId }));
      catalog.reload();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  const roles = catalog.data?.roles ?? [];
  const courses = new Map((catalog.data?.training ?? []).map((t) => [t.training_id, t]));
  const mine = new Map((catalog.data?.profile?.skills ?? []).map((sk) => [sk.skill_id, sk.proficiency]));
  const role = roles.find((r) => r.id === roleId);
  const currentRole = roles.find((r) => r.id === current?.target_role_id);
  const currentDone = currentItems.filter((i) => i.status === "completed").length;

  return (
    <Page>
      <PageHeader eyebrow="Learning path" title="Find your learning path"
        lede="Choose the role you want next. We compare it with your skills and rank the courses that close the gap. The ranked courses become your roadmap." />

      <Card>
        <form onSubmit={submit} className="rec-form" aria-label="Target role">
          {catalog.loading && !roles.length ? <Skeleton height={180} radius={14} /> : (
            <RolePicker roles={roles} value={roleId} goalId={me?.career_goal_role_id ?? null}
              currentId={current?.target_role_id ?? null} onChange={setRoleId} />
          )}
          {roleId ? (
            <div className="rec-form__foot">
              <RoleFit reqs={fit.data ?? null} mine={mine} />
              <Button type="submit" size="lg" shine busy={busy} disabled={busy}>Get recommendations <IconArrowRight /></Button>
            </div>
          ) : <p className="ui-card__meta">Choose a path and a level to see how you compare.</p>}
        </form>
      </Card>

      <ErrorNotice error={catalog.error ?? error} />
      {error?.code === "CONFLICT" ? <p><Link to="/assessment">Complete your self-assessment</Link> first.</p> : null}
      {busy ? <ResultsSkeleton /> : null}

      {rec && !busy ? (
        <>
          <SourceNote source={rec.source} />
          {rec.recommendations.length ? <Notice kind="success">These courses are now your roadmap{role ? ` for ${role.title}` : ""}.</Notice> : null}
          {rec.message ? <Notice kind={rec.gaps.length ? "warning" : "success"}>{rec.message}</Notice> : null}
          <div className="ui-grid" style={{ alignItems: "start" }}>
            {rec.gaps.length ? (
              <Card className="ui-span-5">
                <CardHeader title="Your skill gaps" meta={role?.title} />
                <GapChart rec={rec} />
                <div className="ui-legend ui-card__foot" aria-hidden="true">
                  <span><i />You have</span><span><i style={{ width: 2, height: 10 }} />Role needs</span>
                </div>
              </Card>
            ) : null}
            {rec.recommendations.length ? (
              <div className={rec.gaps.length ? "ui-span-7 ui-stack" : "ui-span-12 ui-stack"}>
                <ol className="ui-stack rec-list" aria-label="Recommended courses">
                  {rec.recommendations.map((r) => {
                    const c = courses.get(r.training_id);
                    return (
                      <li key={r.training_id}>
                        <Card as="article">
                          <div className="rec-card">
                            <span className="rec-card__num ui-num" aria-hidden="true">{r.priority}</span>
                            <div className="ui-stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                              <h3 className="ui-card__title">{r.title}</h3>
                              <p className="ui-muted" style={{ fontSize: 14 }}>{r.reason}</p>
                              {c ? (
                                <div className="ui-row">
                                  <Chip>{c.hours} hours</Chip><Chip>Level {c.level}</Chip><Chip>{c.provider}</Chip>
                                </div>
                              ) : null}
                              <Feedback recId={rec.recommendation_id} trainingId={r.training_id} />
                            </div>
                          </div>
                        </Card>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : null}
          </div>
          {rec.gaps.length ? <AskForReview rec={rec} /> : null}
          {rec.recommendations.length ? (
            <div><ButtonLink to="/roadmap">Go to my roadmap <IconArrowRight /></ButtonLink></div>
          ) : null}
        </>
      ) : null}
      <ConfirmDialog open={confirming} title="Replace your roadmap?" confirmLabel="Get new recommendations"
        onCancel={() => setConfirming(false)} onConfirm={() => void run()}>
        Your {currentRole ? `${currentRole.title} ` : ""}roadmap has {currentItems.length} courses ({currentDone} complete).
        New recommendations{role ? ` for ${role.title}` : ""} replace it. Progress on courses that stay on the list is kept.
      </ConfirmDialog>
    </Page>
  );
}
