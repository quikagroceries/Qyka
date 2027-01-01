// Every nav surface (Sidebar, MobileDrawer, MobileBottomNav) uses the single
// brand-orange accent for its active state now — no more a distinct hue per
// destination. That per-item `color` field used to exist for exactly that
// rainbow effect; dropped when the app moved to "peach is the one dominant
// accent, olive is a rare success-only accent" (see memory: peach-dominant).
export const CUSTOMER_NAV = [
  { key: "shop", label: "Shop", icon: "store", href: "/shop" },
  // "Orders" = Track + History in one: what's on the move, what's finished,
  // and unsent lists (key stays "track" - the route and nav art are keyed on it).
  { key: "track", label: "Orders", icon: "pin", href: "/track" },
  { key: "messages", label: "Messages", icon: "chat", href: "/messages" },
  { key: "wallet", label: "Wallet", icon: "wallet", href: "/wallet" },
  { key: "settings", label: "Settings", icon: "settings", href: "/settings" },
];

/** Account-only links — used in shop header menu (not a permanent shop rail). */
export const ACCOUNT_NAV = [
  { key: "track", label: "Orders", icon: "pin", href: "/track" },
  { key: "wallet", label: "Wallet", icon: "wallet", href: "/wallet" },
  { key: "settings", label: "Settings", icon: "settings", href: "/settings" },
];

/** @deprecated Guests must not get a sidebar on /shop — use ShopShell instead. */
export const GUEST_NAV: typeof CUSTOMER_NAV = [];

export const AGENT_NAV = [
  { key: "home", label: "Home", icon: "basket", href: "/agent" },
  { key: "history", label: "History", icon: "clock", href: "/agent/history" },
  { key: "messages", label: "Messages", icon: "chat", href: "/agent/messages" },
  { key: "dashboard", label: "Dashboard", icon: "wallet", href: "/agent/dashboard" },
  { key: "settings", label: "Settings", icon: "settings", href: "/agent/settings" },
];

export const SHOPKEEPER_NAV = [
  { key: "hub", label: "Hub", icon: "store", href: "/shopkeeper" },
  { key: "earnings", label: "Earnings", icon: "wallet", href: "/shopkeeper/earnings" },
  { key: "settings", label: "Settings", icon: "settings", href: "/shopkeeper/settings" },
];

export const RIDER_NAV = [
  { key: "jobs", label: "Jobs", icon: "bike", href: "/rider" },
  { key: "earnings", label: "Earnings", icon: "wallet", href: "/rider/earnings" },
  { key: "settings", label: "Settings", icon: "settings", href: "/rider/settings" },
];

export const ADMIN_NAV = [
  { key: "dashboard", label: "Overview", icon: "chart", href: "/admin", group: "Overview" },
  { key: "applications", label: "Applications", icon: "check", href: "/admin/applications", group: "Operations" },
  { key: "market-changes", label: "Market changes", icon: "pin", href: "/admin/market-changes", group: "Operations" },
  { key: "activity", label: "Activity", icon: "clock", href: "/admin/activity", group: "Operations" },
  { key: "orders", label: "Orders", icon: "basket", href: "/admin/orders", group: "Operations" },
  // RIDERS OFF (the live map only shows riders): { key: "live", label: "Live map", icon: "bike", href: "/admin/live", group: "Operations" },
  { key: "markets", label: "Markets", icon: "store", href: "/admin/markets", group: "Operations" },
  { key: "prices", label: "Market prices", icon: "trending", href: "/admin/prices", group: "Operations" },
  { key: "stalls", label: "New stalls", icon: "check", href: "/admin/stalls", group: "Operations" },
  { key: "hubs", label: "Hubs", icon: "pin", href: "/admin/hubs", group: "Operations" },
  { key: "agents", label: "Agents", icon: "user", href: "/admin/agents", group: "People" },
  // RIDERS OFF: { key: "riders", label: "Riders", icon: "bike", href: "/admin/riders", group: "People" },
  { key: "users", label: "Users", icon: "flag", href: "/admin/users", group: "People" },
  { key: "float", label: "Float", icon: "wallet", href: "/admin/float", group: "Finance" },
  { key: "pay", label: "Delivery pay", icon: "send", href: "/admin/pay", ownerOnly: true, group: "Finance" },
  { key: "company", label: "Company", icon: "chart", href: "/admin/company", ownerOnly: true, group: "Finance" },
  { key: "analytics", label: "Analytics", icon: "trending", href: "/admin/analytics", group: "Finance" },
  // Owners see the admins (read-only); only a super admin can change them (see AdminAdmins).
  { key: "admins", label: "Admins", icon: "shield", href: "/admin/admins", ownerOnly: true, group: "Administration" },
  { key: "audit", label: "Audit log", icon: "clock", href: "/admin/audit", ownerOnly: true, group: "Administration" },
  { key: "platform", label: "Platform", icon: "star", href: "/admin/platform", ownerOnly: true, group: "Administration" },
  { key: "content", label: "Website text", icon: "chat", href: "/admin/content", ownerOnly: true, group: "Administration" },
  { key: "launch", label: "Waitlist", icon: "send", href: "/admin/launch-list", ownerOnly: true, group: "Administration" },
  { key: "settings", label: "Settings", icon: "settings", href: "/admin/settings", group: "Administration" },
];
