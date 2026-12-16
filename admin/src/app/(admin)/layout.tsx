"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import RequireAuth from "@/components/auth/RequireAuth";
import AdminShell from "@/components/admin/shell/AdminShell";
import AuthShell from "@/components/auth/AuthShell";
import ChangePasswordForm from "@/components/admin/ChangePasswordForm";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/api";
import { ADMIN_NAV } from "@/lib/nav";
import { isOwnerOrAbove, isSuper } from "@/lib/adminLevel";
import { useTrackAdminNavigation } from "@/lib/navHistory";

function activeKeyFromPath(pathname) {
  if (pathname.startsWith("/admin/applications")) return "applications";
  if (pathname.startsWith("/admin/market-changes")) return "market-changes";
  if (pathname.startsWith("/admin/orders")) return "orders";
  if (pathname.startsWith("/admin/live")) return "live";
  if (pathname.startsWith("/admin/markets")) return "markets";
  if (pathname.startsWith("/admin/stalls")) return "stalls";
  if (pathname.startsWith("/admin/agents")) return "agents";
  if (pathname.startsWith("/admin/riders")) return "riders";
  if (pathname.startsWith("/admin/users")) return "users";
  if (pathname.startsWith("/admin/hubs")) return "hubs";
  if (pathname.startsWith("/admin/pay")) return "pay";
  if (pathname.startsWith("/admin/float")) return "float";
  if (pathname.startsWith("/admin/company")) return "company";
  if (pathname.startsWith("/admin/analytics")) return "analytics";
  if (pathname.startsWith("/admin/admins")) return "admins";
  if (pathname.startsWith("/admin/audit")) return "audit";
  if (pathname.startsWith("/admin/content")) return "content";
  if (pathname.startsWith("/admin/platform")) return "platform";
  if (pathname.startsWith("/admin/settings")) return "settings";
  if (pathname.startsWith("/admin/activity")) return "activity";
  if (pathname.startsWith("/admin/launch-list")) return "launch";
  return "dashboard";
}

// An admin added by another admin signs in on a temporary password; every
// admin endpoint refuses them until they replace it (backend
// core/security.py::require_role), so show nothing but this until they do.
function FirstPasswordGate({ onDone, onLogout }) {
  return (
    <AuthShell size="sm">
      <div className="flex w-full max-w-sm flex-col gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">Set your password</h1>
          <p className="mt-1 text-sm text-ink/60">
            You signed in with a temporary password. Choose your own to continue.
          </p>
        </div>
        <ChangePasswordForm onChanged={onDone} submitLabel="Save and continue" />
        <button type="button" onClick={onLogout} className="text-sm text-muted hover:text-ink">
          Log out
        </button>
      </div>
    </AuthShell>
  );
}

// The admin portal signs itself out after this long without any activity, on
// top of the backend expiring its session after an hour.
const ADMIN_IDLE_MS = 30 * 60 * 1000;

function useIdleLogout(active: boolean, onIdle: () => void) {
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(onIdle, ADMIN_IDLE_MS);
    };
    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [active, onIdle]);
}

export default function AdminLayout({ children }: any) {
  useTrackAdminNavigation();
  const { user, setUser, handleLogout } = useAuth();
  const pathname = usePathname();
  useIdleLogout(!!user, handleLogout);

  return (
    <RequireAuth roles={["ADMIN"]}>
      {user?.must_change_password ? (
        <FirstPasswordGate onDone={() => api.me().then(setUser)} onLogout={handleLogout} />
      ) : (
        <AdminShell
          // Support staff run operations; money rules, other admins and the
          // audit log are owner-only (the server enforces it too).
          navItems={ADMIN_NAV.filter((i: any) => (!i.ownerOnly || isOwnerOrAbove(user)) && (!i.superOnly || isSuper(user)))}
          activeKey={activeKeyFromPath(pathname)}
          user={user}
          onLogout={handleLogout}
        >
          {children}
        </AdminShell>
      )}
    </RequireAuth>
  );
}
