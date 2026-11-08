import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Roadmap as RoadmapData, RoadmapItem, RoleSummary, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, CardHeader, Chip, EmptyState, ErrorNotice, ErrorState, Notice, Page,
  PageHeader, PageSkeleton, ProgressBar, ProgressRing, StatusDot,
} from "../ui/components";
import { IconChevronDown, IconChevronUp, IconMap } from "../ui/icons";
import { MILESTONES, shortDate, useProgress } from "./shared";

function CourseRow({ item, course, pending, onUpdate }: {
  item: RoadmapItem; course?: TrainingSummary; pending: boolean;
  onUpdate: (status: "in_progress" | "completed") => void;
}) {
  const [open, setOpen] = useState(false);
  const done = item.status === "completed";
  return (
    <li className="road-item">
      <StatusDot status={item.status} />
      <div className="road-item__body">
        <div className="ui-row" style={{ gap: 8 }}>
          <h3 className={done ? "road-item__title is-done" : "road-item__title"}>{item.title}</h3>
          {course ? <span className="ui-card__meta">{course.hours} h · {course.provider}</span> : null}
        </div>
        <p className={open ? "ui-card__meta" : "ui-card__meta road-item__reason"}>{item.reason}</p>
        {item.reason.length > 130 ? (
          <button type="button" className="ui-link-btn road-item__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Less" : "More"}<span className="sr-only"> about {item.title}</span>
          </button>
        ) : null}
      </div>
      <div className="road-item__actions">
        {done ? (
          <Chip tone="success">Completed{item.completed_at ? ` ${shortDate(item.completed_at)}` : ""}</Chip>
        ) : item.status === "in_progress" ? (
          <Button size="sm" busy={pending} onClick={() => onUpdate("completed")} aria-label={`Mark ${item.title} complete`}>
            Mark complete
          </Button>
        ) : (
          <Button size="sm" variant="secondary" busy={pending} onClick={() => onUpdate("in_progress")}
            aria-label={`Start ${item.title}`}>Start</Button>
        )}
      </div>
    </li>
  );
}

export default function Roadmap() {
  const { me } = useAuth();
  const id = me!.employee_id;
  const data = useLoad(async () => {
    const [roadmap, roles, training] = await Promise.all([
      api.get<RoadmapData>(`/employees/${id}/roadmap`),
      api.get<{ roles: RoleSummary[] }>("/roles").catch(() => ({ roles: [] as RoleSummary[] })),
      api.get<{ training: TrainingSummary[] }>("/training").catch(() => ({ training: [] as TrainingSummary[] })),
    ]);
    return { roadmap, roles: roles.roles, courses: training.training };
  }, [id]);
  const progress = useProgress(id, data.reload);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your roadmap" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { roadmap, roles, courses } = data.data;
  const role = roles.find((r) => r.id === roadmap.target_role_id);
  const byId = new Map(courses.map((c) => [c.training_id, c]));
  const items = roadmap.items;

  if (!items.length) {
    return (
      <Page>
        <PageHeader title="Your roadmap" />
        <Card>
          <EmptyState icon={<IconMap size={22} />} title="You do not have a roadmap yet"
            action={<ButtonLink to="/recommendations">Choose a target role</ButtonLink>}>
            Choose the role you want next. Your ranked courses become a roadmap you can track here.
          </EmptyState>
        </Card>
      </Page>
    );
  }

  const done = items.filter((i) => i.status === "completed").length;
  const hoursLeft = items.filter((i) => i.status !== "completed").reduce((t, i) => t + (byId.get(i.training_id)?.hours ?? 0), 0);

  return (
    <Page>
      <div className="dash-head">
        <PageHeader eyebrow={role ? `Target role: ${role.title}` : undefined} title="Your roadmap"
          lede={<>{done} of {items.length} courses complete.{hoursLeft ? ` About ${hoursLeft} hours to go.` : done === items.length ? " Every course is done." : ""}</>}
          actions={<ButtonLink to="/recommendations" variant="secondary" size="sm">Change target role</ButtonLink>} />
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
              <p className="ui-muted">Nice work. It is on your profile now.</p>
            </div>
            <ButtonLink to="/profile#achievements" variant="secondary" size="sm">See your badges</ButtonLink>
          </div>
        </Card>
      ) : null}
      {done === items.length ? <Notice kind="success">Roadmap complete. Pick your next role to keep going.</Notice> : null}
      <ErrorNotice error={progress.error} />

      {MILESTONES.map((m, idx) => {
        const list = items.filter((i) => i.milestone === m);
        if (!list.length) return null;
        const mDone = list.filter((i) => i.status === "completed").length;
        const finished = mDone === list.length;
        const open = expanded[m] ?? !finished;
        return (
          <Card key={m} flush>
            <div className="road-head">
              <div className="ui-spread">
                <CardHeader title={<><span className={finished ? "road-step is-done" : "road-step"}>{idx + 1}</span>{m}</>} />
                <span className="ui-row" style={{ gap: 6 }}>
                  <span className="ui-card__meta ui-num">{finished ? "Complete" : `${mDone} of ${list.length} complete`}</span>
                  {finished ? (
                    <Button size="sm" variant="ghost" className="ui-btn--icon" aria-expanded={open}
                      aria-label={open ? `Hide ${m} courses` : `Show ${m} courses`}
                      onClick={() => setExpanded({ ...expanded, [m]: !open })}>
                      {open ? <IconChevronUp /> : <IconChevronDown />}
                    </Button>
                  ) : null}
                </span>
              </div>
              <ProgressBar value={(mDone / list.length) * 100} label={`${m} progress`} />
            </div>
            {open ? (
              <ol className="ui-list">
                {list.map((i) => (
                  <CourseRow key={i.training_id} item={i} course={byId.get(i.training_id)}
                    pending={progress.pending === i.training_id}
                    onUpdate={(status) => void progress.update(i.training_id, i.title, status)} />
                ))}
              </ol>
            ) : null}
          </Card>
        );
      })}
      <p className="ui-card__meta">Completing a course raises the matching skills on your profile. <Link to="/profile">See your skills</Link></p>
    </Page>
  );
}
