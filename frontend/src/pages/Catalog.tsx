import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Profile, Roadmap, RoleRequirements, Status, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  Button, ButtonLink, Card, Chip, EmptyState, ErrorState, LevelMeter, Page, PageHeader, PageSkeleton, SelectField, Sheet,
  TextField,
} from "../ui/components";
import { IconArrowRight, IconAward, IconCompass, IconSearch } from "../ui/icons";

const LEVELS = ["Any level", "Level 1", "Level 2", "Level 3", "Level 4", "Level 5"];
const ROW = 4;

interface Pick { course: TrainingSummary; reason: string }

/** Courses not on the roadmap that close the chosen role's gaps, biggest weighted gain first. */
export function recommend(courses: TrainingSummary[], reqs: RoleRequirements | null, mine: Map<number, number>,
  onRoadmap: Map<number, Status>): Pick[] {
  if (!reqs) return [];
  const gaps = reqs.required_skills.filter((r) => (mine.get(r.skill_id) ?? 0) < r.min_proficiency);
  const scored = courses.filter((c) => !onRoadmap.has(c.training_id)).map((c) => {
    let score = 0;
    const raises: string[] = [];
    for (const s of c.skills) {
      const gap = gaps.find((g) => g.skill_id === s.skill_id);
      const have = mine.get(s.skill_id) ?? 0;
      const gain = gap ? Math.min(s.raises_to, gap.min_proficiency) - have : 0;
      if (gap && gain > 0) {
        score += gain * gap.importance;
        raises.push(`${s.name} ${have} to ${Math.min(s.raises_to, gap.min_proficiency)}`);
      }
    }
    return { course: c, score, reason: `Raises ${raises.join(", ")}` };
  });
  return scored.filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.course.hours - b.course.hours)
    .slice(0, ROW)
    .map(({ course, reason }) => ({ course, reason }));
}

/** Courses you don't have yet that most people have on their roadmap; Level 1 starters when none are popular. */
export function featured(courses: TrainingSummary[], onRoadmap: Map<number, Status>): TrainingSummary[] {
  const fresh = courses.filter((c) => !onRoadmap.has(c.training_id));
  const popular = fresh.filter((c) => (c.learners ?? 0) > 0)
    .sort((a, b) => (b.learners ?? 0) - (a.learners ?? 0) || a.title.localeCompare(b.title));
  return (popular.length ? popular : fresh.filter((c) => c.level === 1)).slice(0, ROW);
}

function StatusChip({ status }: { status?: Status }) {
  if (!status) return null;
  return <Chip tone={status === "completed" ? "success" : "strong"}>{status === "completed" ? "Completed" : "On roadmap"}</Chip>;
}

function CourseCard({ course, status, note, onOpen }: {
  course: TrainingSummary; status?: Status; note?: string; onOpen: (id: number) => void;
}) {
  return (
    <Card as="article" className="catalog-card">
      <div className="ui-spread catalog-card__top">
        <span className="catalog-card__eyebrow">{course.provider} · Level {course.level}</span>
        <StatusChip status={status} />
      </div>
      <h3 className="ui-card__title catalog-card__title">
        <button type="button" className="catalog-card__open" aria-haspopup="dialog" onClick={() => onOpen(course.training_id)}>
          {course.title}
        </button>
      </h3>
      {note ? <p className="catalog-card__note">{note}</p>
        : course.description ? <p className="ui-card__meta catalog-card__desc">{course.description}</p> : null}
      <div className="catalog-card__foot ui-card__meta">
        <span>{course.hours} h</span>
        {course.skills.length ? <span>{course.skills.map((s) => s.name).join(", ")}</span> : null}
      </div>
    </Card>
  );
}

