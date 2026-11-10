import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tokenStore } from "./api/client";
import App from "./App";
import LoginStage from "./pages/LoginStage";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./ui/theme";
import { ToastProvider } from "./ui/toast";

type Reply = { status?: number; body: unknown };
type Routes = Record<string, Reply | ((init?: RequestInit) => Reply)>;

function serve(routes: Routes) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^\/api/, "").split("?")[0]!;
    const hit = routes[`${init?.method ?? "GET"} ${path}`] ?? routes[path];
    const r = typeof hit === "function" ? hit(init) : hit ?? { status: 404, body: { error: { code: "NOT_FOUND", message: "Not found." } } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></ThemeProvider>
    </MemoryRouter>,
  );
}

async function noViolations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

afterEach(() => vi.unstubAllGlobals());

const MANAGER = { employee_id: 2, name: "Morgan Reyes", role: "manager", career_goal_role_id: null, assessed_at: null };
const ADMIN = { employee_id: 3, name: "Avery Admin", role: "admin", career_goal_role_id: null, assessed_at: null };
const ESCALATION = {
  escalation_id: 7, recommendation_id: "r9", employee_id: 1, employee_name: "Ana Lopez", reason: "no_matching_training",
  comment: "Could I get help with negotiation?", status: "open", decision: null, training_ids: [], note: null,
  created_at: "2026-11-08T10:00:00Z", resolved_at: null,
};
const TRAINING = [
  { training_id: 1, title: "SQL Fundamentals", level: 1, hours: 8, provider: "Internal", description: "", skills: [{ skill_id: 5, name: "SQL", raises_to: 2 }] },
  { training_id: 2, title: "Negotiation Basics", level: 1, hours: 6, provider: "Internal", description: "", skills: [{ skill_id: 9, name: "Negotiation", raises_to: 2 }] },
  { training_id: 3, title: "Agile Delivery", level: 2, hours: 10, provider: "Internal", description: "", skills: [] },
];

describe("manager review", () => {
  it("lists open requests", async () => {
    tokenStore.set("tok");
    serve({ "/me": { body: MANAGER }, "/escalations": { body: { page: 1, page_size: 20, total: 1, items: [ESCALATION] } } });
    const { container } = renderAt("/reviews");
    expect(await screen.findByText("Ana Lopez")).toBeInTheDocument();
    expect(screen.getByText("No matching course")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Reviews*request from Ana Lopez$/ })).toHaveAttribute("href", "/reviews/7");
    await noViolations(container);
  });

  it("replaces courses in the chosen order after confirming", async () => {
    tokenStore.set("tok");
    let sent: unknown = null;
    serve({
      "/me": { body: MANAGER },
      "/training": { body: { training: TRAINING } },
      "GET /escalations/7": { body: { ...ESCALATION, recommendation: {
        recommendation_id: "r9", source: "model", model_version: "v1", confidence: 0.5, escalation_suggested: true, message: null,
        gaps: [{ skill_id: 9, name: "Negotiation", current: 0, required: 2, gap: 2, matched: false }],
        recommendations: [{ training_id: 3, title: "Agile Delivery", priority: 1, reason: "Raises Agile." }],
      } } },
      "PUT /escalations/7": (init) => { sent = JSON.parse(String(init!.body)); return { body: { ok: true } }; },
      "/escalations": { body: { page: 1, page_size: 20, total: 0, items: [] } },
    });
    const { container } = renderAt("/reviews/7");
    expect(await screen.findByRole("heading", { name: "Review for Ana Lopez" })).toBeInTheDocument();
    await noViolations(container);
    const first = within(screen.getByRole("list", { name: "Matching courses" })).getAllByRole("listitem")[0]!;
    expect(first).toHaveTextContent("Negotiation Basics");
    expect(first).toHaveTextContent("Uncovered gap");
    expect(screen.getByRole("button", { name: "Approve suggestions" })).toHaveClass("ui-btn--secondary");
    await userEvent.type(screen.getByLabelText("Find a course"), "negot");
    await userEvent.click(screen.getByRole("button", { name: /Negotiation Basics/ }));
    await userEvent.clear(screen.getByLabelText("Find a course"));
    await userEvent.click(screen.getByRole("button", { name: /SQL Fundamentals/ }));
    await userEvent.click(screen.getByRole("button", { name: "Move SQL Fundamentals up" }));
    await userEvent.click(screen.getByRole("button", { name: "Replace with 2 selected" }));
    await userEvent.click(await screen.findByRole("button", { name: "Replace courses" }));
    await waitFor(() => expect(sent).toEqual({ decision: "replace", training_ids: [1, 2], note: null }));
    expect(await screen.findByText("Updated Ana Lopez's roadmap")).toBeInTheDocument();
  });
});

