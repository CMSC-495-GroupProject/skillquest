import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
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
    await userEvent.type(screen.getByLabelText("Email"), "nope");
    await userEvent.type(screen.getByLabelText("Password"), "longenough");
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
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
          escalation_suggested: true, message: null,
          gaps: [{ skill_id: 25, name: "Negotiation", current: 0, required: 2, gap: 2, matched: false }],
          recommendations: [{ training_id: 1, title: "SQL Fundamentals", priority: 1, reason: "Raises SQL." }],
        },
      };
    });
    renderApp("/recommendations");
    const button = await screen.findByRole("button", { name: "Get recommendations" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(await screen.findByText(/rule-based order/)).toBeInTheDocument();
    expect(screen.getByText("SQL Fundamentals")).toBeInTheDocument();
    expect(screen.getByText("No: needs a reviewer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask HR to review" })).toBeInTheDocument();
  });
});

describe("routing", () => {
  it("sends a logged-out user to login", async () => {
    mockFetch(() => ({ status: 401, body: {} }));
    renderApp("/roadmap");
    expect(await screen.findByRole("heading", { name: "Log in to SkillQuest" })).toBeInTheDocument();
  });

  it("keeps employees out of the review queue", async () => {
    tokenStore.set("tok");
    mockFetch((url) => (url.endsWith("/me") ? { body: ANA } : { body: { target_role_id: 2, progress_pct: 0, source: null,
      recommendation_id: null, updated_by_reviewer: false, items: [] } }));
    renderApp("/reviews");
    expect(await screen.findByRole("heading", { name: "Your roadmap" })).toBeInTheDocument();
  });
});