function Shelf({ title, icon, lede, picks, onRoadmap, onOpen }: {
  title: string; icon: ReactNode; lede: string; picks: Pick[]; onRoadmap: Map<number, Status>;
  onOpen: (id: number) => void;
}) {
  if (!picks.length) return null;
  return (
    <section className="catalog-shelf" aria-label={title}>
      <div className="catalog-shelf__head">
        <span className="catalog-shelf__icon" aria-hidden="true">{icon}</span>
        <div>
          <h2 className="catalog-shelf__title">{title}</h2>
          <p className="ui-card__meta">{lede}</p>
        </div>
      </div>
      <ul className="catalog-grid">
        {picks.map((p) => (
          <li key={p.course.training_id}>
            <CourseCard course={p.course} status={onRoadmap.get(p.course.training_id)} note={p.reason} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Preview({ course, courses, status, mine, why, employee, onOpen, onClose }: {
  course: TrainingSummary | null; courses: TrainingSummary[]; status?: Status; mine: Map<number, number>; why?: string;
  employee: boolean; onOpen: (id: number) => void; onClose: () => void;
}) {
  const ids = new Set(course?.skills.map((s) => s.skill_id));
  const similar = course
    ? courses.filter((c) => c.training_id !== course.training_id && c.skills.some((s) => ids.has(s.skill_id)))
      .sort((a, b) => Math.abs(a.level - course.level) - Math.abs(b.level - course.level)).slice(0, 3)
    : [];
  return (
    <Sheet open={course !== null} onClose={onClose} title={course?.title}
      eyebrow={course ? `${course.provider} · Level ${course.level} · ${course.hours} hours` : null}>
      {course ? (
        <>
          <div className="ui-row">
            <StatusChip status={status} />
            {course.learners ? <Chip>{course.learners} {course.learners === 1 ? "learner" : "learners"} in your organization</Chip> : null}
          </div>
          {course.description ? <p className="ui-muted">{course.description}</p> : null}
          {why ? <p className="catalog-card__note">{why}</p> : null}
          {course.skills.length ? (
            <div className="ui-stack" style={{ gap: 10 }}>
              <h3 className="catalog-sheet__h">What it teaches</h3>
              <ul className="ui-list catalog-sheet__skills">
                {course.skills.map((s) => {
                  const have = mine.get(s.skill_id) ?? 0;
                  return (
                    <li key={s.skill_id}>
                      <div className="ui-spread">
                        <span>{s.name}</span>
                        <span className="ui-card__meta ui-num">
                          {employee ? (have >= s.raises_to ? `You're at ${have} already` : `You ${have} → ${s.raises_to}`) : `Up to ${s.raises_to}`}
                        </span>
                      </div>
                      <LevelMeter have={employee ? have : 0} need={s.raises_to} label={s.name} />
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {similar.length ? (
            <div className="ui-stack" style={{ gap: 8 }}>
              <h3 className="catalog-sheet__h">Similar courses</h3>
              <ul className="ui-list catalog-sheet__similar">
                {similar.map((c) => (
                  <li key={c.training_id}>
                    <button type="button" className="catalog-sheet__link" onClick={() => onOpen(c.training_id)}>
                      <span>{c.title}</span>
                      <span className="ui-card__meta">Level {c.level} · {c.hours} h</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {employee ? (
            <div className="ui-row catalog-sheet__actions">
              {status ? <ButtonLink to="/roadmap">Open my roadmap <IconArrowRight /></ButtonLink>
                : <ButtonLink to="/recommendations" variant="secondary">Build a learning path <IconArrowRight /></ButtonLink>}
            </div>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

/** Every course, searchable by title, provider or skill, with featured and recommended shelves and a preview. */
export default function Catalog() {
  const { me } = useAuth();
  const employee = me?.role === "employee";
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [skill, setSkill] = useState("");
  const [level, setLevel] = useState(0);
  const data = useLoad(async () => {
    const [training, roadmap, profile] = await Promise.all([
      api.get<{ training: TrainingSummary[] }>("/training"),
      employee ? api.get<Roadmap>(`/employees/${me!.employee_id}/roadmap`).catch(() => null) : Promise.resolve(null),
      employee ? api.get<Profile>(`/employees/${me!.employee_id}/profile`).catch(() => null) : Promise.resolve(null),
    ]);
    // The role you chose: the roadmap's target, else your career goal.
    const target = employee ? roadmap?.target_role_id ?? me!.career_goal_role_id : null;
    const reqs = target ? await api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null) : null;
    return { courses: training.training, roadmap, profile, reqs };
  }, [me?.employee_id]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Course catalog" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { courses, roadmap, profile, reqs } = data.data;
  const onRoadmap = new Map((roadmap?.items ?? []).map((i) => [i.training_id, i.status]));
  const mine = new Map((profile?.skills ?? []).map((s) => [s.skill_id, s.proficiency]));
  const skills = [...new Set(courses.flatMap((c) => c.skills.map((s) => s.name)))].sort();
  const q = query.trim().toLowerCase();
  const filtering = Boolean(q || skill || level);
  const shown = courses.filter((c) =>
    (!q || c.title.toLowerCase().includes(q) || c.provider.toLowerCase().includes(q)
      || c.skills.some((s) => s.name.toLowerCase().includes(q)))
    && (!skill || c.skills.some((s) => s.name === skill))
    && (!level || c.level === level));
  const forYou = recommend(courses, reqs, mine, onRoadmap);
  const top = featured(courses, onRoadmap);
  const openId = Number(params.get("course")) || null;
  const open = courses.find((c) => c.training_id === openId) ?? null;

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  }
  function search(v: string) {
    setQuery(v);
    setParam("q", v);
  }
  const openCourse = (id: number) => setParam("course", String(id));

  return (
    <Page>
      <PageHeader title="Course catalog" lede={`${courses.length} courses from your organization. Select a course to preview it.`} />
      <div className="catalog-filters">
        <TextField label="Search courses" hideLabel type="search" placeholder="Search by course, skill or provider"
          value={query} onChange={(e) => search(e.target.value)}
          trailing={<span className="field-icon"><IconSearch size={14} /></span>} />
        <SelectField label="Skill" hideLabel value={skill} onChange={(e) => setSkill(e.target.value)}>
          <option value="">All skills</option>
          {skills.map((s) => <option key={s} value={s}>{s}</option>)}
        </SelectField>
        <SelectField label="Level" hideLabel value={level} onChange={(e) => setLevel(Number(e.target.value))}>
          {LEVELS.map((l, i) => <option key={l} value={i}>{l}</option>)}
        </SelectField>
      </div>

      {!filtering ? (
        <>
          <Shelf title={reqs ? `Recommended for ${reqs.title}` : "Recommended for you"} icon={<IconCompass size={16} />}
            lede="Based on the role you chose and the skills on your profile." picks={forYou} onRoadmap={onRoadmap}
            onOpen={openCourse} />
          <Shelf title="Featured" icon={<IconAward size={16} />}
            lede={top.some((c) => c.learners) ? "Most often on roadmaps in your organization." : "Good places to start."}
            picks={top.map((course) => ({
              course,
              reason: course.learners ? `${course.learners} ${course.learners === 1 ? "learner" : "learners"}` : "",
            }))}
            onRoadmap={onRoadmap} onOpen={openCourse} />
        </>
      ) : null}

      <section className="catalog-shelf" aria-label="All courses">
        <div className="ui-spread">
          <h2 className="catalog-shelf__title">{filtering ? "Results" : "All courses"}</h2>
          <p className="ui-card__meta" role="status">{shown.length === courses.length ? `${shown.length} courses` : `${shown.length} of ${courses.length} courses`}</p>
        </div>
        {shown.length ? (
          <ul className="catalog-grid" aria-label="Courses">
            {shown.map((c) => (
              <li key={c.training_id}>
                <CourseCard course={c} status={onRoadmap.get(c.training_id)} onOpen={openCourse} />
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <EmptyState icon={<IconSearch size={22} />} title="No courses match"
              action={<Button variant="secondary" onClick={() => { search(""); setSkill(""); setLevel(0); }}>Clear filters</Button>}>
              Try a different word or remove a filter.
            </EmptyState>
          </Card>
        )}
      </section>

      <Preview course={open} courses={courses} status={open ? onRoadmap.get(open.training_id) : undefined} mine={mine}
        why={open ? forYou.find((p) => p.course.training_id === open.training_id)?.reason : undefined}
        employee={employee} onOpen={openCourse} onClose={() => setParam("course", null)} />
    </Page>
  );
}