describe("skill confirmations", () => {
  it("a manager confirms one level and suggests another", async () => {
    tokenStore.set("tok");
    const sent: unknown[] = [];
    const request = (id: number, skill: string, level: number) => ({ confirmation_id: id, employee_id: 1, employee_name: "Ana Lopez",
      skill_id: id, skill_name: skill, level, statement: `${skill} statement`, status: "open", suggested_level: null, note: null,
      created_at: "2026-11-08T10:00:00Z", resolved_at: null });
    serve({
      "/me": { body: MANAGER },
      "/escalations": { body: { page: 1, page_size: 20, total: 0, items: [] } },
      "/confirmations": { body: { confirmations: [request(1, "SQL", 3), request(2, "Excel", 4)] } },
      "PUT /confirmations/1": (init) => { sent.push(JSON.parse(String(init!.body))); return { body: {} }; },
      "PUT /confirmations/2": (init) => { sent.push(JSON.parse(String(init!.body))); return { body: {} }; },
    });
    const { container } = renderAt("/reviews");
    const queue = within(await screen.findByRole("region", { name: "Skill levels to confirm" }));
    expect(await queue.findByText("Ana Lopez: SQL level 3")).toBeInTheDocument();
    await noViolations(container);
    await userEvent.click(queue.getByRole("button", { name: "Confirm SQL level 3 for Ana Lopez" }));
    const excel = queue.getByText("Ana Lopez: Excel level 4").closest("li")!;
    await userEvent.click(within(excel).getByRole("button", { name: "Suggest another level" }));
    await userEvent.selectOptions(within(excel).getByRole("combobox", { name: "Level you have seen" }), "3");
    await userEvent.type(within(excel).getByRole("textbox", { name: "Note (optional)" }), "Seen it with help");
    await userEvent.click(within(excel).getByRole("button", { name: "Send suggestion" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([{ decision: "confirm" }, { decision: "suggest", level: 3, note: "Seen it with help" }]);
  });
});

describe("quick check", () => {
  it("asks three questions one at a time and shows the result without changing the level", async () => {
    tokenStore.set("tok");
    let sent: unknown = null;
    const question = (id: number, level: number) => ({ question_id: id, level, prompt: `Level ${level} question?`,
      snippet: level === 3 ? "SELECT 1;" : null, options: ["A", "B", "C", "D"], code: false });
    serve({
      "/me": { body: { employee_id: 1, name: "Ana Lopez", role: "employee", career_goal_role_id: 2, assessed_at: "2026-11-08" } },
      "GET /employees/1/quick-checks/5": { body: { skill_id: 5, name: "SQL", claimed_level: 3,
        questions: [question(11, 2), question(12, 3), question(13, 4)] } },
      "POST /employees/1/quick-checks/5": (init) => {
        sent = JSON.parse(String(init!.body));
        return { body: { skill_id: 5, claimed_level: 3, result: "lower", correct: 1, total: 3,
          course: { training_id: 2, title: "Intermediate SQL and Joins", hours: 10 } } };
      },
    });
    const { container } = renderAt("/quick-check/5");
    expect(await screen.findByRole("heading", { name: /^Quick check: SQL\./, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("One each at levels 2, 3 and 4")).toBeInTheDocument();
    await noViolations(container);
    for (const pick of ["B", "D", "A"]) {
      await userEvent.click(screen.getByRole("radio", { name: pick }));
      await userEvent.click(screen.getByRole("button", { name: /Next question|See my result/ }));
    }
    expect(await screen.findByText(/point a little lower than level 3/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Intermediate SQL and Joins" })).toHaveAttribute("href", "/catalog?course=2");
    expect(sent).toEqual({ answers: [{ question_id: 11, choice: 1 }, { question_id: 12, choice: 3 }, { question_id: 13, choice: 0 }] });
  });
});

describe("admin", () => {
  it("shows prompt versions and the audit chart, and rejects non-CSV files", async () => {
    tokenStore.set("tok");
    serve({
      "/me": { body: ADMIN },
      "/admin/prompts": { body: { versions: [{ version: "v1", top3_accuracy: 1, fairness_passed: true, approved: true, active: true, created_at: "2026-11-08" }] } },
      "/admin/audit": { body: { summary: [{ role: "Data Analyst", source: "model", requests: 3, avg_gaps: 2.5, avg_confidence: 0.8 }] } },
    });
    const { container } = renderAt("/admin");
    expect(await screen.findByText("Fairness check passed")).toBeInTheDocument();
    expect(screen.getAllByText("Data Analyst").length).toBeGreaterThan(0);
    await userEvent.upload(screen.getByLabelText("Choose a CSV file"), new File(["x"], "people.txt", { type: "text/plain" }),
      { applyAccept: false });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a .csv file.");
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Download skills template" })).toBeInTheDocument();
    await noViolations(container);
  });
});

describe("accessibility", () => {
  it("catalog and its course preview have no axe violations", async () => {
    tokenStore.set("tok");
    serve({
      "/me": { body: { employee_id: 1, name: "Ana Lopez", role: "employee", career_goal_role_id: null, assessed_at: null } },
      "/training": { body: { training: TRAINING } },
      "/skills": { body: { skills: [{ id: 5, name: "SQL", category: "Data" }, { id: 9, name: "Negotiation", category: "Business" }] } },
    });
    const { container } = renderAt("/catalog");
    expect(await screen.findByRole("heading", { name: /^Find your next course\./, level: 1 })).toBeInTheDocument();
    await noViolations(container);
    await userEvent.click(within(screen.getByRole("region", { name: "Data" })).getByRole("button", { name: "SQL Fundamentals" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await noViolations(container);
  });

  it("goal-first rating, role matches and the path preview have no axe violations", async () => {
    sessionStorage.clear();
    tokenStore.set("tok");
    const levels = ["one", "two", "three", "four", "five"];
    serve({
      "/me": { body: { employee_id: 1, name: "Ana Lopez", role: "employee", career_goal_role_id: 2, assessed_at: "2026-11-08" } },
      "/roles": { body: { roles: [{ id: 2, title: "Data Analyst", family: "Data Analyst", level: 2 }] } },
      "/skills": { body: { skills: [{ id: 5, name: "SQL", category: "Data", levels }] } },
      "/training": { body: { training: TRAINING } },
      "/employees/1/profile": { body: { id: 1, name: "Ana Lopez", career_goal_role_id: 2, assessed_at: "2026-11-08", pace_hours: 4,
        skills: [{ skill_id: 5, name: "SQL", category: "Data", proficiency: 1, source: "import", confidence: null }] } },
      "/employees/1/roadmap": { body: { target_role_id: null, progress_pct: 0, source: null, recommendation_id: null,
        started_at: null, updated_by_reviewer: false, items: [] } },
      "/roles/2/requirements": { body: { role_id: 2, title: "Data Analyst", required_skills: [
        { skill_id: 5, name: "SQL", min_proficiency: 3, importance: 3 }] } },
      "PUT /employees/1/career-goal": { body: { id: 1 } },
      "/employees/1/role-matches": { body: { goal_role_id: 2, roles: [{ role_id: 2, title: "Data Analyst", family: "Data Analyst",
        level: 2, required: 1, met: 0, met_skills: [], gaps: [{ skill_id: 5, name: "SQL", current: 1, required: 3 }], hours: 8, course_ids: [1] }] } },
      "POST /recommendations": { body: { recommendation_id: "r3", started_at: null, skipped_training_ids: [], source: "model",
        model_version: "v1", confidence: 0.9, escalation_suggested: false, message: null,
        gaps: [{ skill_id: 5, name: "SQL", current: 1, required: 3, gap: 2, matched: true }],
        recommendations: [{ training_id: 1, title: "SQL Fundamentals", priority: 1, reason: "Raises SQL." }] } },
    });
    const first = renderAt("/assessment");
    await userEvent.click(await screen.findByRole("button", { name: /Rate my skills/ }));
    expect(await screen.findByText(/Your HR record says level 1/)).toBeInTheDocument();
    await noViolations(first.container);
    first.unmount();

    const second = renderAt("/recommendations");
    expect(await screen.findByRole("list", { name: "Roles that fit you" })).toBeInTheDocument();
    await noViolations(second.container);
    await userEvent.click(screen.getByRole("button", { name: "Preview path to Data Analyst" }));
    expect(await screen.findByRole("button", { name: "Start this path" })).toBeInTheDocument();
    await noViolations(second.container);
  });

  it("login page has no axe violations", async () => {
    serve({ "/me": { status: 401, body: {} } });
    const { container } = renderAt("/login");
    await screen.findByRole("heading", { name: "Welcome back" });
    await noViolations(container);
  });
});

function beat(container: HTMLElement): string | null {
  return container.querySelector(".route-stage")!.getAttribute("data-beat");
}

describe("login stage", () => {
  afterEach(() => vi.useRealTimers());

  it("draws the path beat by beat, loops, and pauses", () => {
    vi.useFakeTimers();
    const { container } = render(<LoginStage />);
    expect(beat(container)).toBe("0");
    expect(container.querySelector(".route-stage__path")).not.toHaveClass("is-on");
    act(() => { vi.advanceTimersByTime(600 * 2); });
    expect(beat(container)).toBe("2");
    expect(container.querySelector(".route-stage__path")).toHaveClass("is-on");
    act(() => { vi.advanceTimersByTime(600 * 17); });
    expect(beat(container)).toBe("0"); // 19 beats, then it starts again

    fireEvent.click(screen.getByRole("button", { name: "Pause the animation" }));
    act(() => { vi.advanceTimersByTime(600 * 5); });
    expect(beat(container)).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "Play the animation" }));
    act(() => { vi.advanceTimersByTime(600); });
    expect(beat(container)).toBe("1");
  });

  it("shows the finished picture without moving when reduced motion is on", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    const { container } = render(<LoginStage />);
    expect(beat(container)).toBe("14");
    expect(container.querySelectorAll(".route-stage__in.is-on")).toHaveLength(4);
    act(() => { vi.advanceTimersByTime(600 * 10); });
    expect(beat(container)).toBe("14");
    expect(screen.queryByRole("button", { name: /animation/ })).not.toBeInTheDocument();
  });

  it("is hidden from screen readers apart from its headline", () => {
    const { container } = render(<LoginStage />);
    expect(screen.getByRole("region", { name: "About SkillQuest" })).toHaveTextContent("Your next role.");
    expect(container.querySelector(".route-stage")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".route-steps")).toHaveAttribute("aria-hidden", "true");
  });
});
