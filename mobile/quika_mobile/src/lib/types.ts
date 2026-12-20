export type Role = 'customer' | 'agent' | 'rider' | 'shopkeeper' | 'admin';

/** One role a person holds: `active` means they may act in it now, `suspended` means it is paused by Qyka. */
export type Grant = { role: Role; status: 'active' | 'suspended' };

/** Where an agent or rider application stands. The form itself is never part of this. */
export type ApplicationStatus = 'draft' | 'pending' | 'changes_requested' | 'approved' | 'rejected' | 'withdrawn';
export type ApplicationSummary = {
  id: string;
  kind: 'agent' | 'rider';
  status: ApplicationStatus;
  /** What an admin asked for (changes requested) or why not (rejected). */
  review_note: string | null;
  /** The exact parts our team sent back to fix, by the server's field key, with the reason for each. */
  flags?: Record<string, string> | null;
  submitted_at: string | null;
  reviewed_at: string | null;
};

export type User = {
  id: string;
  phone: string | null;
  email: string | null;
  full_name: string | null;
  /** Which app is open (the server's `active_role`). It says nothing about what the person may do: that is `roles`. */
  role: Role;
  /** Every role they hold, from the server. Absent for a guest. */
  roles?: Grant[];
  applications?: ApplicationSummary[];
  status: string;
  default_delivery_address?: string | null;
  default_delivery_landmark?: string | null;
  default_delivery_latitude?: number | null;
  default_delivery_longitude?: number | null;
  avatar_url?: string | null;
  must_prepay?: boolean;
  /** False for agent-only accounts: there is no customer view to switch to. */
  has_customer_side?: boolean;
};

export type RiderJob = {
  id: string;
  status: string;
  hub_id: string | null;
  hub_name: string | null;
  market_name: string | null;
  item_count: number;
  ready_at: string | null;
  claimed_at: string | null;
  // Shown before claiming: the rider's pay for this delivery, and the trip by road (market to the customer's pin).
  rider_fee?: string | null;
  distance_km?: number | null;
  // Only filled in for the rider who has claimed the job:
  pickup_code: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  delivery_landmark?: string | null;
  dropoff_latitude: number | null;
  dropoff_longitude: number | null;
  delivered_at: string | null;
};

export type Earnings = {
  earnings_today: string;
  earnings_week: string;
  earnings_total: string;
  completed_count: number;
  recent: { order_id: string; amount: string; delivered_at: string }[];
};

export type HubItem = {
  id: string;
  description: string;
  quantity: number | null;
  requested_note: string | null;
  /** 'unavailable' or 'dropped' means it was never bought, so the hub shouldn't expect it in the bag. */
  availability?: string;
};

export type HubOrder = {
  id: string;
  status: string;
  agent_name: string | null;
  rider_name: string | null;
  rider_waiting: boolean;
  items: HubItem[];
  packing_photos: string[];
  dropped_at_hub_at: string | null;
  hub_received_at: string | null;
  hub_missing_item_ids: string[];
  hub_receipt_note: string | null;
};

export type OrderItem = {
  id: string;
  description: string;
  requested_note: string | null;
  listed_price: string | null;
  quantity: number | null;
  preferred_stall_id: string | null;
  availability: string;
  /** Why the agent said "not here" ("Sold out"...), while it's waiting on the customer. */
  unavailable_note?: string | null;
  /** When an unanswered "not here" is left out automatically. */
  answer_by?: string | null;
  confirmed_price: string | null;
  vendor_transfer_id: string | null;
  overage_requested_price: string | null;
  overage_decision: string | null;
};

export type AgentOrder = {
  id: string;
  status: string;
  market_id: string;
  items: OrderItem[];
  packing_photos: string[] | null;
  dropped_at_hub_at: string | null;
  // Customer-facing fields (money arrives as decimal strings):
  agent_id: string | null;
  items_total: string;
  combined_fee: string;
  delivery_fee: string;
  delivery_quote: string;
  emtl_total: string;
  transfer_fees_total: string;
  grand_total: string;
  goods_estimate: string;
  deposit_amount: string;
  deposit_paid_at: string | null;
  created_at: string;
  agent_assigned_at: string | null;
  paid_at: string | null;
  hub_id: string | null;
  hub_received_at: string | null;
  packed_at: string | null;
  rider_claimed_at: string | null;
  rider_delivered_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  handover_code: string | null;
  delivery_address: string | null;
  delivery_landmark?: string | null;
  /** Set when the order goes to someone else ("you pay, Mum receives"): they get the drop-off code by text. */
  recipient_name?: string | null;
  recipient_phone?: string | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
  /** The shopping list as a voice note, when the customer said it instead of typing it. */
  voice_note_url?: string | null;
  voice_note_seconds?: number | null;
  /** The shopping list as photos of a handwritten list, when the customer took a picture instead of typing it. */
  list_photos?: string[] | null;
  /** When a bill that came in above what was paid upfront has to be settled by, or the order is cancelled. */
  payment_window_expires_at?: string | null;
  proposed_agent_id?: string | null;
  /** Set while the customer is waiting to be told an agent is free. */
  agent_wait_since?: string | null;
};

export type Person = { id: string; full_name: string | null; avatar_url: string | null; phone?: string };

export type Market = {
  id: string;
  slug?: string;
  name: string;
  city?: string | null;
  state?: string | null;
  description?: string | null;
  venue_type?: string;
  image_url?: string | null;
  categories?: string[];
  latitude?: number | null;
  longitude?: number | null;
  opening_time?: string | null;
  closing_time?: string | null;
  timezone?: string | null;
};

export type Pricing = {
  service_fee_percent: string;
  delivery_fee: string;
  deposit_percent: string;
};

export type NewOrderBody = {
  market_id: string;
  delivery_address: string;
  listed_items_total: string;
  items: { description: string; listed_price?: string; quantity?: number; requested_note?: string }[];
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
};
export type Vendor = { id: string; name: string };
export type Hub = { id: string; name: string };
export type Purchase = { id: string; amount: string; account_number: string; account_name?: string | null; photo_ref: string | null };

export type Message = {
  id: string;
  order_id: string;
  sender_id: string;
  text: string | null;
  image_url: string | null;
  /** A photo is always a live camera photo: when it was taken, and where (when location was available). */
  photo_taken_at?: string | null;
  photo_latitude?: number | null;
  photo_longitude?: number | null;
  photo_accuracy_m?: number | null;
  created_at: string;
};

export type Conversation = {
  order_id: string;
  order_status: string;
  market_name: string | null;
  other: { id: string; full_name: string | null; avatar_url: string | null } | null;
  last_message: { text: string | null; has_image: boolean; sender_id: string; created_at: string };
  unread: number;
};

export type Application = {
  id: string;
  kind: 'agent' | 'rider' | 'shopkeeper';
  status: 'pending' | 'approved' | 'rejected';
  market_id: string | null;
  created_at: string;
  note: string | null;
};

/** The customer's live map of an order out for delivery (GET /orders/{id}/tracking). `live` is false otherwise. */
export type Tracking = {
  order_id: string;
  status: string;
  live: boolean;
  refresh_in_s: number;
  rider_name?: string | null;
  rider_phone?: string | null;
  rider?: { latitude: number; longitude: number; heading: number | null; seen_at: string | null; stale: boolean } | null;
  door?: { latitude: number; longitude: number } | null;
  market?: { name: string; latitude: number; longitude: number } | null;
  // From Google with live traffic: the encoded road line from the rider to the door, and when they should arrive.
  route?: { polyline: string; distance_m: number | null; eta_at: string | null; computed_at: string | null } | null;
};
