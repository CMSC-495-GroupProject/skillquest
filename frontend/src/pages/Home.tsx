import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Badge, BadgeInfo, Profile, Roadmap, RoleRequirements, RoleSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, Chip, EmptyState, ErrorNotice, ErrorState, LevelMeter, MeterLegend,
  Page, PageHeader, PageSkeleton, ProgressRing, Stats, StatusDot,
} from "../ui/components";
import { IconArrowRight, IconCompass } from "../ui/icons";
import { firstName, greeting, MILESTONES, shortDate, STATUS_TEXT, useProgress } from "./shared";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"];

/** Employee home: progress toward the target role, the next course, gaps, recent activity and badges. */
export default function Home() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [roadmap, roles, badges, catalog] = await Promise.all([
      api.get<Roadmap>(`/employees/${id}/roadmap`),
      api.get<{ roles: RoleSummary[] }>("/roles"),
      api.get<{ badges: Badge[] }>(`/employees/${id}/badges`),
      api.get<{ badges: BadgeInfo[] }>("/badges"),
    ]);
    // Gaps come from the current profile, so they shrink as soon as a course raises a skill.
    const target = roadmap.target_role_id ?? me!.career_goal_role_id;
    const [profile, reqs] = target
      ? await Promise.all([
        api.get<Profile>(`/employees/${id}/profile`).catch(() => null),
        api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null),
      ])
      : [null, null];
    return { roadmap, roles: roles.roles, badges: badges.badges, catalog: catalog.badges, profile, reqs };
  }, [id]);
  const progress = useProgress(id, data.reload);

  const now = new Date();
  const eyebrow = `${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`;
  const hello = `${greeting(now)}, ${firstName(me!.name)}.`;

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader eyebrow={eyebrow} title={hello} /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { roadmap, roles, badges, catalog, profile, reqs } = data.data;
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

  const done = items.filter((i) => i.status === "completed").length;
  const next = items.find((i) => i.status === "in_progress") ?? items.find((i) => i.status === "not_started");
  const milestones = MILESTONES.map((m) => {
    const list = items.filter((i) => i.milestone === m);
    return { name: m, list, done: list.filter((i) => i.status === "completed").length };
  }).filter((m) => m.list.length);
  const current = milestones.find((m) => m.done < m.list.length) ?? milestones[milestones.length - 1]!;
  const levels = new Map((profile?.skills ?? []).map((s) => [s.skill_id, s.proficiency]));
  const allGaps = (reqs?.required_skills ?? [])
    .map((r) => ({ skill_id: r.skill_id, name: r.name, current: levels.get(r.skill_id) ?? 0, required: r.min_proficiency,
      importance: r.importance }))
    .filter((g) => g.current < g.required)
    .sort((a, b) => b.importance - a.importance || (b.required - b.current) - (a.required - a.current));
  const gaps = allGaps.slice(0, 4);
  const recent = items.filter((i) => i.updated_at && i.status !== "not_started").sort((a, b) => (b.updated_at! > a.updated_at! ? 1 : -1)).slice(0, 3);
  const earnedIds = new Set(badges.map((b) => b.badge_id));

  return (
    <Page>
      <PageHeader eyebrow={eyebrow} title={hello} dim={`${done} of ${items.length} courses done.`} lede={
        <>You are {Math.round(roadmap.progress_pct)}% of the way to <strong>{role?.title ?? "your target role"}</strong>.</>
      } actions={<><ButtonLink to="/catalog" variant="secondary" size="sm">Browse the catalog</ButtonLink>
        <ProgressRing value={roadmap.progress_pct} label="Roadmap progress" /></>} />

      <Stats label="Your progress" items={[
        { label: "Courses done", value: `${done}/${items.length}` },
        { label: "In progress", value: items.filter((i) => i.status === "in_progress").length },
        { label: "Skill gaps left", value: allGaps.length },
        { label: "Badges", value: `${badges.length}/${catalog.length}` },
      ]} />

      <div className="dash-milestones" style={{ gridTemplateColumns: milestones.map((m) => `${m.list.length}fr`).join(" ") }}>
        {milestones.map((m) => (
          <div key={m.name} className="dash-milestone">
            <div className="ui-progress"><span style={{ width: `${(m.done / m.list.length) * 100}%` }} /></div>
            <div className="ui-spread">
              <span className={m === current ? "dash-milestone__name is-current" : "dash-milestone__name"}>{m.name}</span>
              <span className="ui-card__meta ui-num">{m.done}/{m.list.length}</span>
            </div>
          </div>
        ))}
      </div>

      <ErrorNotice error={progress.error} />

      <div className="ui-grid">
        <Card className="ui-span-8 dash-next" label="Up next">
          {next ? (
            <>
              <div className="ui-row">
                <span className="ui-eyebrow" style={{ margin: 0 }}>Up next</span>
                <Chip>{next.milestone}</Chip>
                {next.status === "in_progress" ? <Chip tone="strong">{STATUS_TEXT.in_progress}</Chip> : null}
              </div>
              <h2 className="dash-next__title">{next.title}</h2>
              <p className="ui-muted">{next.reason}</p>
              <div className="ui-row ui-card__foot" style={{ paddingTop: 6 }}>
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
        </Card>

        <Card className="ui-span-4">
          <CardHeader title="Skill gaps" meta={allGaps.length > gaps.length ? `${allGaps.length - gaps.length} more` : role ? `for ${role.title}` : undefined} />
          {gaps.length ? (
            <ul className="ui-list dash-gaps">
              {gaps.map((g) => (
                <li key={g.skill_id}>
                  <div className="ui-spread"><span>{g.name}</span><span className="ui-card__meta ui-num">{g.current} of {g.required}</span></div>
                  <LevelMeter have={g.current} need={g.required} label={g.name} />
                </li>
              ))}
            </ul>
          ) : <p className="ui-muted">No gaps left for this role.</p>}
          <div className="ui-card__foot"><MeterLegend /></div>
        </Card>

        <Card className="ui-span-8" flush>
          <div className="dash-list-head">
            <CardHeader title="Your courses" meta={`${done} of ${items.length} complete`} />
          </div>
          <ul className="ui-list">
            {items.slice(0, 6).map((i) => (
              <li key={i.training_id} className="dash-course">
                <StatusDot status={i.status} />
                <span className={i.status === "completed" ? "dash-course__title is-done" : "dash-course__title"}>{i.title}</span>
                <span className="ui-chip dash-course__ms">{i.milestone}</span>
                <span className="ui-card__meta">{i.status === "completed" ? `Done ${shortDate(i.completed_at)}` : STATUS_TEXT[i.status]}</span>
              </li>
            ))}
          </ul>
          <div className="dash-list-foot"><Link to="/roadmap">Full roadmap <IconArrowRight size={13} /></Link></div>
        </Card>

        <div className="ui-span-4 ui-stack">
          <Card>
            <CardHeader title="Recent" />
            {recent.length ? (
              <ul className="ui-list dash-recent">
                {recent.map((i) => (
                  <li key={i.training_id}>
                    <span>{i.status === "completed" ? "Completed" : "Started"} <strong>{i.title}</strong></span>
                    <span className="ui-card__meta">{shortDate(i.updated_at)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="ui-muted">Start a course and it shows up here.</p>}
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
            <Link to="/profile#achievements" className="ui-card__meta">See all achievements</Link>
          </Card>
        </div>
      </div>
    </Page>
  );
}
