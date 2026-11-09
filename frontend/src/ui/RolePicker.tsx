import { useState } from "react";
import type { RoleSummary } from "../api/types";
import {
  IconBriefcase, IconChart, IconCode, IconLayers, IconLock, IconServer, IconUsers,
} from "./icons";

export const LEVEL_WORD = ["", "Junior", "Mid-level", "Senior", "Lead", "Principal"];

/** A career path's icon, from the words in its name. */
export function familyIcon(family: string) {
  const f = family.toLowerCase();
  if (f.includes("data engineer")) return IconLayers;
  if (f.includes("data") || f.includes("financial")) return IconChart;
  if (f.includes("backend") || f.includes("frontend") || f.includes("developer")) return IconCode;
  if (f.includes("devops") || f.includes("network")) return IconServer;
  if (f.includes("security")) return IconLock;
  if (f.includes("manager")) return IconUsers;
  return IconBriefcase;
}

/**
 * Pick a target role visually: a career path, then a level on its ladder. The roles a person is already
 * working toward are marked, and the ladder's steps are joined so the progression reads left to right.
 */
export function RolePicker({ roles, value, goalId, currentId, onChange }: {
  roles: RoleSummary[]; value: number | null; goalId: number | null; currentId: number | null;
  onChange: (id: number) => void;
}) {
  const families = new Map<string, RoleSummary[]>();
  for (const r of roles) families.set(r.family, [...(families.get(r.family) ?? []), r]);
  const selected = roles.find((r) => r.id === value);
  const [family, setFamily] = useState<string | null>(selected?.family ?? null);
  const shownFamily = family ?? selected?.family ?? null;
  const ladder = [...(families.get(shownFamily ?? "") ?? [])].sort((a, b) => a.level - b.level);
  const tagFor = (id: number) => (id === currentId ? "Your roadmap" : id === goalId ? "Your goal" : null);

  return (
    <div className="role-pick">
      <div className="role-pick__step">
        <p className="ui-eyebrow" style={{ margin: 0 }}>1 · Choose a path</p>
        <div className="role-paths" role="radiogroup" aria-label="Career path">
          {[...families.entries()].map(([name, list]) => {
            const Icon = familyIcon(name);
            const on = name === shownFamily;
            const marked = list.some((r) => tagFor(r.id));
            return (
              <button key={name} type="button" role="radio" aria-checked={on} className="role-path"
                aria-label={`${name}, ${list.length} ${list.length === 1 ? "level" : "levels"}${marked ? ", yours" : ""}`}
                onClick={() => setFamily(name)}>
                <span className="role-path__icon" aria-hidden="true"><Icon size={16} /></span>
                <span className="role-path__name">{name}</span>
                <span className="role-path__meta">{list.length} {list.length === 1 ? "level" : "levels"}{marked ? " · yours" : ""}</span>
              </button>
            );
          })}
        </div>
      </div>
      {shownFamily ? (
        <div className="role-pick__step">
          <p className="ui-eyebrow" style={{ margin: 0 }}>2 · Choose a level</p>
          <div className="role-ladder" role="radiogroup" aria-label={`${shownFamily} levels`}>
            {ladder.map((r) => {
              const tag = tagFor(r.id);
              return (
                <button key={r.id} type="button" role="radio" aria-checked={r.id === value} className="role-rung"
                  aria-label={`${r.title}, ${LEVEL_WORD[r.level] ?? `level ${r.level}`}${tag ? `, ${tag}` : ""}`}
                  onClick={() => onChange(r.id)}>
                  <span className="role-rung__dot" aria-hidden="true">{r.level}</span>
                  <span className="role-rung__level">{LEVEL_WORD[r.level] ?? `Level ${r.level}`}</span>
                  <span className="role-rung__title">{r.title}</span>
                  {tag ? <span className="role-rung__tag">{tag}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
