import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, tokenStore, UNAUTHENTICATED_EVENT } from "./api/client";
import App from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { useDraft } from "./hooks";
import { ThemeProvider } from "./ui/theme";
import { ToastProvider } from "./ui/toast";

type Handler = (url: string, init?: RequestInit) => { status?: number; body: unknown; headers?: Record<string, string> };

function mockFetch(handler: Handler) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body, headers = {} } = handler(url, init);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const ANA = { employee_id: 1, name: "Ana Lopez", role: "employee", career_goal_role_id: 2, assessed_at: "2026-11-08" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("turns the shared error format into an ApiError with retry time", async () => {
    mockFetch(() => ({
      status: 429,
      body: { error: { code: "RATE_LIMITED", message: "Slow down.", field: null, request_id: "abc12345" } },
      headers: { "Retry-After": "30" },
    }));
    const err = await api.get("/me").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: "RATE_LIMITED", requestId: "abc12345", retryAfter: 30 });
  });

  it("clears the token and signals when the session expires", async () => {
    tokenStore.set("old");
    const listener = vi.fn();
    window.addEventListener(UNAUTHENTICATED_EVENT, listener);
    mockFetch(() => ({ status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Expired." } } }));
    await api.get("/me").catch(() => undefined);
    expect(tokenStore.get()).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(UNAUTHENTICATED_EVENT, listener);
  });

  it("sends the bearer token and JSON body", async () => {
    tokenStore.set("tok");
    const fetchMock = mockFetch(() => ({ body: { ok: true } }));
    await api.post("/recommendations", { employee_id: 1, target_role_id: 2 });
    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(init.body).toBe(JSON.stringify({ employee_id: 1, target_role_id: 2 }));
  });
});

describe("useDraft", () => {
  it("keeps unsaved input across remounts", () => {
    const first = renderHook(() => useDraft("test", ""));
    act(() => first.result.current[1]("half-typed note"));
    first.unmount();
    const second = renderHook(() => useDraft("test", ""));
    expect(second.result.current[0]).toBe("half-typed note");
  });
});

describe("login", () => {
  it("shows the field error from the server next to the field", async () => {
    mockFetch(() => ({
      status: 400,
      body: { error: { code: "VALIDATION_ERROR", message: "Enter a valid email address.", field: "email" } },
    }));
    renderApp("/login");
    await userEvent.type(screen.getByLabelText("Work email"), "nope");
    await userEvent.type(screen.getByLabelText("Password"), "longenough");
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("recommendations", () => {
  it("explains rule-based results and offers a review when suggested", async () => {
    tokenStore.set("tok");
    mockFetch((url) => {
      if (url.endsWith("/me")) return { body: ANA };
      if (url.endsWith("/roles")) return { body: { roles: [{ id: 2, title: "Data Analyst", family: "Data Analyst", level: 2 }] } };
      return {
        body: {
          recommendation_id: "r1", source: "rule_based", model_version: null, confidence: null,
          escalation_suggested: true, message: null, started_at: null, skipped_training_ids: [],
          gaps: [{ skill_id: 25, name: "Negotiation", current: 0, required: 2, gap: 2, matched: false }],
          recommendations: [{ training_id: 1, title: "SQL Fundamentals", priority: 1, reason: "Raises SQL." }],
        },
      };
    });
    renderApp("/recommendations");
    const button = await screen.findByRole("button", { name: "Preview path" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(await screen.findByText(/rule-based order/)).toBeInTheDocument();
    expect(screen.getByText("SQL Fundamentals")).toBeInTheDocument();
    expect(screen.getByText("No course covers this yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask HR to review" })).toBeInTheDocument();
  });
});

describe("routing", () => {
  it("sends a logged-out user to login", async () => {
    mockFetch(() => ({ status: 401, body: {} }));
    renderApp("/roadmap");
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("keeps employees out of the review queue", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi());
    renderApp("/reviews");
    expect(await screen.findByRole("heading", { name: /, Ana\./ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review queue" })).not.toBeInTheDocument();
  });

  it("shows a not-found page for unknown links", async () => {
    mockFetch(() => ({ status: 401, body: {} }));
    renderApp("/nowhere");
    expect(await screen.findByText("This page does not exist")).toBeInTheDocument();
  });
});

const ROADMAP = {
  target_role_id: 2, progress_pct: 33, source: "model", recommendation_id: "r1", updated_by_reviewer: false,
  items: [
    { training_id: 1, title: "SQL Fundamentals", priority: 1, status: "completed", milestone: "Foundations",
      reason: "Raises SQL.", updated_at: "2026-11-07 10:00:00", completed_at: "2026-11-07 10:00:00" },
    { training_id: 2, title: "Data Visualization Basics", priority: 2, status: "in_progress", milestone: "Foundations",
      reason: "Raises Data Visualization.", updated_at: "2026-11-08 09:00:00", completed_at: null },
    { training_id: 3, title: "Statistics for Analysts", priority: 3, status: "not_started", milestone: "Intermediate",
      reason: "Raises Statistics.", updated_at: null, completed_at: null },
  ],
};

const PREVIEW = {
  recommendation_id: "r2", started_at: null, skipped_training_ids: [], source: "model", model_version: "v1", confidence: 0.9,
  escalation_suggested: false, message: null,
  gaps: [{ skill_id: 5, name: "SQL", current: 1, required: 4, gap: 3, matched: true },
    { skill_id: 7, name: "Statistics", current: 1, required: 3, gap: 2, matched: true }],
  recommendations: [
    { training_id: 1, title: "SQL Fundamentals", priority: 1, reason: "Raises SQL." },
    { training_id: 3, title: "Statistics for Analysts", priority: 2, reason: "Raises Statistics." },
    { training_id: 4, title: "Advanced SQL", priority: 3, reason: "Raises SQL further." }],
};

function employeeApi(overrides: Record<string, unknown> = {}): Handler {
  return (url, init) => {
    const path = url.replace(/^\/api/, "");
    if (path in overrides) return { body: overrides[path] };
    if (path === "/me") return { body: ANA };
    if (path === "/roles") return { body: { roles: [{ id: 2, title: "Data Analyst", family: "Data Analyst", level: 2 }] } };
    if (path.endsWith("/roadmap")) return { body: ROADMAP };
    if (path.endsWith("/profile")) return { body: { id: 1, name: "Ana Lopez", career_goal_role_id: 2, assessed_at: "2026-11-08",
      skills: [{ skill_id: 7, name: "Statistics", category: "Data", proficiency: 1, source: "assessment" },
        { skill_id: 5, name: "SQL", category: "Data", proficiency: 3, source: "training" }] } };
    if (path === "/roles/2/requirements") return { body: { role_id: 2, title: "Data Analyst", required_skills: [
      { skill_id: 7, name: "Statistics", min_proficiency: 3, importance: 3 },
      { skill_id: 5, name: "SQL", min_proficiency: 3, importance: 3 }] } };
    if (path === "/skills") return { body: { skills: [
      { id: 5, name: "SQL", category: "Data" }, { id: 7, name: "Statistics", category: "Data" },
      { id: 9, name: "Negotiation", category: "Business" }] } };
    if (path === "/training") return { body: { training: [
      { training_id: 1, title: "SQL Fundamentals", level: 1, hours: 8, provider: "Internal Academy", description: "Builds SQL.",
        skills: [{ skill_id: 5, name: "SQL", raises_to: 2 }] },
      { training_id: 9, title: "Negotiation Basics", level: 1, hours: 6, provider: "PeopleWorks", description: "Builds negotiation.",
        skills: [{ skill_id: 25, name: "Negotiation", raises_to: 2 }] },
    ] } };
    if (path === "/badges") return { body: { badges: [
      { badge_id: 1, code: "first_course", name: "First Course Complete", description: "Completed your first course." },
      { badge_id: 2, code: "milestone", name: "Milestone Reached", description: "Finished a milestone." },
    ] } };
    if (path.endsWith("/badges")) return { body: { badges: [
      { badge_id: 1, name: "First Course Complete", description: "Completed your first course.", earned_on: "2026-11-07" },
    ] } };
    if (path.endsWith("/progress") && init?.method === "POST") return { body: { progress_pct: 66, badges_earned: ["Milestone Reached"] } };
    if (path.startsWith("/recommendations/")) return { body: {
      recommendation_id: "r1", source: "model", model_version: "v1", confidence: 0.8, escalation_suggested: false,
      message: null, recommendations: [],
      gaps: [{ skill_id: 7, name: "Statistics", current: 1, required: 3, gap: 2, matched: true }],
    } };
    return { status: 404, body: { error: { code: "NOT_FOUND", message: "Not found." } } };
  };
}

describe("employee screens", () => {
  it("dashboard shows progress, the next course and gaps", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi());
    renderApp("/home");
    expect(await screen.findByText("Data Visualization Basics", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByText("Data Analyst", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Roadmap progress" })).toHaveAttribute("aria-valuenow", "33");
    expect(await screen.findByRole("img", { name: "Statistics: level 1 of 5, needs 3" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^SQL:/ })).not.toBeInTheDocument();
    expect(screen.getByText("First Course Complete: earned")).toBeInTheDocument();
  });

  it("dashboard names the course that closes a gap, the next badge, and filters done courses", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi({ "/training": { training: [
      { training_id: 2, title: "Data Visualization Basics", level: 1, hours: 6, provider: "DataPath", description: "Charts that answer a question.",
        skills: [{ skill_id: 8, name: "Data Visualization", raises_to: 2 }] },
      { training_id: 3, title: "Statistics for Analysts", level: 2, hours: 10, provider: "DataPath", description: "Builds statistics.",
        skills: [{ skill_id: 7, name: "Statistics", raises_to: 3 }] },
    ] } }));
    renderApp("/home");
    expect(await screen.findByText("Charts that answer a question.")).toBeInTheDocument();
    expect(screen.getByText("16 h to go", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Closes with Statistics for Analysts/ })).toHaveAttribute("href", "/catalog?course=3");
    expect(screen.getByText("Milestone Reached", { selector: "strong" })).toBeInTheDocument();
    const courses = screen.getByRole("link", { name: /Statistics for Analysts\s*10 h/ });
    expect(courses).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^SQL Fundamentals/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Done/ }));
    expect(screen.getByRole("link", { name: /^SQL Fundamentals/ })).toBeInTheDocument();
  });

  it("roadmap marks a course complete and celebrates the badge", async () => {
    tokenStore.set("tok");
    const fetchMock = mockFetch(employeeApi());
    renderApp("/roadmap");
    await userEvent.click(await screen.findByRole("button", { name: "Mark Data Visualization Basics complete" }));
    expect(await screen.findByText("Badge earned: Milestone Reached", { selector: "p" })).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(post[1]!.body).toBe(JSON.stringify({ training_id: 2, status: "completed" }));
  });

  it("profile shows skills against the target role and progress toward locked badges", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi());
    renderApp("/badges");
    expect(await screen.findByText("Milestone Reached")).toBeInTheDocument();
    expect(screen.getByText("Foundations: 1 of 2")).toBeInTheDocument();
    expect(screen.getByText(/^Earned /)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Statistics: level 1 of 5, needs 3" })).toBeInTheDocument();
    expect(screen.getAllByText("1/2")).toHaveLength(2); // role needs met, badges earned
  });

  it("asks for the goal first, then rates only that role's skills with can-do statements", async () => {
    sessionStorage.clear();
    tokenStore.set("tok");
    const levels = (name: string) => [1, 2, 3, 4, 5].map((n) => `${name} statement ${n}.`);
    const fetchMock = mockFetch(employeeApi({
      "/skills": { skills: [
        { id: 5, name: "SQL", category: "Data", levels: levels("SQL") },
        { id: 7, name: "Statistics", category: "Data", levels: levels("Statistics") },
        { id: 9, name: "Negotiation", category: "Business", levels: levels("Negotiation") }] },
      "/employees/1/career-goal": { id: 1 },
      "/employees/1/assessment": { id: 1 },
    }));
    renderApp("/assessment");
    expect(await screen.findByRole("heading", { name: /^Where do you want to go next\?/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Rate my skills/ }));

    // Only the two skills Data Analyst needs; levels already on the profile are selected.
    expect(await screen.findByRole("heading", { name: "SQL", level: 2 })).toBeInTheDocument();
    const rail = within(screen.getByRole("navigation", { name: "Skills to rate" }));
    expect(rail.getAllByRole("button")).toHaveLength(2);
    expect(rail.queryByText("Negotiation")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Level 3 · Intermediate SQL statement 3/ })).toBeChecked();
    expect(screen.queryByRole("img", { name: /needs/ })).not.toBeInTheDocument(); // the role's level stays hidden while rating
    await userEvent.click(screen.getByRole("button", { name: /Next skill/ }));
    await userEvent.click(screen.getByRole("radio", { name: /Statistics statement 2/ }));
    await userEvent.click(screen.getByRole("button", { name: "Guessing" }));
    await userEvent.click(screen.getByRole("button", { name: /Finish/ }));

    expect(screen.getByRole("img", { name: "Statistics: level 2 of 5, needs 3" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Save and see my path/ }));
    expect(await screen.findByRole("heading", { name: /learning path/i, level: 1 })).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/assessment") && init?.method === "POST")!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ answers: [
      { skill_id: 5, proficiency: 3, confidence: "fair" }, { skill_id: 7, proficiency: 2, confidence: "guess" }] });
  });

  it("profile edits a skill by choosing a statement and keeps the others' labels", async () => {
    sessionStorage.clear();
    tokenStore.set("tok");
    const fetchMock = mockFetch(employeeApi({ "/skills": { skills: [
      { id: 5, name: "SQL", category: "Data", levels: ["s1", "s2", "s3", "s4", "s5"] },
      { id: 7, name: "Statistics", category: "Data", levels: ["t1", "t2", "t3", "t4", "t5"] }] } }));
    renderApp("/profile");
    const skillsCard = within(await screen.findByRole("region", { name: "Skills" }));
    expect(await skillsCard.findByText("Self-rated")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Edit skills/ }));
    expect(screen.getByText("Beginner: t1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Change Statistics" }));
    await userEvent.click(screen.getByRole("radio", { name: /Level 2 · Basic t2/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save skills" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true));
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({ skills: [
      { skill_id: 5, proficiency: 3 }, { skill_id: 7, proficiency: 2, confidence: "fair" }] });
  });
});

