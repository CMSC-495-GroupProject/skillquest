import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Profile, Roadmap, RoleRequirements, Skill, Status, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  Button, ButtonLink, Card, Chip, EmptyState, ErrorState, LevelMeter, Page, PageHeader, PageSkeleton, SectionHead, SelectField,
  Sheet, Stats, TextField,
} from "../ui/components";
import { IconArrowRight, IconAward, IconCompass, IconSearch } from "../ui/icons";
import { areaIcon, areaOf } from "./shared";

const LEVELS = ["Any level", "Level 1", "Level 2", "Level 3", "Level 4", "Level 5"];
const ROW = 4;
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

function StatusChip({ status }: { status?: Status }) {
  if (!status) return null;
  return <Chip tone={status === "completed" ? "success" : "strong"}>{status === "completed" ? "Completed" : "On roadmap"}</Chip>;
}

/** The course's subject area, level and roadmap status in one quiet row (cards, the spotlight and the preview). */
function AreaRow({ area, level, status }: { area: string; level: number; status?: Status }) {
  const Icon = areaIcon(area);
  return (
    <div className={`cat-meta ${areaClass(area)}`}>
      <span className="cat-meta__icon" aria-hidden="true"><Icon size={14} /></span>
      <span className="cat-meta__area">{area}</span>
      <span className="cat-meta__end">
        <StatusChip status={status} />
        <span className="cat-dots" title={`Level ${level} of 5`}>
          {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n <= level ? "is-on" : undefined} />)}
          <span className="sr-only">Level {level} of 5</span>
        </span>
      </span>
    </div>
  );
}

function CourseCard({ course, area, status, note, onOpen }: {
  course: TrainingSummary; area: string; status?: Status; note?: string; onOpen: (id: number) => void;
}) {
  return (
    <Card as="article" className="ui-card--link cat-card">
      <AreaRow area={area} level={course.level} status={status} />
      <h3 className="cat-card__title">
        <button type="button" className="cat-card__open" aria-haspopup="dialog" onClick={() => onOpen(course.training_id)}>
          {course.title}
        </button>
      </h3>
      {note ? <p className="cat-card__note">{note}</p>
        : course.skills.length ? (
          <span className="cat-card__raises">{course.skills.map((sk) => `${sk.name} → ${sk.raises_to}`).join(", ")}</span>
        ) : course.description ? <p className="cat-card__desc">{course.description}</p> : null}
      <p className="cat-card__foot"><span>{course.hours} h · {course.provider}</span><span className="cat-card__cue" aria-hidden="true">Preview →</span></p>
    </Card>
  );
}

