import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, tokenStore, UNAUTHENTICATED_EVENT } from "../api/client";
import type { LoginResponse, Me } from "../api/types";

interface AuthState {
  me: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<Me>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));
  const navigate = useNavigate();
  const location = useLocation();

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setMe(null);
      setLoading(false);
      return;
    }
    try {
      setMe(await api.get<Me>("/me"));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    // Session expired mid-use: go to login and come back here afterwards. Form drafts stay in sessionStorage.
    const onExpired = () => {
      setMe(null);
      if (location.pathname !== "/login") {
        navigate(`/login?next=${encodeURIComponent(location.pathname)}&expired=1`);
      }
    };
    window.addEventListener(UNAUTHENTICATED_EVENT, onExpired);
    return () => window.removeEventListener(UNAUTHENTICATED_EVENT, onExpired);
  }, [location.pathname, navigate]);

  const login = useCallback(async (email: string, password: string) => {
    const resp = await api.post<LoginResponse>("/auth/login", { email, password });
    tokenStore.set(resp.token);
    const profile = await api.get<Me>("/me");
    setMe(profile);
    return profile;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setMe(null);
    navigate("/login");
  }, [navigate]);

  const value = useMemo(() => ({ me, loading, login, logout, refresh }), [me, loading, login, logout, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function homeFor(me: Me): string {
  if (me.role === "manager") return "/reviews";
  if (me.role === "admin") return "/admin";
  return me.assessed_at ? "/roadmap" : "/assessment";
}
