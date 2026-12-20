import { File } from 'expo-file-system';
import { accessExpiresInMs, clearTokens, fireUnauthorized, getRefreshToken, getToken, setTokens, type Tokens } from '@/lib/token';
import type { AgentOrder, ApplicationSummary, Conversation, Earnings, Grant, HubOrder, Market, Message, Purchase, Role, RiderJob, Tracking, User } from '@/lib/types';

// Where the backend is. Set EXPO_PUBLIC_API_URL in .env.local (see there for local vs hosted).
export const API_BASE = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

/** A request that failed, with a message that is safe to show. `status` is 0 when the server couldn't be reached. */
export class ApiError extends Error {
  status: number;
  /** For a form the server refused: what is wrong, keyed by the server's field names. */
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// The backend answers errors as { detail: "..." } or, for bad input, { detail: [{ msg }, ...] }.
function parse(body: string, status: number): { message: string; fields?: Record<string, string> } {
  try {
    const j = JSON.parse(body);
    // A form the server refused: { message, errors: { field: "what is wrong" } }.
    if (j.detail && typeof j.detail === 'object' && !Array.isArray(j.detail) && typeof j.detail.message === 'string') {
      return { message: j.detail.message, fields: j.detail.errors };
    }
  } catch {
    // fall through to the plain reading below
  }
  return { message: messageFrom(body, status) };
}

function messageFrom(body: string, status: number): string {
  try {
    const j = JSON.parse(body);
    if (typeof j.detail === 'string') return j.detail;
    if (Array.isArray(j.detail)) return j.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('. ');
  } catch {
    // Not JSON: fall through.
  }
  return status >= 500 ? 'Something went wrong on our side. Please try again.' : body || 'Something went wrong.';
}

// One refresh at a time: the app polls from several screens at once, and each would otherwise try to swap the same
// single-use refresh token.
let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const token = getRefreshToken();
  if (!token) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res: Response;
  try {
    res = await fetch(API_BASE + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Qyka-Client': 'mobile' },
      body: JSON.stringify({ refresh_token: token }),
      signal: controller.signal,
    });
  } catch {
    // No signal is not a sign-out: keep the refresh token and let the caller try again later.
    throw new ApiError(0, "Can't reach Qyka right now. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) {
    await setTokens((await res.json()) as Tokens);
    return true;
  }
  const text = await res.text();
  if (res.status === 401 && /in progress/i.test(text)) {
    // The same token was just used by another request of ours; its result is already saved.
    return !!getToken();
  }
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    if (res.status === 429) throw new ApiError(429, 'Too many tries. Please wait a moment.');
    // The server ended this session (signed out elsewhere, suspended, expired): nothing left to refresh.
    await clearTokens();
    return false;
  }
  throw new ApiError(res.status, messageFrom(text, res.status));
}

/** Swaps the refresh token for a new pair. false = the session is over (the person must sign in again); throws if the server can't be reached. */
export function refreshTokens(): Promise<boolean> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
export type CallInfo = {
  id: string;
  order_id: string;
  status: CallStatus;
  outgoing: boolean;
  created_at: string | null;
  answered_at: string | null;
  other: { id: string; full_name: string | null; avatar_url: string | null };
};
export type CallJoin = { call: CallInfo; token: string; url: string; room: string };

