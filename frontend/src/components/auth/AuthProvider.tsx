"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, setUnauthorizedHandler } from "@/lib/api";
import { clearShared } from "@/lib/sharedQuery";
import { clearToken, getToken, saveRefreshToken, saveToken } from "@/lib/session";

const DUTY_KEY = "qyka_agent_on_duty";

const AuthContext = createContext<any>(null);

export function AuthProvider({ children }: any) {
  const router = useRouter();
  const pathname = usePathname();
  const [token, setToken] = useState<any>(null);
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [onDuty, setOnDuty] = useState(true);
  const [dutyBusy, setDutyBusy] = useState(false);
  const [dutyError, setDutyError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  const handleLogout = useCallback(() => {
    clearShared(); // never show the next person the last one's cached data
    // End this sign-in on the server as well (quietly: it may already be over, and the page signs out either way).
    if (getToken()) void api.logout().catch(() => {});
    clearToken();
    localStorage.removeItem(DUTY_KEY);
    setToken(null);
    setUser(null);
    setLoading(false);
    // Stay on guest-capable surfaces; otherwise bounce to login
    if (pathname === "/shop" || pathname === "/") {
      return;
    }
    if (pathname !== "/login") {
      router.replace("/login");
    }
  }, [pathname, router]);

  // Load the saved session once, on first render in the browser.
  useEffect(() => {
    const stored = getToken();
    setToken(stored);
    setUser(null);
    const dutyStored = localStorage.getItem(DUTY_KEY);
    setOnDuty(dutyStored === null ? true : dutyStored === "true");
    setLoading(!!stored);
    setHydrated(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
  }, [handleLogout]);

  useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    api.me()
      .then((u) => {
        // Admin accounts belong to the separate admin portal (admin/ in this
        // repo) and are never signed in on this site.
        if ((u?.role || "").toUpperCase() === "ADMIN") {
          clearToken();
          setToken(null);
          setUser(null);
          return;
        }
        setUser(u);
      })
      .catch(() => handleLogout())
      .finally(() => setLoading(false));
  }, [token, hydrated, handleLogout]);

  useEffect(() => {
    if (!user || (user.role || "").toUpperCase() !== "AGENT") return;
    api.getMyAgentStatus()
      .then((s) => {
        setOnDuty(s.on_duty);
        localStorage.setItem(DUTY_KEY, String(s.on_duty));
      })
      .catch(() => {});
  }, [user]);

  const handleLoggedIn = useCallback((t, refreshToken?: string | null) => {
    saveToken(t);
    saveRefreshToken(refreshToken);
    setToken(t);
  }, []);

  const handleToggleDuty = useCallback(async (nextMode) => {
    setDutyError("");
    setDutyBusy(true);
    try {
      const result = await api.setAgentDuty(nextMode === "agent");
      setOnDuty(result.on_duty);
      localStorage.setItem(DUTY_KEY, String(result.on_duty));
      router.replace(result.on_duty ? "/agent" : "/shop");
    } catch (e) {
      setDutyError("Could not switch: " + e.message);
    } finally {
      setDutyBusy(false);
    }
  }, [router]);

  const role = (user?.role || "").toUpperCase();
  // An agent approved straight from the public For Agents page is
  // agent-only until they register as a customer (Agent Settings) - no
  // switch, no shopping side, always in agent mode. Backend enforces the
  // same (core/security.py::get_customer_user, markets.service.set_duty).
  const agentOnly = role === "AGENT" && user?.has_customer_side === false;
  const effectiveOnDuty = agentOnly ? true : onDuty;
  const roleSwitch = role === "AGENT" && !agentOnly
    ? {
        mode: onDuty ? "agent" : "customer",
        onToggle: handleToggleDuty,
        busy: dutyBusy,
        error: dutyError,
      }
    : null;

  const homePath = useMemo(() => {
    if (!user) return "/shop";
    const r = (user.role || "").toUpperCase();
    if ((r === "CUSTOMER" || r === "AGENT") && !user.full_name) return "/setup";
    if (r === "SHOPKEEPER") return "/shopkeeper";
    if (r === "RIDER") return "/rider";
    if (r === "AGENT" && effectiveOnDuty) return "/agent";
    if (r === "CUSTOMER" || r === "AGENT") return "/shop";
    return "/shop";
  }, [user, effectiveOnDuty]);

  const value = {
    token,
    user,
    setUser,
    loading: !hydrated || loading,
    hydrated,
    onDuty: effectiveOnDuty,
    roleSwitch,
    homePath,
    handleLoggedIn,
    handleLogout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
