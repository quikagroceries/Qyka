/**
 * Admin levels, highest first. Super: everything, and the only level that manages admins (adds, promotes, demotes,
 * removes, resets their 2FA). Owner: everything else, money rules and the audit log included. Support: day-to-day.
 */
export type AdminLevel = "super" | "owner" | "support";

export const LEVEL_LABEL: Record<AdminLevel, string> = { super: "Super admin", owner: "Owner", support: "Support" };

/** Owner-level access: owners and super admins. */
export const isOwnerOrAbove = (user: any): boolean => user?.admin_level === "owner" || user?.admin_level === "super";

export const isSuper = (user: any): boolean => user?.admin_level === "super";
