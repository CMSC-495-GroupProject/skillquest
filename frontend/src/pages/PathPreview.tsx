import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EscalationReason, Roadmap, RecommendationSet, RoleSummary, TrainingSummary } from "../api/types";
import { toApiError, useDraft } from "../hooks";
import { Button, Card, CardHeader, Chip, ConfirmDialog, ErrorNotice, Notice, TextArea } from "../ui/components";
import { IconCheck, IconThumbDown, IconThumbUp } from "../ui/icons";
import { Toggle } from "../ui/rating";
import { useToast } from "../ui/toast";
import { dateLabel, MILESTONES, milestoneFor, PACES, readyDate, weeksFor } from "./shared";

export function SourceNote({ source }: { source: RecommendationSet["source"] }) {
  if (source === "rule_based")
    return (
      <Notice kind="warning">
        AI ranking was unavailable, so these courses are in rule-based order: the biggest, most important gaps first.
      </Notice>
    );
  if (source === "reviewer") return <Notice>Your reviewer chose these courses.</Notice>;
  return null;
}

function Feedback({ recId, trainingId }: { recId: string; trainingId: number }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send(event: "helpful" | "not_helpful") {
    setBusy(true);
    try {
      await api.post(`/recommendations/${recId}/feedback`, { training_id: trainingId, event });
      setSent(true);
    } finally {
      setBusy(false);
    }
  }
  if (sent) return <span className="ui-card__meta ui-row"><IconCheck size={13} />Thanks</span>;
  return (
    <span className="ui-row" style={{ gap: 2 }}>
      <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={busy} onClick={() => void send("helpful")}
        aria-label="Helpful" title="Helpful"><IconThumbUp /></Button>
      <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={busy} onClick={() => void send("not_helpful")}
        aria-label="Not helpful" title="Not helpful"><IconThumbDown /></Button>
    </span>
  );
}

