import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type {
  Profile, RecommendationSet, Roadmap, RoleMatchList, RoleRequirements, RoleSummary, TrainingSummary,
} from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useLoad } from "../hooks";
import { Button, Card, Chip, ErrorNotice, LevelMeter, Page, PageHeader, ProgressBar, Skeleton } from "../ui/components";
import { IconArrowRight } from "../ui/icons";
import { RolePicker } from "../ui/RolePicker";
import PathPreview from "./PathPreview";
import RoleMatches from "./RoleMatches";

export { SourceNote } from "./PathPreview";

/** Each gap as a bar: filled to the current level, a tick at the level the role needs. */
export function GapChart({ rec }: { rec: RecommendationSet }) {
  if (!rec.gaps.length) return null;
  return (
    <ul className="ui-list gap-chart" aria-label="Your skill gaps for this role">
      {rec.gaps.map((g) => (
        <li key={g.skill_id}>
          <div className="ui-spread">
            <span>{g.name}</span>
            <span className="ui-card__meta ui-num">You {g.current} · Needed {g.required}</span>
          </div>
          <div className="ui-gapbar" role="img" aria-label={`${g.name}: you have ${g.current}, the role needs ${g.required}`}>
            <span className="ui-gapbar__have" style={{ width: `${(g.current / 5) * 100}%` }} />
            <span className="ui-gapbar__need" style={{ left: `calc(${(g.required / 5) * 100}% - 1px)` }} />
          </div>
          {!g.matched ? <Chip tone="warning">No: needs a reviewer</Chip> : null}
        </li>
      ))}
    </ul>
  );
}

function ResultsSkeleton() {
  return (
    <div className="ui-grid" role="status" aria-live="polite">
      <span className="sr-only">Ranking courses for your gaps. This can take up to 10 seconds.</span>
      <div className="ui-span-5"><Skeleton height={260} radius={20} /></div>
      <div className="ui-span-7 ui-stack">
        <Skeleton height={120} radius={20} /><Skeleton height={120} radius={20} />
      </div>
    </div>
  );
}

