import { useState } from "react";
import { api } from "../api/client";
import type { Checkin, Confirmation, ProfileSkill } from "../api/types";
import { useLoad } from "../hooks";
import { Button, Card, CardHeader, EmptyState, LEVEL_NAMES, SelectField, TextField } from "../ui/components";
import { IconCheck, IconInbox } from "../ui/icons";
import { sourceLabel } from "../ui/rating";
import { useToast } from "../ui/toast";
import { shortDate } from "./shared";

export type EvidenceKind = "confirmed" | "checked" | "course" | "import" | "self";

/** The strongest evidence behind a level: a manager's confirmation, a passed check, a course, the HR record, or the
 * person's own rating. Each mark is words, never colour alone. */
export function evidenceOf(skill: ProfileSkill): { kind: EvidenceKind; label: string } {
  if (skill.confirmed_by) return { kind: "confirmed", label: `Confirmed by ${skill.confirmed_by}` };
  if (skill.checked_at) return { kind: "checked", label: `Checked ${shortDate(skill.checked_at)}` };
  if (skill.source === "training") return { kind: "course", label: "From a course" };
  if (skill.source === "import") return { kind: "import", label: "From your HR record" };
  return { kind: "self", label: sourceLabel(skill) };
}

export function EvidenceMark({ kind, label }: { kind: EvidenceKind | "pending"; label: string }) {
  return (
    <span className={`mark mark--${kind}`}>
      {kind === "confirmed" || kind === "checked" ? <IconCheck size={12} strokeWidth={2.6} /> : null}
      {label}
    </span>
  );
}

export function MarksLegend() {
  const rows: [EvidenceKind, string, string][] = [
    ["self", "Self-rated", "Your own answer, with how sure you were."],
    ["course", "From a course", "You finished a course and said yes to its level."],
    ["checked", "Checked", "You passed the quick check at that level."],
    ["confirmed", "Confirmed", "Your manager agreed with the level."],
  ];
  return (
    <Card soft label="What the marks mean">
      <p className="ui-eyebrow" style={{ margin: 0 }}>What the marks mean</p>
      <ul className="marks-legend">
        {rows.map(([kind, label, text]) => <li key={kind}><EvidenceMark kind={kind} label={label} /><span>{text}</span></li>)}
      </ul>
    </Card>
  );
}

