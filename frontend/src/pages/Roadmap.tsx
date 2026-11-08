import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Badge, BadgeInfo, Roadmap as RoadmapData, RoleSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, Chip, EmptyState, ErrorNotice, ErrorState, Notice, Page,
  PageHeader, PageSkeleton, ProgressBar, ProgressRing, StatusDot,
} from "../ui/components";
import { IconMap } from "../ui/icons";
import { MILESTONES, shortDate, STATUS_TEXT, useProgress } from "./shared";

export default function Roadmap() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [roadmap, roles] = await Promise.all([
      api.get<RoadmapData>(`/employees/${id}/roadmap`),
      api.get<{ roles: RoleSummary[] }>("/roles").catch(() => ({ roles: [] as RoleSummary[] })),
    ]);
    return { roadmap, roles: roles.roles };
  }, [id]);
  const progress = useProgress(id, data.reload);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your roadmap" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { roadmap, roles } = data.data;
  const role = roles.find((r) => r.id === roadmap.target_role_id);
  const items = roadmap.items;

  if (!items.length) {
    return (
      <Page>
        <PageHeader title="Your roadmap" />
        <Card>
          <EmptyState icon={<IconMap size={22} />} title="You do not have a roadmap yet"
            action={<ButtonLink to="/recommendations">Find courses for a target role</ButtonLink>}>
            Choose the role you want next. Your ranked courses become a roadmap you can track here.
          </EmptyState>
        </Card>
      </Page>
    );
  }

  const done = items.filter((i) => i.status === "completed").length;
  const left = items.length - done;

  return (
    <Page>
      <div className="dash-head">
        <PageHeader eyebrow={role ? `Target role: ${role.title}` : undefined} title="Your roadmap"
          lede={<>{done} of {items.length} courses complete. {left ? `${left} to go.` : "Every course is done."}</>}
          actions={<ButtonLink to="/recommendations" variant="secondary">Change target role</ButtonLink>} />
        <ProgressRing value={roadmap.progress_pct} label="Roadmap progress" />
      </div>

      {roadmap.updated_by_reviewer ? <Notice>Your reviewer updated this roadmap.</Notice> : null}
      {roadmap.source === "rule_based" ? (
        <Notice kind="warning">This roadmap uses rule-based ordering: the biggest, most important gaps first.</Notice>
      ) : null}
      {progress.earned.length ? (
        <Card soft label="Badge earned">
          <div className="ui-row" style={{ gap: 16, flexWrap: "nowrap" }}>
            <BadgeEmblem earned large />
            <div style={{ flex: 1 }}>
              <p className="ui-card__title">Badge earned: {progress.earned.join(", ")}</p>
              <p className="ui-muted">Nice work. It is on your achievements page now.</p>
            </div>
            <ButtonLink to="/badges" variant="secondary">See your badges</ButtonLink>
          </div>
        </Card>
      ) : null}
      {done === items.length ? (
        <Notice kind="success">Roadmap complete. Pick your next role to keep going.</Notice>
      ) : null}
      <ErrorNotice error={progress.error} />

      {MILESTONES.map((m, idx) => {
        const list = items.filter((i) => i.milestone === m);
        if (!list.length) return null;
        const mDone = list.filter((i) => i.status === "completed").length;
        return (
          <Card key={m} flush>
            <div className="road-head">
              <div className="ui-spread">
                <CardHeader title={<><span className="road-step">{idx + 1}</span>{m}</>} />
                <span className="ui-card__meta ui-num">{mDone} of {list.length} complete</span>
              </div>
              <ProgressBar value={(mDone / list.length) * 100} label={`${m} progress`} />
            </div>
            <ol className="ui-list">
              {list.map((i) => (
                <li key={i.training_id} className="road-item">
                  <StatusDot status={i.status} />
                  <div className="road-item__body">
                    <div className="ui-row">
                      <h3 className={i.status === "completed" ? "road-item__title is-done" : "road-item__title"}>{i.title}</h3>
                      <span className="ui-card__meta">#{i.priority}</span>
                    </div>
                    <p className="ui-card__meta">{i.reason}</p>
                  </div>
                  <div className="road-item__actions">
                    {i.status === "completed" ? (
                      <Chip tone="success">Completed{i.completed_at ? ` ${shortDate(i.completed_at)}` : ""}</Chip>
                    ) : (
                      <>
                        {i.status === "in_progress" ? <Chip>{STATUS_TEXT.in_progress}</Chip> : null}
                        {i.status === "not_started" ? (
                          <Button size="sm" variant="secondary" busy={progress.pending === i.training_id}
                            onClick={() => void progress.update(i.training_id, i.title, "in_progress")}
                            aria-label={`Start ${i.title}`}>Start</Button>
                        ) : null}
                        <Button size="sm" busy={progress.pending === i.training_id}
                          onClick={() => void progress.update(i.training_id, i.title, "completed")}
                          aria-label={`Mark ${i.title} complete`}>Mark complete</Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        );
      })}
      <p className="ui-card__meta">Completing a course raises the matching skills on your profile. <Link to="/profile">See your skills</Link></p>
    </Page>
  );
}

/** Every badge, earned or locked. */
export function Badges() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [mine, catalog] = await Promise.all([
      api.get<{ badges: Badge[] }>(`/employees/${id}/badges`),
      api.get<{ badges: BadgeInfo[] }>("/badges"),
    ]);
    return { mine: mine.badges, catalog: catalog.badges };
  }, [id]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Achievements" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;
  const earned = new Map(data.data.mine.map((b) => [b.badge_id, b]));
  const { catalog } = data.data;

  return (
    <Page>
      <PageHeader title="Achievements" lede={earned.size
        ? <>You have earned <strong>{earned.size} of {catalog.length}</strong> badges.</>
        : "No badges yet. Complete your first course to earn one."} />
      <div className="ui-grid">
        {catalog.map((b) => {
          const got = earned.get(b.badge_id);
          return (
            <Card key={b.badge_id} as="article" className="ui-span-6 badge-card" soft={Boolean(got)}>
              <BadgeEmblem earned={Boolean(got)} large />
              <div>
                <h2 className="ui-card__title">{b.name}</h2>
                <p className="ui-muted">{b.description}</p>
              </div>
              <div className="ui-card__foot">
                {got ? <Chip onFill tone="strong">Earned {shortDate(got.earned_on)}</Chip> : <Chip>Locked</Chip>}
              </div>
            </Card>
          );
        })}
      </div>
      {!catalog.length ? (
        <Card><EmptyState title="No badges are set up">Badges appear here once your organization adds them.</EmptyState></Card>
      ) : null}
    </Page>
  );
}
