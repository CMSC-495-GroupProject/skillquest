import { useEffect, useState } from "react";
import { IconCheck } from "../ui/icons";

const BEAT_MS = 600;
const BEATS = 19; // the path draws, the cards arrive, it holds, then fades out and starts again (about 11 s)
const HOLD_UNTIL = 17;
const STILL = 14; // a fully drawn frame, for reduced motion

function prefersStill(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

const STEPS = [
  { at: 1, title: "Pick a goal", text: "Choose the role you want next." },
  { at: 4, title: "Rate what it needs", text: "Only that role's skills, in about two minutes." },
  { at: 7, title: "Follow a path", text: "Courses in order, with a date you can plan around." },
];

const ROUTE = [
  { at: 2, name: "Today", meta: "Rated 6 skills in 2 minutes", right: "Nov 9", kind: "done" },
  { at: 4, name: "Foundations", meta: "5 courses", right: "52 h", kind: "now" },
  { at: 7, name: "Intermediate", meta: "3 courses", right: "26 h", kind: "later" },
  { at: 8, name: "Advanced", meta: "1 course", right: "12 h", kind: "later" },
  { at: 10, name: "Senior Data Analyst", meta: "The goal", right: "", kind: "end" },
] as const;

/**
 * The right half of the login page: a path to a role that draws itself, the cards that come with it, and the three
 * steps of getting started. Decorative (hidden from screen readers); the headline carries the message.
 */
export default function LoginStage() {
  const [still] = useState(prefersStill);
  const [beat, setBeat] = useState(still ? STILL : 0);
  const [paused, setPaused] = useState(still);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setBeat((b) => (b + 1) % BEATS);
    }, BEAT_MS);
    return () => window.clearInterval(id);
  }, [paused]);

  const on = (at: number) => beat >= at && beat < HOLD_UNTIL;
  const cls = (base: string, at: number) => (on(at) ? `${base} is-on` : base);

  return (
    <section className="login__stage" aria-label="About SkillQuest">
      <div className="login__pitch">
        <p className="ui-eyebrow">Skill development for your team</p>
        <p className="login__headline">Your next role. <span>One course at a time.</span></p>
      </div>

      <div className="route-stage" aria-hidden="true" data-beat={beat}>
        <div className={cls("route-stage__in route-stage__path", 1)}>
          <div className="route-card">
            <div className="route-card__head"><span>Path to Senior Data Analyst</span><span className="route-card__hours">90 h</span></div>
            <ol className="route-card__list">
              {ROUTE.map((r, i) => (
                <li key={r.name}>
                  {i < ROUTE.length - 1 ? (
                    <span className={cls(`route-card__seg${r.kind === "later" || ROUTE[i + 1]!.kind === "later" ? " is-later" : ""}`, ROUTE[i + 1]!.at - 1)} />
                  ) : null}
                  <span className={cls(`route-card__dot is-${r.kind}`, r.at)} />
                  <div className={cls("route-card__step", r.at)}>
                    <b>{r.name}</b><span>{r.meta}</span>
                    {r.kind === "now" ? <span className="route-card__bar"><i className={cls("", 5)} /></span> : null}
                  </div>
                  <span className="route-card__hours">{r.right}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className={cls("route-stage__in route-stage__next", 6)}>
          <div className="route-card route-card--float">
            <span className="route-card__lab">Up next</span>
            <b>Intermediate SQL and Joins</b>
            <span className="route-card__meta">10 h · Internal Academy</span>
            <span className="route-card__chip">SQL 2 → 3</span>
          </div>
        </div>
        <div className={cls("route-stage__in route-stage__checked", 9)}>
          <div className="route-card route-card--float route-card--row">
            <span className="route-card__tick"><IconCheck size={14} strokeWidth={2.6} /></span>
            <span><b>Excel level 3 checked</b><span className="route-card__meta">Quick check passed</span></span>
          </div>
        </div>
        <div className={cls("route-stage__in route-stage__ready", 11)}>
          <div className="route-card route-card--float">
            <span className="route-card__meta">Ready by</span>
            <b className="route-card__date">Apr 19, 2027</b>
            <span className="route-card__meta">At 4 hours a week</span>
          </div>
        </div>
      </div>

      <ol className="route-steps" aria-hidden="true">
        {STEPS.map((s, i) => (
          <li key={s.title} className={on(s.at) ? "is-on" : undefined}>
            <i>{String(i + 1).padStart(2, "0")}</i><b>{s.title}</b><span>{s.text}</span>
          </li>
        ))}
      </ol>

      {!still ? (
        <button type="button" className="route-stage__toggle" onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Play the animation" : "Pause the animation"}>
          {paused ? "Play" : "Pause"}
        </button>
      ) : null}
    </section>
  );
}
