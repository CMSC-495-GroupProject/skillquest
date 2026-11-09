import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type {
  Badge, BadgeInfo, Checkin, Confidence, Confirmation, Profile, Roadmap, RoleRequirements, RoleSummary, Skill,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, EmptyState, ErrorNotice, ErrorState, LEVEL_NAMES, LevelMeter,
  MeterLegend, Page, PageHeader, PageSkeleton, ProgressBar, Stats,
} from "../ui/components";
import { IconEdit, IconLayers } from "../ui/icons";
import { CanDoPicker, ConfidencePicker, statementFor } from "../ui/rating";
import { useToast } from "../ui/toast";
import { CheckinCard, EvidenceMark, evidenceOf, MarksLegend, SuggestionCard } from "./Evidence";
import { badgeProgress, shortDate } from "./shared";

type Levels = Record<number, number>;
interface EditDraft { levels: Levels; sure: Record<number, Confidence> }

function byCategory(skills: Skill[]): [string, Skill[]][] {
  const groups = new Map<string, Skill[]>();
  for (const s of skills) groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  return [...groups.entries()];
}

/** Rated skills only; a confidence is sent just for skills whose answer was touched, so the rest keep theirs. */
function toAnswers({ levels, sure }: EditDraft) {
  return Object.entries(levels)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ skill_id: Number(id), proficiency: n, ...(sure[Number(id)] ? { confidence: sure[Number(id)] } : {}) }));
}