describe("skill evidence", () => {
  it("shows where levels came from, answers a course check-in and asks the manager to confirm", async () => {
    tokenStore.set("tok");
    const fetchMock = mockFetch(employeeApi({
      "/employees/1/profile": { id: 1, name: "Ana Lopez", career_goal_role_id: 2, assessed_at: "2026-11-08", pace_hours: 4, skills: [
        { skill_id: 5, name: "SQL", category: "Data", proficiency: 3, source: "assessment", confidence: "fair",
          confirmed_by: "Morgan Reyes", confirmed_at: "2026-11-09T10:00:00Z", checked_at: null },
        { skill_id: 7, name: "Statistics", category: "Data", proficiency: 1, source: "assessment", confidence: "guess",
          confirmed_by: null, confirmed_at: null, checked_at: null }] },
      "/employees/1/checkins": { checkins: [{ training_id: 3, title: "Statistics for Analysts", skills: [
        { skill_id: 7, name: "Statistics", current: 1, level: 3, statement: "I choose and run the right test." }] }] },
      "/employees/1/checkins/3": { id: 1 },
      "/employees/1/confirmations": { confirmations: [{ confirmation_id: 4, employee_id: 1, employee_name: "Ana Lopez",
        skill_id: 9, skill_name: "Negotiation", level: 2, statement: null, status: "suggested", suggested_level: 1,
        note: "Not yet seen it", created_at: "2026-11-08T10:00:00Z", resolved_at: "2026-11-09T10:00:00Z" }] },
    }));
    renderApp("/profile");
    const skills = within(await screen.findByRole("region", { name: "Skills" }));
    expect(skills.getByText("Confirmed by Morgan Reyes")).toBeInTheDocument();
    expect(skills.getByText("Self-rated, guessing")).toBeInTheDocument();
    expect(screen.getByText("Negotiation: level 1 suggested")).toBeInTheDocument();

    await userEvent.click(skills.getByRole("button", { name: "Ask your manager to confirm Statistics" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) =>
      String(url).endsWith("/confirmations") && init?.method === "POST")).toBe(true));
    const ask = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/confirmations") && init?.method === "POST")!;
    expect(ask[1]!.body).toBe(JSON.stringify({ skill_ids: [7] }));

    const checkin = within(screen.getByRole("region", { name: "Check-in for Statistics for Analysts" }));
    expect(checkin.getByText("I choose and run the right test.")).toBeInTheDocument();
    await userEvent.click(checkin.getByRole("button", { name: "Yes, raise Statistics" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/checkins/3"))).toBe(true));
    const yes = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/checkins/3"))!;
    expect(yes[1]!.body).toBe(JSON.stringify({ answer: "yes" }));
  });
});

describe("catalog and target role", () => {
  it("searches the catalog from the header and marks roadmap courses", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi());
    renderApp("/home");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search courses" }), "negotiation{enter}");
    expect(await screen.findByRole("heading", { name: /^Grow toward Data Analyst\./, level: 1 })).toBeInTheDocument();
    const results = within(screen.getByRole("list", { name: "Courses" }));
    expect(results.getByText("Negotiation Basics")).toBeInTheDocument();
    expect(results.queryByText("SQL Fundamentals")).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Search courses" }));
    const data = within(await screen.findByRole("region", { name: "Data" }));
    expect(data.getByText("SQL Fundamentals")).toBeInTheDocument();
    expect(data.getByText("Completed")).toBeInTheDocument();
  });

  it("recommends for the chosen role, features popular courses and previews a course", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi({ "/training": { training: [
      { training_id: 1, title: "SQL Fundamentals", level: 1, hours: 8, provider: "Internal Academy", description: "Builds SQL.",
        learners: 5, skills: [{ skill_id: 5, name: "SQL", raises_to: 2 }] },
      { training_id: 9, title: "Negotiation Basics", level: 1, hours: 6, provider: "PeopleWorks", description: "Builds negotiation.",
        learners: 3, skills: [{ skill_id: 9, name: "Negotiation", raises_to: 2 }] },
      { training_id: 26, title: "Statistics Essentials", level: 2, hours: 6, provider: "Internal Academy",
        description: "Builds statistics.", learners: 0, skills: [{ skill_id: 7, name: "Statistics", raises_to: 3 }] },
      { training_id: 27, title: "Applied Statistics", level: 3, hours: 10, provider: "DataCamp",
        description: "More statistics.", learners: 0, skills: [{ skill_id: 7, name: "Statistics", raises_to: 4 }] },
    ] } }));
    renderApp("/catalog");
    const spot = within(await screen.findByRole("article", { name: "Spotlight course" }));
    expect(spot.getByRole("heading", { name: "Statistics Essentials" })).toBeInTheDocument();
    expect(spot.getByText("Raises Statistics 1 to 3")).toBeInTheDocument();
    const forYou = within(screen.getByRole("region", { name: "Recommended for Data Analyst" }));
    expect(forYou.getByText("Applied Statistics")).toBeInTheDocument();
    expect(forYou.queryByText("SQL Fundamentals")).not.toBeInTheDocument();
    const top = within(screen.getByRole("region", { name: "Featured" }));
    expect(top.getByText("Negotiation Basics")).toBeInTheDocument();
    expect(top.getByText("3 learners")).toBeInTheDocument();
    expect(top.queryByText("SQL Fundamentals")).not.toBeInTheDocument(); // already on Ana's roadmap

    await userEvent.click(spot.getByRole("button", { name: /Preview course/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("heading", { name: "Statistics Essentials" })).toBeInTheDocument();
    expect(sheet.getByText("You 1 → 3")).toBeInTheDocument();
    await userEvent.click(sheet.getByRole("button", { name: /Applied Statistics/ }));
    expect(await sheet.findByRole("heading", { name: "Applied Statistics" })).toBeInTheDocument();
    await userEvent.click(sheet.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "Business" }));
    expect(screen.getByRole("button", { name: "Business" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("list", { name: "Courses" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("asks before a different target role replaces the roadmap", async () => {
    tokenStore.set("tok");
    const fetchMock = mockFetch(employeeApi({ "/recommendations": PREVIEW, "/roles": { roles: [
      { id: 2, title: "Data Analyst", family: "Data Analyst", level: 2 },
      { id: 3, title: "Senior Data Analyst", family: "Data Analyst", level: 3 }] } }));
    renderApp("/recommendations");
    // the career goal's path opens with its level ladder; the roadmap's role is marked
    const path = await screen.findByRole("radio", { name: "Data Analyst, 2 levels, yours" });
    expect(path).toHaveAttribute("aria-checked", "true");
    const ladder = within(screen.getByRole("radiogroup", { name: "Data Analyst levels" }));
    expect(ladder.getByRole("radio", { name: "Data Analyst, Mid-level, Your roadmap" })).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByText("You meet 1 of 2 skills")).toBeInTheDocument();
    await userEvent.click(ladder.getByRole("radio", { name: "Senior Data Analyst, Senior" }));
    expect(ladder.getByRole("radio", { name: "Senior Data Analyst, Senior" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: /Preview path/ }));
    // The preview changes nothing; starting a path for another role asks first.
    await userEvent.click(await screen.findByRole("button", { name: "Start this path" }));
    expect(await screen.findByRole("heading", { name: "Replace your roadmap?" })).toBeInTheDocument();
    expect(screen.getByText(/has 3 courses \(1 complete\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/start"))).toBe(false);
  });

  it("ranks roles by fit, filters, compares and previews one", async () => {
    tokenStore.set("tok");
    const gap = (skill_id: number, name: string, current: number, required: number) => ({ skill_id, name, current, required });
    const fetchMock = mockFetch(employeeApi({
      "/recommendations": PREVIEW,
      "/employees/1/role-matches": { goal_role_id: 3, roles: [
        { role_id: 2, title: "Data Analyst", family: "Data Analyst", level: 2, required: 2, met: 1, met_skills: ["SQL"],
          gaps: [gap(7, "Statistics", 1, 3)], hours: 10, course_ids: [3] },
        { role_id: 9, title: "Business Analyst", family: "Business Analyst", level: 2, required: 3, met: 1, met_skills: ["SQL"],
          gaps: [gap(23, "Business Analysis", 0, 3), gap(28, "Stakeholder Communication", 1, 3)], hours: 16, course_ids: [11, 12] },
        { role_id: 3, title: "Senior Data Analyst", family: "Data Analyst", level: 3, required: 2, met: 0, met_skills: [],
          gaps: [gap(7, "Statistics", 1, 4), gap(5, "SQL", 3, 4)], hours: 30, course_ids: [3, 4] },
      ] },
    }));
    renderApp("/recommendations");
    expect(await screen.findByRole("heading", { name: /^Where to next\?/, level: 1 })).toBeInTheDocument();
    const list = within(screen.getByRole("list", { name: "Roles that fit you" }));
    expect(list.getAllByRole("article")).toHaveLength(3);
    const analyst = within(list.getByRole("article", { name: "Data Analyst" }));
    expect(analyst.getByText("Its course also counts toward your goal")).toBeInTheDocument();
    expect(analyst.getByText("Your career path · uses your SQL")).toBeInTheDocument();
    expect(within(list.getByRole("article", { name: "Business Analyst" })).getByText("Business Analysis → 3 (new)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "New direction" }));
    expect(list.getAllByRole("article")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Best fit" }));
    const again = within(list.getByRole("article", { name: "Data Analyst" }));

    // the goal starts in the comparison; adding Data Analyst shows the table and the stepping-stone note
    await userEvent.click(again.getByRole("checkbox", { name: /Compare/ }));
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("columnheader", { name: "Data Analyst" })).toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "Senior Data Analyst" })).toBeInTheDocument();
    expect(screen.getByText(/Stepping stone: every course for Data Analyst/)).toBeInTheDocument();

    await userEvent.click(again.getByRole("button", { name: "Preview path to Data Analyst" }));
    expect(await screen.findByRole("button", { name: "Start this path" })).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith("/recommendations") && init?.method === "POST")!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ employee_id: 1, target_role_id: 2 });
  });

  it("previews a path, skips a known course, sets the pace and starts it", async () => {
    tokenStore.set("tok");
    const fetchMock = mockFetch(employeeApi({
      "/recommendations": PREVIEW,
      "/recommendations/r2/start": ROADMAP,
      "/employees/1/pace": { id: 1 },
      "/training": { training: [
        { training_id: 1, title: "SQL Fundamentals", level: 1, hours: 8, provider: "Internal Academy", description: "",
          skills: [{ skill_id: 5, name: "SQL", raises_to: 2 }] },
        { training_id: 3, title: "Statistics for Analysts", level: 2, hours: 10, provider: "DataPath", description: "",
          skills: [{ skill_id: 7, name: "Statistics", raises_to: 3 }] },
        { training_id: 4, title: "Advanced SQL", level: 4, hours: 12, provider: "DataPath", description: "",
          skills: [{ skill_id: 5, name: "SQL", raises_to: 4 }] }] },
      "/employees/1/roadmap": { ...ROADMAP, items: [], recommendation_id: null },
    }));
    renderApp("/recommendations?role=2");
    // ?role= previews straight away; each course sits under the gap it closes
    const sql = within(await screen.findByRole("region", { name: "SQL" }));
    expect(sql.getByText("SQL Fundamentals")).toBeInTheDocument();
    expect(sql.getByText("Advanced SQL")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Statistics" })).getByText("Statistics for Analysts")).toBeInTheDocument();
    expect(screen.getByText(/30 hours · about 8 weeks/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "I know this SQL Fundamentals" }));
    expect(screen.getByText(/22 hours · about 6 weeks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "6 h / week" }));
    expect(screen.getByText(/22 hours · about 4 weeks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start this path" }));

    expect(await screen.findByRole("heading", { name: /^Your roadmap/, level: 1 })).toBeInTheDocument();
    const pace = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/pace"))!;
    expect(pace[1]!.body).toBe(JSON.stringify({ hours_per_week: 6 }));
    const start = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/start"))!;
    expect(start[1]!.body).toBe(JSON.stringify({ skipped_training_ids: [1] }));
  });
});

describe("theme", () => {
  it("switches to dark from the user menu", async () => {
    tokenStore.set("tok");
    mockFetch(employeeApi());
    renderApp("/home");
    await userEvent.click(await screen.findByRole("button", { name: "Account menu for Ana Lopez" }));
    await userEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