/** After a course: "Is this true for you now?" Yes raises the skills it teaches; Not yet keeps them. */
export function CheckinCard({ checkin, employeeId, onDone }: { checkin: Checkin; employeeId: number; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<"yes" | "not_yet" | null>(null);
  async function answer(a: "yes" | "not_yet") {
    setBusy(a);
    try {
      await api.post(`/employees/${employeeId}/checkins/${checkin.training_id}`, { answer: a });
      toast(a === "yes" ? `Skills raised from ${checkin.title}` : "Levels kept as they are");
      onDone();
    } catch {
      toast("Could not save your answer", "danger");
    } finally {
      setBusy(null);
    }
  }
  const skills = checkin.skills.map((s) => `${s.name} to ${s.level}`).join(" and ");
  return (
    <Card label={`Check-in for ${checkin.title}`}>
      <div className="ui-stack" style={{ gap: 12 }}>
        <div>
          <p className="ui-eyebrow" style={{ margin: 0 }}>You finished a course</p>
          <h2 className="ui-card__title">{checkin.title}</h2>
        </div>
        <p className="ui-card__meta">It teaches {skills}. Is this true for you now?</p>
        {checkin.skills.map((s) => (
          <blockquote key={s.skill_id} className="checkin-quote">
            <span className="ui-card__meta">{s.name} level {s.level} · {LEVEL_NAMES[s.level]}</span>
            <span>{s.statement ?? `${s.name} at level ${s.level}`}</span>
          </blockquote>
        ))}
        <div className="ui-row">
          <Button busy={busy === "yes"} disabled={busy !== null} onClick={() => void answer("yes")}>
            Yes, raise {checkin.skills.length === 1 ? checkin.skills[0]!.name : "these skills"}
          </Button>
          <Button variant="secondary" busy={busy === "not_yet"} disabled={busy !== null} onClick={() => void answer("not_yet")}>
            Not yet
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** A manager suggested another level: accept it (it then counts as confirmed) or keep your own. */
export function SuggestionCard({ request, employeeId, onDone }: { request: Confirmation; employeeId: number; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function respond(accept: boolean) {
    setBusy(true);
    try {
      await api.post(`/employees/${employeeId}/confirmations/${request.confirmation_id}`, { accept });
      toast(accept ? `${request.skill_name} is now level ${request.suggested_level}` : `Kept ${request.skill_name} at level ${request.level}`);
      onDone();
    } catch {
      toast("Could not save your answer", "danger");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card label={`Suggested level for ${request.skill_name}`}>
      <div className="ui-stack" style={{ gap: 10 }}>
        <p className="ui-eyebrow" style={{ margin: 0 }}>Your manager replied</p>
        <h2 className="ui-card__title">{request.skill_name}: level {request.suggested_level} suggested</h2>
        <p className="ui-card__meta">You said level {request.level}.{request.note ? ` "${request.note}"` : ""}</p>
        <div className="ui-row">
          <Button size="sm" busy={busy} onClick={() => void respond(true)}>Use level {request.suggested_level}</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void respond(false)}>Keep level {request.level}</Button>
        </div>
      </div>
    </Card>
  );
}

function ConfirmRow({ request, onDone }: { request: Confirmation; onDone: () => void }) {
  const toast = useToast();
  const [suggesting, setSuggesting] = useState(false);
  const [level, setLevel] = useState(request.level > 1 ? request.level - 1 : 2);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function decide(body: { decision: "confirm" | "suggest"; level?: number; note?: string }) {
    setBusy(true);
    try {
      await api.put(`/confirmations/${request.confirmation_id}`, body);
      toast(body.decision === "confirm" ? `Confirmed ${request.skill_name} for ${request.employee_name}` : "Suggestion sent");
      onDone();
    } catch {
      toast("Could not save your answer", "danger");
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="confirm-row">
      <div className="confirm-row__text">
        <strong>{request.employee_name}: {request.skill_name} level {request.level}</strong>
        <span className="ui-card__meta">"{request.statement ?? LEVEL_NAMES[request.level]}" · asked {shortDate(request.created_at)}</span>
      </div>
      {suggesting ? (
        <form className="confirm-row__suggest" onSubmit={(e) => { e.preventDefault(); void decide({ decision: "suggest", level, note: note || undefined }); }}>
          <SelectField label="Level you have seen" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].filter((n) => n !== request.level).map((n) => <option key={n} value={n}>{n} · {LEVEL_NAMES[n]}</option>)}
          </SelectField>
          <TextField label="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="ui-row">
            <Button type="submit" size="sm" busy={busy}>Send suggestion</Button>
            <Button size="sm" variant="ghost" onClick={() => setSuggesting(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="ui-row">
          <Button size="sm" busy={busy} onClick={() => void decide({ decision: "confirm" })}
            aria-label={`Confirm ${request.skill_name} level ${request.level} for ${request.employee_name}`}>Confirm</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setSuggesting(true)}>Suggest another level</Button>
        </div>
      )}
    </li>
  );
}

/** Managers: self-rated levels their reports asked them to confirm. */
export function ConfirmationQueue() {
  const queue = useLoad(() => api.get<{ confirmations: Confirmation[] }>("/confirmations"), []);
  const items = queue.data?.confirmations ?? [];
  return (
    <Card label="Skill levels to confirm">
      <CardHeader title="Skill levels to confirm" meta={queue.data ? `${items.length} waiting` : undefined} />
      {queue.data && !items.length ? (
        <EmptyState icon={<IconInbox size={22} />} title="No levels waiting">
          When someone on your team asks you to confirm a skill level, it shows up here.
        </EmptyState>
      ) : (
        <ul className="ui-list">{items.map((c) => <ConfirmRow key={c.confirmation_id} request={c} onDone={queue.reload} />)}</ul>
      )}
    </Card>
  );
}
