import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type {
  Badge, BadgeInfo, Checkin, Profile, Roadmap, RoleRequirements, RoleSummary, Skill, TrainingSummary,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, EmptyState, ErrorNotice, ErrorState, LevelMeter, Notice, Page, PageHeader,
  PageSkeleton, ProgressBar, ProgressRing, StatusDot, Tabs,
} from "../ui/components";
import { IconAward, IconChevronRight, IconClock, IconCompass, IconFlag } from "../ui/icons";
import { CheckinCard } from "./Evidence";
import {
  areaIcon, areaOf, badgeProgress, dateLabel, firstName, greeting, hoursBehind, MILESTONES, readyDate, shortDate, STATUS_TEXT,
  useProgress,
} from "./shared";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"];

/** Employee home: the next course and progress toward the target role, the courses, gaps and the next badge. */
export default function Home() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [roadmap, roles, badges, catalog, training, skills, checkins] = await Promise.all([
      api.get<Roadmap>(`/employees/${id}/roadmap`),
      api.get<{ roles: RoleSummary[] }>("/roles"),
      api.get<{ badges: Badge[] }>(`/employees/${id}/badges`),
      api.get<{ badges: BadgeInfo[] }>("/badges"),
      api.get<{ training: TrainingSummary[] }>("/training").catch(() => ({ training: [] as TrainingSummary[] })),
      api.get<{ skills: Skill[] }>("/skills").catch(() => ({ skills: [] as Skill[] })),
      api.get<{ checkins: Checkin[] }>(`/employees/${id}/checkins`).catch(() => ({ checkins: [] as Checkin[] })),
    ]);
    // Gaps come from the current profile, so they shrink as soon as a course raises a skill.
    const target = roadmap.target_role_id ?? me!.career_goal_role_id;
    const [profile, reqs] = target
      ? await Promise.all([
        api.get<Profile>(`/employees/${id}/profile`).catch(() => null),
        api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null),
      ])
      : [null, null];
    return { roadmap, roles: roles.roles, badges: badges.badges, catalog: catalog.badges, training: training.training,
      skills: skills.skills, profile, reqs, checkins: checkins.checkins };
  }, [id]);
  const progress = useProgress(id, data.reload);
  const [tab, setTab] = useState<"todo" | "done">("todo");

  const now = new Date();
  const eyebrow = `${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`;
  const hello = `${greeting(now)}, ${firstName(me!.name)}.`;

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader eyebrow={eyebrow} title={hello} /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { roadmap, roles, badges, catalog, training, skills, profile, reqs, checkins } = data.data;
  const role = roles.find((r) => r.id === roadmap.target_role_id);
  const items = roadmap.items;

  if (!items.length) {
    return (
      <Page>
        <PageHeader eyebrow={eyebrow} title={hello} lede="Pick the role you want next and we will build a short course plan for it." />
        <Card soft>
          <EmptyState icon={<IconCompass size={22} />} title="You do not have a roadmap yet"
            action={<ButtonLink to="/recommendations">Choose a target role</ButtonLink>}>
            We compare your skills with the role, then rank the courses that close the gap.
          </EmptyState>
        </Card>
      </Page>
    );
  }

  const byId = new Map(training.map((t) => [t.training_id, t]));
  const categories = new Map(skills.map((s) => [s.id, s.category]));
  const levels = new Map((profile?.skills ?? []).map((s) => [s.skill_id, s.proficiency]));
  const done = items.filter((i) => i.status === "completed").length;
  const hoursLeft = items.filter((i) => i.status !== "completed").reduce((t, i) => t + (byId.get(i.training_id)?.hours ?? 0), 0);
  const hoursDone = items.filter((i) => i.status === "completed").reduce((t, i) => t + (byId.get(i.training_id)?.hours ?? 0), 0);
  const pace = profile?.pace_hours ?? 4;
  const behind = hoursLeft ? hoursBehind(roadmap.started_at, hoursDone, pace) : 0;
  const next = items.find((i) => i.status === "in_progress") ?? items.find((i) => i.status === "not_started");
  const nextCourse = next ? byId.get(next.training_id) : undefined;
  const NextIcon = areaIcon(nextCourse ? areaOf(nextCourse, categories) : "");
  const gains = (nextCourse?.skills ?? []).filter((s) => (levels.get(s.skill_id) ?? 0) < s.raises_to);
  const milestones = MILESTONES.map((m) => {
    const list = items.filter((i) => i.milestone === m);
    return { name: m, list, done: list.filter((i) => i.status === "completed").length };
  }).filter((m) => m.list.length);
  const current = milestones.find((m) => m.done < m.list.length) ?? milestones[milestones.length - 1]!;
  const allGaps = (reqs?.required_skills ?? [])
    .map((r) => ({ skill_id: r.skill_id, name: r.name, current: levels.get(r.skill_id) ?? 0, required: r.min_proficiency,
      importance: r.importance }))
    .filter((g) => g.current < g.required)
    .sort((a, b) => b.importance - a.importance || (b.required - b.current) - (a.required - a.current));
  const gaps = allGaps.slice(0, 3);
  // the course that closes a gap: the first unfinished roadmap course that teaches it, else any course that does
  const closer = (skillId: number, required: number) => {
    const onRoad = items.find((i) => i.status !== "completed" && byId.get(i.training_id)?.skills.some((s) => s.skill_id === skillId));
    if (onRoad) return { id: onRoad.training_id, title: onRoad.title };
    const any = training.find((t) => t.skills.some((s) => s.skill_id === skillId && s.raises_to >= required));
    return any ? { id: any.training_id, title: any.title } : null;
  };
  const earnedIds = new Set(badges.map((b) => b.badge_id));
  const nextBadge = catalog.filter((b) => !earnedIds.has(b.badge_id))
    .map((b) => ({ badge: b, prog: badgeProgress(b.code, roadmap) }))
    .filter((x) => x.prog)
    .sort((a, b) => b.prog!.value / b.prog!.max - a.prog!.value / a.prog!.max)[0];
  const todo = items.filter((i) => i.status !== "completed");
  const finished = items.filter((i) => i.status === "completed");
  const shown = (tab === "todo" ? todo : finished).slice(0, 6);

  return (
    <Page>
      <PageHeader eyebrow={eyebrow} title={hello} lede={
        <>{done} of {items.length} courses done on your way to <strong>{role?.title ?? "your target role"}</strong>.</>
      } actions={
        <div className="ui-row dash-chips">
          {hoursLeft ? <span className="dash-chip"><IconClock size={14} />{hoursLeft} h to go</span> : null}
          {hoursLeft ? <span className="dash-chip"><IconFlag size={14} />Ready by {dateLabel(readyDate(hoursLeft, pace))}</span> : null}
          <span className="dash-chip"><IconAward size={14} />{badges.length} of {catalog.length} badges</span>
        </div>
      } />

      <ErrorNotice error={progress.error} />
      {checkins[0] ? <CheckinCard checkin={checkins[0]} employeeId={id} onDone={data.reload} /> : null}
      {behind ? (
        <Notice>You are about {behind} hours behind your pace of {pace} hours a week. Pick up where you left off, or
          {" "}<Link to="/roadmap">change your pace</Link>.</Notice>
      ) : null}

      {/* the top of the page is one card: what to do next, and how far along you are */}
      <Card className="dash-hero" label="Up next">
        <div className="dash-hero__next">
          {next ? (
            <>
              <div className="dash-hero__kicker">
                <span className="dash-hero__icon" aria-hidden="true"><NextIcon size={18} /></span>
                <span className="dash-hero__kicker-text">
                  <span className="ui-eyebrow" style={{ margin: 0 }}>Up next · course {items.indexOf(next) + 1} of {items.length}</span>
                  <span className="ui-card__meta">{next.milestone}{next.status === "in_progress" ? ` · ${STATUS_TEXT.in_progress}` : ""}</span>
                </span>
              </div>
              <h2 className="dash-next__title">{next.title}</h2>
              <p className="ui-muted">{nextCourse?.description || next.reason}</p>
              {gains.length ? (
                <div className="ui-row" style={{ gap: 8 }}>
                  {gains.map((s) => (
                    <span key={s.skill_id} className="dash-gain">
                      <strong>{s.name}</strong>
                      <LevelMeter have={levels.get(s.skill_id) ?? 0} need={s.raises_to} label={`${s.name} after this course`} />
                      <span className="ui-card__meta">{levels.get(s.skill_id) ?? 0} → {s.raises_to}</span>
                    </span>
                  ))}
                </div>
              ) : null}
              {nextCourse ? (
                <p className="dash-hero__meta"><span>{nextCourse.hours} hours</span><span>{nextCourse.provider}</span><span>Level {nextCourse.level}</span></p>
              ) : null}
              <div className="ui-row dash-hero__actions">
                {next.status === "not_started" ? (
                  <Button shine busy={progress.pending === next.training_id}
                    onClick={() => void progress.update(next.training_id, next.title, "in_progress")}>Start course</Button>
                ) : (
                  <Button shine busy={progress.pending === next.training_id}
                    onClick={() => void progress.update(next.training_id, next.title, "completed")}>Mark complete</Button>
                )}
                <ButtonLink to="/roadmap" variant="secondary">View roadmap</ButtonLink>
              </div>
            </>
          ) : (
            <EmptyState title="Roadmap complete" action={<ButtonLink to="/recommendations">Pick your next role</ButtonLink>}>
              You finished every course on this roadmap.
            </EmptyState>
          )}
        </div>
        <div className="dash-hero__progress">
          <div className="dash-hero__ring">
            <ProgressRing value={roadmap.progress_pct} size={92} label="Roadmap progress" />
            <div>
              <p className="dash-hero__label">Roadmap progress</p>
              <p className="ui-card__meta">{done} of {items.length} courses</p>
            </div>
          </div>
          <ol className="dash-steps" aria-label="Milestones">
            {milestones.map((m) => {
              const state = m.done === m.list.length ? "is-done" : m === current ? "is-current" : "";
              return (
                <li key={m.name} className={`dash-step ${state}`}>
                  <span className="dash-step__dot" aria-hidden="true" />
                  <span className="dash-step__name">{m.name}</span>
                  <span className="ui-card__meta ui-num">{m.done} / {m.list.length}</span>
                  {m === current && m.done < m.list.length ? (
                    <div className="ui-progress dash-step__bar"><span style={{ width: `${(m.done / m.list.length) * 100}%` }} /></div>
                  ) : null}
                </li>
              );
            })}
            <li className="dash-step dash-step--goal">
              <IconFlag size={15} />
              <span className="dash-step__name">{role?.title ?? "Target role"}</span>
              <span className="ui-card__meta">the goal</span>
            </li>
          </ol>
        </div>
      </Card>

      <div className="ui-grid" style={{ alignItems: "start" }}>
        <Card className="ui-span-8" flush>
          <div className="dash-list-head ui-spread">
            <CardHeader title="Your courses" />
            <Tabs label="Course filter" value={tab} onChange={setTab}
              items={[{ value: "todo", label: "To do", count: todo.length }, { value: "done", label: "Done", count: finished.length }]} />
          </div>
          {shown.length ? (
            <ul className="ui-list">
              {shown.map((i) => {
                const c = byId.get(i.training_id);
                const isNext = i === next;
                return (
                  <li key={i.training_id}>
                    <Link to={`/catalog?course=${i.training_id}`} className={isNext ? "dash-course is-next" : "dash-course"}>
                      <StatusDot status={i.status} />
                      <span className="dash-course__body">
                        <span className={i.status === "completed" ? "dash-course__title is-done" : "dash-course__title"}>{i.title}</span>
                        <span className="dash-course__meta">
                          {i.status === "completed" ? `Done ${shortDate(i.completed_at)}` : `${c ? `${c.hours} h · ` : ""}${i.milestone}`}
                        </span>
                      </span>
                      {isNext ? <span className="dash-course__next">Next</span> : null}
                      <span className="dash-course__go" aria-hidden="true"><IconChevronRight size={15} /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="ui-muted dash-list-empty">{tab === "done" ? "Finished courses show up here." : "Nothing left to do. Nice work."}</p>}
          <div className="dash-list-foot"><Link to="/roadmap">Full roadmap →</Link></div>
        </Card>

        <div className="ui-span-4 ui-stack">
          <Card>
            <CardHeader title="Skill gaps" meta={allGaps.length ? `${allGaps.length} left` : undefined} />
            {gaps.length ? (
              <ul className="ui-list dash-gaps">
                {gaps.map((g) => {
                  const fix = closer(g.skill_id, g.required);
                  return (
                    <li key={g.skill_id}>
                      <div className="ui-spread"><span>{g.name}</span><span className="ui-card__meta ui-num">{g.current} of {g.required}</span></div>
                      <LevelMeter have={g.current} need={g.required} label={g.name} />
                      {fix ? <Link to={`/catalog?course=${fix.id}`} className="dash-gap__fix">Closes with <strong>{fix.title}</strong> →</Link> : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="ui-muted">No gaps left for this role.</p>}
          </Card>
          <Card>
            <CardHeader title="Achievements" meta={`${badges.length} of ${catalog.length}`} />
            <div className="ui-row" style={{ gap: 10 }}>
              {catalog.map((b) => (
                <span key={b.badge_id} title={b.name}>
                  <BadgeEmblem earned={earnedIds.has(b.badge_id)} />
                  <span className="sr-only">{b.name}: {earnedIds.has(b.badge_id) ? "earned" : "locked"}</span>
                </span>
              ))}
            </div>
            {nextBadge ? (
              <div className="dash-nextbadge">
                <div className="ui-spread"><span>Next: <strong>{nextBadge.badge.name}</strong></span><span className="ui-card__meta">{nextBadge.prog!.value} of {nextBadge.prog!.max}</span></div>
                <ProgressBar value={(nextBadge.prog!.value / nextBadge.prog!.max) * 100} label={`${nextBadge.badge.name} progress`} />
              </div>
            ) : null}
            <Link to="/profile#achievements" className="ui-card__meta">See all achievements</Link>
          </Card>
        </div>
      </div>
    </Page>
  );
}
