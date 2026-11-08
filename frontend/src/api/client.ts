const TOKEN_KEY = "skillquest.token";
export const UNAUTHENTICATED_EVENT = "skillquest:unauthenticated";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field: string | null = null,
    public requestId: string | null = null,
    public retryAfter: number | null = null,
  ) {
    super(message);
  }
}

export const tokenStore = {
  get: (): string | null => sessionStorage.getItem(TOKEN_KEY),
  set: (token: string) => sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let resp: Response;
  try {
    resp = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check that it is running.");
  }
  const data = resp.status === 204 ? null : await resp.json().catch(() => null);
  if (resp.ok) return data as T;

  const err = data?.error ?? {};
  const retry = resp.headers.get("Retry-After");
  const apiError = new ApiError(
    resp.status,
    err.code ?? "INTERNAL_ERROR",
    err.message ?? "Something went wrong.",
    err.field ?? null,
    err.request_id ?? null,
    retry ? Number(retry) : null,
  );
  if (resp.status === 401 && path !== "/auth/login") {
    tokenStore.clear();
    window.dispatchEvent(new Event(UNAUTHENTICATED_EVENT));
  }
  throw apiError;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
};
