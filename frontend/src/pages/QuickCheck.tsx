import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { QuickCheck as QuickCheckData, QuickCheckResult } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { toApiError, useLoad } from "../hooks";
import { Button, ButtonLink, Card, ErrorNotice, ErrorState, LEVEL_NAMES, Page, PageHeader, PageSkeleton } from "../ui/components";
import { IconArrowLeft, IconArrowRight, IconCheck } from "../ui/icons";
import { EvidenceMark } from "./Evidence";

function HowItWorks({ check }: { check: QuickCheckData }) {
  const levels = check.questions.map((q) => q.level);
  return (
    <Card label="How it works">
      <h2 className="ui-card__title">How it works</h2>
      <dl className="qc-facts">
        <div><dt>You said</dt><dd>Level {check.claimed_level} · {LEVEL_NAMES[check.claimed_level]}</dd></div>
        <div><dt>Questions</dt><dd>One each at levels {levels.slice(0, -1).join(", ")} and {levels[levels.length - 1]}</dd></div>
        <div><dt>If it matches</dt><dd>Marked as checked</dd></div>
        <div><dt>If it does not</dt><dd>You decide</dd></div>
      </dl>
      <p className="ui-card__meta">A check never lowers your level by itself. If your answers point lower, we suggest a course and you choose.</p>
    </Card>
  );
}

function Outcome({ check, result }: { check: QuickCheckData; result: QuickCheckResult }) {
  const name = check.name;
  if (result.result === "lower") {
    return (
      <Card label="Result">
        <div className="ui-stack" style={{ gap: 12 }}>
          <p className="ui-eyebrow" style={{ margin: 0 }}>{result.correct} of {result.total} right</p>
          <h2 className="ui-card__title">Your answers point a little lower than level {result.claimed_level}</h2>
          <p className="ui-muted">Nothing changed: {name} stays at level {result.claimed_level}, marked self-rated. You can keep it,
            change it on your profile, or take a course to firm it up.</p>
          {result.course ? (
            <p className="ui-card__meta">Suggested: <Link to={`/catalog?course=${result.course.training_id}`}>{result.course.title}</Link> ({result.course.hours} h)</p>
          ) : null}
          <div className="ui-row">
            <ButtonLink to="/profile">Keep level {result.claimed_level}</ButtonLink>
            <ButtonLink to="/profile" variant="secondary">Change my level</ButtonLink>
          </div>
        </div>
      </Card>
    );
  }
  return (
    <Card label="Result">
      <div className="ui-stack" style={{ gap: 12 }}>
        <EvidenceMark kind="checked" label={`${name} level ${result.claimed_level} checked`} />
        <h2 className="ui-card__title">{result.result === "higher" ? "You know more than you said" : "Your level holds up"}</h2>
        <p className="ui-muted">
          You got {result.correct} of {result.total} right. Your profile now shows {name} {result.claimed_level} as checked.
          {result.result === "higher" ? ` You also answered the level ${result.claimed_level + 1} question, so you may want to raise it.` : ""}
        </p>
        <div className="ui-row">
          <ButtonLink to="/profile">Back to my profile</ButtonLink>
          {result.result === "higher" ? <ButtonLink to="/profile" variant="secondary">Raise my level</ButtonLink> : null}
        </div>
      </div>
    </Card>
  );
}

/** Optional: three questions around the level someone gave themselves, one at a time. */
export default function QuickCheck() {
  const { me } = useAuth();
  const { skillId } = useParams();
  const id = me!.employee_id;
  const check = useLoad(() => api.get<QuickCheckData>(`/employees/${id}/quick-checks/${skillId}`), [id, skillId]);
  const [at, setAt] = useState(0);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuickCheckResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  if (check.loading && !check.data) return <PageSkeleton />;
  if (!check.data) return <Page><PageHeader title="Quick check" /><ErrorState error={check.error} onRetry={check.reload} /></Page>;

  const data = check.data;
  const q = data.questions[at]!;
  const last = at === data.questions.length - 1;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.post<QuickCheckResult>(`/employees/${id}/quick-checks/${skillId}`, {
        answers: data.questions.map((x) => ({ question_id: x.question_id, choice: choices[x.question_id] })),
      }));
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader eyebrow={`Optional · ${data.questions.length} questions · about 2 minutes`} title={`Quick check: ${data.name}.`}
        dim="Confirm the level you gave." />
      <ErrorNotice error={error} />
      <div className="path-layout">
        <div className="path-gaps">
          {result ? <Outcome check={data} result={result} /> : (
            <Card label={`Question ${at + 1}`}>
              <div className="ui-stack" style={{ gap: 16 }}>
                <div className="ui-stack" style={{ gap: 8 }}>
                  <div className="ui-spread"><span className="ui-card__meta">Question {at + 1} of {data.questions.length}</span>
                    <span className="ui-card__meta">Level {q.level} question</span></div>
                  <div className="qc-progress" aria-hidden="true">
                    {data.questions.map((x, i) => <i key={x.question_id} className={i <= at ? "is-on" : undefined} />)}
                  </div>
                </div>
                <h2 className="qc-prompt" id={`q-${q.question_id}`}>{q.prompt}</h2>
                {q.snippet ? <pre className="qc-code">{q.snippet}</pre> : null}
                <fieldset className="cando" aria-labelledby={`q-${q.question_id}`}>
                  {q.options.map((text, i) => (
                    <label key={i} className={choices[q.question_id] === i ? "cando__opt is-on" : "cando__opt"}>
                      <input type="radio" name={`q-${q.question_id}`} checked={choices[q.question_id] === i}
                        onChange={() => setChoices({ ...choices, [q.question_id]: i })} />
                      <span className={q.code ? "qc-code qc-code--inline" : "cando__text"}>{text}</span>
                    </label>
                  ))}
                </fieldset>
                <div className="ui-spread" style={{ borderTop: "1px solid var(--sq-border-soft)", paddingTop: 14 }}>
                  {at === 0 ? <ButtonLink to="/profile" variant="secondary">Skip the check</ButtonLink>
                    : <Button variant="secondary" onClick={() => setAt(at - 1)}><IconArrowLeft />Back</Button>}
                  <Button busy={busy} disabled={choices[q.question_id] === undefined}
                    onClick={() => (last ? void submit() : setAt(at + 1))}>
                    {last ? <>See my result <IconCheck /></> : <>Next question <IconArrowRight /></>}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
        <aside className="path-side"><HowItWorks check={data} /></aside>
      </div>
    </Page>
  );
}
