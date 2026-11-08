import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Roadmap, TrainingSummary } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { useLoad } from "../hooks";
import {
  Button, Card, Chip, EmptyState, ErrorState, Page, PageHeader, PageSkeleton, SelectField, TextField,
} from "../ui/components";
import { IconSearch } from "../ui/icons";

const LEVELS = ["Any level", "Level 1", "Level 2", "Level 3", "Level 4", "Level 5"];

/** Every course, searchable by title, provider or skill, with skill and level filters. */
export default function Catalog() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [skill, setSkill] = useState("");
  const [level, setLevel] = useState(0);
  const data = useLoad(async () => {
    const [training, roadmap] = await Promise.all([
      api.get<{ training: TrainingSummary[] }>("/training"),
      me?.role === "employee"
        ? api.get<Roadmap>(`/employees/${me.employee_id}/roadmap`).catch(() => null)
        : Promise.resolve(null),
    ]);
    return { courses: training.training, roadmap };
  }, [me?.employee_id]);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Course catalog" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;

  const { courses, roadmap } = data.data;
  const onRoadmap = new Map((roadmap?.items ?? []).map((i) => [i.training_id, i.status]));
  const skills = [...new Set(courses.flatMap((c) => c.skills.map((s) => s.name)))].sort();
  const q = query.trim().toLowerCase();
  const shown = courses.filter((c) =>
    (!q || c.title.toLowerCase().includes(q) || c.provider.toLowerCase().includes(q)
      || c.skills.some((s) => s.name.toLowerCase().includes(q)))
    && (!skill || c.skills.some((s) => s.name === skill))
    && (!level || c.level === level));

  function search(v: string) {
    setQuery(v);
    const next = new URLSearchParams(params);
    if (v) next.set("q", v); else next.delete("q");
    setParams(next, { replace: true });
  }

  return (
    <Page>
      <PageHeader title="Course catalog" lede={`${courses.length} courses from your organization. Courses on your roadmap are marked.`} />
      <Card>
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
      </Card>
      <p className="ui-card__meta" role="status">{shown.length === courses.length ? `${shown.length} courses` : `${shown.length} of ${courses.length} courses`}</p>
      {shown.length ? (
        <ul className="ui-grid catalog-grid" aria-label="Courses">
          {shown.map((c) => {
            const status = onRoadmap.get(c.training_id);
            return (
              <li key={c.training_id} className="ui-span-4">
                <Card as="article" className="catalog-card">
                  <div className="ui-spread" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                    <h2 className="ui-card__title">{c.title}</h2>
                    {status ? <Chip tone={status === "completed" ? "success" : "strong"}>{status === "completed" ? "Completed" : "On roadmap"}</Chip> : null}
                  </div>
                  {c.description ? <p className="ui-card__meta catalog-card__desc">{c.description}</p> : null}
                  <div className="ui-row ui-card__foot">
                    <Chip>{c.hours} hours</Chip><Chip>Level {c.level}</Chip><Chip>{c.provider}</Chip>
                  </div>
                  {c.skills.length ? (
                    <p className="ui-card__meta">Teaches {c.skills.map((s) => `${s.name} to ${s.raises_to}`).join(", ")}</p>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card>
          <EmptyState icon={<IconSearch size={22} />} title="No courses match"
            action={<Button variant="secondary" onClick={() => { search(""); setSkill(""); setLevel(0); }}>Clear filters</Button>}>
            Try a different word or remove a filter.
          </EmptyState>
        </Card>
      )}
    </Page>
  );
}
