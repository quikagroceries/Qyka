"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import Icon from "@/components/ui/Icon";
import SearchField from "@/components/ui/SearchField";
import { PageSearchProvider, usePageSearchContext } from "@/components/layout/PageSearchContext";
import { api } from "@/lib/api";
import { usePolling } from "@/lib/usePolling";
import { LEVEL_LABEL, type AdminLevel } from "@/lib/adminLevel";

/** Fired by any admin page after it changes an application, so the sidebar count updates at once. */
export const APPLICATIONS_CHANGED = "admin:applications-changed";

type NavItem = { key: string; label: string; icon: string; href: string; group?: string };

function initials(name?: string | null) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

function SidebarBody({
  items,
  activeKey,
  user,
  pending,
  onLogout,
  onNavigate,
}: {
  items: NavItem[];
  activeKey: string;
  user: any;
  pending: number;
  onLogout: () => void;
  onNavigate?: () => void;
}) {
  const groups = useMemo(() => {
    const out: { name: string; items: NavItem[] }[] = [];
    for (const i of items) {
      const name = i.group || "More";
      let g = out.find((x) => x.name === name);
      if (!g) out.push((g = { name, items: [] }));
      g.items.push(i);
    }
    return out;
  }, [items]);
  const levelLabel = LEVEL_LABEL[(user?.admin_level as AdminLevel) || "support"] || "Support";

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-7 w-7 object-contain" />
        <div className="leading-tight">
          <p className="text-[15px] font-bold tracking-tight text-ink">Qyka</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">Admin console</p>
        </div>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-label="Admin">
        {groups.map((g) => (
          <div key={g.name} className="mb-5 last:mb-0">
            <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">{g.name}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const active = i.key === activeKey;
                return (
                  <li key={i.key}>
                    <Link
                      href={i.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={
                        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] transition-colors " +
                        (active ? "bg-sunken font-semibold text-ink" : "text-muted hover:bg-sunken-2 hover:text-ink")
                      }
                    >
                      {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-brand-orange" aria-hidden />}
                      <Icon name={i.icon} className={"h-4 w-4 shrink-0 " + (active ? "text-brand-orange-dark" : "text-faint group-hover:text-muted")} />
                      <span className="min-w-0 flex-1 truncate">{i.label}</span>
                      {i.key === "applications" && pending > 0 && (
                        <span className="rounded-full bg-brand-orange px-1.5 py-px text-[11px] font-bold leading-4 text-[#1A1A1A]">{pending}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-bold text-ink">
            {initials(user?.full_name || user?.email)}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-semibold text-ink">{user?.full_name || user?.email || "Admin"}</p>
            <p className="text-[11px] text-faint">{levelLabel}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-md p-1.5 text-faint transition-colors hover:bg-sunken hover:text-ink"
          >
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function TopBar({ title, onMenu }: { title?: string; onMenu: () => void }) {
  const search = usePageSearchContext();
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 lg:px-8">
      <button
        type="button"
        onClick={onMenu}
        aria-label="Open menu"
        className="-ml-1 rounded-md p-2 text-muted hover:bg-sunken lg:hidden"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <p className="shrink-0 whitespace-nowrap text-sm font-semibold text-ink lg:hidden">{title}</p>
      {search?.placeholder && (
        <div className="ml-auto min-w-0 max-w-md flex-1">
          <SearchField value={search.query} onChange={search.setQuery} placeholder={search.placeholder} />
        </div>
      )}
    </header>
  );
}

/**
 * The admin console frame: a fixed sidebar (grouped navigation, the signed-in admin and sign-out at the foot), a slim
 * top bar that carries the page's search, and a wide working area. Deliberately plain: no illustrations, no tint, no
 * floating cards. A drawer replaces the sidebar on small screens.
 */
export default function AdminShell({
  navItems,
  activeKey,
  user,
  onLogout,
  children,
}: {
  navItems: NavItem[];
  activeKey: string;
  user: any;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const [pending, setPending] = useState(0);

  const loadPending = async () => {
    try {
      const rows: any[] = await api.getAgentApplications("pending");
      setPending(rows.length);
    } catch {
      /* the count is a nicety; the queue page reports real errors */
    }
  };
  usePolling(loadPending, 60000);
  useEffect(() => {
    window.addEventListener(APPLICATIONS_CHANGED, loadPending);
    return () => window.removeEventListener(APPLICATIONS_CHANGED, loadPending);
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const title = navItems.find((i) => i.key === activeKey)?.label;

  return (
    <PageSearchProvider>
      <div className="admin-ui flex min-h-screen bg-canvas text-ink">
        <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-line bg-surface lg:block">
          <SidebarBody items={navItems} activeKey={activeKey} user={user} pending={pending} onLogout={onLogout} />
        </aside>

        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-ink/30" />
            <aside className="absolute inset-y-0 left-0 w-[264px] max-w-[85vw] bg-surface shadow-lg">
              <SidebarBody items={navItems} activeKey={activeKey} user={user} pending={pending} onLogout={onLogout} onNavigate={() => setDrawer(false)} />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar title={title} onMenu={() => setDrawer(true)} />
          <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-7 lg:px-8">{children}</main>
        </div>
      </div>
    </PageSearchProvider>
  );
}
