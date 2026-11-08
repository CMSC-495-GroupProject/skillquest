import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { Me, Role } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ButtonLink, EmptyState, PageSkeleton } from "./components";
import {
  IconBook, IconChart, IconCompass, IconHome, IconInbox, IconLogOut, IconMap, IconMonitor, IconMoon, IconUser,
  IconSearch, IconSun,
} from "./icons";
import { useTheme, type ThemeChoice } from "./theme";

interface NavItem { to: string; label: string; short: string; icon: (p: { size?: number }) => ReactNode }

export const NAV: Record<Role, NavItem[]> = {
  employee: [
    { to: "/home", label: "Home", short: "Home", icon: IconHome },
    { to: "/roadmap", label: "Roadmap", short: "Roadmap", icon: IconMap },
    { to: "/catalog", label: "Catalog", short: "Catalog", icon: IconBook },
    { to: "/profile", label: "Profile", short: "Profile", icon: IconUser },
  ],
  manager: [{ to: "/reviews", label: "Review queue", short: "Reviews", icon: IconInbox }],
  admin: [
    { to: "/admin", label: "Admin", short: "Admin", icon: IconChart },
    { to: "/reviews", label: "Review queue", short: "Reviews", icon: IconInbox },
  ],
};

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

const THEMES: { value: ThemeChoice; label: string; icon: ReactNode }[] = [
  { value: "light", label: "Light", icon: <IconSun /> },
  { value: "dark", label: "Dark", icon: <IconMoon /> },
  { value: "system", label: "Match system", icon: <IconMonitor /> },
];

function UserMenu({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const { choice, setChoice } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="shell-menu" ref={root}>
      <button type="button" className="shell-avatar" aria-haspopup="true" aria-expanded={open}
        aria-label={`Account menu for ${me.name}`} onClick={() => setOpen((o) => !o)}>
        {initials(me.name)}
      </button>
      {open ? (
        <div className="shell-menu__panel">
          <div className="shell-menu__who">
            <strong>{me.name}</strong>
            <span>{me.role}</span>
          </div>
          <div role="group" aria-label="Theme">
            {THEMES.map((t) => (
              <button key={t.value} type="button" className="shell-menu__item" aria-pressed={choice === t.value}
                onClick={() => setChoice(t.value)}>
                <span className="ui-row">{t.icon}{t.label}</span>
                {choice === t.value ? <span aria-hidden="true">✓</span> : null}
              </button>
            ))}
          </div>
          <button type="button" className="shell-menu__item" onClick={onLogout}
            style={{ borderTop: "1px solid var(--sq-border)", borderRadius: 0, marginTop: 4, paddingTop: 12 }}>
            <span className="ui-row"><IconLogOut />Log out</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function HeaderSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  return (
    <form role="search" className="shell-search" onSubmit={(e) => {
      e.preventDefault();
      navigate(q.trim() ? `/catalog?q=${encodeURIComponent(q.trim())}` : "/catalog");
      setQ("");
    }}>
      <IconSearch size={14} />
      <input type="search" aria-label="Search courses" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} />
    </form>
  );
}

/** Top bar with pill navigation on wide screens, bottom tab bar on phones. */
export function AppShell() {
  const { me, logout } = useAuth();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const nav = me ? NAV[me.role] : [];
  const onLogin = location.pathname === "/login";
  // the floating bar firms up (stronger edge and shadow) once the page has scrolled under it
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <a href="#main" className="shell-skip" onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>
        Skip to content
      </a>
      {!onLogin ? (
        <header className={scrolled ? "shell-header is-scrolled" : "shell-header"}>
          <div className="ui-container shell-header__inner">
            <Link to="/" className="shell-brand"><span className="shell-brand__mark" aria-hidden="true">SQ</span>SkillQuest</Link>
            {me ? (
              <nav className="shell-nav" aria-label="Main">
                {nav.map((n) => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
              </nav>
            ) : null}
            {me ? (
              <div className="shell-tools">
                {me.role === "employee" && location.pathname !== "/catalog" ? <HeaderSearch /> : null}
                <UserMenu me={me} onLogout={logout} />
              </div>
            ) : null}
          </div>
        </header>
      ) : null}
      <main id="main" ref={mainRef} tabIndex={-1} style={{ outline: "none" }}>
        <Outlet />
      </main>
      {me && !onLogin && nav.length > 1 ? (
        <nav className="shell-tabbar" aria-label="Main, compact">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to}>
              <n.icon size={20} />
              <span>{n.short}</span>
            </NavLink>
          ))}
        </nav>
      ) : null}
    </>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageSkeleton />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!roles.includes(me.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function NotFound() {
  return (
    <div className="ui-container ui-page">
      <EmptyState icon={<IconCompass size={22} />} title="This page does not exist"
        action={<ButtonLink to="/">Go home</ButtonLink>}>
        The link may be old, or the page may have moved.
      </EmptyState>
    </div>
  );
}