export function AskForReview({ rec }: { rec: RecommendationSet }) {
  const toast = useToast();
  const [comment, setComment, clear] = useDraft(`escalate-${rec.recommendation_id}`, "");
  const [open, setOpen] = useState(rec.escalation_suggested);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const reason: EscalationReason = rec.gaps.some((g) => !g.matched)
    ? "no_matching_training"
    : rec.escalation_suggested ? "low_confidence" : "employee_request";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/recommendations/${rec.recommendation_id}/escalate`, { reason, comment: comment || null });
      clear();
      setDone(true);
      toast("Sent for review");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) return <Notice kind="success">Sent to your manager for review. If they approve it, this path becomes your roadmap.</Notice>;
  if (!open) return <Button variant="secondary" block onClick={() => setOpen(true)}>Ask HR to review first</Button>;
  return (
    <Card soft>
      <form onSubmit={submit} className="ui-stack" style={{ gap: 12 }}>
        <CardHeader title="Ask for a review" />
        {rec.escalation_suggested ? (
          <p className="ui-muted">These suggestions may not fully cover your gaps. A manager or HR reviewer can adjust them.</p>
        ) : null}
        <TextArea label="Anything the reviewer should know? (optional)" maxLength={500} value={comment}
          hint={`${comment.length}/500`} onChange={(e) => setComment(e.target.value)} />
        <ErrorNotice error={error} />
        <div><Button type="submit" busy={busy}>Ask HR to review</Button></div>
      </form>
    </Card>
  );
}

interface CourseRow { training_id: number; title: string; priority: number; reason: string; course?: TrainingSummary }
interface GapGroup { key: string; name: string; current?: number; required?: number; matched: boolean; courses: CourseRow[] }

/** Each course sits under the first (largest) gap it raises, so every course appears once. */
function groupByGap(rec: RecommendationSet, courses: Map<number, TrainingSummary>): GapGroup[] {
  const groups: GapGroup[] = rec.gaps.map((g) => ({ key: `gap-${g.skill_id}`, name: g.name, current: g.current,
    required: g.required, matched: g.matched, courses: [] }));
  const other: GapGroup = { key: "other", name: "Also on this path", matched: true, courses: [] };
  for (const r of rec.recommendations) {
    const course = courses.get(r.training_id);
    const at = rec.gaps.findIndex((g) => course?.skills.some((s) => s.skill_id === g.skill_id && s.raises_to > g.current));
    (at >= 0 ? groups[at]! : other).courses.push({ ...r, course });
  }
  return [...groups.filter((g) => g.courses.length || !g.matched), ...(other.courses.length ? [other] : [])];
}

/**
 * A recommended path before it becomes the roadmap: the route across milestones, each gap with the courses that close
 * it, "I know this" to skip a course, a weekly pace with a ready-by date, and Start.
 */
export default function PathPreview({ rec, role, courses, current, currentRole, pace, employeeId, onChooseAnother }: {
  rec: RecommendationSet; role?: RoleSummary; courses: Map<number, TrainingSummary>; current: Roadmap | null;
  currentRole?: RoleSummary; pace: number; employeeId: number; onChooseAnother: () => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [skipped, setSkipped] = useState<number[]>([]);
  const [hoursPerWeek, setHoursPerWeek] = useState(pace);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const groups = groupByGap(rec, courses);
  const kept = rec.recommendations.filter((r) => !skipped.includes(r.training_id));
  const hours = (r: { training_id: number }) => courses.get(r.training_id)?.hours ?? 0;
  const total = kept.reduce((t, r) => t + hours(r), 0);
  const weeks = weeksFor(total, hoursPerWeek);
  const ready = dateLabel(readyDate(total, hoursPerWeek));
  const legs = MILESTONES.map((m) => {
    const list = kept.filter((r) => milestoneFor(courses.get(r.training_id)?.level ?? 1) === m);
    return { name: m, count: list.length, hours: list.reduce((t, r) => t + hours(r), 0) };
  });
  const currentItems = current?.items ?? [];
  const replacing = currentItems.length > 0 && current?.recommendation_id !== rec.recommendation_id;
  const currentDone = currentItems.filter((i) => i.status === "completed").length;

  async function changePace(n: number) {
    setHoursPerWeek(n);
    try {
      await api.put(`/employees/${employeeId}/pace`, { hours_per_week: n });
    } catch {
      toast("Could not save your pace", "danger");
    }
  }

  async function start() {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      await api.post<Roadmap>(`/recommendations/${rec.recommendation_id}/start`, { skipped_training_ids: skipped });
      toast(`Your path to ${role?.title ?? "your target role"} has started`);
      navigate("/roadmap");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SourceNote source={rec.source} />
      {rec.message ? <Notice kind={rec.gaps.length ? "warning" : "success"}>{rec.message}</Notice> : null}

      {kept.length ? (
        <Card className="path-route" label={`Route to ${role?.title ?? "your target role"}`}>
          <div className="path-route__grid" style={{ gridTemplateColumns: `auto ${legs.map((l) => `${Math.max(l.hours, 6)}fr`).join(" ")} auto` }}>
            <div className="path-stop"><span className="path-stop__lab">You now</span><span className="path-trk" aria-hidden="true"><span className="path-pin" /></span>
              <span className="ui-card__meta">{dateLabel(new Date())}</span></div>
            {legs.map((l) => (
              <div key={l.name} className="path-leg">
                <span className="path-stop__lab">{l.name}</span>
                <span className="path-trk" aria-hidden="true"><span className={l.count ? "path-line" : "path-line is-empty"} /></span>
                <span className="ui-card__meta ui-num">{l.count} {l.count === 1 ? "course" : "courses"} · {l.hours} h</span>
              </div>
            ))}
            <div className="path-stop"><span className="path-stop__lab">{role?.title ?? "Target role"}</span>
              <span className="path-trk" aria-hidden="true"><span className="path-pin is-end" /></span>
              <span className="ui-card__meta">Ready {ready}</span></div>
          </div>
        </Card>
      ) : null}

      <div className="path-layout">
        <Card className="path-gaps" label="Gaps and the courses that close them">
          {groups.map((g) => (
            <section key={g.key} className="path-gap" aria-label={g.name}>
              <div className="path-gap__head">
                <div className="ui-spread">
                  <span className="path-gap__name">{g.name}</span>
                  {g.required !== undefined ? <span className="ui-card__meta ui-num" style={{ whiteSpace: "nowrap" }}>{g.current} → {g.required}</span> : null}
                </div>
                {g.required !== undefined ? (
                  <div className="ui-gapbar" role="img" aria-label={`${g.name}: you have ${g.current}, the role needs ${g.required}`}>
                    <span className="ui-gapbar__have" style={{ width: `${((g.current ?? 0) / 5) * 100}%` }} />
                    <span className="ui-gapbar__need" style={{ left: `calc(${(g.required / 5) * 100}% - 1px)` }} />
                  </div>
                ) : null}
                {!g.matched ? <Chip tone="warning">{g.courses.length ? `No course reaches level ${g.required} yet` : "No course covers this yet"}</Chip> : null}
              </div>
              <ol className="path-courses">
                {g.courses.map((c) => {
                  const off = skipped.includes(c.training_id);
                  const raises = c.course?.skills.map((s) => `${s.name} to ${s.raises_to}`).join(", ");
                  return (
                    <li key={c.training_id} className={off ? "path-course is-skipped" : "path-course"}>
                      <span className="path-course__num ui-num" aria-label={`Step ${c.priority}`}>{c.priority}</span>
                      <div className="path-course__body">
                        <span className="path-course__title">{c.title}</span>
                        <span className="ui-card__meta">
                          {off ? "Skipped: you said you know this" : [c.course ? `${c.course.hours} h` : null, c.course?.provider, raises].filter(Boolean).join(" · ")}
                        </span>
                        {!off ? <span className="ui-card__meta path-course__why">{c.reason}</span> : null}
                      </div>
                      <div className="path-course__actions">
                        {!off ? <Feedback recId={rec.recommendation_id} trainingId={c.training_id} /> : null}
                        <button type="button" className="ui-link-btn path-course__skip" aria-pressed={off}
                          aria-label={`${off ? "Undo skipping" : "I know this"} ${c.title}`} disabled={!off && kept.length === 1}
                          onClick={() => setSkipped(off ? skipped.filter((x) => x !== c.training_id) : [...skipped, c.training_id])}>
                          {off ? "Undo" : "I know this"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </Card>

        <aside className="path-side">
          <Card label="Your plan">
            <div className="ui-stack" style={{ gap: 16 }}>
              <div>
                <p className="ui-card__meta">Ready by</p>
                <p className="path-ready ui-num">{ready}</p>
                <p className="ui-card__meta ui-num">{total} hours · about {weeks} {weeks === 1 ? "week" : "weeks"}</p>
              </div>
              <div className="ui-stack" style={{ gap: 8 }}>
                <span className="ui-label-strong">Your pace, hours a week</span>
                <Toggle label="Hours of learning a week" value={hoursPerWeek} onChange={(n) => void changePace(n)}
                  options={PACES.map((n) => ({ value: n, label: `${n} h` }))} />
              </div>
              {skipped.length ? (
                <Notice>{skipped.length} {skipped.length === 1 ? "course" : "courses"} skipped. Skipping does not change your
                  skill levels; a quick check or your manager can confirm them.</Notice>
              ) : null}
              <ErrorNotice error={error} />
              {kept.length ? (
                <Button size="lg" block shine busy={busy} onClick={() => (replacing ? setConfirming(true) : void start())}>
                  Start this path
                </Button>
              ) : null}
              {rec.gaps.length ? <AskForReview rec={rec} /> : null}
              <button type="button" className="ui-link-btn" onClick={onChooseAnother}>Choose another role</button>
            </div>
          </Card>
        </aside>
      </div>

      <ConfirmDialog open={confirming} title="Replace your roadmap?" confirmLabel="Start this path"
        onCancel={() => setConfirming(false)} onConfirm={() => void start()}>
        Your {currentRole ? `${currentRole.title} ` : ""}roadmap has {currentItems.length} courses ({currentDone} complete).
        Starting this path{role ? ` to ${role.title}` : ""} replaces it. Progress on courses that stay on the list is kept.
      </ConfirmDialog>
    </>
  );
}