async function request<T>(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<T> {
  // Renew an access token that is about to run out before using it.
  const left = accessExpiresInMs();
  if (getRefreshToken() && left !== null && left < 60000) {
    try {
      if (!(await refreshTokens())) {
        // The server has ended this session (signed out elsewhere, suspended): say so now, rather than sending an
        // anonymous request whose 401 nobody would connect to a sign-out.
        fireUnauthorized();
        throw new ApiError(401, 'Please sign in again');
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw e;
      // Offline (or told to slow down): try the request anyway; the retry below handles a real rejection.
    }
  }

  const send = async (): Promise<{ res: Response; token: string | null }> => {
    const token = getToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(API_BASE + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      return { res, token };
    } catch {
      throw new ApiError(0, "Can't reach Qyka right now. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
    }
  };

  let { res, token } = await send();
  if (res.status === 401 && token) {
    // The access token was refused: try once with a fresh one before giving up.
    if (getRefreshToken() && (await refreshTokens())) {
      ({ res, token } = await send());
    }
    if (res.status === 401) fireUnauthorized();
  }
  const text = await res.text();
  if (!res.ok) {
    const { message, fields } = parse(text, res.status);
    throw new ApiError(res.status, message, fields);
  }
  return (text ? JSON.parse(text) : null) as T;
}

// --- Shapes the server sends (only the fields the app uses) -------------------------------------

export type ServerUser = {
  id: string;
  phone: string | null;
  email: string | null;
  full_name: string | null;
  avatar_url?: string | null;
  default_delivery_address: string | null;
  default_delivery_landmark?: string | null;
  default_delivery_latitude?: number | null;
  default_delivery_longitude?: number | null;
  /** The app that is open (same as active_role). */
  role: Role;
  active_role: Role;
  roles: Grant[];
  applications: ApplicationSummary[];
  status: string;
  must_prepay: boolean;
  has_customer_side: boolean;
};

/** An agent's request to move to another market, and what they can do about it right now. */
export type MarketChangeStatus = {
  current_market: { id: string; name: string } | null;
  open_request: { id: string; reason: string; to_market: { id: string; name: string } | null; created_at: string } | null;
  last_decision: { status: 'approved' | 'declined'; to_market: { id: string; name: string } | null; decision_note: string | null; decided_at: string | null } | null;
  can_request: boolean;
  /** Why they can't ask right now (an open request, an order in progress, the wait after a decision). */
  blocked_reason: string | null;
  can_request_after: string | null;
  cooldown_days: number;
};

export type OtpChannel = 'sms' | 'voice' | 'email';
export type OtpSent = { detail: string; channel: OtpChannel; dev_otp: string | null; expires_in_seconds: number };

/** The server's user, as the app's own user shape. */
export const toUser = (u: ServerUser): User => ({
  id: u.id,
  phone: u.phone,
  email: u.email,
  full_name: u.full_name,
  role: u.active_role ?? u.role,
  roles: u.roles ?? [],
  applications: u.applications ?? [],
  status: u.status,
  default_delivery_address: u.default_delivery_address,
  default_delivery_landmark: u.default_delivery_landmark ?? null,
  default_delivery_latitude: u.default_delivery_latitude ?? null,
  default_delivery_longitude: u.default_delivery_longitude ?? null,
  avatar_url: u.avatar_url ?? null,
  must_prepay: u.must_prepay,
  has_customer_side: u.has_customer_side,
});

export type Pricing = { service_fee_percent: string; delivery_fee: string; deposit_percent: string; add_item_fee: string; emtl_per_transfer?: string; emtl_threshold?: string };
export type ServerMarket = Market & { is_active: boolean; status: string };
/** One line of a market's price guide: what an everyday item usually costs there (kept by Qyka staff and the hub). */
export type PriceLine = {
  id: string;
  item: string;
  unit: string | null;
  category: string;
  price_low: string;
  price_high: string | null;
  updated_at: string | null;
  updated_by_role: string;
  /** The latest matching thing a Qyka agent actually bought there, as it was written on the list. */
  recent_paid: { description: string; price: string; paid_at: string | null } | null;
};
export type PriceGuide = { market_id: string; market_name: string; items: PriceLine[] };
/** The proposed agent includes a phone number; the assigned agent (after accepting) does not. */
/** What a customer sees about an agent, before and after choosing them. Real figures; never a phone number. */
export type AgentProfile = {
  id: string;
  full_name: string | null;
  avatar_url?: string | null;
  verified?: boolean;
  rating?: number | null;
  rating_count?: number;
  orders_completed?: number;
  agent_since?: string | null;
  reviews?: { stars: number; comment: string | null; created_at: string }[];
};
export type ProposedAgent = AgentProfile;
/** proposed: a new agent. only_option: the one free agent stays. choose: pick from agentChoices. none: nobody free. */
export type SeeAnotherResult = { outcome: 'proposed' | 'only_option' | 'choose' | 'none'; order: AgentOrder };

/** What the customer sends to place an order. Money is sent as strings, as the server expects. */
export type NewOrderBody = {
  market_id: string;
  delivery_address: string;
  delivery_landmark?: string;
  dropoff_latitude?: number;
  dropoff_longitude?: number;
  listed_items_total: string;
  items: { description: string; listed_price?: string; quantity?: number; requested_note?: string }[];
  /** The list as a voice note: its link on our storage (from uploadAudio) and its length. */
  voice_note_url?: string;
  voice_note_seconds?: number;
  /** The list as photos of a handwritten list: their links on our storage (from uploadImage), up to 3. */
  list_photos?: string[];
  /** Delivering to someone else: their name and phone (+234...). Both, or neither. */
  recipient_name?: string;
  recipient_phone?: string;
};

// Photos go straight to Cloudinary (the server never handles image bytes) and the server only accepts links on our own account.
// These are the same public values the web app uses; set EXPO_PUBLIC_CLOUDINARY_* to point at a different account.
const CLOUDINARY_CLOUD = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || 'giuw9zgz';
const CLOUDINARY_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || 'quika_chat';
// Voice notes have their own preset: it takes sound files only, so the photo preset can stay images-only.
const CLOUDINARY_VOICE_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_VOICE_PRESET || 'qyka_voice';

/** Uploads a photo from this phone and returns its link. */
/**
 * A photo as a form-data part. The app's fetch (Expo's) can't send React Native's old `{ uri, name, type }` object
 * ("Unsupported FormDataPart implementation"): it wants a real file, which carries its own name and type.
 */
const photoPart = (uri: string) => new File(uri) as unknown as Blob;

export async function uploadImage(uri: string): Promise<string> {
  const form = new FormData();
  form.append('file', photoPart(uri));
  form.append('upload_preset', CLOUDINARY_PRESET);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/image/upload`, { method: 'POST', body: form, signal: controller.signal });
    if (!res.ok) throw new ApiError(res.status, "Couldn't upload the photo. Please try again.");
    const data = (await res.json()) as { secure_url?: string };
    if (!data.secure_url) throw new ApiError(500, "Couldn't upload the photo. Please try again.");
    return data.secure_url;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "Couldn't upload the photo. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

/** Uploads a voice note from this phone and returns its link. Cloudinary keeps sound under its "video" type. */
export async function uploadAudio(uri: string): Promise<string> {
  const form = new FormData();
  form.append('file', photoPart(uri));
  form.append('upload_preset', CLOUDINARY_VOICE_PRESET);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/video/upload`, { method: 'POST', body: form, signal: controller.signal });
    if (!res.ok) {
      let why = '';
      if (__DEV__) why = await res.text().catch(() => '');
      throw new ApiError(res.status, "Couldn't send your voice note. Please try again." + (why ? ` [${res.status}: ${why.slice(0, 160)}]` : ''));
    }
    const data = (await res.json()) as { secure_url?: string };
    if (!data.secure_url) throw new ApiError(500, "Couldn't send your voice note. Please try again.");
    return data.secure_url;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, "Couldn't send your voice note. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
}

// Local copies of the photos just uploaded, so the form can show them. The server keeps identity photos private (there is
// no link back to them), so a form picked up on another phone shows "Uploaded" in place of a preview.
const kycPreviews = new Map<string, string>();
export const kycPreview = (id: string | null | undefined): string | null => (id ? kycPreviews.get(id) ?? null : null);

/** Sends an identity photo (ID, selfie, proof of address...) to Qyka's private storage and returns its id. The form stores the id, never a link. */
async function uploadKycPhoto(uri: string, purpose: KycPurpose): Promise<string> {
  const start = await api.startKycUpload(purpose);
  if (start.mode === 'unsigned') {
    // Development only: the server has no private-upload credentials, so this photo goes to the public preset.
    await api.confirmKycUpload(start.id, await uploadImage(uri));
  } else {
    const form = new FormData();
    form.append('file', photoPart(uri));
    form.append('api_key', start.api_key);
    form.append('timestamp', String(start.timestamp));
    form.append('public_id', start.public_id);
    form.append('type', start.type);
    form.append('signature', start.signature);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(start.upload_url, { method: 'POST', body: form, signal: controller.signal });
      if (!res.ok) {
        // While developing, say what the storage service answered; people get the plain version.
        let why = '';
        if (__DEV__) why = await res.text().then((t) => { try { return (JSON.parse(t).error?.message as string) || t; } catch { return t; } }).catch(() => '');
        throw new ApiError(res.status, "Couldn't upload the photo. Please try again." + (why ? ` [${res.status}: ${why.slice(0, 160)}]` : ''));
      }
    } catch (e) {
      if (__DEV__) console.warn('[kyc upload] failed:', e);
      if (e instanceof ApiError) throw e;
      const why = __DEV__ && e instanceof Error ? ` [${e.name}: ${e.message.slice(0, 120)}]` : '';
      throw new ApiError(0, "Couldn't upload the photo. Check your connection and try again." + why);
    } finally {
      clearTimeout(timer);
    }
    await api.confirmKycUpload(start.id);
  }
  kycPreviews.set(start.id, uri);
  return start.id;
}

export type AgentSummary = {
  earnings_today: string;
  earnings_week: string;
  earnings_total: string;
  /** Paid for but not yet delivered: released to the agent when the customer confirms. */
  earnings_pending: string;
  ready_to_shop_count: number;
  in_progress_count: number;
  is_available: boolean;
  on_duty: boolean;
  completed_orders: { id: string; agent_share: string; delivered_at: string | null; status: string }[];
};
export type Vendor = { id: string; market_id: string; name: string; stall_description: string | null };
/** A stall as an agent sees it: whether it can be paid yet, and whose account it pays. Only a confirmed stall can be paid. */
/** A stall that sells what an agent searched for: its matching prices, and what agents paid there lately. */
export type StallMatch = {
  stall_id: string;
  name: string;
  stall_description: string | null;
  matches: { id: string; item: string; unit: string | null; price: string; source: string; updated_at: string | null }[];
  last_paid: { description: string; price: string; paid_at: string | null }[];
};
export type AgentStall = Vendor & {
  status: 'pending' | 'confirmed' | 'rejected';
  /** Where it was registered (from the agent's phone), for the market map. */
  latitude: number | null;
  longitude: number | null;
  /** Where it was registered from: "outside" the market's edges or "vague" GPS go to an admin instead of the hub. */
  location_check: 'inside' | 'unchecked' | 'outside' | 'vague' | null;
  account_name: string | null;
  account_last4: string | null;
  /** Why the hub turned it down, when it did. */
  decision_note: string | null;
};
/** One line of the wallet's history. */
export type WalletEntry = { id: string; order_id: string | null; direction: 'credit' | 'debit' | string; amount: string; balance_after: string; note: string | null; created_at: string };
export type DeliveryQuote = { deliverable: boolean; distance_km: number | null; delivery_fee: string; reason: string | null };
export type PlaceSuggestion = { place_id: string; title: string; subtitle: string };
export type PlaceDetails = { place_id: string; address: string; latitude: number; longitude: number };
export type AppNotification = { id: string; order_id: string | null; kind: string; message: string; is_read: boolean; created_at: string };
// whatsapp: order updates on WhatsApp; null until the person has been asked (Meta needs their yes).
export type NotificationPrefs = { order_updates: boolean; agent_messages: boolean; payment_reminders: boolean; offers: boolean; whatsapp: boolean | null };
export type Bank = { code: string; name: string };
export type PayoutAccount = { bank_code: string; bank_name: string; account_number: string; account_name: string };
export type PayoutSummary = {
  earned: string;
  available: string;
  in_review: string;
  withdrawn: string;
  min_withdrawal: number;
  max_per_withdrawal: string;
  daily_limit: string;
  can_withdraw_now: string;
  account: PayoutAccount | null;
};
export type Payout = { id: string; amount: string; status: 'pending_review' | 'processing' | 'paid' | 'failed' | 'rejected' | string; bank_name: string; account_number: string; account_name: string; hold_reason: string | null; created_at: string; paid_at: string | null };
export type Hub = { id: string; market_id: string; name: string; is_active: boolean };
export type SessionInfo = { id: string; device_label: string | null; client: string; created_at: string; last_used_at: string; current: boolean };

/** What a private identity photo is for. */
export type KycPurpose = 'id_document' | 'selfie' | 'address_proof' | 'guarantor_address_proof' | 'drivers_licence' | 'vehicle_papers' | 'vehicle_photo';
/** Signed parameters for sending a photo straight to Cloudinary as a private asset ("unsigned" is the development fallback). */
export type KycUploadStart =
  | { id: string; mode: 'unsigned' }
  | { id: string; mode: 'signed'; upload_url: string; api_key: string; timestamp: number; public_id: string; type: string; signature: string };

/** The registration form as the server stores it (snake_case, photos as private upload ids). Every field is optional: it is saved as a draft while being filled in. */
export type ServerGuarantor = { name?: string | null; phone?: string | null; relationship?: string | null; address?: string | null; address_proof?: string | null };
export type ServerForm = {
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  address_proof?: string | null;
  nin?: string | null;
  id_document?: string | null;
  selfie?: string | null;
  market_id?: string | null;
  guarantors?: ServerGuarantor[];
  agreements?: { engagement?: boolean | null; payment?: boolean | null; job?: boolean | null; conduct?: boolean | null };
  signature?: { name?: string | null; date?: string | null; agree_all?: boolean | null };
  emergency_contact?: { name?: string | null; phone?: string | null; relationship?: string | null };
  vehicle?: { type?: string | null; plate?: string | null; licence_number?: string | null; licence_photo?: string | null; papers_photo?: string | null; photos?: Record<string, string> };
  areas?: string | null;
  bank?: { bank_code?: string | null; bank_name?: string | null; account_number?: string | null; account_name?: string | null };
};

export const api = {
  uploadImage,
  uploadAudio,
  uploadKycPhoto,
  // `identifier` is a phone number (+234…) or an email; the backend tells them apart.
  requestOtp: (identifier: string, channel?: OtpChannel) => request<OtpSent>('/auth/request-otp', { method: 'POST', body: { identifier, ...(channel ? { channel } : {}) } }),
  // A new account is always a customer; becoming an agent or rider is an application (see startApplication).
  verifyOtp: (identifier: string, code: string, extra: { full_name?: string; device_label?: string } = {}) =>
    request<Tokens & { session_id?: string }>('/auth/verify-otp', { method: 'POST', body: { identifier, code, ...extra } }),
  logout: () => request<null>('/auth/logout', { method: 'POST' }),
  logoutEverywhere: () => request<null>('/auth/logout-all', { method: 'POST' }),
  mySessions: () => request<SessionInfo[]>('/auth/sessions'),
  endSession: (id: string) => request<null>(`/auth/sessions/${id}`, { method: 'DELETE' }),
  /** Switch which app is open (customer view, agent view...). Needs an active role for it; for an agent this is the on-duty switch. */
  setActiveRole: (role: Role) => request<ServerUser>('/auth/me/active-role', { method: 'PUT', body: { role } }),

  // --- Agent and rider applications ---
  /** Opens a draft application, or hands back the one already open (so it is safe to call again). */
  startApplication: (kind: 'agent' | 'rider', marketId?: string) =>
    request<ApplicationSummary>('/agent-applications', { method: 'POST', body: { kind, ...(marketId ? { market_id: marketId } : {}) } }),
  /** Whether our team has confirmed each of the applicant's guarantors by phone (statuses only). */
  guarantorStatus: (id: string) => request<{ guarantors: { slot: number; status: 'to_call' | 'confirmed' | 'declined' | 'unreachable'; attempts: number }[]; all_confirmed: boolean }>(`/agent-applications/${id}/guarantors`),
  getApplicationForm: (id: string) => request<ServerForm>(`/agent-applications/${id}/form`),
  saveApplicationForm: (id: string, form: ServerForm) => request<ApplicationSummary>(`/agent-applications/${id}/form`, { method: 'PUT', body: form }),
  submitApplication: (id: string) => request<ApplicationSummary>(`/agent-applications/${id}/submit`, { method: 'POST' }),
  withdrawApplication: (id: string) => request<ApplicationSummary>(`/agent-applications/${id}/withdraw`, { method: 'POST' }),
  startKycUpload: (purpose: KycPurpose) => request<KycUploadStart>('/kyc-uploads', { method: 'POST', body: { purpose } }),
  confirmKycUpload: (id: string, url?: string) => request<{ id: string; confirmed: boolean }>(`/kyc-uploads/${id}/confirm`, { method: 'POST', body: url ? { url } : {} }),
  me: () => request<ServerUser>('/auth/me'),
  marketChangeStatus: () => request<MarketChangeStatus>('/agent/market-change'),
  requestMarketChange: (market_id: string, reason: string) => request<MarketChangeStatus>('/agent/market-change', { method: 'POST', body: { market_id, reason } }),
  cancelMarketChange: (id: string) => request<MarketChangeStatus>(`/agent/market-change/${id}/cancel`, { method: 'POST' }),
  /** Attaches an email to this account once its one-time code (from requestOtp(email)) is right. */
  linkEmail: (email: string, code: string) => request<ServerUser>('/auth/link-email', { method: 'POST', body: { email, code } }),
  updateProfile: (body: { avatar_url?: string | null; full_name?: string; default_delivery_address?: string | null; default_delivery_landmark?: string | null; default_delivery_latitude?: number | null; default_delivery_longitude?: number | null }) => request<ServerUser>('/auth/me', { method: 'PATCH', body }),
  health: () => request<{ status: string }>('/health'),
  /** Where an agent or rider is now. The server keeps it only while they have a job in progress (see lib/jobLocation.ts). */
  reportLocation: (body: { latitude: number; longitude: number; accuracy?: number | null; heading?: number | null }) =>
    request<null>('/activity/location', { method: 'POST', body }),
  /** This phone's Expo push token, for the signed-in person (see lib/push.ts). */
  // Voice calls with the other person on an order (see lib/calls.ts).
  startCall: (orderId: string) => request<CallJoin>(`/calls/${orderId}/start`, { method: 'POST' }),
  incomingCall: () => request<{ call: CallInfo | null }>('/calls/incoming'),
  getCall: (callId: string) => request<{ call: CallInfo }>(`/calls/${callId}`),
  answerCall: (callId: string) => request<CallJoin>(`/calls/${callId}/answer`, { method: 'POST' }),
  endCall: (callId: string) => request<{ call: CallInfo }>(`/calls/${callId}/end`, { method: 'POST' }),

  registerPushToken: (body: { token: string; app: 'qyka' | 'hub'; platform: 'android' | 'ios' }) =>
    request<null>('/notifications/push-token', { method: 'POST', body }),
  removePushToken: (token: string) => request<null>('/notifications/push-token/remove', { method: 'POST', body: { token } }),

  // --- Catalogue ---
  getMarkets: () => request<ServerMarket[]>('/markets'),
  getPricing: () => request<Pricing>('/pricing'),
  /** A market's price guide. Public: works for guests too. */
  // {market_id: number of prices}, for markets that have a price guide yet.
  pricedMarkets: () => request<Record<string, number>>('/price-guide'),
  getPriceGuide: (marketId: string) => request<PriceGuide>(`/price-guide/${marketId}`),

  // --- A customer's orders ---
  myCustomerOrders: () => request<AgentOrder[]>('/orders/mine-customer'),
  getOrder: (id: string) => request<AgentOrder>(`/orders/${id}`),
  createOrder: (body: NewOrderBody) => request<AgentOrder>('/orders', { method: 'POST', body }),
  cancelOrder: (id: string) => request<AgentOrder>(`/orders/${id}/cancel`, { method: 'POST' }),
  getProposedAgent: (id: string) => request<ProposedAgent>(`/orders/${id}/proposed-agent`),
  getOrderAgent: (id: string) => request<ProposedAgent>(`/orders/${id}/agent`),
  acceptAgent: (id: string) => request<AgentOrder>(`/orders/${id}/accept-agent`, { method: 'POST' }),
  seeAnotherAgent: (id: string) => request<SeeAnotherResult>(`/orders/${id}/see-another-agent`, { method: 'POST' }),
  agentChoices: (id: string) => request<AgentProfile[]>(`/orders/${id}/agent-choices`),
  chooseAgent: (id: string, agentId: string) => request<AgentOrder>(`/orders/${id}/choose-agent`, { method: 'POST', body: { agent_id: agentId } }),
  waitForAgent: (id: string) => request<AgentOrder>(`/orders/${id}/wait-for-agent`, { method: 'POST' }),
  decideItem: (id: string, itemId: string, decision: 'buy_elsewhere' | 'dropped') => request<unknown>(`/orders/${id}/items/${itemId}/decide`, { method: 'POST', body: { decision } }),
  decideOverage: (id: string, itemId: string, decision: 'approved' | 'declined') => request<unknown>(`/orders/${id}/items/${itemId}/overage-decide`, { method: 'POST', body: { decision } }),
  confirmDelivery: (id: string) => request<unknown>(`/delivery/orders/${id}/confirm-delivery`, { method: 'POST' }),
  rateAgent: (id: string, stars: number, comment: string | null) => request<unknown>(`/orders/${id}/rating`, { method: 'POST', body: { stars, comment } }),
  getRating: (id: string) => request<{ stars: number; comment: string | null } | null>(`/orders/${id}/rating`),
  // The spending cap the customer has approved, and what has been spent against it.
  getAuthorization: (id: string) => request<{ cap: string; spent: string }>(`/jit/orders/${id}/authorization`),
  raiseCap: (id: string, extra: number) => request<{ cap: string; spent: string }>(`/jit/orders/${id}/authorization/raise`, { method: 'POST', body: { extra: String(extra) } }),
  // Each stall payment, with the photo the agent took.
  getPurchases: (id: string) => request<(Purchase & { status: string })[]>(`/jit/orders/${id}/purchases`),

  // --- The agent's work ---
  myAgentOrders: () => request<AgentOrder[]>('/orders/mine'),
  agentSummary: () => request<AgentSummary>('/agent/summary'),
  agentMe: () => request<{ on_duty: boolean; is_available: boolean; assigned_market_id: string | null }>('/markets/agents/me'),
  // Pause or resume new assignments (never touches an order already in progress).
  setAvailability: (isAvailable: boolean) => request<AgentSummary>('/agent/availability', { method: 'PATCH', body: { is_available: isAvailable } }),
  // Duty is the switch between the agent view (on) and the customer view (off); refused while an order is live.
  setDuty: (onDuty: boolean) => request<{ on_duty: boolean }>('/markets/agents/me/duty', { method: 'PATCH', body: { on_duty: onDuty } }),
  startShopping: (id: string) => request<AgentOrder>(`/orders/${id}/start-shopping`, { method: 'POST' }),
  /** The agent writes a customer's voice note up as list items (before anything is bought). */
  writeUpVoiceList: (id: string, items: { description: string; quantity?: number; requested_note?: string }[]) =>
    request<AgentOrder>(`/orders/${id}/voice-list`, { method: 'PUT', body: { items } }),
  releaseOrder: (id: string) => request<unknown>(`/orders/${id}/release`, { method: 'POST' }),
  finishShopping: (id: string) => request<AgentOrder>(`/orders/${id}/finish-shopping`, { method: 'POST' }),
  flagUnavailable: (id: string, itemId: string, note?: string) =>
    request<unknown>(`/orders/${id}/items/${itemId}/unavailable`, { method: 'POST', body: note ? { note } : {} }),
  /** Takes back a "not here" before the customer has answered. */
  itemFound: (id: string, itemId: string) => request<unknown>(`/orders/${id}/items/${itemId}/found`, { method: 'POST' }),
  requestOverage: (id: string, itemId: string, price: number) => request<unknown>(`/orders/${id}/items/${itemId}/request-overage`, { method: 'POST', body: { price: price.toFixed(2) } }),
  // Pays a stall from the company's float. The amount is the sum of the item prices, and the server enforces the customer's cap.
  /** The name the bank has for a stall owner's account, to check before paying. Nothing is saved. */
  resolveVendorAccount: (accountNumber: string, bankCode: string) =>
    request<{ account_name: string }>(`/jit/vendor-accounts/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`),
  // Pays a confirmed stall, to the account kept on it (never a typed-in one).
  payVendor: (
    id: string,
    body: {
      seller_id: string;
      items: { item_id: string; price: string }[];
      photo_ref?: string;
      photo_location?: { latitude: number; longitude: number; accuracy_m: number; mocked: boolean } | null;
    },
  ) =>
    request<unknown>(`/jit/orders/${id}/pay-vendor`, { method: 'POST', body }),
  // The market's walked edges, for the agent's map (each piece a list of points). Empty until it's been walked.
  getMarketEdges: (marketId: string) => request<{ latitude: number; longitude: number }[][]>(`/markets/${marketId}/edges`),
  // Which confirmed stalls in the market sell something: by their price lists and what agents bought there lately.
  searchStalls: (marketId: string, q: string) => request<StallMatch[]>(`/markets/${marketId}/search?q=${encodeURIComponent(q)}`),
  // The market's stalls for an agent, with whether each can be paid yet (the hub confirms new ones).
  getAgentStalls: (marketId: string) => request<AgentStall[]>(`/markets/${marketId}/stalls`),
  // Registers a stall at the stall, with the owner's payout account. It waits for the hub to confirm it.
  createVendor: (
    marketId: string,
    body: {
      name: string;
      stall_description?: string;
      latitude: number;
      longitude: number;
      accuracy_m: number;
      location_mocked: boolean;
      account_number: string;
      bank_code: string;
      photo_ref: string;
      /** The owner's mobile number: how they sign in to keep their prices. */
      phone: string;
    },
  ) => request<AgentStall>(`/markets/${marketId}/vendors`, { method: 'POST', body }),
  getHubs: (marketId: string) => request<Hub[]>(`/hubs?market_id=${marketId}`),
  dropAtHub: (id: string, hubId?: string) => request<unknown>(`/delivery/orders/${id}/drop-at-hub`, { method: 'POST', body: hubId ? { hub_id: hubId } : {} }),
  addPackingPhotos: (id: string, refs: string[]) => request<unknown>(`/delivery/orders/${id}/packing-photos`, { method: 'POST', body: { refs } }),

  // --- The hub (a shopkeeper's side): goods dropped by agents, checked in, and handed to riders ---
  getMyHub: () => request<Hub>('/hubs/me'),
  getHubOrders: () => request<HubOrder[]>('/hubs/orders'),
  // `received_item_ids` are the items seen in the bag; anything bought but not listed is recorded as missing and needs a note.
  receiveHubOrder: (id: string, body: { received_item_ids: string[]; note?: string; photos?: string[] }) => request<HubOrder>(`/hubs/orders/${id}/receive`, { method: 'POST', body }),
  markHubOrderReady: (id: string) => request<HubOrder>(`/hubs/orders/${id}/ready`, { method: 'POST' }),
  handoverHubOrder: (id: string, code: string) => request<HubOrder>(`/hubs/orders/${id}/handover`, { method: 'POST', body: { code } }),
  /** Where the rider is and Google's live route and arrival time, while the order is out for delivery. */
  getTracking: (orderId: string) => request<Tracking>(`/orders/${orderId}/tracking`),
  deliveryQuote: (marketId: string, lat: number, lng: number) => request<DeliveryQuote>(`/locations/delivery-quote?market_id=${marketId}&lat=${lat}&lng=${lng}`),
  /** `near` (the market being ordered from) makes suggestions around it come first. */
  searchPlaces: (q: string, session: string, near?: { latitude: number; longitude: number } | null) =>
    request<PlaceSuggestion[]>(`/locations/search?q=${encodeURIComponent(q)}&session=${session}${near ? `&lat=${near.latitude}&lng=${near.longitude}` : ''}`),
  /** The address nearest a pin (null when there isn't a good one). */
  reversePlace: (latitude: number, longitude: number) => request<{ address: string | null }>(`/locations/reverse?lat=${latitude}&lng=${longitude}`),
  getPlace: (placeId: string, session: string) => request<PlaceDetails>(`/locations/place?place_id=${encodeURIComponent(placeId)}&session=${session}`),
  notifications: () => request<AppNotification[]>('/notifications'),
  markNotificationRead: (id: string) => request<AppNotification>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request<unknown>('/notifications/read-all', { method: 'POST' }),
  notificationPrefs: () => request<NotificationPrefs>('/auth/me/notification-preferences'),
  setNotificationPrefs: (body: Partial<NotificationPrefs>) => request<NotificationPrefs>('/auth/me/notification-preferences', { method: 'PATCH', body }),
  payoutBanks: () => request<Bank[]>('/payouts/banks'),
  payoutSummary: () => request<PayoutSummary>('/payouts/summary'),
  savePayoutAccount: (bank_code: string, account_number: string) => request<PayoutAccount>('/payouts/account', { method: 'PUT', body: { bank_code, account_number } }),
  withdraw: (amount: number) => request<Payout>('/payouts', { method: 'POST', body: { amount: String(amount) } }),
  myPayouts: () => request<Payout[]>('/payouts'),
  getHubEarnings: () => request<Earnings>('/hubs/earnings'),

  // --- The rider: claim a ready order, collect it from the hub, deliver it with the customer's code ---
  getRiderJobs: () => request<RiderJob[]>('/riders/jobs'),
  getMyRiderJobs: () => request<RiderJob[]>('/riders/jobs/mine'),
  claimRiderJob: (id: string) => request<RiderJob>(`/riders/jobs/${id}/claim`, { method: 'POST' }),
  releaseRiderJob: (id: string) => request<unknown>(`/riders/jobs/${id}/release`, { method: 'POST' }),
  deliverRiderJob: (id: string, code: string) => request<RiderJob>(`/riders/jobs/${id}/deliver`, { method: 'POST', body: { code } }),
  getRiderEarnings: () => request<Earnings>('/riders/earnings'),

  // --- Chat: the private line between a customer and their agent ---
  /** `asRole` keeps the agent's inbox and the customer's apart for someone who is both. Without it, every chat they are on. */
  getConversations: (asRole?: 'agent' | 'customer') => request<Conversation[]>('/chat/conversations' + (asRole ? `?as_role=${asRole}` : '')),
  getMessages: (orderId: string) => request<Message[]>(`/orders/${orderId}/messages`),
  sendMessage: (orderId: string, body: { text?: string; image_url?: string; photo_taken_at?: string; photo_latitude?: number; photo_longitude?: number; photo_accuracy_m?: number }) => request<Message>(`/orders/${orderId}/messages`, { method: 'POST', body }),
  markChatRead: (orderId: string) => request<null>(`/orders/${orderId}/messages/read`, { method: 'POST' }),

  // --- Wallet and paying (the dev wallet top-up only exists on a non-production server) ---
  getWallet: () => request<{ balance: string }>('/wallet'),
  getWalletTransactions: () => request<WalletEntry[]>('/wallet/transactions'),
  // Card top-up through Paystack: opens a payment page. The wallet is credited once Paystack confirms, which the app asks for
  // after the customer comes back (verifyWalletFunding), because the server can't be told directly while it's on a laptop.
  fundWalletInit: (amount: number) => request<{ authorization_url: string; reference: string }>('/payments/wallet/fund/init', { method: 'POST', body: { amount: String(amount) } }),
  verifyWalletFunding: (reference: string) => request<{ balance: string; verified: boolean }>('/payments/wallet/fund/verify', { method: 'POST', body: { reference } }),
  fundWalletDev: (amount: number) => request<{ balance: string }>('/wallet/fund', { method: 'POST', body: { amount: String(amount) } }),
  // These answer with a short receipt ({ paid, status }), not the order: reload the order afterwards.
  payDeposit: (id: string) => request<{ paid: string; status: string }>(`/payments/orders/${id}/deposit/pay-from-wallet`, { method: 'POST' }),
  payBalance: (id: string) => request<{ paid: string; status: string }>(`/payments/orders/${id}/pay-from-wallet`, { method: 'POST' }),
};
