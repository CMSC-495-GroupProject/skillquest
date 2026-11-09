import { useState } from "react";
import { api, ApiError } from "../api/client";
import type { BadgeInfo, ProgressResult, Roadmap, Status, TrainingSummary } from "../api/types";
import { toApiError } from "../hooks";
import {
  IconBriefcase, IconChart, IconChat, IconCode, IconCompass, IconLayers, IconServer, IconUsers,
} from "../ui/icons";
import { useToast } from "../ui/toast";

export const MILESTONES = ["Foundations", "Intermediate", "Advanced"] as const;
export const STATUS_TEXT: Record<Status, string> = {
  not_started: "Not started", in_progress: "In progress", completed: "Completed",
};

/** Marks a roadmap course started or complete; toasts and reports any badges it earned. */
export function useProgress(employeeId: number, onDone: () => void) {
  const toast = useToast();
  const [earned, setEarned] = useState<string[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [pending, setPending] = useState<number | null>(null);

  async function update(trainingId: number, title: string, status: Exclude<Status, "not_started">) {
    setError(null);
    setPending(trainingId);
    try {
      const result = await api.post<ProgressResult>(`/employees/${employeeId}/progress`, { training_id: trainingId, status });
      setEarned(result.badges_earned);
      toast(status === "completed" ? `Marked "${title}" complete` : `Started "${title}"`);
      for (const b of result.badges_earned) toast(`Badge earned: ${b}`);
      onDone();
    } catch (err) {
      setError(toApiError(err));
      toast("Could not update your progress", "danger");
    } finally {
      setPending(null);
    }
  }
  return { update, earned, error, pending, clearEarned: () => setEarned([]) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 8" (this year) or "Nov 8, 2025". Accepts ISO dates or SQLite timestamps. */
export function shortDate(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const [, y, mo, d] = m;
  const label = `${MONTHS[Number(mo) - 1]} ${Number(d)}`;
  return Number(y) === new Date().getFullYear() ? label : `${label}, ${y}`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export type BadgeProgress = { value: number; max: number; text: string };

/** How close a locked badge is, from the current roadmap. */
export function badgeProgress(code: BadgeInfo["code"], roadmap: Roadmap | null): BadgeProgress | null {
  const items = roadmap?.items ?? [];
  if (!items.length) return null;
  const done = items.filter((i) => i.status === "completed").length;
  if (code === "first_course") return { value: Math.min(done, 1), max: 1, text: "Complete any course" };
  if (code === "five_courses") return { value: Math.min(done, 5), max: 5, text: `${Math.min(done, 5)} of 5 courses` };
  if (code === "roadmap_complete") return { value: done, max: items.length, text: `${done} of ${items.length} roadmap courses` };
  const best = MILESTONES.map((m) => {
    const list = items.filter((i) => i.milestone === m);
    return { m, total: list.length, done: list.filter((i) => i.status === "completed").length };
  }).filter((x) => x.total).sort((a, b) => b.done / b.total - a.done / a.total)[0];
  return best ? { value: best.done, max: best.total, text: `${best.m}: ${best.done} of ${best.total}` } : null;
}

/** Each subject area's icon (a course's area is the category most of its skills belong to). */
export const AREA_ICON: Record<string, typeof IconChart> = {
  Data: IconChart, Programming: IconCode, Engineering: IconLayers, Infrastructure: IconServer,
  Business: IconBriefcase, Communication: IconChat, Leadership: IconUsers,
};
export const areaIcon = (area: string) => AREA_ICON[area] ?? IconCompass;

export function areaOf(course: TrainingSummary, categories: Map<number, string>): string {
  const counts = new Map<string, number>();
  for (const s of course.skills) {
    const cat = categories.get(s.skill_id);
    if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "General";
}

export const PACES = [2, 4, 6] as const;
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];

/** Whole weeks to finish `hours` at `pace` hours a week; 0 when nothing is left. */
export function weeksFor(hours: number, pace: number): number {
  return hours > 0 && pace > 0 ? Math.ceil(hours / pace) : 0;
}

/** The day the remaining hours are done at this pace, counted in whole weeks from `from`. */
export function readyDate(hours: number, pace: number, from = new Date()): Date {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + weeksFor(hours, pace) * 7);
  return d;
}

/** "Apr 19, 2027". */
export function dateLabel(d: Date): string {
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** Hours behind the pace since the path started, with one week of slack; 0 when on track or not started. */
export function hoursBehind(startedAt: string | null | undefined, doneHours: number, pace: number, now = new Date()): number {
  const start = startedAt ? Date.parse(startedAt) : NaN;
  if (Number.isNaN(start)) return 0;
  const weeks = Math.floor((now.getTime() - start) / (7 * 24 * 3600 * 1000));
  return Math.max(0, (weeks - 1) * pace - doneHours);
}

/** Same rule as the backend: course level 1-2 Foundations, 3 Intermediate, 4-5 Advanced. */
export function milestoneFor(level: number): (typeof MILESTONES)[number] {
  return level <= 2 ? "Foundations" : level === 3 ? "Intermediate" : "Advanced";
}