function Shelf({ title, icon, meta, children }: { title: string; icon: ReactNode; meta?: string; children: ReactNode }) {
  return (
    <section className="cat-shelf" aria-label={title}>
      <SectionHead title={title} icon={icon} meta={meta} />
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
          <AreaRow area={area} level={course.level} status={status} />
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

/** The course catalog, on the shared page structure: header, toolbar, stats, a spotlight, shelves, every course by area. */
export default function Catalog() {
  const { me } = useAuth();
  const employee = me?.role === "employee";
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      const box = document.querySelector<HTMLInputElement>('input[name="catalog-search"]');
      if (box) {
        e.preventDefault();
        box.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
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
  if (!data.data) return <Page><PageHeader eyebrow="Course catalog" title="Find your next course." /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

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
      <PageHeader eyebrow="Course catalog"
        title={reqs ? `Grow toward ${reqs.title}.` : "Find your next course."}
        dim={reqs && gapCount ? `${gapCount} skill ${gapCount === 1 ? "gap" : "gaps"} to close.` : `${courses.length} courses.`}
        lede="Start with the courses picked for your role, or search and filter everything. Select a course to preview it." />

      <Card className="cat-tools">
        <div className="cat-tools__row">
          <TextField label="Search courses" hideLabel type="search" name="catalog-search" placeholder="Search by course, skill or provider"
            value={query} onChange={(e) => search(e.target.value)}
            trailing={<span className="field-icon cat-search__hint"><IconSearch size={15} /><kbd title="Press / to search">/</kbd></span>} />
          <SelectField label="Level" hideLabel value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {LEVELS.map((l, i) => <option key={l} value={i}>{l}</option>)}
          </SelectField>
        </div>
        <div className="cat-pills" role="group" aria-label="Subject area">
          <button type="button" className="cat-pill" aria-pressed={!area} onClick={() => setArea("")}>
            All<span className="cat-pill__count" aria-hidden="true">{courses.length}</span>
          </button>
          {areas.map((a) => (
            <button key={a} type="button" className={`cat-pill ${areaClass(a)}`} aria-pressed={area === a}
              onClick={() => setArea(area === a ? "" : a)}>
              {a}<span className="cat-pill__count" aria-hidden="true">{courses.filter((c) => areaFor(c) === a).length}</span>
            </button>
          ))}
        </div>
      </Card>

      <Stats label="Catalog at a glance" items={[
        { label: "Courses", value: courses.length },
        { label: "Subject areas", value: areas.length },
        { label: "On your roadmap", value: roadmap?.items.length ? roadmap.items.length - done : 0 },
        { label: "Completed", value: done },
      ]} />

      {!filtering && spotlight ? (
        <section className="cat-shelf" aria-label="Start here">
          <SectionHead title={forYou[0] ? "Start here" : "Featured pick"} icon={<IconArrowRight size={15} />}
            meta={forYou[0] && reqs ? `The biggest step toward ${reqs.title}` : undefined} />
          <Card as="article" className="cat-spot" label="Spotlight course">
            <div className="cat-spot__main">
              <AreaRow area={areaFor(spotlight.course)} level={spotlight.course.level} status={onRoadmap.get(spotlight.course.training_id)} />
              <h3 className="cat-spot__title">{spotlight.course.title}</h3>
              {spotlight.reason ? <p className="cat-card__note">{spotlight.reason}</p> : null}
              <p className="ui-muted">{spotlight.course.description}</p>
              <p className="cat-card__foot">{spotlight.course.hours} h · {spotlight.course.provider}</p>
              <div><Button shine onClick={() => openCourse(spotlight.course.training_id)} aria-haspopup="dialog">Preview course <IconArrowRight /></Button></div>
            </div>
            {spotlight.course.skills.length ? (
              <ul className="ui-list cat-spot__skills" aria-label="What it builds">
                {spotlight.course.skills.map((sk) => {
                  const have = mine.get(sk.skill_id) ?? 0;
                  return (
                    <li key={sk.skill_id}>
                      <div className="ui-spread"><span>{sk.name}</span><span className="ui-card__meta ui-num">{employee ? `You ${have} → ${sk.raises_to}` : `Up to ${sk.raises_to}`}</span></div>
                      <LevelMeter have={employee ? have : 0} need={sk.raises_to} label={sk.name} />
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </Card>
        </section>
      ) : null}

      {!filtering ? (
        <>
          {restForYou.length ? (
            <Shelf title={reqs ? `Recommended for ${reqs.title}` : "Recommended for you"} icon={<IconCompass size={15} />}
              meta="From the role you chose and your skills">
              {grid(restForYou.map((p) => p.course), new Map(restForYou.map((p) => [p.course.training_id, p.reason])))}
            </Shelf>
          ) : null}
          {top.length ? (
            <Shelf title="Featured" icon={<IconAward size={15} />}
              meta={top.some((c) => c.learners) ? "Most often on roadmaps in your organization" : "Good places to start"}>
              {grid(top, new Map(top.filter((c) => c.learners).map((c) => [c.training_id, `${c.learners} ${c.learners === 1 ? "learner" : "learners"}`])))}
            </Shelf>
          ) : null}
        </>
      ) : null}

      <section className="cat-shelf" aria-label="All courses">
        <SectionHead title={filtering ? "Results" : "All courses"} icon={<IconSearch size={15} />}
          meta={<span role="status">{shown.length === courses.length ? `${shown.length} courses` : `${shown.length} of ${courses.length} courses`}</span>} />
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
              const Icon = areaIcon(a);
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
