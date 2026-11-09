import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EscalationDetail, EscalationPage, TrainingSummary } from "../api/types";
import { toApiError, useDraft, useLoad } from "../hooks";
import {
  Button, ButtonLink, Card, CardHeader, Chip, ConfirmDialog, EmptyState, ErrorNotice, ErrorState, Notice, Page,
  PageHeader, PageSkeleton, Skeleton, Tabs, TextArea, TextField,
} from "../ui/components";
import { IconArrowLeft, IconChevronDown, IconChevronUp, IconInbox, IconSearch, IconX } from "../ui/icons";
import { initials } from "../ui/Shell";
import { useToast } from "../ui/toast";
import { ConfirmationQueue } from "./Evidence";
import { GapChart, SourceNote } from "./Recommendations";
import { shortDate } from "./shared";

const REASONS = {
  low_confidence: "Low confidence",
  no_matching_training: "No matching course",
  employee_request: "Employee request",
} as const;

function Person({ name }: { name: string }) {
  return (
    <span className="ui-row" style={{ flexWrap: "nowrap", gap: 10 }}>
      <span className="person-dot" aria-hidden="true">{initials(name)}</span>
      <span style={{ fontWeight: 500 }}>{name}</span>
    </span>
  );
}

export function ReviewQueue() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [page, setPage] = useState(1);
  const queue = useLoad(() => api.get<EscalationPage>(`/escalations?status=${status}&page=${page}&page_size=20`),
    [status, page]);
  const pages = queue.data ? Math.max(1, Math.ceil(queue.data.total / queue.data.page_size)) : 1;
  const items = queue.data?.items ?? [];
  const oldest = status === "open" && items.length
    ? Math.max(0, Math.floor((Date.now() - Date.parse(items.reduce((a, b) => (a.created_at < b.created_at ? a : b)).created_at)) / 86400000))
    : null;

  return (
    <Page>
      <PageHeader eyebrow="Manager review" title="Review queue"
        lede="Recommendations an employee asked a person to check, and skill levels your team asked you to confirm." />
      <div className="ui-spread">
        <Tabs label="Review status" value={status} onChange={(s) => { setStatus(s); setPage(1); }} items={[
          { value: "open", label: "Open", count: status === "open" ? queue.data?.total : undefined },
          { value: "resolved", label: "Resolved", count: status === "resolved" ? queue.data?.total : undefined },
        ]} />
        {oldest !== null ? (
          <span className="ui-card__meta" role="status">
            {queue.data?.total} waiting · oldest {oldest === 0 ? "from today" : `${oldest} day${oldest === 1 ? "" : "s"} old`}
          </span>
        ) : null}
      </div>
      <ErrorNotice error={queue.error} />
      <Card flush>
        {queue.loading && !queue.data ? (
          <div className="ui-stack" style={{ padding: 24, gap: 14 }} role="status">
            <span className="sr-only">Loading...</span>
            {[0, 1, 2].map((n) => <Skeleton key={n} height={20} />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={<IconInbox size={22} />} title={status === "open" ? "You are all caught up" : "Nothing resolved yet"}>
            {status === "open" ? "New review requests show up here." : "Reviews you finish show up here."}
          </EmptyState>
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th scope="col">Employee</th><th scope="col">Reason</th><th scope="col">Requested</th>
                  {status === "resolved" ? <th scope="col">Decision</th> : null}
                  <th scope="col"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.escalation_id}>
                    <td><Person name={e.employee_name ?? `Employee ${e.employee_id}`} /></td>
                    <td><Chip tone={e.reason === "no_matching_training" ? "warning" : "neutral"}>{REASONS[e.reason]}</Chip></td>
                    <td className="ui-muted">{shortDate(e.created_at)}</td>
                    {status === "resolved" ? <td className="ui-muted">{e.decision === "replace" ? "Replaced" : "Approved"}</td> : null}
                    <td style={{ textAlign: "right" }}>
                      <ButtonLink to={`/reviews/${e.escalation_id}`} size="sm" variant={status === "open" ? "primary" : "secondary"}>
                        {status === "open" ? "Review" : "View"}
                        <span className="sr-only"> request from {e.employee_name}</span>
                      </ButtonLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {pages > 1 ? (
        <div className="ui-row" style={{ justifyContent: "center" }}>
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="ui-card__meta">Page {page} of {pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      ) : null}
      <ConfirmationQueue />
    </Page>
  );
}

export function ReviewDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const data = useLoad(async () => {
    const [detail, catalog] = await Promise.all([
      api.get<EscalationDetail>(`/escalations/${id}`),
      api.get<{ training: TrainingSummary[] }>("/training"),
    ]);
    return { detail, catalog: catalog.training };
  }, [id]);
  const [chosen, setChosen, clearChosen] = useDraft<number[]>(`review-${id}-courses`, []);
  const [note, setNote, clearNote] = useDraft(`review-${id}-note`, "");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<"approve" | "replace" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  if (data.loading && !data.data) return <PageSkeleton />;
  if (!data.data) return <Page><PageHeader title="Review" /><ErrorState error={data.error} onRetry={data.reload} /></Page>;
  const { detail, catalog } = data.data;
  const rec = detail.recommendation;
  const byId = new Map(catalog.map((t) => [t.training_id, t]));
  const name = detail.employee_name ?? `Employee ${detail.employee_id}`;

  async function resolve(decision: "approve" | "replace") {
    setError(null);
    setBusy(true);
    try {
      await api.put(`/escalations/${id}`, decision === "approve"
        ? { decision, note: note || null }
        : { decision, training_ids: chosen, note: note || null });
      clearChosen();
      clearNote();
      toast(decision === "approve" ? `Approved suggestions for ${name}` : `Updated ${name}'s roadmap`);
      navigate("/reviews");
    } catch (err) {
      setError(toApiError(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (t: number) => setChosen(chosen.includes(t) ? chosen.filter((x) => x !== t)
    : chosen.length < 10 ? [...chosen, t] : chosen);
  const move = (i: number, by: number) => {
    const next = [...chosen];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setChosen(next);
  };
  // Courses that teach a skill no suggestion covered come first, then courses for any other gap.
  const uncovered = new Set(rec.gaps.filter((g) => !g.matched).map((g) => g.skill_id));
  const gapSkills = new Set(rec.gaps.map((g) => g.skill_id));
  const score = (t: TrainingSummary) => t.skills.some((s) => uncovered.has(s.skill_id)) ? 2
    : t.skills.some((s) => gapSkills.has(s.skill_id)) ? 1 : 0;
  const q = query.trim().toLowerCase();
  const matches = catalog.filter((t) => !chosen.includes(t.training_id)
    && (!q || t.title.toLowerCase().includes(q) || t.skills.some((s) => s.name.toLowerCase().includes(q))))
    .sort((a, b) => score(b) - score(a) || a.level - b.level).slice(0, 12);
  const replaceFirst = detail.reason === "no_matching_training";

  return (
    <Page>
      <Link to="/reviews" className="ui-card__meta ui-row" style={{ gap: 4 }}><IconArrowLeft size={14} />Review queue</Link>
      <PageHeader eyebrow="Manager review" title={`Review for ${name}`} lede={<>Requested {shortDate(detail.created_at)} · <strong>{REASONS[detail.reason]}</strong></>} />
      <SourceNote source={rec.source} />
      <ErrorNotice error={error} />

      <div className="ui-grid" style={{ alignItems: "start" }}>
        <div className="ui-span-7 ui-stack">
          {detail.comment ? (
            <Card soft>
              <CardHeader title={`From ${name.split(" ")[0]}`} />
              <p>“{detail.comment}”</p>
            </Card>
          ) : null}
          {rec.gaps.length ? (
            <Card>
              <CardHeader title="Skill gaps" />
              <GapChart rec={rec} />
            </Card>
          ) : null}
          <Card flush>
            <div className="dash-list-head"><CardHeader title="Suggested courses" meta={`${rec.recommendations.length} courses`} /></div>
            {rec.recommendations.length ? (
              <ol className="ui-list">
                {rec.recommendations.map((r) => (
                  <li key={r.training_id} className="road-item">
                    <span className="rec-card__num ui-num" aria-hidden="true" style={{ width: 24, height: 24, fontSize: 12 }}>{r.priority}</span>
                    <div className="road-item__body">
                      <h3 className="road-item__title">{r.title}</h3>
                      <p className="ui-card__meta">{r.reason}</p>
                      {rec.skipped_training_ids?.includes(r.training_id)
                        ? <Chip>Skipped by the employee: already knows this</Chip> : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="ui-muted" style={{ padding: "0 24px 20px" }}>No courses matched these gaps.</p>}
          </Card>
        </div>

        <div className="ui-span-5 review-panel">
          {detail.status === "resolved" ? (
            <Card>
              <CardHeader title="Decision" />
              <Notice kind="success">
                {detail.decision === "replace" ? "Replaced the courses" : "Approved the suggestions"} on {shortDate(detail.resolved_at)}.
              </Notice>
              {detail.note ? <p className="ui-muted">Note: {detail.note}</p> : null}
              {detail.decision === "replace" ? (
                <ol className="ui-list">
                  {detail.training_ids.map((t, i) => <li key={t} className="pick-row"><span className="ui-num ui-card__meta">{i + 1}</span>{byId.get(t)?.title ?? `Course ${t}`}</li>)}
                </ol>
              ) : null}
            </Card>
          ) : (
            <Card>
              <CardHeader title="Your decision" />
              <TextArea label="Note to the employee (optional)" hint="Shown on their roadmap as the reason." maxLength={500}
                value={note} onChange={(e) => setNote(e.target.value)} />
              {replaceFirst ? (
                <p className="ui-card__meta">No course covered every gap, so replacing the list is likely the better choice. Courses
                  marked <strong>Uncovered gap</strong> teach a skill the suggestions miss.</p>
              ) : null}
              <Button block variant={replaceFirst ? "secondary" : "primary"} onClick={() => setConfirm("approve")}
                disabled={!rec.recommendations.length}>Approve suggestions</Button>
              <div className="or-rule"><span>or replace them</span></div>
              <TextField label="Find a course" hideLabel placeholder="Search courses or skills" value={query}
                onChange={(e) => setQuery(e.target.value)} trailing={<span className="field-icon"><IconSearch size={14} /></span>} />
              <ul className="ui-list pick-list" aria-label="Matching courses">
                {matches.map((t) => {
                  const covers = t.skills.filter((s) => gapSkills.has(s.skill_id));
                  return (
                    <li key={t.training_id}>
                      <button type="button" className="pick-row pick-row--btn" onClick={() => toggle(t.training_id)}
                        disabled={chosen.length >= 10}>
                        <span className="pick-row__main">
                          <span>{t.title}</span>
                          <span className="ui-card__meta">
                            L{t.level} · {t.hours} h · {covers.length ? `covers ${covers.map((s) => s.name).join(", ")}`
                              : t.skills.map((s) => s.name).join(", ") || "no skills listed"}
                          </span>
                        </span>
                        {score(t) === 2 ? <span className="ui-chip ui-chip--warning">Uncovered gap</span> : null}
                        <span className="ui-chip">Add</span>
                      </button>
                    </li>
                  );
                })}
                {!matches.length ? <li className="ui-card__meta" style={{ padding: "8px 0" }}>No more matching courses.</li> : null}
              </ul>
              {chosen.length ? (
                <>
                  <span className="ui-label-strong">Replacement order ({chosen.length}/10)</span>
                  <ol className="ui-list">
                    {chosen.map((t, i) => (
                      <li key={t} className="pick-row">
                        <span className="ui-num ui-card__meta" style={{ width: 16 }}>{i + 1}</span>
                        <span style={{ flex: 1 }}>{byId.get(t)?.title ?? `Course ${t}`}</span>
                        <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={i === 0} onClick={() => move(i, -1)}
                          aria-label={`Move ${byId.get(t)?.title} up`}><IconChevronUp /></Button>
                        <Button size="sm" variant="ghost" className="ui-btn--icon" disabled={i === chosen.length - 1}
                          onClick={() => move(i, 1)} aria-label={`Move ${byId.get(t)?.title} down`}><IconChevronDown /></Button>
                        <Button size="sm" variant="ghost" className="ui-btn--icon" onClick={() => toggle(t)}
                          aria-label={`Remove ${byId.get(t)?.title}`}><IconX /></Button>
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
              <Button block variant={replaceFirst ? "primary" : "secondary"} disabled={!chosen.length} onClick={() => setConfirm("replace")}>
                Replace with {chosen.length} selected
              </Button>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog open={confirm !== null} busy={busy}
        title={confirm === "approve" ? `Approve suggestions for ${name}?` : `Replace ${name}'s courses?`}
        confirmLabel={confirm === "approve" ? "Approve" : "Replace courses"}
        onCancel={() => setConfirm(null)} onConfirm={() => void resolve(confirm!)}>
        {confirm === "approve"
          ? `Their roadmap keeps the ${rec.recommendations.length} suggested courses.`
          : `Their roadmap will use your ${chosen.length} courses in the order you chose.`}
      </ConfirmDialog>
    </Page>
  );
}
