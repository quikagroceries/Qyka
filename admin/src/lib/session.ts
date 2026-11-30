/**
 * The admin portal's sign-in. This app serves admins only, so there is one
 * session: per-tab (sessionStorage, gone when the tab/browser closes), and the
 * backend expires it after an hour regardless. Admins have no refresh token:
 * their password sign-in lasts an hour and then asks again.
 *
 * The customer/agent web app (frontend/) is a separate site with its own
 * session; being signed into one tells the other nothing.
 *
 * The "realm" shape is kept from the shared code this was split out of, so
 * the copied api client and auth provider work unchanged - it is always "admin".
 */
export type Realm = "admin" | "customer";

const ADMIN_KEY = "qyka_admin_token";

// Every page in this app is an admin page (/admin/*, the hidden sign-in page, and the bare "/").
export function isAdminPath(_pathname: string): boolean {
  return true;
}

export function currentRealm(): Realm {
  return "admin";
}

export function getToken(_realm: Realm = "admin"): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(ADMIN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(_realm: Realm, token: string): void {
  window.sessionStorage.setItem(ADMIN_KEY, token);
}

// No refresh tokens in the admin portal.
export function getRefreshToken(): string | null {
  return null;
}

export function saveRefreshToken(_token: string | null | undefined): void {}

export function clearToken(_realm: Realm): void {
  try {
    window.sessionStorage.removeItem(ADMIN_KEY);
  } catch {
    /* storage unavailable */
  }
}
