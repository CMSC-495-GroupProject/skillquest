import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Profile, Roadmap, RoleRequirements, Skill, Status, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  Button, ButtonLink, Card, Chip, EmptyState, ErrorState, LevelMeter, Page, PageSkeleton, SelectField, Sheet,
} from "../ui/components";
import {
  IconArrowRight, IconAward, IconBriefcase, IconChart, IconChat, IconCode, IconCompass, IconLayers, IconSearch,
  IconServer, IconUsers,
} from "../ui/icons";

const LEVELS = ["Any level", "Level 1", "Level 2", "Level 3", "Level 4", "Level 5"];
const ROW = 4;
const AREA_ICON: Record<string, (p: { size?: number }) => ReactNode> = {
  Data: IconChart, Programming: IconCode, Engineering: IconLayers, Infrastructure: IconServer,
  Business: IconBriefcase, Communication: IconChat, Leadership: IconUsers,
};
const areaClass = (area: string) => `area-${area.toLowerCase().replace(/[^a-z]+/g, "-")}`;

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
    .slice(0, ROW + 1)
    .map(({ course, reason }) => ({ course, reason }));
}

/** Courses you don't have yet that most people have on their roadmap; Level 1 starters when none are popular. */
export function featured(courses: TrainingSummary[], onRoadmap: Map<number, Status>): TrainingSummary[] {
  const fresh = courses.filter((c) => !onRoadmap.has(c.training_id));
  const popular = fresh.filter((c) => (c.learners ?? 0) > 0)
    .sort((a, b) => (b.learners ?? 0) - (a.learners ?? 0) || a.title.localeCompare(b.title));
  return (popular.length ? popular : fresh.filter((c) => c.level === 1)).slice(0, ROW);
}

