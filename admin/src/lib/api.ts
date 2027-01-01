import { currentRealm, getRefreshToken, getToken, saveRefreshToken, saveToken } from "@/lib/session";
// Falls back to localhost so local dev keeps working even without a .env
// (see .env.example) - but any real deployment must set NEXT_PUBLIC_API_BASE_URL,
// or every request silently targets a dev machine that isn't there.
const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

// Cloudinary unsigned upload — chat photos go straight from the browser to
// Cloudinary, never through our backend (no image bytes touch our server).
// Cloud name + unsigned preset are meant to be public (that's how
// Cloudinary's unsigned-upload model works) - env-driven so switching
// accounts doesn't require a code change, not because they're secret.
const CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "giuw9zgz";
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
    saveToken("customer", t.access_token);
    saveRefreshToken(t.refresh_token);
    return true;
  }
  // Another request of ours just used this token: its result is already saved.
  if (res.status === 401 && /in progress/i.test(await res.text())) return !!getToken("customer");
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
  if (res.status === 401 && token && !silent && currentRealm() === "customer" && (await refreshSession())) {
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
  // `identifier` is a phone number OR an email — the backend tells them apart.
  // `channel` ("sms" | "whatsapp" | "email") only matters for a phone
  // identifier; an email identifier always delivers by email regardless.
  // Returns { detail, channel, dev_otp, expires_in_seconds }.
  requestOtp: (identifier: string, channel?: "sms" | "whatsapp" | "voice" | "email") =>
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
  // Admins only — standard email+password login, never phone/OTP. See
  // backend/app/admin/routes.py::admin_login.
  adminLogin: (email: string, password: string) =>
    request("/admin/login", { method: "POST", body: { email, password } }),
  /** Step two of an admin sign-in: the authenticator app's code (or a recovery code) for the challenge from adminLogin. */
  adminVerify: (challenge: string, code: string) =>
    request("/admin/login/verify", { method: "POST", body: { challenge, code } }),
  myTwoFactor: () => request("/admin/me/2fa"),
  newRecoveryCodes: (code: string) => request("/admin/me/2fa/recovery-codes", { method: "POST", body: { code } }),
  /** Super admins only: switch off someone's 2FA (lost phone); they set it up again at next sign-in. */
  resetAdminTwoFactor: (userId: string) => request(`/admin/admins/${userId}/reset-2fa`, { method: "POST" }),
  myOrders: () => request("/orders/mine"),

  me: () => request("/auth/me").then(normalizeMe),
  getHealth: () => request("/health"),
  updateProfile: (body) => request("/auth/me", { method: "PATCH", body }),
  // Settings' notification toggles - stored on the account, not the device.
  updateNotificationPreferences: (body: Partial<Record<"order_updates" | "agent_messages" | "payment_reminders" | "offers", boolean>>) =>
    request("/auth/me/notification-preferences", { method: "PATCH", body }),
  // Attaches a verified email to the signed-in account. Caller must have
  // already sent the code via requestOtp(email) - this just confirms it,
  // the same way sign-in/sign-up verification works.
  // Agent-only accounts (approved from the public For Agents page) opting
  // into the customer side - see backend auth/routes.py::register_customer.
  registerAsCustomer: (body: { full_name?: string; default_delivery_address?: string }) =>
    request("/auth/me/register-customer", { method: "POST", body }),
  linkEmail: (email: string, code: string) =>
    request("/auth/link-email", { method: "POST", body: { email, code } }),

  getOrder: (id) => request(`/orders/${id}`),
  getConversations: () => request("/chat/conversations"),
  markChatRead: (id) => request(`/orders/${id}/messages/read`, { method: "POST" }),
  getOrderAgent: (id) => request(`/orders/${id}/agent`),
  getProposedAgent: (id) => request(`/orders/${id}/proposed-agent`),
  acceptProposedAgent: (id) => request(`/orders/${id}/accept-agent`, { method: "POST" }),
  seeAnotherAgent: (id) => request(`/orders/${id}/see-another-agent`, { method: "POST" }),
  startShopping: (id) =>
    request(`/orders/${id}/start-shopping`, { method: "POST" }),
  releaseOrder: (id) => request(`/orders/${id}/release`, { method: "POST" }),
  getMyAgentStatus: () => request("/markets/agents/me"),
  setAgentDuty: (onDuty) =>
    request("/markets/agents/me/duty", { method: "PATCH", body: { on_duty: onDuty } }),
  getAgentSummary: () => request("/agent/summary"),
  setAgentAvailability: (isAvailable) =>
    request("/agent/availability", { method: "PATCH", body: { is_available: isAvailable } }),
  flagUnavailable: (id, itemId) =>
    request(`/orders/${id}/items/${itemId}/unavailable`, { method: "POST" }),
  requestItemOverage: (id, itemId, price) =>
    request(`/orders/${id}/items/${itemId}/request-overage`, { method: "POST", body: { price } }),
  decideItemOverage: (id, itemId, decision) =>
    request(`/orders/${id}/items/${itemId}/overage-decide`, { method: "POST", body: { decision } }),
  getRating: (id) => request(`/orders/${id}/rating`),
  rateAgent: (id, stars, comment) =>
    request(`/orders/${id}/rating`, { method: "POST", body: { stars, comment: comment || null } }),
  finishShopping: (id) =>
    request(`/orders/${id}/finish-shopping`, { method: "POST" }),

  myCustomerOrders: () => request("/orders/mine-customer"),
  createOrder: (body) => request("/orders", { method: "POST", body }),
  deleteOrder: (id) => request(`/orders/${id}`, { method: "DELETE" }),
  cancelOrder: (id) => request(`/orders/${id}/cancel`, { method: "POST" }),
  getMarkets: (params?: { venue_type?: string }) => {
    const q = params?.venue_type ? `?venue_type=${encodeURIComponent(params.venue_type)}` : "";
    return request(`/markets${q}`);
  },
  getShopActivity: () => request("/markets/activity"),
  payBalance: (id) =>
    request(`/payments/orders/${id}/pay-from-wallet`, { method: "POST" }),
  payDeposit: (id) =>
    request(`/payments/orders/${id}/deposit/pay-from-wallet`, { method: "POST" }),
  checkoutBalance: (id) =>
    request(`/payments/orders/${id}/checkout`, {
      method: "POST",
      body: { origin: window.location.origin },
    }),
  checkoutDeposit: (id) =>
    request(`/payments/orders/${id}/deposit/checkout`, {
      method: "POST",
      body: { origin: window.location.origin },
    }),
  verifyBalanceCheckout: (id, reference) =>
    request(`/payments/orders/${id}/checkout/verify`, {
      method: "POST",
      body: { reference },
    }),
  verifyDepositCheckout: (id, reference) =>
    request(`/payments/orders/${id}/deposit/checkout/verify`, {
      method: "POST",
      body: { reference },
    }),
  decideItem: (id, itemId, decision) =>
    request(`/orders/${id}/items/${itemId}/decide`, {
      method: "POST",
      body: { decision },
    }),
  updateDraftOrder: (id, body) =>
    request(`/orders/${id}/draft`, { method: "PUT", body }),
  addOrderItem: (id, body) =>
    request(`/orders/${id}/items`, { method: "POST", body }),
  getAuthorization: (id) => request(`/jit/orders/${id}/authorization`),
  // Admins: every payment on an order with its receipt photo and where it was taken (flagged ones marked).
  getAdminPurchases: (id: string) => request(`/admin/orders/${id}/purchases`),
  // Every order out for delivery now, for the live map (riders' positions, doors, routes). Poll every refresh_in_s.
  getLiveDeliveries: (marketId?: string) => request(`/admin/deliveries/live${marketId ? `?market_id=${marketId}` : ""}`),
  // Agent: drop a paid order's goods at a hub in its market. `hubId` is only
  // needed when the market has more than one.
  // Live fee rules (set by an owner) and whether new orders are open.
  getPricing: () => request("/pricing"),
  getPlatformStatus: () => request("/status"),
  getHubsForMarket: (marketId: string) => request(`/hubs?market_id=${marketId}`),
  dropAtHub: (id: string, hubId?: string) =>
    request(`/delivery/orders/${id}/drop-at-hub`, { method: "POST", body: hubId ? { hub_id: hubId } : {} }),
  addPackingPhotos: (id, refs) =>
    request(`/delivery/orders/${id}/packing-photos`, { method: "POST", body: { refs } }),
  confirmDelivery: (id) =>
    request(`/delivery/orders/${id}/confirm-delivery`, { method: "POST" }),

  // Hub (shopkeeper): check in what an agent dropped, mark it ready, and
  // release it to the rider who shows their code. Item names only - the hub
  // API never carries prices or the customer's address.
  getMyHub: () => request("/hubs/me"),
  getHubOrders: () => request("/hubs/orders"),
  getHubOrder: (id: string) => request(`/hubs/orders/${id}`),
  receiveHubOrder: (id: string, body: { received_item_ids?: string[]; note?: string; photos?: string[] }) =>
    request(`/hubs/orders/${id}/receive`, { method: "POST", body }),
  markHubOrderReady: (id: string) => request(`/hubs/orders/${id}/ready`, { method: "POST" }),
  handoverHubOrder: (id: string, code: string) =>
    request(`/hubs/orders/${id}/handover`, { method: "POST", body: { code } }),
  getHubEarnings: () => request("/hubs/earnings"),

  // Rider: claim a job from the pool, collect it from the hub with a code
  // the shopkeeper enters, then confirm drop-off with the customer's PIN.
  getRiderJobs: () => request("/riders/jobs"),
  getMyRiderJobs: () => request("/riders/jobs/mine"),
  claimRiderJob: (id: string) => request(`/riders/jobs/${id}/claim`, { method: "POST" }),
  releaseRiderJob: (id: string) => request(`/riders/jobs/${id}/release`, { method: "POST" }),
  deliverRiderJob: (id: string, code: string) =>
    request(`/riders/jobs/${id}/deliver`, { method: "POST", body: { code } }),
  getRiderEarnings: () => request("/riders/earnings"),
  uploadHubPhoto: (file) => uploadToCloudinary(file),

  applyAsAgent: (body) => request("/agent-applications", { method: "POST", body }),
  getMyAgentApplications: () => request("/agent-applications/me"),
  raiseCap: (id, extra) =>
    request(`/jit/orders/${id}/authorization/raise`, {
      method: "POST",
      body: { extra },
    }),

  getWalletBalance: () => request("/wallet"),
  fundWalletInit: (amount) =>
    request("/payments/wallet/fund/init", {
      method: "POST",
      body: { amount, origin: window.location.origin },
    }),
  fundWalletDev: (amount) =>
    request("/wallet/fund", { method: "POST", body: { amount } }),
  verifyWalletFunding: (reference) =>
    request("/payments/wallet/fund/verify", { method: "POST", body: { reference } }),
  getWalletTransactions: () => request("/wallet/transactions"),

  getAdminFloat: (marketId) =>
    request(`/admin/float${marketId ? `?market_id=${marketId}` : ""}`),
  getInFlightOrders: () => request("/admin/orders/in-flight"),
  getOrderLosses: () => request("/admin/orders/losses"),
  getUsers: () => request("/admin/users?limit=200"),
  getFlaggedUsers: () => request("/admin/users/flagged"),
  clearUserFlag: (userId) =>
    request(`/admin/users/${userId}/clear-flag`, { method: "POST" }),
  getUserDetail: (userId) => request(`/admin/users/${userId}`),
  // Agents: the full record, ID verification, and duty control.
  getAgentDetail: (userId: string) => request(`/admin/agents/${userId}`),
  verifyAgent: (userId: string, note?: string) =>
    request(`/admin/agents/${userId}/verify`, { method: "POST", body: { note: note || null } }),
  unverifyAgent: (userId: string, note: string) =>
    request(`/admin/agents/${userId}/unverify`, { method: "POST", body: { note } }),
  setAgentDutyAdmin: (userId: string, onDuty: boolean) =>
    request(`/admin/agents/${userId}/duty`, { method: "POST", body: { on_duty: onDuty } }),
  suspendUser: (userId) => request(`/admin/users/${userId}/suspend`, { method: "POST" }),
  reactivateUser: (userId) => request(`/admin/users/${userId}/reactivate`, { method: "POST" }),
  /** Super admins only: delete an account for good so its phone/email can be reused (erased, or anonymised if it has history). */
  forceDeleteUser: (userId: string, body: { confirm: string; reason: string; write_off_wallet?: boolean }) =>
    request(`/admin/users/${userId}/force-delete`, { method: "POST", body }),
  adjustWallet: (userId, body: { direction: "credit" | "debit"; amount: string; note: string }) =>
    request(`/admin/users/${userId}/wallet/adjust`, { method: "POST", body }),
  getVendorTransfers: (onlyFailed?: boolean) =>
    request(`/admin/vendor-transfers${onlyFailed ? "?only_failed=true" : ""}`),
  acknowledgeVendorTransfer: (transferId, note: string) =>
    request(`/admin/vendor-transfers/${transferId}/acknowledge`, { method: "POST", body: { note } }),
  adminRaiseCap: (orderId, extra: string) =>
    request(`/admin/orders/${orderId}/authorization/raise`, { method: "POST", body: { extra } }),
  adminCancelOrder: (orderId, body: { refund_amount: string; note: string }) =>
    request(`/admin/orders/${orderId}/cancel`, { method: "POST", body }),
  listAgents: () => request("/admin/agents"),
  getAnalytics: (days) =>
    request(`/admin/analytics${days ? `?days=${days}` : ""}`),
  listAdmins: () => request("/admin/admins"),
  setAdminLevel: (userId: string, level: "super" | "owner" | "support") =>
    request(`/admin/admins/${userId}`, { method: "PATCH", body: { level } }),
  getAuditLog: (params: { action?: string; adminId?: string; limit?: number; offset?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.action) q.set("action", params.action);
    if (params.adminId) q.set("admin_id", params.adminId);
    q.set("limit", String(params.limit ?? 50));
    q.set("offset", String(params.offset ?? 0));
    return request(`/admin/audit?${q}`);
  },
  getCompanyOverview: (days: number, includeFinancials = true) =>
    request(`/admin/company-overview?days=${days}&include_financials=${includeFinancials}`),
  listInvestorLinks: () => request("/admin/investor-links"),
  createInvestorLink: (body: { label: string; expires_in_days: number | null; include_financials: boolean }) =>
    request("/admin/investor-links", { method: "POST", body }),
  revokeInvestorLink: (id: string) => request(`/admin/investor-links/${id}/revoke`, { method: "POST" }),
  // Public: whoever holds a live link. No sign-in.
  getInvestorOverview: (token: string, days: number) => request(`/investors/${encodeURIComponent(token)}/overview?days=${days}`),
  getContentOverrides: () => request("/admin/content"),
  setContent: (key: string, value: string) => request("/admin/content", { method: "PUT", body: { key, value } }),
  resetContent: (key: string) => request(`/admin/content?key=${encodeURIComponent(key)}`, { method: "DELETE" }),
  getPlatformSettings: () => request("/admin/platform-settings"),
  setPlatformSetting: (key: string, value: string | boolean) =>
    request(`/admin/platform-settings/${key}`, { method: "PUT", body: { value } }),
  resetPlatformSetting: (key: string) =>
    request(`/admin/platform-settings/${key}`, { method: "DELETE" }),
  getSystemStatus: () => request("/admin/system"),
  // What the background worker has been doing (owners only): each job, its last run, and whether it is overdue.
  getBackgroundJobs: () => request("/admin/jobs"),
  addAdmin: (body: { email: string; full_name?: string; temporary_password: string; level?: "super" | "owner" | "support"; convert_existing?: boolean }) =>
    request("/admin/admins", { method: "POST", body }),
  removeAdmin: (userId) => request(`/admin/admins/${userId}`, { method: "DELETE" }),
  changeAdminPassword: (current_password: string, new_password: string) =>
    request("/admin/me/password", { method: "POST", body: { current_password, new_password } }),
  getAgentApplications: (statusFilter?: string, kind?: "agent" | "rider" | "shopkeeper") => {
    const q = new URLSearchParams();
    if (statusFilter) q.set("status", statusFilter);
    if (kind) q.set("kind", kind);
    const qs = q.toString();
    return request(`/agent-applications${qs ? `?${qs}` : ""}`);
  },
  // Public - the For Agents / For Riders pages, no sign-in.
  submitApplication: (body: {
    kind: "agent" | "rider" | "shopkeeper"; full_name: string; phone: string;
    market_id?: string; area?: string; vehicle?: string; note?: string;
  }) => request("/agent-applications/public", { method: "POST", body }),
  // Agents asking to move to another market: the queue, and the two decisions (a decline needs a reason the agent will see).
  getMarketChanges: (status?: string) => request(`/admin/market-changes${status ? `?status=${status}` : ""}`),
  approveMarketChange: (id: string, note?: string) => request(`/admin/market-changes/${id}/approve`, { method: "POST", body: { note: note || null } }),
  declineMarketChange: (id: string, note: string) => request(`/admin/market-changes/${id}/decline`, { method: "POST", body: { note } }),
  listRiders: () => request("/admin/riders"),
  linkRiderAccount: (riderId: string) =>
    request(`/admin/riders/${riderId}/link-account`, { method: "POST" }),
  // Hubs, delivery pay, and unsticking a rider claim.
  listHubs: () => request("/admin/hubs"),
  /** Who asked (on the website) to be told when the apps are in the stores. Owners only. */
  getLaunchList: () => request("/admin/waitlist"),
  /** The activity log, newest first: everything, or one person / order / hub. `kind` may be a group like "chat.". */
  getActivity: (q: { person?: string; order_id?: string; hub_id?: string; kind?: string; before?: string; limit?: number }) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => v !== undefined && v !== "" && p.set(k, String(v)));
    return request(`/admin/activity?${p.toString()}`);
  },
  /** Owners and super admins: an order's whole chat. Each look is written to the audit log. */
  getOrderChat: (orderId: string) => request(`/admin/orders/${orderId}/chat`),
  /** Owners and super admins: where an agent or rider went while working (a person, an order, or both). */
  getLocations: (q: { user_id?: string; order_id?: string }) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => v && p.set(k, v));
    return request(`/admin/locations?${p.toString()}`);
  },
  /** Notes that our team sent the WhatsApp invite to Qyka Hub (the page opens WhatsApp itself). */
  markHubInvited: (hubId: string) => request(`/admin/hubs/${hubId}/invite-sent`, { method: "POST" }),
  createHub: (body: { full_name: string; phone: string; market_id: string; hub_name?: string }) =>
    request("/admin/hubs", { method: "POST", body }),
  replaceShopkeeper: (hubId: string, body: { full_name: string; phone: string }) =>
    request(`/admin/hubs/${hubId}/replace-shopkeeper`, { method: "POST", body }),
  reassignAgent: (orderId: string, agentId: string, note: string) =>
    request(`/admin/orders/${orderId}/reassign-agent`, { method: "POST", body: { agent_id: agentId, note } }),
  setHubStage: (orderId: string, stage: string, note: string) =>
    request(`/admin/orders/${orderId}/set-hub-stage`, { method: "POST", body: { stage, note } }),
  getOrderCourier: (orderId: string) => request(`/admin/orders/${orderId}/courier`),
  sendWithCourier: (orderId: string, courier: { name: string; phone: string; cost: string }) =>
    request(`/admin/orders/${orderId}/courier`, { method: "POST", body: courier }),
  adminConfirmDelivery: (orderId: string, note: string) =>
    request(`/admin/orders/${orderId}/confirm-delivery`, { method: "POST", body: { note } }),
  moveAgentMarket: (userId: string, marketId: string) =>
    request(`/admin/agents/${userId}/move-market`, { method: "POST", body: { market_id: marketId } }),
  endStaffRole: (userId: string, note: string) =>
    request(`/admin/users/${userId}/end-role`, { method: "POST", body: { note } }),
  editUser: (userId: string, body: { full_name?: string; phone?: string; email?: string; basket_cap_naira?: number }) =>
    request(`/admin/users/${userId}`, { method: "PATCH", body }),
  updateHub: (hubId: string, body: { name?: string; is_active?: boolean }) =>
    request(`/admin/hubs/${hubId}`, { method: "PATCH", body }),
  adminReleaseRider: (orderId: string) =>
    request(`/admin/orders/${orderId}/release-rider`, { method: "POST" }),
  getDeliveryFees: () => request("/admin/fees"),
  setDefaultDeliveryFees: (body: { rider_fee: string; hub_fee: string }) =>
    request("/admin/fees", { method: "PUT", body }),
  setMarketDeliveryFees: (marketId: string, body: { rider_fee: string; hub_fee: string }) =>
    request(`/admin/fees/markets/${marketId}`, { method: "PUT", body }),
  clearMarketDeliveryFees: (marketId: string) =>
    request(`/admin/fees/markets/${marketId}`, { method: "DELETE" }),
  setRiderStatus: (riderId, status: "active" | "suspended") =>
    request(`/admin/riders/${riderId}`, { method: "PATCH", body: { status } }),
  /** The market a rider covers; null = every market. Riders only see and hear about ready orders in their market. */
  setRiderMarket: (riderId, marketId: string | null) =>
    request(`/admin/riders/${riderId}/market`, { method: "PUT", body: { market_id: marketId } }),
  // A full registration needs both guarantors confirmed by phone; `overrideReason` goes ahead without (and is recorded).
  approveAgentApplication: (id, overrideReason?: string) =>
    request(`/agent-applications/${id}/approve`, { method: "POST", body: overrideReason ? { override_reason: overrideReason } : undefined }),
  // The result of one phone call to a guarantor (slot 1 or 2).
  recordGuarantorCall: (id: string, slot: number, outcome: "confirmed" | "declined" | "no_answer", note?: string) =>
    request(`/agent-applications/${id}/guarantors/${slot}/calls`, { method: "POST", body: { outcome, note: note || null } }),
  // `note` is the reason shown to the applicant; required for anyone who filled in the full form.
  rejectAgentApplication: (id, note?: string) =>
    request(`/agent-applications/${id}/reject`, { method: "POST", body: note ? { note } : undefined }),
  // One application with its decrypted form and ten-minute links to its private documents. Opening one is audited.
  getApplication: (id: string) => request(`/agent-applications/${id}`),
  // Send it back to the applicant with a note saying what to fix.
  // `fields` points at the exact parts to fix, each with its reason ({ selfie: "Too dark" }).
  requestApplicationChanges: (id: string, note: string, fields: Record<string, string> = {}) =>
    request(`/agent-applications/${id}/request-changes`, { method: "POST", body: { note: note || null, fields } }),
  // Pause or restore ONE role on someone's account (the rest of the account keeps working).
  suspendRole: (userId: string, role: string, note: string) =>
    request(`/admin/users/${userId}/roles/${role}/suspend`, { method: "POST", body: { note } }),
  reactivateRole: (userId: string, role: string) =>
    request(`/admin/users/${userId}/roles/${role}/reactivate`, { method: "POST" }),
  assignAgent: (orderId, agentId) =>
    request(`/orders/${orderId}/assign-agent`, {
      method: "POST",
      body: { agent_id: agentId },
    }),
  createMarket: (body) => request("/markets", { method: "POST", body }),
  updateMarket: (id, body) =>
    request(`/markets/${id}`, { method: "PATCH", body }),
  getAllMarkets: () => request("/markets?active_only=false"),
  // New stalls agents registered: waiting ones first. The hub normally confirms; admins step in when it can't.
  // The market price guide: public to read, staff keep it (see backend price_guide).
  getPriceGuide: (marketId: string) => request(`/price-guide/${marketId}`),
  addPrice: (marketId: string, body: any) => request(`/admin/price-guide/${marketId}`, { method: "POST", body }),
  changePrice: (id: string, body: any) => request(`/admin/price-guide/items/${id}`, { method: "PUT", body }),
  removePrice: (id: string) => request(`/admin/price-guide/items/${id}`, { method: "DELETE" }),
  getAdminStalls: (marketId?: string) => request(`/admin/stalls${marketId ? `?market_id=${marketId}` : ""}`),
  confirmStall: (id: string) => request(`/admin/stalls/${id}/confirm`, { method: "POST" }),
  rejectStall: (id: string, note: string) => request(`/admin/stalls/${id}/reject`, { method: "POST", body: { note } }),
  // A market's edges, walked on site in pieces (the Walk page): list, add one walk, delete a piece.
  getMarketOutlines: (id: string) => request(`/markets/${id}/outlines`),
  addMarketOutline: (id: string, body: { points: { latitude: number; longitude: number; accuracy_m: number; at?: number }[] }) =>
    request(`/markets/${id}/outlines`, { method: "POST", body }),
  removeMarketOutline: (id: string, outlineId: string) => request(`/markets/${id}/outlines/${outlineId}`, { method: "DELETE" }),
  // Confirmed stalls outside the walked edges: include one (grows the market round it) or ignore it.
  getEdgeSuggestions: (id: string) => request(`/markets/${id}/edge-suggestions`),
  reviewEdgeSuggestion: (id: string, stallId: string, include: boolean) =>
    request(`/markets/${id}/edge-suggestions/${stallId}/${include ? "include" : "ignore"}`, { method: "POST" }),
  floatTransfer: (body) => request("/float/transfer", { method: "POST", body }),
  floatTopUp: (marketId, amount, note) =>
    request(`/float/top-up${marketId ? `?market_id=${marketId}` : ""}`, {
      method: "POST",
      body: { amount, note },
    }),
  floatBalance: (marketId) =>
    request(`/float/balance${marketId ? `?market_id=${marketId}` : ""}`),

  getNotifications: () => request("/notifications"),
  markRead: (id) => request(`/notifications/${id}/read`, { method: "POST" }),

  getCallToken: (orderId) => request(`/calls/${orderId}/token`, { method: "POST" }),

  getMessages: (orderId) => request(`/orders/${orderId}/messages`),
  sendMessage: (orderId, body) =>
    request(`/orders/${orderId}/messages`, { method: "POST", body }),

  uploadChatImage: (file) => uploadToCloudinary(file),
  uploadProfilePhoto: (file) => uploadToCloudinary(file),
  uploadPackingPhoto: (file) => uploadToCloudinary(file),
  uploadPurchasePhoto: (file) => uploadToCloudinary(file),
  uploadMarketImage: (file) => uploadToCloudinary(file),
  // Guest-friendly (get_current_user_optional backend-side) - `request`
  // already attaches a token when one exists, but works without one too.
  trackLocation: (label: string, latitude?: number, longitude?: number) =>
    request("/locations/track", { method: "POST", body: { label, latitude, longitude } }),
  getPopularLocations: () => request("/locations/popular"),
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
