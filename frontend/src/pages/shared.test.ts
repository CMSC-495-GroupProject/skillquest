import { describe, expect, it } from "vitest";
import { dateLabel, hoursBehind, milestoneFor, readyDate, weeksFor } from "./shared";

describe("pace helpers", () => {
  it("rounds weeks up and treats nothing left as zero weeks", () => {
    expect(weeksFor(90, 4)).toBe(23);
    expect(weeksFor(8, 4)).toBe(2);
    expect(weeksFor(0, 4)).toBe(0);
    expect(weeksFor(-3, 4)).toBe(0);
  });

  it("dates the finish in whole weeks from today", () => {
    const from = new Date(2026, 10, 9);
    expect(dateLabel(readyDate(90, 4, from))).toBe("Apr 19, 2027");
    expect(dateLabel(readyDate(90, 6, from))).toBe("Feb 22, 2027");
    expect(dateLabel(readyDate(0, 2, from))).toBe("Nov 9, 2026");
  });

  it("only reports falling behind after a week of slack", () => {
    const start = "2026-11-02T09:00:00Z";
    expect(hoursBehind(start, 0, 4, new Date("2026-11-12T09:00:00Z"))).toBe(0);
    expect(hoursBehind(start, 0, 4, new Date("2026-11-24T09:00:00Z"))).toBe(8);
    expect(hoursBehind(start, 10, 4, new Date("2026-11-24T09:00:00Z"))).toBe(0);
    expect(hoursBehind(null, 0, 4)).toBe(0);
    expect(hoursBehind("not a date", 0, 4)).toBe(0);
  });

  it("matches the backend milestone rule", () => {
    expect([1, 2, 3, 4, 5].map(milestoneFor)).toEqual(["Foundations", "Foundations", "Intermediate", "Advanced", "Advanced"]);
  });
});