/** How the chosen role compares with your profile: what you already meet, and the skills it needs. */
function RoleFit({ reqs, mine }: { reqs: RoleRequirements | null; mine: Map<number, number> }) {
  if (!reqs) return <Skeleton height={120} radius={14} />;
  const list = [...(reqs.required_skills ?? [])].sort((a, b) => b.importance - a.importance);
  const met = list.filter((r) => (mine.get(r.skill_id) ?? 0) >= r.min_proficiency).length;
  return (
    <div className="role-fit">
      <div className="ui-spread">
        <span className="role-fit__title">{reqs.title}</span>
        <span className="ui-card__meta ui-num">You meet {met} of {list.length} skills</span>
      </div>
      <ProgressBar value={list.length ? (met / list.length) * 100 : 0} label={`Skills met for ${reqs.title}`} />
      <ul className="role-fit__skills">
        {list.slice(0, 6).map((r) => {
          const have = mine.get(r.skill_id) ?? 0;
          return (
            <li key={r.skill_id}>
              <span>{r.name}</span>
              <LevelMeter have={have} need={r.min_proficiency} label={r.name} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}


export default function Recommendations() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const catalog = useLoad(async () => {
    const [roles, training, roadmap, profile, matches] = await Promise.all([
      api.get<{ roles: RoleSummary[] }>("/roles"),
      api.get<{ training: TrainingSummary[] }>("/training").catch(() => ({ training: [] as TrainingSummary[] })),
      api.get<Roadmap>(`/employees/${me!.employee_id}/roadmap`).catch(() => null),
      api.get<Profile>(`/employees/${me!.employee_id}/profile`).catch(() => null),
      api.get<RoleMatchList>(`/employees/${me!.employee_id}/role-matches`).catch(() => null),
    ]);
    return { roles: roles.roles, training: training.training, roadmap, profile, matches };
  }, []);
  const asked = Number(params.get("role")) || null;
  const [roleId, setRoleId] = useState<number | null>(asked ?? me?.career_goal_role_id ?? null);
  const fit = useLoad(async () => (roleId ? api.get<RoleRequirements>(`/roles/${roleId}/requirements`).catch(() => null) : null), [roleId]);
  const [rec, setRec] = useState<RecommendationSet | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const autoRan = useRef(false);
  const [browse, setBrowse] = useState(false);

  async function preview(id: number | null = roleId) {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      setRec(await api.post<RecommendationSet>("/recommendations", { employee_id: me!.employee_id, target_role_id: id }));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  // Arriving from the assessment (or a "Preview path" link) with ?role= shows that role's path straight away.
  useEffect(() => {
    if (asked && !autoRan.current) {
      autoRan.current = true;
      setRoleId(asked);
      void preview(asked);
    }
  }, [asked]);

  function submit(e: FormEvent) {
    e.preventDefault();
    void preview();
  }

  const roles = catalog.data?.roles ?? [];
  const courses = new Map((catalog.data?.training ?? []).map((t) => [t.training_id, t]));
  const mine = new Map((catalog.data?.profile?.skills ?? []).map((sk) => [sk.skill_id, sk.proficiency]));
  const role = roles.find((r) => r.id === roleId);
  const current = catalog.data?.roadmap ?? null;
  const currentRole = roles.find((r) => r.id === current?.target_role_id);
  // People with skills on their profile start from roles ranked by fit; everyone else picks from the career paths.
  const matches = catalog.data?.profile?.skills?.length && catalog.data.matches?.roles?.length ? catalog.data.matches : null;
  const showMatches = Boolean(matches) && !browse;
  const pace = catalog.data?.profile?.pace_hours ?? 4;

  return (
    <Page>
      <PageHeader eyebrow={rec ? "Path preview · nothing changes until you start it" : "Learning path"}
        title={rec && role ? `${role.title}.` : showMatches ? "Where to next?" : "Find your learning path"}
        dim={rec && role ? `${rec.gaps.length} ${rec.gaps.length === 1 ? "gap" : "gaps"}, ${rec.recommendations.length} courses.`
          : showMatches && !busy ? "Roles ranked by how close you are." : undefined}
        lede={rec ? "Each course is listed under the gap it closes, numbered in the order you take them. Skip anything you already know, set your pace, then start the path."
          : showMatches ? undefined
            : "Choose the role you want next. We compare it with your skills and suggest the courses that close the gap. You see the path before anything changes."} />

      <ErrorNotice error={catalog.error ?? error} />
      {error?.code === "CONFLICT" ? <p><Link to="/assessment">Complete your self-assessment</Link> first.</p> : null}
      {busy ? <ResultsSkeleton /> : null}

      {rec && !busy ? (
        <PathPreview key={rec.recommendation_id} rec={rec} role={role} courses={courses} current={current} currentRole={currentRole}
          pace={pace} employeeId={me!.employee_id}
          onChooseAnother={() => { setRec(null); if (asked) setParams({}, { replace: true }); }} />
      ) : null}

      {!rec && !busy && showMatches && matches ? (
        <RoleMatches data={matches} pace={pace} onBrowse={() => setBrowse(true)}
          onPreview={(id) => { setRoleId(id); void preview(id); }} />
      ) : null}

      {!rec && !busy && !showMatches ? (
        <Card>
          <form onSubmit={submit} className="rec-form" aria-label="Target role">
            {catalog.loading && !roles.length ? <Skeleton height={180} radius={14} /> : (
              <RolePicker roles={roles} value={roleId} goalId={me?.career_goal_role_id ?? null}
                currentId={current?.target_role_id ?? null} onChange={setRoleId} />
            )}
            {roleId ? (
              <div className="rec-form__foot">
                <RoleFit reqs={fit.data ?? null} mine={mine} />
                <Button type="submit" size="lg" shine busy={busy} disabled={busy}>Preview path <IconArrowRight /></Button>
              </div>
            ) : <p className="ui-card__meta">Choose a path and a level to see how you compare.</p>}
            {matches ? <button type="button" className="ui-link-btn" onClick={() => setBrowse(false)}>Back to roles that fit you</button> : null}
          </form>
        </Card>
      ) : null}
    </Page>
  );
}
