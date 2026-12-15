import { getRefreshToken, getToken, saveRefreshToken, saveToken } from "@/lib/session";
// Falls back to localhost so local dev keeps working even without a .env
// (see .env.example) - but any real deployment must set NEXT_PUBLIC_API_BASE_URL,
// or every request silently targets a dev machine that isn't there.
const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

// Cloudinary unsigned upload — chat photos go straight from the browser to
// Cloudinary, never through our backend (no image bytes touch our server).
// Cloud name + unsigned preset are meant to be public (that's how
// Cloudinary's unsigned-upload model works) - env-driven so switching
// accounts doesn't require a code change, not because they're secret.
const CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "k19bfqog";
const CLOUDINARY_UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "quika_chat";

// Fired on ANY 401 from ANY request, not just the screens that happen to
// check for it - AuthProvider registers its logout handler here once on mount.
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

// One refresh at a time: several screens ask for data at once and each would otherwise try to swap the same
// single-use refresh token.
let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const stored = getRefreshToken();
  const res = await fetch(BASE + "/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Qyka-Client": "web" },
    // Sends the refresh token we hold, or - when the server keeps it in an httpOnly cookie instead - none at all.
    credentials: "include",
    body: JSON.stringify(stored ? { refresh_token: stored } : {}),
  });
  if (res.ok) {
    const t = await res.json();
    saveToken(t.access_token);
    saveRefreshToken(t.refresh_token);
    return true;
  }
  // Another request of ours just used this token: its result is already saved.
  if (res.status === 401 && /in progress/i.test(await res.text())) return !!getToken();
  return false;
}

function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = doRefresh()
      .catch(() => false)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

// The server describes who someone is by the app they have open (`role`) and the jobs they hold (`roles`). This site
// was built around the job (an agent is an agent, and "on duty" is tracked on its own), so keep it that way: `role` here
// is the job they hold, and the open app is `active_role`.
function normalizeMe(u: any) {
  if (!u || !Array.isArray(u.roles)) return u;
  const held = u.roles.filter((g: any) => g.status === "active").map((g: any) => g.role);
  const job = ["admin", "agent", "rider", "shopkeeper"].find((r) => held.includes(r));
  return job ? { ...u, role: job } : u;
}

// Every request goes through here so the token is attached in ONE place.
// `silent` requests (signing out) never trigger the signed-out handler or a refresh.
async function request(path: string, { method = "GET", body, silent = false }: { method?: string; body?: unknown; silent?: boolean } = {}) {
  const send = () => {
    const token = getToken();
    return fetch(BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        // Tells the server this is the website (not the phone app): it keeps a "web" sign-in and, when switched on, the httpOnly cookie.
        "X-Qyka-Client": "web",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }).then((res) => ({ res, token }));
  };
  let { res, token } = await send();
  // The access token is short-lived: when it's refused, swap the refresh token for a new pair and try once more.
  if (res.status === 401 && token && !silent && (await refreshSession())) {
    ({ res, token } = await send());
  }
  if (!res.ok) {
    if (res.status === 401 && token && !silent) onUnauthorized?.();
    const detail = await res.text();
    throw new Error(`${res.status}: ${detail}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const api = {
  // Market vendors: their stalls (by the phone number on the stall) and the prices at each.
  getMyStalls: () => request("/vendor/stalls"),
  addStallPrice: (stallId: string, body: { item: string; unit: string | null; price: string }) =>
    request(`/vendor/stalls/${stallId}/prices`, { method: "POST", body }),
  updateStallPrice: (stallId: string, priceId: string, body: { item?: string; unit?: string | null; price?: string }) =>
    request(`/vendor/stalls/${stallId}/prices/${priceId}`, { method: "PATCH", body }),
  removeStallPrice: (stallId: string, priceId: string) =>
    request(`/vendor/stalls/${stallId}/prices/${priceId}`, { method: "DELETE" }),
  // `identifier` is a phone number OR an email — the backend tells them apart.
  // `channel` ("sms" | "voice" | "email") only matters for a phone
  // identifier; an email identifier always delivers by email regardless.
  // Returns { detail, channel, dev_otp, expires_in_seconds }.
  requestOtp: (identifier: string, channel?: "sms" | "voice" | "email") =>
    request("/auth/request-otp", {
      method: "POST",
      body: { identifier, ...(channel ? { channel } : {}) },
    }),
  // `role` is only honored by the backend outside production, and only for
  // an identifier that doesn't already have an account - see auth/routes.py.
  verifyOtp: (identifier: string, code: string, role?: string) =>
    request("/auth/verify-otp", {
      method: "POST",
      body: { identifier, code, device_label: "Qyka website", ...(role ? { role } : {}) },
    }),
  // credential is the ID token from Google Identity Services. Google already
  // verifies the email, so this always logs in or creates the account in one
  // step — returns { access_token }.
  googleAuth: (credential: string) =>
    request("/auth/google", { method: "POST", body: { credential, device_label: "Qyka website" } }),
  // Ends this sign-in on the server too (best effort: the page signs out either way).
  logout: () => request("/auth/logout", { method: "POST", silent: true }),
  me: () => request("/auth/me").then(normalizeMe),
  updateProfile: (body) => request("/auth/me", { method: "PATCH", body }),
  linkEmail: (email: string, code: string) =>
    request("/auth/link-email", { method: "POST", body: { email, code } }),

  getMyAgentStatus: () => request("/markets/agents/me"),
  setAgentDuty: (onDuty) =>
    request("/markets/agents/me/duty", { method: "PATCH", body: { on_duty: onDuty } }),
  getMarkets: (params?: { venue_type?: string }) => {
    const q = params?.venue_type ? `?venue_type=${encodeURIComponent(params.venue_type)}` : "";
    return request(`/markets${q}`);
  },
  // Agent: drop a paid order's goods at a hub in its market. `hubId` is only
  // needed when the market has more than one.
  // Live fee rules (set by an owner) and whether new orders are open.
  getPricing: () => request("/pricing"),
  getPlatformStatus: () => request("/status"),
  /** The app launch list: tell this phone/email when the Qyka (or Qyka Hub) app is in the stores. No account needed. */
  joinAppWaitlist: (body: {
    contact: string;
    app: "qyka" | "hub";
    platform?: "android" | "ios";
    name?: string;
    city?: string;
    role?: "customer" | "agent" | "rider";
  }) => request("/waitlist", { method: "POST", body, silent: true }),
  /** Public waitlist numbers: how many are waiting for the Qyka app, and the busiest cities. Counts only. */
  getWaitlistStats: (): Promise<{ total: number; cities: { city: string; count: number }[] }> =>
    request("/waitlist/stats", { silent: true }),
  applyAsAgent: (body) => request("/agent-applications", { method: "POST", body }),
  // Public: whoever holds a live link. No sign-in.
  getInvestorOverview: (token: string, days: number) => request(`/investors/${encodeURIComponent(token)}/overview?days=${days}`),
};

async function uploadToCloudinary(file) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    { method: "POST", body: formData }
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Cloudinary upload failed (${res.status}): ${detail}`);
  }
  const data = await res.json();
  return data.secure_url;
}
