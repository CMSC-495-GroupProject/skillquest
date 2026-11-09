import { useState } from "react";
import type { RoleMatch, RoleMatchList } from "../api/types";
import { Button, Card } from "../ui/components";
import { IconArrowRight, IconCheck } from "../ui/icons";
import { Toggle } from "../ui/rating";
import { dateLabel, readyDate } from "./shared";

type Filter = "all" | "path" | "new";
const MAX_COMPARE = 3;
const SHOWN = 6;

/** How many of a role's courses are also on the goal role's path (courses are only taken once). */
function overlap(role: RoleMatch, goal?: RoleMatch): number {
  if (!goal) return 0;
  const onGoal = new Set(goal.course_ids);
  return role.course_ids.filter((c) => onGoal.has(c)).length;
}

function towardGoal(role: RoleMatch, goal?: RoleMatch): string | null {
  if (!goal) return null;
  if (role.role_id === goal.role_id) return "This is your goal";
  if (!role.course_ids.length) return null;
  const n = overlap(role, goal);
  if (!n) return null;
  if (n < role.course_ids.length) return `${n} of ${role.course_ids.length} courses also count toward your goal`;
  return n === 1 ? "Its course also counts toward your goal" : `All ${n} courses also count toward your goal`;
}

/**
 * Roles ranked by how close the employee is: skills met, skills to grow, hours and a ready-by date at their pace.
 * Up to three can be compared side by side; "Preview path" opens that role's path.
 */
