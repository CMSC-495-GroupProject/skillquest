import type { Confidence, ProfileSkill, Skill } from "../api/types";
import { LEVEL_NAMES } from "./components";

export const CONFIDENCE_TEXT: Record<Confidence, string> = {
  guess: "Guessing", fair: "Fairly sure", sure: "Sure, I do this at work",
};
const CONFIDENCE_SHORT: Record<Confidence, string> = { guess: "guessing", fair: "fairly sure", sure: "sure" };

/** Where a level came from, in words: "Self-rated, guessing", "From your HR record", "From a course". */
export function sourceLabel(skill: Pick<ProfileSkill, "source" | "confidence">): string {
  if (skill.source === "import") return "From your HR record";
  if (skill.source === "training") return "From a course";
  return skill.confidence ? `Self-rated, ${CONFIDENCE_SHORT[skill.confidence]}` : "Self-rated";
}

/** The statement for a level, or its name when the skill has no statements. */
export function statementFor(skill: Pick<Skill, "levels">, level: number): string {
  if (level <= 0) return "I have not used this.";
  return skill.levels?.[level - 1] ?? LEVEL_NAMES[level] ?? "";
}

/** One radio per level, each labelled with what that level looks like in practice, plus "Not yet". */
export function CanDoPicker({ name, skill, value, onChange, allowNone = true }: {
  name: string; skill: Skill; value: number | undefined; onChange: (level: number) => void; allowNone?: boolean;
}) {
  const options = [1, 2, 3, 4, 5].map((n) => ({ n, label: `Level ${n} · ${LEVEL_NAMES[n]}`, text: statementFor(skill, n) }));
  if (allowNone) options.push({ n: 0, label: "Not yet", text: statementFor(skill, 0) });
  return (
    <fieldset className="cando">
      <legend className="sr-only">{skill.name} level</legend>
      {options.map((o) => (
        <label key={o.n} className={value === o.n ? "cando__opt is-on" : "cando__opt"}>
          <input type="radio" name={name} checked={value === o.n} onChange={() => onChange(o.n)} />
          <span className="cando__text"><span className="cando__lvl">{o.label}</span>{" "}<span>{o.text}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

/** Pill buttons for a small set of choices, such as how sure someone is or their weekly pace. */
export function Toggle<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="ui-toggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ConfidencePicker({ value, onChange }: { value: Confidence; onChange: (c: Confidence) => void }) {
  return (
    <div className="ui-stack" style={{ gap: 8 }}>
      <span className="ui-label-strong">How sure are you?</span>
      <Toggle label="How sure are you?" value={value} onChange={onChange}
        options={(["guess", "fair", "sure"] as const).map((c) => ({ value: c, label: CONFIDENCE_TEXT[c] }))} />
    </div>
  );
}