/** Edit mode: each skill shows its level in words; Change opens the can-do statements for that skill. */
function EditRows({ skills, draft, setDraft }: { skills: Skill[]; draft: EditDraft; setDraft: (d: EditDraft) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className="ui-list">
      {skills.map((s) => {
        const level = draft.levels[s.id] ?? 0;
        const isOpen = open === s.id;
        return (
          <li key={s.id} className="skill-edit">
            <div className="skill-edit__row">
              <div className="skill-edit__text">
                <span className="skill-rate__name">{s.name}</span>
                <span className="ui-card__meta">{level ? `${LEVEL_NAMES[level]}: ${statementFor(s, level)}` : "Not rated"}</span>
              </div>
              <Button size="sm" variant="ghost" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}
                aria-label={`${isOpen ? "Done with" : level ? "Change" : "Rate"} ${s.name}`}>
                {isOpen ? "Done" : level ? "Change" : "Rate"}
              </Button>
            </div>
            {isOpen ? (
              <div className="skill-edit__picker">
                <CanDoPicker name={`edit-${s.id}`} skill={s} value={level}
                  onChange={(n) => setDraft({ levels: { ...draft.levels, [s.id]: n }, sure: { ...draft.sure, [s.id]: draft.sure[s.id] ?? "fair" } })} />
                {level ? (
                  <ConfidencePicker value={draft.sure[s.id] ?? "fair"}
                    onChange={(c) => setDraft({ ...draft, sure: { ...draft.sure, [s.id]: c } })} />
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Skills, what the target role needs, and badges in one place. Edit mode changes skill levels. */
export function ProfilePage() {
  const { me } = useAuth();
  const toast = useToast();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [skills, profile, mine, catalog, roadmap, roles, checkins, requests] = await Promise.all([
      api.get<{ skills: Skill[] }>("/skills"),
      api.get<Profile>(`/employees/${id}/profile`),
      api.get<{ badges: Badge[] }>(`/employees/${id}/badges`),
      api.get<{ badges: BadgeInfo[] }>("/badges"),
      api.get<Roadmap>(`/employees/${id}/roadmap`).catch(() => null),
      api.get<{ roles: RoleSummary[] }>("/roles").catch(() => ({ roles: [] as RoleSummary[] })),
      api.get<{ checkins: Checkin[] }>(`/employees/${id}/checkins`).catch(() => ({ checkins: [] as Checkin[] })),
      api.get<{ confirmations: Confirmation[] }>(`/employees/${id}/confirmations`)
        .catch(() => ({ confirmations: [] as Confirmation[] })),
    ]);
    const target = roadmap?.target_role_id ?? profile.career_goal_role_id;
    const reqs = target ? await api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null) : null;
    return { skills: skills.skills, profile, mine: mine.badges, catalog: catalog.badges, roadmap, reqs,
      role: roles.roles.find((r) => r.id === target) ?? null, checkins: checkins.checkins, requests: requests.confirmations };
  }, [id]);
  const [draft, setDraft, clearDraft] = useDraft<EditDraft | null>("profile-skills-v2", null);
  const [editing, setEditing] = useState(draft !== null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data.data && window.location.hash === "#achievements") document.getElementById("achievements")?.scrollIntoView?.();
  }, [data.data]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your profile" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { skills, profile, mine, catalog, roadmap, reqs, role, checkins, requests } = data.data;
  const pending = new Map(requests.filter((r) => r.status === "open").map((r) => [r.skill_id, r]));
  // Self-rated levels with no confirmation or check yet, and no request already waiting.
  const unconfirmed = profile.skills.filter((sk) => evidenceOf(sk).kind === "self" && !pending.has(sk.skill_id));

  async function askManager(skillIds: number[]) {
    try {
      await api.post(`/employees/${id}/confirmations`, { skill_ids: skillIds });
      toast(skillIds.length === 1 ? "Sent to your manager" : `Sent ${skillIds.length} skills to your manager`);
      data.reload();
    } catch (err) {
      setError(toApiError(err));
    }
  }
  const have = new Map(profile.skills.map((s) => [s.skill_id, s]));
  const need = new Map((reqs?.required_skills ?? []).map((r) => [r.skill_id, r.min_proficiency]));
  const stored: Levels = Object.fromEntries(profile.skills.map((s) => [s.skill_id, s.proficiency]));
  const current: EditDraft = draft ?? { levels: stored, sure: {} };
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

      <Stats label="Your profile at a glance" items={[
        { label: "Skills rated", value: profile.skills.length },
        { label: "Role needs met", value: need.size ? `${met}/${need.size}` : "-" },
        { label: "Roadmap courses done", value: done },
        { label: "Badges", value: `${earned.size}/${catalog.length}` },
      ]} />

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
                      <EditRows skills={shown} draft={current} setDraft={(d) => setDraft(d)} />
                    ) : (
                      <ul className="ui-list">
                        {shown.map((s) => {
                          const p = have.get(s.id);
                          const req = need.get(s.id) ?? 0;
                          const ev = p ? evidenceOf(p) : null;
                          const waiting = pending.has(s.id);
                          return (
                            <li key={s.id} className="skill-view">
                              <span>{s.name}{req ? <span className="ui-card__meta"> · needs {req}</span> : null}</span>
                              <LevelMeter have={p?.proficiency ?? 0} need={req} label={s.name} />
                              <span className="skill-view__src">
                                {waiting ? <EvidenceMark kind="pending" label="Waiting for your manager" />
                                  : ev ? <EvidenceMark kind={ev.kind} label={ev.label} /> : <span className="ui-card__meta">Not rated</span>}
                              </span>
                              <span className="skill-view__act">
                                {/* one next step per row: a quick check when there is one, otherwise ask the manager */}
                                {(ev?.kind === "self" || ev?.kind === "import") && s.quick_check ? (
                                  <Link className="ui-btn ui-btn--ghost ui-btn--sm" to={`/quick-check/${s.id}`}
                                    aria-label={`Quick check for ${s.name}`}>Quick check</Link>
                                ) : ev?.kind === "self" && !waiting ? (
                                  <Button size="sm" variant="ghost" onClick={() => void askManager([s.id])}
                                    aria-label={`Ask your manager to confirm ${s.name}`}>Ask manager</Button>
                                ) : null}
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

        <div className="ui-span-4 ui-stack">
        {checkins.map((c) => <CheckinCard key={c.training_id} checkin={c} employeeId={id} onDone={data.reload} />)}
        {requests.filter((r) => r.status === "suggested").map((r) => (
          <SuggestionCard key={r.confirmation_id} request={r} employeeId={id} onDone={data.reload} />
        ))}
        {unconfirmed.length > 1 ? (
          <Card label="Ask your manager to confirm">
            <div className="ui-stack" style={{ gap: 10 }}>
              <h2 className="ui-card__title">Ask your manager to confirm</h2>
              <p className="ui-card__meta">Your manager can confirm levels they have seen in your work. {unconfirmed.length} skills are only self-rated.</p>
              <div><Button size="sm" variant="secondary" onClick={() => void askManager(unconfirmed.map((u) => u.skill_id))}>
                Ask to confirm {unconfirmed.length} skills
              </Button></div>
            </div>
          </Card>
        ) : null}
        <Card label="Achievements">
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
        <MarksLegend />
        </div>
      </div>
    </Page>
  );
}
