import { useState } from "react";
import { api, ApiError } from "../api/client";
import type { ProgressResult, Status } from "../api/types";
import { toApiError } from "../hooks";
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