export default function RoleMatches({ data, pace, onPreview, onBrowse }: {
  data: RoleMatchList; pace: number; onPreview: (roleId: number) => void; onBrowse: () => void;
}) {
  const goal = data.roles.find((r) => r.role_id === data.goal_role_id);
  const [filter, setFilter] = useState<Filter>("all");
  const [compare, setCompare] = useState<number[]>(goal ? [goal.role_id] : []);
  const [more, setMore] = useState(false);

  const kind = (r: RoleMatch): Filter => (goal && r.family === goal.family ? "path" : "new");
  const listed = data.roles.filter((r) => filter === "all" || kind(r) === filter);
  // The goal always stays in view, even when it is not among the closest roles.
  const top = listed.slice(0, more ? listed.length : SHOWN);
  const shown = goal && listed.includes(goal) && !top.includes(goal) ? [...top, goal] : top;
  const cols = data.roles.filter((r) => compare.includes(r.role_id));
  const ready = (r: RoleMatch) => (r.hours ? dateLabel(readyDate(r.hours, pace)) : "Now");
  const stone = goal ? cols.find((r) => r.role_id !== goal.role_id && r.course_ids.length > 0
    && overlap(r, goal) === r.course_ids.length) : undefined;

  function toggle(id: number) {
    setCompare(compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id].slice(-MAX_COMPARE));
  }

  return (
    <>
      <div className="ui-spread" style={{ alignItems: "flex-end" }}>
        <p className="ui-card__meta">Matched against the skills on your profile. Ready-by dates assume {pace} hours of learning a week.</p>
        {goal ? (
          <Toggle label="Show roles" value={filter} onChange={setFilter} options={[
            { value: "all", label: "Best fit" }, { value: "path", label: "Your career path" }, { value: "new", label: "New direction" }]} />
        ) : null}
      </div>

      <ul className="match-grid" aria-label="Roles that fit you">
        {shown.map((r) => {
          const isGoal = r.role_id === goal?.role_id;
          const uses = r.met_skills.slice(0, 2).join(" and ");
          const tag = isGoal ? "Your goal" : `${kind(r) === "path" ? "Your career path" : "New direction"}${uses ? ` · uses your ${uses}` : ""}`;
          const toward = towardGoal(r, goal);
          return (
            <li key={r.role_id}>
              <Card as="article" label={r.title} className="match-card">
                <div className="ui-spread" style={{ alignItems: "flex-start" }}>
                  <div className="ui-stack" style={{ gap: 4 }}>
                    <span className={isGoal ? "match-tag is-goal" : "match-tag"}>{tag}</span>
                    <h2 className="match-card__title">{r.title}</h2>
                  </div>
                  <div className="match-card__hours">
                    <span className="ui-num">{r.hours ? `${r.hours} h` : "Ready"}</span>
                    <span className="ui-card__meta">{r.hours ? "to ready" : "you meet every skill"}</span>
                  </div>
                </div>
                <div className="ui-stack" style={{ gap: 6 }}>
                  <div className="ui-spread">
                    <strong className="match-card__met">You meet {r.met} of {r.required} skills</strong>
                    <span className="ui-card__meta">Ready by {ready(r)}</span>
                  </div>
                  <span className="match-dots" role="img" aria-label={`You meet ${r.met} of ${r.required} skills`}>
                    {Array.from({ length: r.required }, (_, i) => <i key={i} className={i < r.met ? "is-on" : undefined} />)}
                  </span>
                </div>
                {r.gaps.length ? (
                  <div className="ui-stack" style={{ gap: 6 }}>
                    <span className="ui-card__meta">Skills to grow</span>
                    <div className="ui-row" style={{ gap: 6 }}>
                      {r.gaps.slice(0, 4).map((g) => (
                        <span key={g.skill_id} className="ui-chip">{g.name} {g.current ? `${g.current} → ${g.required}` : `→ ${g.required} (new)`}</span>
                      ))}
                      {r.gaps.length > 4 ? <span className="ui-chip">+{r.gaps.length - 4} more</span> : null}
                    </div>
                  </div>
                ) : null}
                {toward ? <p className="match-card__toward"><IconCheck size={14} />{toward}</p> : null}
                <div className="match-card__foot">
                  <label className="match-compare">
                    <input type="checkbox" checked={compare.includes(r.role_id)} onChange={() => toggle(r.role_id)} />
                    Compare<span className="sr-only"> {r.title}</span>
                  </label>
                  <Button size="sm" variant={r === shown[0] ? "primary" : "secondary"} onClick={() => onPreview(r.role_id)}
                    aria-label={`Preview path to ${r.title}`}>
                    Preview path <IconArrowRight />
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <div className="ui-row">
        {listed.length > SHOWN && !more ? <Button variant="secondary" size="sm" onClick={() => setMore(true)}>Show all {listed.length} roles</Button> : null}
        <button type="button" className="ui-link-btn" onClick={onBrowse}>Browse all career paths</button>
      </div>

      {cols.length >= 2 ? (
        <Card label="Compare roles">
          <div className="ui-spread"><h2 className="ui-card__title">Side by side</h2><span className="ui-card__meta">{cols.length} roles selected</span></div>
          <div className="match-table-wrap">
            <table className="ui-table match-table">
              <thead>
                <tr><th scope="col"><span className="sr-only">Measure</span></th>{cols.map((c) => <th key={c.role_id} scope="col">{c.title}</th>)}</tr>
              </thead>
              <tbody>
                <tr><th scope="row">Skills you meet</th>{cols.map((c) => <td key={c.role_id} className="ui-num">{c.met} of {c.required}</td>)}</tr>
                <tr><th scope="row">Hours to ready</th>{cols.map((c) => <td key={c.role_id} className="ui-num">{c.hours} h</td>)}</tr>
                <tr><th scope="row">Ready by, at {pace} h a week</th>{cols.map((c) => <td key={c.role_id}>{ready(c)}</td>)}</tr>
                <tr><th scope="row">Courses</th>{cols.map((c) => <td key={c.role_id} className="ui-num">{c.course_ids.length}</td>)}</tr>
                {goal ? (
                  <tr><th scope="row">Count toward your goal</th>{cols.map((c) => (
                    <td key={c.role_id}>{c.role_id === goal.role_id ? "It is your goal" : `${overlap(c, goal)} of ${c.course_ids.length}`}</td>
                  ))}</tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {stone && goal ? (
            <p className="match-stone">
              Stepping stone: every course for {stone.title} is also on your {goal.title} path, so you reach it
              {stone.hours ? ` in about ${Math.ceil(stone.hours / pace)} weeks` : " now"} without losing any progress toward your goal.
            </p>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}