/** A course's subject area: the category most of its skills belong to. */
function areaOf(course: TrainingSummary, categories: Map<number, string>): string {
  const counts = new Map<string, number>();
  for (const s of course.skills) {
    const cat = categories.get(s.skill_id);
    if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "General";
}

function StatusChip({ status }: { status?: Status }) {
  if (!status) return null;
  return <Chip tone={status === "completed" ? "success" : "strong"}>{status === "completed" ? "Completed" : "On roadmap"}</Chip>;
}

function Cover({ area, level, status, large }: { area: string; level: number; status?: Status; large?: boolean }) {
  const Icon = AREA_ICON[area] ?? IconCompass;
  return (
    <div className={`cat-cover${large ? " cat-cover--lg" : ""}`}>
      <span className="cat-cover__icon" aria-hidden="true"><Icon size={large ? 22 : 16} /></span>
      <span className="cat-cover__area">{area}</span>
      <span className="cat-cover__end">
        <StatusChip status={status} />
        <span className="cat-cover__level" title={`Level ${level}`}>L{level}</span>
      </span>
    </div>
  );
}

function CourseCard({ course, area, status, note, onOpen }: {
  course: TrainingSummary; area: string; status?: Status; note?: string; onOpen: (id: number) => void;
}) {
  return (
    <article className={`cat-card ${areaClass(area)}`}>
      <Cover area={area} level={course.level} status={status} />
      <div className="cat-card__body">
        <h3 className="cat-card__title">
          <button type="button" className="cat-card__open" aria-haspopup="dialog" onClick={() => onOpen(course.training_id)}>
            {course.title}
          </button>
        </h3>
        {note ? <p className="cat-card__note">{note}</p>
          : course.description ? <p className="cat-card__desc">{course.description}</p> : null}
        <p className="cat-card__foot">{course.hours} h · {course.provider}</p>
      </div>
    </article>
  );
}

function Shelf({ title, icon, lede, children }: { title: string; icon: ReactNode; lede?: string; children: ReactNode }) {
  return (
    <section className="cat-shelf" aria-label={title}>
      <div className="cat-shelf__head">
        <span className="cat-shelf__icon" aria-hidden="true">{icon}</span>
        <h2 className="cat-shelf__title">{title}</h2>
        {lede ? <p className="cat-shelf__lede">{lede}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Preview({ course, area, courses, status, mine, why, employee, onOpen, onClose }: {
  course: TrainingSummary | null; area: string; courses: TrainingSummary[]; status?: Status; mine: Map<number, number>;
  why?: string; employee: boolean; onOpen: (id: number) => void; onClose: () => void;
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
          <div className={areaClass(area)}><Cover area={area} level={course.level} status={status} large /></div>
          {course.learners ? <p className="ui-card__meta">{course.learners} {course.learners === 1 ? "person has" : "people have"} this on their roadmap</p> : null}
          {course.description ? <p className="ui-muted">{course.description}</p> : null}
          {why ? <p className="cat-card__note">{why}</p> : null}
          {course.skills.length ? (
            <div className="ui-stack" style={{ gap: 10 }}>
              <h3 className="cat-sheet__h">What it teaches</h3>
              <ul className="ui-list cat-sheet__skills">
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
              <h3 className="cat-sheet__h">Similar courses</h3>
              <ul className="ui-list">
                {similar.map((c) => (
                  <li key={c.training_id}>
                    <button type="button" className="cat-sheet__link" onClick={() => onOpen(c.training_id)}>
                      <span>{c.title}</span>
                      <span className="ui-card__meta">Level {c.level} · {c.hours} h</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {employee ? (
            <div className="ui-row">
              {status ? <ButtonLink to="/roadmap">Open my roadmap <IconArrowRight /></ButtonLink>
                : <ButtonLink to="/recommendations" variant="secondary">Build a learning path <IconArrowRight /></ButtonLink>}
            </div>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

/** The course catalog: a hero with search and a spotlight course, area filters, shelves, and every course by area. */
export default function Catalog() {
  const { me } = useAuth();
  const employee = me?.role === "employee";
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [area, setArea] = useState("");
  const [level, setLevel] = useState(0);
  const data = useLoad(async () => {
    const [training, skills, roadmap, profile] = await Promise.all([
      api.get<{ training: TrainingSummary[] }>("/training"),
      api.get<{ skills: Skill[] }>("/skills").catch(() => ({ skills: [] as Skill[] })),
      employee ? api.get<Roadmap>(`/employees/${me!.employee_id}/roadmap`).catch(() => null) : Promise.resolve(null),
      employee ? api.get<Profile>(`/employees/${me!.employee_id}/profile`).catch(() => null) : Promise.resolve(null),
    ]);
    // The role you chose: the roadmap's target, else your career goal.
    const target = employee ? roadmap?.target_role_id ?? me!.career_goal_role_id : null;
    const reqs = target ? await api.get<RoleRequirements>(`/roles/${target}/requirements`).catch(() => null) : null;
    return { courses: training.training, skills: skills.skills, roadmap, profile, reqs };
  }, [me?.employee_id]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><h1 className="ui-title">Course catalog</h1><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { courses, skills, roadmap, profile, reqs } = data.data;
  const categories = new Map(skills.map((s) => [s.id, s.category]));
  const areaById = new Map(courses.map((c) => [c.training_id, areaOf(c, categories)]));
  const areaFor = (c: TrainingSummary) => areaById.get(c.training_id) ?? "General";
  const areas = [...new Set(courses.map(areaFor))].sort();
  const onRoadmap = new Map((roadmap?.items ?? []).map((i) => [i.training_id, i.status]));
  const mine = new Map((profile?.skills ?? []).map((s) => [s.skill_id, s.proficiency]));
  const q = query.trim().toLowerCase();
  const filtering = Boolean(q || area || level);
  const shown = courses.filter((c) =>
    (!q || c.title.toLowerCase().includes(q) || c.provider.toLowerCase().includes(q)
      || c.skills.some((s) => s.name.toLowerCase().includes(q)))
    && (!area || areaFor(c) === area)
    && (!level || c.level === level));
  const forYou = recommend(courses, reqs, mine, onRoadmap);
  const top = featured(courses, onRoadmap);
  const spotlight: Pick | null = forYou[0] ?? (top[0] ? { course: top[0], reason: "" } : null);
  const restForYou = forYou.slice(1, ROW + 1);
  const gapCount = reqs ? reqs.required_skills.filter((r) => (mine.get(r.skill_id) ?? 0) < r.min_proficiency).length : 0;
  const done = (roadmap?.items ?? []).filter((i) => i.status === "completed").length;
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
  const grid = (list: TrainingSummary[], notes?: Map<number, string>, label?: string) => (
    <ul className="cat-grid" aria-label={label}>
      {list.map((c) => (
        <li key={c.training_id}>
          <CourseCard course={c} area={areaFor(c)} status={onRoadmap.get(c.training_id)} note={notes?.get(c.training_id)}
            onOpen={openCourse} />
        </li>
      ))}
    </ul>
  );

  return (
    <Page>
      <section className="cat-hero">
        <div className="cat-hero__main">
          <p className="cat-hero__eyebrow">Course catalog</p>
          <h1 className="cat-hero__title">{reqs ? `Grow toward ${reqs.title}` : "Find your next course"}</h1>
          <p className="cat-hero__lede">
            {reqs && gapCount ? `${gapCount} skill ${gapCount === 1 ? "gap" : "gaps"} to close. Start with the courses picked for you, or search everything.`
              : `${courses.length} courses from your organization, by subject area.`}
          </p>
          <label className="cat-search">
            <IconSearch size={18} />
            <span className="sr-only">Search courses</span>
            <input type="search" placeholder="Search by course, skill or provider" value={query}
              onChange={(e) => search(e.target.value)} />
          </label>
          <dl className="cat-hero__stats">
            <div><dt>Courses</dt><dd className="ui-num">{courses.length}</dd></div>
            <div><dt>Subject areas</dt><dd className="ui-num">{areas.length}</dd></div>
            {roadmap?.items.length ? <div><dt>On your roadmap</dt><dd className="ui-num">{roadmap.items.length - done}</dd></div> : null}
            {done ? <div><dt>Completed</dt><dd className="ui-num">{done}</dd></div> : null}
          </dl>
        </div>
        {spotlight ? (
          <aside className={`cat-spot ${areaClass(areaFor(spotlight.course))}`} aria-label="Spotlight course">
            <Cover area={areaFor(spotlight.course)} level={spotlight.course.level} status={onRoadmap.get(spotlight.course.training_id)} large />
            <div className="cat-spot__body">
              <p className="cat-hero__eyebrow">{forYou[0] ? "Start here" : "Featured"}</p>
              <h2 className="cat-spot__title">{spotlight.course.title}</h2>
              {spotlight.reason ? <p className="cat-card__note">{spotlight.reason}</p>
                : <p className="cat-card__desc">{spotlight.course.description}</p>}
              <p className="cat-card__foot">{spotlight.course.hours} h · {spotlight.course.provider}</p>
              <div>
                <Button onClick={() => openCourse(spotlight.course.training_id)} aria-haspopup="dialog">
                  Preview course <IconArrowRight />
                </Button>
              </div>
            </div>
          </aside>
        ) : null}
      </section>

      <div className="cat-bar">
        <div className="cat-pills" role="group" aria-label="Subject area">
          <button type="button" className="cat-pill" aria-pressed={!area} onClick={() => setArea("")}>All</button>
          {areas.map((a) => (
            <button key={a} type="button" className={`cat-pill ${areaClass(a)}`} aria-pressed={area === a}
              onClick={() => setArea(area === a ? "" : a)}>{a}</button>
          ))}
        </div>
        <SelectField label="Level" hideLabel value={level} onChange={(e) => setLevel(Number(e.target.value))}>
          {LEVELS.map((l, i) => <option key={l} value={i}>{l}</option>)}
        </SelectField>
      </div>

      {!filtering ? (
        <>
          {restForYou.length ? (
            <Shelf title={reqs ? `Recommended for ${reqs.title}` : "Recommended for you"} icon={<IconCompass size={15} />}
              lede="From the role you chose and your skills">
              {grid(restForYou.map((p) => p.course), new Map(restForYou.map((p) => [p.course.training_id, p.reason])))}
            </Shelf>
          ) : null}
          {top.length ? (
            <Shelf title="Featured" icon={<IconAward size={15} />}
              lede={top.some((c) => c.learners) ? "Most often on roadmaps in your organization" : "Good places to start"}>
              {grid(top, new Map(top.filter((c) => c.learners).map((c) => [c.training_id, `${c.learners} ${c.learners === 1 ? "learner" : "learners"}`])))}
            </Shelf>
          ) : null}
        </>
      ) : null}

      <section className="cat-shelf" aria-label="All courses">
        <div className="cat-shelf__head">
          <h2 className="cat-shelf__title">{filtering ? "Results" : "All courses"}</h2>
          <p className="cat-shelf__lede" role="status">
            {shown.length === courses.length ? `${shown.length} courses` : `${shown.length} of ${courses.length} courses`}
          </p>
        </div>
        {!shown.length ? (
          <Card>
            <EmptyState icon={<IconSearch size={22} />} title="No courses match"
              action={<Button variant="secondary" onClick={() => { search(""); setArea(""); setLevel(0); }}>Clear filters</Button>}>
              Try a different word or remove a filter.
            </EmptyState>
          </Card>
        ) : filtering ? grid(shown, undefined, "Courses") : (
          <div className="cat-areas">
            {areas.map((a) => {
              const list = shown.filter((c) => areaFor(c) === a);
              const Icon = AREA_ICON[a] ?? IconCompass;
              return (
                <section key={a} className={`cat-area ${areaClass(a)}`} aria-label={a}>
                  <h3 className="cat-area__title"><span className="cat-area__icon" aria-hidden="true"><Icon size={14} /></span>{a}
                    <span className="cat-area__count">{list.length}</span></h3>
                  {grid(list, undefined, `${a} courses`)}
                </section>
              );
            })}
          </div>
        )}
      </section>

      <Preview course={open} area={open ? areaFor(open) : "General"} courses={courses}
        status={open ? onRoadmap.get(open.training_id) : undefined} mine={mine}
        why={open ? forYou.find((p) => p.course.training_id === open.training_id)?.reason : undefined}
        employee={employee} onOpen={openCourse} onClose={() => setParam("course", null)} />
    </Page>
  );
}
