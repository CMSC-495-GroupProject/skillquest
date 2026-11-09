import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Profile, Roadmap as RoadmapData, RoadmapItem, RoleSummary, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  BadgeEmblem, Button, ButtonLink, Card, EmptyState, ErrorNotice, ErrorState, Notice, Page,
  PageHeader, PageSkeleton, ProgressRing, StatusDot,
} from "../ui/components";
import { IconChevronDown, IconChevronUp, IconMap } from "../ui/icons";
import { Toggle } from "../ui/rating";
import { useToast } from "../ui/toast";
import { dateLabel, MILESTONES, PACES, readyDate, shortDate, useProgress } from "./shared";

function CourseRow({ item, course, pending, current, onUpdate }: {
  item: RoadmapItem; course?: TrainingSummary; pending: boolean; current: boolean;
  onUpdate: (status: "in_progress" | "completed") => void;
}) {
  const [open, setOpen] = useState(false);
  const done = item.status === "completed";
  const raises = course?.skills.map((sk) => `${sk.name} → ${sk.raises_to}`).join(", ");
  const meta = [course ? `${course.hours} h` : null, course?.provider, raises].filter(Boolean).join(" · ");
  return (
    <li className={current ? "road-item is-current" : done ? "road-item is-done" : "road-item"}>
      <span className="road-item__node" aria-hidden="true"><StatusDot status={item.status} /></span>
      <div className="road-item__body">
        {current ? <span className="ui-eyebrow" style={{ margin: 0 }}>Up next</span> : null}
        <h3 className={done ? "road-item__title is-done" : "road-item__title"}>{item.title}</h3>
        {meta ? <span className="road-item__meta">{meta}</span> : null}
        {current || open ? <p className="ui-card__meta">{item.reason}</p> : null}
        {!current && !done ? (
          <button type="button" className="ui-link-btn road-item__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Less" : "Why this course"}<span className="sr-only"> for {item.title}</span>
          </button>
        ) : null}
      </div>
      <div className="road-item__actions">
        {done ? (
          <span className="ui-card__meta">Done{item.completed_at ? ` ${shortDate(item.completed_at)}` : ""}</span>
        ) : item.status === "in_progress" ? (
          <Button size={current ? "md" : "sm"} busy={pending} onClick={() => onUpdate("completed")} aria-label={`Mark ${item.title} complete`}>
            Mark complete
          </Button>
        ) : (
          <Button size={current ? "md" : "sm"} variant={current ? "primary" : "secondary"} busy={pending} onClick={() => onUpdate("in_progress")}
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
    const [roadmap, roles, training, profile] = await Promise.all([
      api.get<RoadmapData>(`/employees/${id}/roadmap`),
      api.get<{ roles: RoleSummary[] }>("/roles").catch(() => ({ roles: [] as RoleSummary[] })),
      api.get<{ training: TrainingSummary[] }>("/training").catch(() => ({ training: [] as TrainingSummary[] })),
      api.get<Profile>(`/employees/${id}/profile`).catch(() => null),
    ]);
    return { roadmap, roles: roles.roles, courses: training.training, pace: profile?.pace_hours ?? 4 };
  }, [id]);
  const progress = useProgress(id, data.reload);
  const toast = useToast();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [paceOverride, setPace] = useState<number | null>(null);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Your roadmap" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { roadmap, roles, courses } = data.data;
  const pace = paceOverride ?? data.data.pace;
  async function changePace(n: number) {
    setPace(n);
    try {
      await api.put(`/employees/${id}/pace`, { hours_per_week: n });
    } catch {
      toast("Could not save your pace", "danger");
    }
  }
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
  const next = items.find((i) => i.status === "in_progress") ?? items.find((i) => i.status === "not_started");
  const groups = MILESTONES.map((m) => {
    const list = items.filter((i) => i.milestone === m);
    return { name: m as string, list, done: list.filter((i) => i.status === "completed").length };
  }).filter((g) => g.list.length);
  const currentGroup = groups.find((g) => g.done < g.list.length) ?? groups[groups.length - 1]!;
  const hoursLeft = items.filter((i) => i.status !== "completed").reduce((t, i) => t + (byId.get(i.training_id)?.hours ?? 0), 0);

  return (
    <Page>
      <PageHeader eyebrow={role ? `Target role: ${role.title}` : undefined} title="Your roadmap."
        dim={hoursLeft ? `Ready by ${dateLabel(readyDate(hoursLeft, pace))}.` : done === items.length ? "Every course is done." : undefined}
        lede={<>{done} of {items.length} courses complete{hoursLeft ? `, about ${hoursLeft} hours to go at ${pace} hours a week` : ""}.</>}
        actions={<><ButtonLink to="/recommendations" variant="secondary" size="sm">Change target role</ButtonLink>
          <ProgressRing value={roadmap.progress_pct} label="Roadmap progress" /></>} />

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

      {/* one bar across the top: each milestone's share of the courses, filled as they're done */}
      <Card className="road-track" label="Milestones">
        <div className="road-track__bars" style={{ gridTemplateColumns: groups.map((g) => `${g.list.length}fr`).join(" ") }}>
          {groups.map((g) => (
            <span key={g.name} className="road-track__bar"><span style={{ width: `${(g.done / g.list.length) * 100}%` }} /></span>
          ))}
        </div>
        <div className="road-track__labels" style={{ gridTemplateColumns: groups.map((g) => `${g.list.length}fr`).join(" ") }}>
          {groups.map((g) => (
            <span key={g.name} className={g === currentGroup ? "is-current" : undefined}>
              <strong>{g.name}</strong> <span className="ui-card__meta">{g.done} of {g.list.length}{g === currentGroup && g.done < g.list.length ? " · now" : ""}</span>
            </span>
          ))}
        </div>
        {hoursLeft ? (
          <div className="road-track__pace">
            <span className="ui-card__meta">Your pace, hours a week</span>
            <Toggle label="Hours of learning a week" value={pace} onChange={(n) => void changePace(n)}
              options={PACES.map((n) => ({ value: n, label: `${n} h` }))} />
          </div>
        ) : null}
      </Card>

      {groups.map((g, idx) => {
        const finished = g.done === g.list.length;
        const later = groups.indexOf(currentGroup) < idx && !finished;
        const open = expanded[g.name] ?? !finished;
        const hours = g.list.filter((i) => i.status !== "completed").reduce((t, i) => t + (byId.get(i.training_id)?.hours ?? 0), 0);
        return (
          <section key={g.name} className={later ? "road-group is-later" : "road-group"} aria-label={g.name}>
            <div className="road-group__head">
              <span className={finished ? "road-step is-done" : later ? "road-step is-later" : "road-step"}>{idx + 1}</span>
              <h2 className="road-group__title">{g.name}</h2>
              <span className="road-group__meta">
                {finished ? "Complete" : later ? `After ${groups[idx - 1]?.name ?? "the milestone before"} · ${hours} h` : `${g.done} of ${g.list.length} complete · ${hours} h left`}
              </span>
              {finished ? (
                <Button size="sm" variant="ghost" className="ui-btn--icon" aria-expanded={open}
                  aria-label={open ? `Hide ${g.name} courses` : `Show ${g.name} courses`}
                  onClick={() => setExpanded({ ...expanded, [g.name]: !open })}>
                  {open ? <IconChevronUp /> : <IconChevronDown />}
                </Button>
              ) : null}
            </div>
            {open ? (
              <ol className="road-line">
                {g.list.map((i) => (
                  <CourseRow key={i.training_id} item={i} course={byId.get(i.training_id)} current={i === next}
                    pending={progress.pending === i.training_id}
                    onUpdate={(status) => void progress.update(i.training_id, i.title, status)} />
                ))}
              </ol>
            ) : null}
          </section>
        );
      })}
      <p className="ui-card__meta">Completing a course raises the matching skills on your profile. <Link to="/profile">See your skills</Link></p>
    </Page>
  );
}
